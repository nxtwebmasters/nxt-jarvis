# Windows 11 Deployment & Setup Guide

## 1. Prerequisites
- **Docker Desktop** (with WSL2 backend enabled)
- **Ollama for Windows** (`https://ollama.com/download/windows`)
- **LeadDesk** running locally (backend on `http://localhost:4000`, frontend on `http://localhost:4200`)

## 2. Pull Recommended Local Models (16 GB RAM Host)
```powershell
ollama pull qwen2.5:1.5b
ollama pull qwen2.5:7b-instruct-q4_K_M
ollama pull nomic-embed-text
```

## 3. Configure Environment
```powershell
cd c:\Users\UTONLINE\OneDrive\Documents\Nxtwebmasters\nxt-jarvis
Copy-Item .env.example .env
```
Update `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ENCRYPTION_KEY`, and optionally `LEADDESK_EXTENSION_TOKEN`.

## 4. Start Jarvis Services
```powershell
docker compose up -d --build
```
- **Jarvis UI:** `http://localhost:4300`
- **Jarvis API:** `http://localhost:4100/api/v1/system/health`
- **Jarvis AI (OpenJarvis + Ollama):** `http://localhost:8100/health`
- **Jarvis Voice:** `http://localhost:8200/health`

## 5. Connect LeadDesk
1. Sign in to LeadDesk (`http://localhost:4200`) and generate an Extension Token (`ldext_...`) from Profile / Settings.
2. Open Jarvis (`http://localhost:4300/leaddesk`), enter `http://host.docker.internal:4000/api/v1` (when running in Docker) or `http://localhost:4000/api/v1` (when running locally) and your `ldext_...` token, and click **Save & Verify**.
