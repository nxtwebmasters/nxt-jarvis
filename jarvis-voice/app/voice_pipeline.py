from __future__ import annotations

import importlib.util
import io
import os
import threading
import wave
from pathlib import Path
from typing import Any

MODELS_DIR = Path(os.getenv("MODELS_DIR", "/models"))
WAKE_SAMPLE_RATE = 16_000
WAKE_FRAME_BYTES = 1280 * 2  # openWakeWord expects 80 ms frames of 16-bit audio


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
    """Local voice pipeline integrating openWakeWord, faster-whisper, and Piper TTS."""

    def __init__(self) -> None:
        self.whisper_model_size = os.getenv("WHISPER_MODEL", "base.en")
        self.piper_voice = os.getenv("PIPER_VOICE", "en_US-lessac-medium")
        self.wake_threshold = float(os.getenv("WAKE_THRESHOLD", "0.5"))
        self._whisper: Any = None
        self._piper: Any = None
        self._whisper_lock = threading.Lock()
        self._piper_lock = threading.Lock()

    @property
    def piper_model_path(self) -> Path:
        return Path(os.getenv("PIPER_MODEL_PATH", str(MODELS_DIR / "piper" / f"{self.piper_voice}.onnx")))

    def capabilities(self) -> dict[str, Any]:
        return {
            "faster_whisper_installed": _installed("faster_whisper"),
            "openwakeword_installed": _installed("openwakeword"),
            "piper_installed": _installed("piper"),
            "tts_ready": _installed("piper") and self.piper_model_path.exists(),
            "whisper_model": self.whisper_model_size,
            "piper_voice": self.piper_voice,
            "wake_phrase": "Hey Jarvis",
        }

    def warm_up(self) -> None:
        """Loads the models ahead of time so the first request is not slow."""
        with self._whisper_lock:
            self._load_whisper()
        if self.piper_model_path.exists():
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

    def transcribe(self, audio_bytes: bytes, language: str | None = "en") -> dict[str, Any]:
        with self._whisper_lock:
            model = self._load_whisper()
            # PyAV decodes WAV, WebM/Opus (Chrome, Edge) and MP4 (Safari) from memory.
            segments, info = model.transcribe(
                io.BytesIO(audio_bytes),
                language=language or None,
                vad_filter=True,
                initial_prompt="Jarvis, LeadDesk, follow-up, task, reminder.",
                condition_on_previous_text=False,
            )
            text = " ".join(seg.text.strip() for seg in segments).strip()
        return {
            "text": text,
            "language": getattr(info, "language", language),
            "duration_seconds": getattr(info, "duration", None),
        }

    def synthesize(self, text: str, speed: float = 1.0) -> bytes:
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
