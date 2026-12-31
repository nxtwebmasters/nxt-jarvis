from typing import Any
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.config import settings
from app.openjarvis_adapter import OpenJarvisAdapter, evaluate_hardware_and_recommend

app = FastAPI(
    title="Jarvis AI Service",
    description="OpenJarvis + Ollama local inference service for Jarvis",
    version="0.2.0",
)

adapter = OpenJarvisAdapter()


class ChatMessage(BaseModel):
    role: str
    content: str


class GenerateRequest(BaseModel):
    messages: list[ChatMessage] = Field(..., min_length=1)
    model: str | None = None
    temperature: float = 0.7
    num_ctx: int | None = None
    tools: list[dict[str, Any]] | None = None
    keep_alive: str = "5m"
    think: bool = False


class PullModelRequest(BaseModel):
    name: str = Field(..., min_length=1)


class EmbedRequest(BaseModel):
    text: str = Field(..., min_length=1)
    model: str | None = None


@app.get("/health")
async def health():
    ollama_health = await adapter.check_ollama_health()
    return {
        "status": "ok",
        "service": "jarvis-ai",
        "openjarvis_sdk_installed": adapter.openjarvis_available,
        "default_model": settings.ollama_default_model,
        "ollama": ollama_health,
    }


@app.get("/v1/models")
async def list_models():
    try:
        models = await adapter.list_models()
        return {"models": models}
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Ollama unavailable: {exc}") from exc


@app.get("/v1/models/{model_name:path}")
async def get_model(model_name: str):
    try:
        details = await adapter.show_model(model_name)
        return {"model": model_name, "details": details}
    except Exception as exc:
        raise HTTPException(status_code=404, detail=f"Model not found or Ollama unavailable: {exc}") from exc


@app.post("/v1/models/pull")
async def pull_model(req: PullModelRequest):
    return StreamingResponse(
        adapter.pull_model_stream(req.name),
        media_type="application/x-ndjson",
    )


@app.delete("/v1/models/{model_name:path}")
async def delete_model(model_name: str):
    try:
        await adapter.delete_model(model_name)
        return {"deleted": model_name}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Failed to delete model: {exc}") from exc


@app.get("/v1/hardware/recommendations")
async def hardware_recommendations():
    health_info = await adapter.check_ollama_health()
    installed = health_info.get("installed_models", [])
    return evaluate_hardware_and_recommend(installed)


@app.post("/v1/generate")
async def generate(req: GenerateRequest):
    messages = [{"role": m.role, "content": m.content} for m in req.messages]
    return StreamingResponse(
        adapter.generate_stream(
            messages=messages,
            model=req.model,
            temperature=req.temperature,
            num_ctx=req.num_ctx,
            tools=req.tools,
            keep_alive=req.keep_alive,
            think=req.think,
        ),
        media_type="application/x-ndjson",
    )


@app.post("/v1/embeddings")
async def create_embedding(req: EmbedRequest):
    try:
        embedding = await adapter.embed(text=req.text, model=req.model)
        return {"embedding": embedding, "dimensions": len(embedding)}
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Embedding failed: {exc}") from exc
