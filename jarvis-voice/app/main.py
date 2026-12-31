from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.voice_pipeline import VoicePipeline

app = FastAPI(
    title="Jarvis Voice Service",
    description="Local STT (faster-whisper), Wake Word (openWakeWord), and TTS (Piper)",
    version="0.1.0",
)

pipeline = VoicePipeline()


class SynthesizeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4000)


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "jarvis-voice",
        "capabilities": pipeline.capabilities(),
    }


@app.post("/v1/voice/transcribe")
async def transcribe(file: UploadFile = File(...), language: str = "en"):
    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio payload.")
    try:
        return pipeline.transcribe(audio_bytes, language=language)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/v1/voice/synthesize")
async def synthesize(req: SynthesizeRequest):
    try:
        wav_bytes = pipeline.synthesize(req.text)
        return Response(content=wav_bytes, media_type="audio/wav")
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
