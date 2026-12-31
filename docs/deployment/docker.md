# Docker Compose & Backup Guide

## Services & Ports
| Service | Port | Purpose |
|---|---|---|
| `jarvis-frontend` | `4300` | Angular 20 UI + Nginx API/WS proxy |
| `jarvis-backend` | `4100` | Node.js / Express / Prisma API & Scheduler |
| `jarvis-ai` | `8100` | Python FastAPI + Stanford OpenJarvis + Ollama adapter |
| `jarvis-voice` | `8200` | Python FastAPI + faster-whisper + openWakeWord + Piper |
| `postgres` | `5433` | PostgreSQL 16 + `pgvector` |
| `redis` | `6380` | Cache / optional job coordination |

## Database Backup & Restore
```powershell
# Backup
docker exec jarvis-postgres pg_dump -U jarvis jarvis_db > jarvis_backup.sql

# Restore
Get-Content jarvis_backup.sql | docker exec -i jarvis-postgres psql -U jarvis jarvis_db
```
