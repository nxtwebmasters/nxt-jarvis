import io
import wave

import pytest
from fastapi.testclient import TestClient

from app.main import app, pipeline

client = TestClient(app)
needs_models = pytest.mark.skipif(not pipeline.piper_model_path.exists(), reason="speech models not present")


def to_pcm16k(wav_bytes: bytes) -> bytes:
    import numpy as np

    with wave.open(io.BytesIO(wav_bytes)) as w:
        rate = w.getframerate()
        samples = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    positions = np.arange(0, len(samples), rate / 16_000)
    return np.interp(positions, np.arange(len(samples)), samples).astype(np.int16).tobytes()


def heard_wake_word(pcm: bytes) -> bool:
    detector = pipeline.create_wake_detector()
    padded = bytes(32_000) + pcm + bytes(32_000)
    return any(detector.feed(padded[i : i + 4096]) is not None for i in range(0, len(padded), 4096))


def test_voice_health():
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["service"] == "jarvis-voice"
    assert "capabilities" in body


def test_undecodable_audio_is_a_client_error():
    res = client.post("/v1/voice/transcribe", files={"file": ("a.webm", b"not audio", "audio/webm")})
    assert res.status_code in (422, 503)


@needs_models
def test_speech_round_trip():
    spoken = client.post("/v1/voice/synthesize", json={"text": "Create a task to review the production release."})
    assert spoken.status_code == 200
    heard = client.post("/v1/voice/transcribe", files={"file": ("a.wav", spoken.content, "audio/wav")})
    assert heard.status_code == 200
    assert "review the production release" in heard.json()["text"].lower()


@needs_models
def test_wake_word():
    assert heard_wake_word(to_pcm16k(pipeline.synthesize("Hey Jarvis!")))
    assert not heard_wake_word(to_pcm16k(pipeline.synthesize("What is the weather like in the city today?")))


@needs_models
def test_voices():
    offered = [v["id"] for v in client.get("/health").json()["capabilities"]["voices"]]
    assert offered[-1] == "basic"
    # An unknown voice still speaks.
    for voice in {offered[0], "basic", "nobody"}:
        spoken = client.post("/v1/voice/synthesize", json={"text": "Your next meeting is at 3 PM.", "voice": voice})
        heard = pipeline.transcribe(spoken.content)["text"].lower()
        assert "meeting" in heard and "3" in heard, (voice, heard)


@needs_models
def test_falls_back_to_the_basic_voice(monkeypatch):
    monkeypatch.setattr(type(pipeline), "natural_ready", property(lambda self: True))
    monkeypatch.setattr(pipeline, "_load_kokoro", lambda: 1 / 0)
    assert len(pipeline.synthesize("Still here.")) > 10_000
