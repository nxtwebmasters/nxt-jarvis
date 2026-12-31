# ADR-003: Stanford OpenJarvis Integration via Independent Python Service

**Status:** Accepted  
**Date:** 2026-12-31

## Context
Stanford OpenJarvis (`open-jarvis/OpenJarvis`) is a Python framework providing `InferenceEngine` abstractions (Ollama, vLLM, llama.cpp), `BaseAgent`/`ToolUsingAgent`, `ModelRegistry`, and trace-driven learning, exposed via FastAPI (`openjarvis.server.app`). The Jarvis application backend is Node.js + Express + TypeScript.

## Decision
1. Do not rewrite OpenJarvis in Node.js and do not copy its source tree into `jarvis-backend`.
2. Run `jarvis-ai` as an independent Python FastAPI service that integrates the official OpenJarvis package/API and connects to Ollama.
3. `jarvis-backend` communicates with `jarvis-ai` through a typed `AIProvider` interface (`OpenJarvisProvider`) over HTTP/SSE with explicit timeouts, cancellation, and health checks.

## Consequences
- Preserves clean runtime separation between Node.js application orchestration and Python AI/ML ecosystem.
- Allows OpenJarvis to be upgraded independently without coupling to Express internals.
