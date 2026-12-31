# JARVIS — Personal AI Operating System

A local-first, modular, multi-agent personal AI assistant built with **Stanford OpenJarvis**, **Ollama**, **Node.js/TypeScript**, **Angular 20**, **PostgreSQL + pgvector**, and **LeadDesk** integration — with zero mandatory paid AI API keys.

---

## Core Architectural Contract

| Responsibility | Owner |
|---|---|
| Central intelligence, reasoning, orchestration | **Jarvis** |
| Personal contextual memory (`pgvector` + hybrid search) | **Jarvis** |
| Multi-agent workflows & tool routing | **Jarvis** |
| Local LLM inference | **Stanford OpenJarvis + Ollama** |
| Voice input/output (`openWakeWord`, `faster-whisper`, `Piper`) | **Jarvis Voice** |
| Tasks, follow-ups, workspaces, calendar, productivity records | **LeadDesk** (Authoritative System of Record) |

Jarvis never duplicates LeadDesk's operational database. All task, follow-up, and productivity reads/writes go through the secured LeadDesk connector (`jarvis-backend/src/integrations/leaddesk/`).

---

## Repository Structure

```text
nxt-jarvis/
├── ARCHITECTURE.md                  # System architecture & LeadDesk integration design
├── IMPLEMENTATION_STATUS.md         # Phase-by-phase implementation tracker (Phases 0–13)
├── docker-compose.yml               # Full local stack (Postgres+pgvector, Redis, AI, Voice, Backend, Frontend)
├── .env.example                     # Environment variable template
├── docs/
│   ├── decisions/                   # Architecture Decision Records (ADR-001 to ADR-004)
│   └── deployment/                  # Windows & Docker deployment guides
├── jarvis-frontend/                 # Angular 20 + Tailwind CSS dark-first UI (port 4300)
├── jarvis-backend/                  # Node.js + Express + TypeScript + Prisma API (port 4100)
├── jarvis-ai/                       # Python FastAPI service wrapping OpenJarvis + Ollama (port 8100)
└── jarvis-voice/                    # Python FastAPI voice service (port 8200)
```

---

## Quick Start (Local-First with Docker & Ollama)

### 1. Install Ollama & Pull Recommended Local Models
For a 16 GB RAM CPU-first host:

```powershell
ollama pull qwen2.5:1.5b
ollama pull qwen2.5:7b-instruct-q4_K_M
ollama pull nomic-embed-text
```

### 2. Configure Environment

```powershell
Copy-Item .env.example .env
```

Update `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `ENCRYPTION_KEY` in `.env`.

### 3. Start All Services

```powershell
docker compose up -d --build
```

| Service | URL |
|---|---|
| Jarvis Web UI | http://localhost:4300 |
| Jarvis Backend API | http://localhost:4100/api/v1/system/health |
| Jarvis AI (OpenJarvis + Ollama) | http://localhost:8100/health |
| Jarvis Voice | http://localhost:8200/health |

### 4. Connect LeadDesk
1. Sign in to your LeadDesk instance and generate an Extension Token (`ldext_...`).
2. Open **http://localhost:4300/leaddesk**, enter your LeadDesk API URL (e.g. `http://host.docker.internal:4000/api/v1` when running Jarvis in Docker) and token, and click **Save & Verify**.

---

## Running Tests

```powershell
# Backend unit & security tests
cd jarvis-backend
npm install
npm test

# AI service tests
cd ../jarvis-ai
pytest

# Voice service tests
cd ../jarvis-voice
pytest
```

---

## Documentation
- [System Architecture](ARCHITECTURE.md)
- [Implementation Status](IMPLEMENTATION_STATUS.md)
- [Complete Setup and User Guide](docs/JARVIS_GUIDE.md)
- [Windows Setup Guide](docs/deployment/windows.md)
- [Docker & Backup Guide](docs/deployment/docker.md)
- [Architecture Decision Records](docs/decisions/)
