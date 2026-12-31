import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, File, Form, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.voice_pipeline import VoicePipeline

logger = logging.getLogger("jarvis-voice")
pipeline = VoicePipeline()


def _warm_up() -> None:
    try:
        pipeline.warm_up()
    except Exception:  # The service still reports health and retries on first use.
        logger.exception("Voice model warm-up failed")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    threading.Thread(target=_warm_up, daemon=True).start()
    yield


app = FastAPI(
    title="Jarvis Voice Service",
    description="Local STT (faster-whisper), Wake Word (openWakeWord), and TTS (Kokoro, with Piper as a fallback)",
    version="0.3.0",
    lifespan=lifespan,
)


class SynthesizeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4000)
    speed: float = Field(1.0, ge=0.5, le=2.0)
    voice: str | None = Field(None, max_length=40)


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "jarvis-voice",
        "capabilities": pipeline.capabilities(),
    }


@app.post("/v1/voice/transcribe")
def transcribe(file: UploadFile = File(...), language: str = "en", vocabulary: str = Form("", max_length=500)):
    audio_bytes = file.file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio payload.")
    try:
        return pipeline.transcribe(audio_bytes, language=language, vocabulary=vocabulary)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Transcription failed")
        raise HTTPException(status_code=422, detail="The audio could not be decoded.") from exc


@app.post("/v1/voice/synthesize")
def synthesize(req: SynthesizeRequest):
    try:
        return Response(content=pipeline.synthesize(req.text, req.speed, req.voice), media_type="audio/wav")
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.websocket("/v1/voice/wake")
async def wake(ws: WebSocket):
    """Receives 16 kHz mono 16-bit PCM and sends {"event": "wake"} when it hears "Hey Jarvis"."""
    await ws.accept()
    try:
        detector = await run_in_threadpool(pipeline.create_wake_detector)
        await ws.send_json({"event": "ready"})
        while True:
            score = await run_in_threadpool(detector.feed, await ws.receive_bytes())
            if score is not None:
                await ws.send_json({"event": "wake", "score": round(score, 3)})
    except WebSocketDisconnect:
        pass
    except Exception:
        logger.exception("Wake word stream failed")
        await ws.close(code=1011)
