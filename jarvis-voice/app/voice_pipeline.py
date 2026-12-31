from __future__ import annotations

import importlib.util
import io
import os
import tempfile
from typing import Any


class VoicePipeline:
    """Local voice pipeline integrating openWakeWord, faster-whisper, and Piper TTS."""

    def __init__(self) -> None:
        self.whisper_model_size = os.getenv("WHISPER_MODEL", "base.en")
        self.piper_voice = os.getenv("PIPER_VOICE", "en_US-lessac-medium")
        self.wake_phrase = os.getenv("WAKE_PHRASE", "Hey Jarvis")
        self._whisper = None

    def capabilities(self) -> dict[str, Any]:
        return {
            "faster_whisper_installed": importlib.util.find_spec("faster_whisper") is not None,
            "openwakeword_installed": importlib.util.find_spec("openwakeword") is not None,
            "piper_installed": importlib.util.find_spec("piper") is not None,
            "whisper_model": self.whisper_model_size,
            "piper_voice": self.piper_voice,
            "wake_phrase": self.wake_phrase,
        }

    def transcribe(self, audio_bytes: bytes, language: str | None = "en") -> dict[str, Any]:
        if importlib.util.find_spec("faster_whisper") is None:
            raise RuntimeError("faster-whisper is not installed in this environment.")

        from faster_whisper import WhisperModel  # type: ignore

        if self._whisper is None:
            self._whisper = WhisperModel(self.whisper_model_size, device="cpu", compute_type="int8")

        with tempfile.NamedTemporaryFile(suffix=".wav", delete=True) as tmp:
            tmp.write(audio_bytes)
            tmp.flush()
            segments, info = self._whisper.transcribe(tmp.name, language=language, vad_filter=True)
            text = " ".join(seg.text.strip() for seg in segments).strip()
            return {
                "text": text,
                "language": getattr(info, "language", language),
                "duration_seconds": getattr(info, "duration", None),
            }

    def synthesize(self, text: str) -> bytes:
        if importlib.util.find_spec("piper") is None:
            raise RuntimeError("piper-tts is not installed in this environment.")

        import wave
        from piper import PiperVoice  # type: ignore

        model_path = os.getenv("PIPER_MODEL_PATH", f"/models/piper/{self.piper_voice}.onnx")
        if not os.path.exists(model_path):
            raise RuntimeError(f"Piper voice model not found at {model_path}.")

        voice = PiperVoice.load(model_path)
        buf = io.BytesIO()
        with wave.open(buf, "wb") as wav_file:
            voice.synthesize(text, wav_file)
        return buf.getvalue()
