from __future__ import annotations

import importlib.util
import json
import os
import platform
import time
from typing import Any, AsyncIterator
import httpx

from app.config import settings


def is_openjarvis_installed() -> bool:
    return importlib.util.find_spec("openjarvis") is not None


def get_system_ram_gb() -> float:
    try:
        with open("/proc/meminfo", "r", encoding="utf-8") as f:
            for line in f:
                if line.startswith("MemTotal:"):
                    kb = int(line.split()[1])
                    return round(kb / (1024 * 1024), 2)
    except OSError:
        pass
    try:
        import ctypes

        class MEMORYSTATUSEX(ctypes.Structure):
            _fields_ = [
                ("dwLength", ctypes.c_ulong),
                ("dwMemoryLoad", ctypes.c_ulong),
                ("ullTotalPhys", ctypes.c_ulonglong),
                ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong),
                ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong),
                ("ullAvailVirtual", ctypes.c_ulonglong),
                ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
            ]

        stat = MEMORYSTATUSEX()
        stat.dwLength = ctypes.sizeof(stat)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat))  # type: ignore[attr-defined]
        return round(stat.ullTotalPhys / (1024**3), 2)
    except Exception:
        return 16.0


def evaluate_hardware_and_recommend(installed_models: list[str]) -> dict[str, Any]:
    ram_gb = get_system_ram_gb()
    cpu_count = os.cpu_count() or 4
    installed_set = set(installed_models)

    catalog = [
        {
            "name": "qwen2.5:1.5b",
            "profile": "lightweight",
            "params": "1.5B",
            "quantization": "Q4_K_M",
            "min_ram_gb": 4,
            "context_window": 32768,
            "tool_calling": True,
            "suitable": ram_gb >= 4,
            "reason": "Fastest local chat, classification, and task extraction on CPU/16GB hosts.",
        },
        {
            "name": "qwen2.5:3b",
            "profile": "lightweight",
            "params": "3B",
            "quantization": "Q4_K_M",
            "min_ram_gb": 8,
            "context_window": 32768,
            "tool_calling": True,
            "suitable": ram_gb >= 8,
            "reason": "Balanced lightweight model with stronger instruction following.",
        },
        {
            "name": "qwen2.5:7b-instruct-q4_K_M",
            "profile": "reasoning",
            "params": "7B",
            "quantization": "Q4_K_M",
            "min_ram_gb": 12,
            "context_window": 32768,
            "tool_calling": True,
            "suitable": ram_gb >= 12,
            "reason": "Recommended on-demand reasoning & daily planning model for 16GB RAM.",
        },
        {
            "name": "qwen2.5-coder:7b-q4_K_M",
            "profile": "coding",
            "params": "7B",
            "quantization": "Q4_K_M",
            "min_ram_gb": 12,
            "context_window": 32768,
            "tool_calling": True,
            "suitable": ram_gb >= 12,
            "reason": "Specialized local coding & technical synthesis model.",
        },
        {
            "name": "nomic-embed-text",
            "profile": "embeddings",
            "params": "137M",
            "quantization": "F16",
            "min_ram_gb": 2,
            "context_window": 8192,
            "tool_calling": False,
            "suitable": True,
            "reason": "Local semantic embeddings (768-dim) for pgvector memory.",
        },
    ]

    for item in catalog:
        item["installed"] = any(
            m == item["name"] or m.startswith(item["name"].split(":")[0] + ":" + item["name"].split(":")[1])
            if ":" in item["name"]
            else m.startswith(item["name"])
            for m in installed_set
        )

    return {
        "hardware": {
            "platform": platform.system(),
            "cpu_count": cpu_count,
            "total_ram_gb": ram_gb,
            "gpu_acceleration": "none_detected_cpu_fallback",
        },
        "recommendations": catalog,
    }


class OpenJarvisAdapter:
    """Adapter boundary between Jarvis backend and Stanford OpenJarvis + Ollama."""

    def __init__(self, ollama_base_url: str | None = None) -> None:
        self.ollama_base_url = (ollama_base_url or settings.ollama_base_url).rstrip("/")
        self.openjarvis_available = is_openjarvis_installed()

    async def check_ollama_health(self) -> dict[str, Any]:
        start = time.monotonic()
        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                resp = await client.get(f"{self.ollama_base_url}/api/tags")
                resp.raise_for_status()
                data = resp.json()
                models = [m.get("name") for m in data.get("models", []) if m.get("name")]
                return {
                    "status": "up",
                    "base_url": self.ollama_base_url,
                    "latency_ms": int((time.monotonic() - start) * 1000),
                    "installed_models": models,
                    "model_count": len(models),
                }
        except Exception as exc:
            return {
                "status": "down",
                "base_url": self.ollama_base_url,
                "latency_ms": int((time.monotonic() - start) * 1000),
                "error": str(exc),
                "installed_models": [],
                "model_count": 0,
            }

    async def list_models(self) -> list[dict[str, Any]]:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(f"{self.ollama_base_url}/api/tags")
            resp.raise_for_status()
            return resp.json().get("models", [])

    async def show_model(self, name: str) -> dict[str, Any]:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(f"{self.ollama_base_url}/api/show", json={"name": name})
            resp.raise_for_status()
            return resp.json()

    async def pull_model_stream(self, name: str) -> AsyncIterator[bytes]:
        async with httpx.AsyncClient(timeout=None) as client:
            async with client.stream(
                "POST", f"{self.ollama_base_url}/api/pull", json={"name": name, "stream": True}
            ) as resp:
                resp.raise_for_status()
                async for line in resp.aiter_lines():
                    if line:
                        yield (line + "\n").encode("utf-8")

    async def delete_model(self, name: str) -> None:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.request("DELETE", f"{self.ollama_base_url}/api/delete", json={"name": name})
            resp.raise_for_status()

    async def generate_stream(
        self,
        messages: list[dict[str, Any]],
        model: str | None = None,
        temperature: float = 0.7,
        num_ctx: int | None = None,
        tools: list[dict[str, Any]] | None = None,
        keep_alive: str = "5m",
        think: bool = False,
    ) -> AsyncIterator[bytes]:
        target_model = model or settings.ollama_default_model
        options: dict[str, Any] = {"temperature": temperature}
        if num_ctx:
            options["num_ctx"] = num_ctx

        payload: dict[str, Any] = {
            "model": target_model,
            "messages": messages,
            "stream": True,
            "keep_alive": keep_alive,
            "options": options,
            "think": think,
        }
        if tools:
            payload["tools"] = tools

        started = time.monotonic()
        try:
            async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
                async with client.stream("POST", f"{self.ollama_base_url}/api/chat", json=payload) as resp:
                    if resp.status_code >= 400:
                        yield self._error_line(await self._error_message(resp, target_model))
                        return
                    async for line in resp.aiter_lines():
                        if not line:
                            continue
                        chunk = json.loads(line)
                        if chunk.get("done"):
                            chunk["jarvis_latency_ms"] = int((time.monotonic() - started) * 1000)
                        yield (json.dumps(chunk) + "\n").encode("utf-8")
        except httpx.TimeoutException:
            yield self._error_line("The local model took too long to respond.")
        except httpx.HTTPError:
            yield self._error_line("Ollama is not reachable. Start Ollama and try again.")

    @staticmethod
    def _error_line(message: str) -> bytes:
        # The response has already started, so errors travel as a line of the stream.
        return (json.dumps({"error": message, "done": True}) + "\n").encode("utf-8")

    @staticmethod
    async def _error_message(resp: httpx.Response, model: str) -> str:
        if resp.status_code == 404:
            return f"Model '{model}' is not installed. Run: ollama pull {model}"
        try:
            detail = json.loads(await resp.aread()).get("error", "")
        except ValueError:
            detail = ""
        return f"Ollama returned an error: {detail or resp.status_code}"

    async def embed(self, text: str, model: str | None = None) -> list[float]:
        target_model = model or settings.ollama_embed_model
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{self.ollama_base_url}/api/embeddings",
                json={"model": target_model, "prompt": text},
            )
            resp.raise_for_status()
            return resp.json().get("embedding", [])
