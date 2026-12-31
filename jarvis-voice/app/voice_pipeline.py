from __future__ import annotations

import importlib.util
import io
import logging
import os
import threading
import wave
from pathlib import Path
from typing import Any

logger = logging.getLogger("jarvis-voice")

MODELS_DIR = Path(os.getenv("MODELS_DIR", "/models"))
# Whisper leans towards words it has just "heard", so this steers it to names and phrases it would mishear.
WHISPER_PROMPT = (
    "Hey Jarvis, plan my day. Remind me to call Ali at 5 pm. Add milk to my shopping list. "
    "Start my morning routine. Create a follow-up task in LeadDesk."
)
WAKE_SAMPLE_RATE = 16_000
WAKE_FRAME_BYTES = 1280 * 2  # openWakeWord expects 80 ms frames of 16-bit audio


# Natural voices (Kokoro). The first letter is the accent: a = American, b = British.
NATURAL_VOICES = {
    "bm_george": "George, British man",
    "bm_fable": "Fable, British man",
    "bf_emma": "Emma, British woman",
    "am_michael": "Michael, American man",
    "am_fenrir": "Fenrir, American man",
    "af_heart": "Heart, American woman",
    "af_bella": "Bella, American woman",
}
BASIC_VOICE = "basic"
# Silence after each spoken part, so that sentences do not run into each other.
# Said often, so they are kept ready.
COMMON_PHRASES = (
    "Yes?", "Let me see.", "Hmm, let me think.", "One moment.",
    "Shall I go ahead?", "I'll remind you:", "Alright.", "Anytime.",
)
MAX_KEPT_LENGTH = 40
MAX_KEPT = 64
PAUSES = {",": 0.06, ";": 0.12, ":": 0.12}
SENTENCE_PAUSE = 0.22


def _installed(module: str) -> bool:
    return importlib.util.find_spec(module) is not None


class WakeWordDetector:
    """Detects "Hey Jarvis" in one stream of 16 kHz mono 16-bit PCM."""

    COOLDOWN_FRAMES = 25  # about two seconds

    def __init__(self, threshold: float) -> None:
        from openwakeword.model import Model  # type: ignore

        self._model = Model(wakeword_models=["hey_jarvis"], inference_framework="onnx")
        self._threshold = threshold
        self._buffer = b""
        self._cooldown = 0

    def feed(self, pcm: bytes) -> float | None:
        """Adds audio; returns the score when the wake phrase is heard."""
        import numpy as np

        self._buffer += pcm
        detected: float | None = None
        while len(self._buffer) >= WAKE_FRAME_BYTES:
            frame, self._buffer = self._buffer[:WAKE_FRAME_BYTES], self._buffer[WAKE_FRAME_BYTES:]
            score = max(self._model.predict(np.frombuffer(frame, dtype=np.int16)).values())
            if self._cooldown > 0:
                self._cooldown -= 1
            elif score >= self._threshold:
                detected = float(score)
                self._cooldown = self.COOLDOWN_FRAMES
        return detected


class VoicePipeline:
    """Local voice pipeline integrating openWakeWord, faster-whisper, and Kokoro or Piper TTS."""

    def __init__(self) -> None:
        self.whisper_model_size = os.getenv("WHISPER_MODEL", "base.en")
        self.piper_voice = os.getenv("PIPER_VOICE", "en_US-lessac-medium")
        self.wake_threshold = float(os.getenv("WAKE_THRESHOLD", "0.5"))
        # More threads than physical cores makes it slower.
        self.whisper_threads = int(os.getenv("WHISPER_THREADS", "0")) or min(6, os.cpu_count() or 4)
        self._whisper: Any = None
        self._piper: Any = None
        self._kokoro: Any = None
        self.default_voice = os.getenv("KOKORO_VOICE", "bm_george")
        self.kokoro_threads = int(os.getenv("KOKORO_THREADS", "0")) or min(4, os.cpu_count() or 4)
        self._whisper_lock = threading.Lock()
        self._piper_lock = threading.Lock()
        self._kokoro_lock = threading.Lock()
        self._kept: dict[tuple[str, float, str], bytes] = {}

    @property
    def piper_model_path(self) -> Path:
        return Path(os.getenv("PIPER_MODEL_PATH", str(MODELS_DIR / "piper" / f"{self.piper_voice}.onnx")))

    @property
    def kokoro_files(self) -> tuple[Path, Path]:
        folder = MODELS_DIR / "kokoro"
        return folder / "kokoro.onnx", folder / "voices.bin"

    @property
    def natural_ready(self) -> bool:
        return _installed("kokoro_onnx") and all(f.exists() for f in self.kokoro_files)

    def voices(self) -> list[dict[str, str]]:
        natural = [{"id": k, "label": v} for k, v in NATURAL_VOICES.items()] if self.natural_ready else []
        return [*natural, {"id": BASIC_VOICE, "label": "Basic, fastest but less natural"}]

    def capabilities(self) -> dict[str, Any]:
        return {
            "faster_whisper_installed": _installed("faster_whisper"),
            "openwakeword_installed": _installed("openwakeword"),
            "piper_installed": _installed("piper"),
            "tts_ready": self.natural_ready or (_installed("piper") and self.piper_model_path.exists()),
            "voices": self.voices(),
            "default_voice": self.default_voice if self.natural_ready else BASIC_VOICE,
            "whisper_model": self.whisper_model_size,
            "piper_voice": self.piper_voice,
            "wake_phrase": "Hey Jarvis",
        }

    def warm_up(self) -> None:
        """Loads the models ahead of time so the first request is not slow."""
        with self._whisper_lock:
            self._load_whisper()
        if self.natural_ready:
            for phrase in COMMON_PHRASES:  # The first run is also slower than the ones after it.
                self.synthesize(phrase)
        elif self.piper_model_path.exists():
            with self._piper_lock:
                self._load_piper()
        if _installed("openwakeword"):
            WakeWordDetector(self.wake_threshold)

    def _load_whisper(self) -> Any:
        if self._whisper is None:
            if not _installed("faster_whisper"):
                raise RuntimeError("faster-whisper is not installed in this environment.")
            from faster_whisper import WhisperModel  # type: ignore

            self._whisper = WhisperModel(
                self.whisper_model_size,
                device="cpu",
                compute_type="int8",
                cpu_threads=self.whisper_threads,
                download_root=str(MODELS_DIR / "whisper"),
            )
        return self._whisper

    def _load_piper(self) -> Any:
        if self._piper is None:
            if not _installed("piper"):
                raise RuntimeError("piper-tts is not installed in this environment.")
            if not self.piper_model_path.exists():
                raise RuntimeError(f"Piper voice model not found at {self.piper_model_path}.")
            from piper import PiperVoice  # type: ignore

            self._piper = PiperVoice.load(str(self.piper_model_path))
        return self._piper

    def _load_kokoro(self) -> Any:
        if self._kokoro is None:
            import onnxruntime as ort
            from kokoro_onnx import Kokoro  # type: ignore

            model, voices = self.kokoro_files
            options = ort.SessionOptions()
            options.intra_op_num_threads = self.kokoro_threads
            options.inter_op_num_threads = 1
            session = ort.InferenceSession(str(model), options, providers=["CPUExecutionProvider"])
            self._kokoro = Kokoro.from_session(session, str(voices))
        return self._kokoro

    def transcribe(self, audio_bytes: bytes, language: str | None = "en", vocabulary: str = "") -> dict[str, Any]:
        names = " ".join(vocabulary.split())
        prompt = f"{WHISPER_PROMPT} Names: {names}." if names else WHISPER_PROMPT
        with self._whisper_lock:
            model = self._load_whisper()
            # PyAV decodes WAV, WebM/Opus (Chrome, Edge) and MP4 (Safari) from memory.
            segments, info = model.transcribe(
                io.BytesIO(audio_bytes),
                language=language or None,
                vad_filter=True,
                initial_prompt=prompt,
                without_timestamps=True,
                condition_on_previous_text=False,
            )
            text = " ".join(seg.text.strip() for seg in segments).strip()
        return {
            "text": text,
            "language": getattr(info, "language", language),
            "duration_seconds": getattr(info, "duration", None),
        }

    def synthesize(self, text: str, speed: float = 1.0, voice: str | None = None) -> bytes:
        chosen = voice if voice == BASIC_VOICE or voice in NATURAL_VOICES else self.default_voice
        if chosen != BASIC_VOICE and self.natural_ready:
            try:
                key = (text, speed, chosen)
                audio = self._kept.get(key) or self._speak_naturally(text, speed, chosen)
                if len(text) <= MAX_KEPT_LENGTH and len(self._kept) < MAX_KEPT:
                    self._kept[key] = audio
                return audio
            except Exception:  # A plainer voice is better than silence.
                logger.exception("The natural voice failed; using the basic one")
        return self._speak_basic(text, speed)

    def _speak_naturally(self, text: str, speed: float, voice: str) -> bytes:
        import numpy as np

        with self._kokoro_lock:
            samples, rate = self._load_kokoro().create(
                text, voice=voice, speed=speed, lang="en-gb" if voice.startswith("b") else "en-us"
            )
        pause = np.zeros(int(rate * PAUSES.get(text.rstrip()[-1:], SENTENCE_PAUSE)), dtype=np.int16)
        pcm = (np.clip(samples, -1, 1) * 32767).astype(np.int16)
        buf = io.BytesIO()
        with wave.open(buf, "wb") as wav_file:
            wav_file.setnchannels(1)
            wav_file.setsampwidth(2)
            wav_file.setframerate(rate)
            wav_file.writeframes(np.concatenate([pcm, pause]).tobytes())
        return buf.getvalue()

    def _speak_basic(self, text: str, speed: float) -> bytes:
        with self._piper_lock:
            voice = self._load_piper()
            from piper import SynthesisConfig  # type: ignore

            buf = io.BytesIO()
            with wave.open(buf, "wb") as wav_file:
                voice.synthesize_wav(text, wav_file, syn_config=SynthesisConfig(length_scale=1.0 / speed))
        return buf.getvalue()

    def create_wake_detector(self) -> WakeWordDetector:
        if not _installed("openwakeword"):
            raise RuntimeError("openWakeWord is not installed in this environment.")
        return WakeWordDetector(self.wake_threshold)
