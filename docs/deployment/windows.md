# Windows 11 Local Setup Guide

Runs all of Jarvis on one Windows machine. Ollama runs directly on Windows; everything else runs in Docker.
Node.js and Python are **not** needed on the host.

## 1. Prerequisites

| Requirement | Notes |
|---|---|
| 16 GB RAM | CPU-only works. Close other heavy apps and unused containers. |
| 20 GB+ free disk | Docker images plus models. |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | WSL2 backend enabled. |
| [Ollama for Windows](https://ollama.com/download/windows) | Must be running (tray icon). |
| LeadDesk | Optional for Chat and Memory. **Required for Planner and Tasks.** |

Open a new PowerShell window after installing, then check:

```powershell
docker info --format '{{.ServerVersion}}'
ollama --version
```

If `ollama` is not recognised although it is installed, use the full path:

```powershell
& "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" --version
```

## 2. Pull the models

```powershell
ollama pull qwen2.5:1.5b        # ~1 GB, required: default chat model
ollama pull nomic-embed-text    # ~275 MB, required: semantic memory search
```

Optional, ~4.7 GB, slower but stronger answers for planning and research agents:

```powershell
ollama pull qwen2.5:7b-instruct-q4_K_M
```

Do not skip `qwen2.5:1.5b`, even if you have other models. It is the default chat
model, and others may be much slower.

## 3. Configure `.env`

From the `nxt-jarvis` folder, on first setup only (this overwrites an existing `.env`):

```powershell
Copy-Item .env.example .env
```

Edit `.env`:

1. Replace `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` and `ENCRYPTION_KEY`. Run this once for each value:

   ```powershell
   -join ((1..2) | ForEach-Object { [guid]::NewGuid().ToString('N') })
   ```

2. Point LeadDesk at the host. Inside a container, `localhost` means the container itself:

   ```ini
   LEADDESK_API_URL=http://host.docker.internal:4000/api/v1
   ```

3. If you want a different `POSTGRES_PASSWORD`, set it **before the first start**. Changing it later does not
   update the existing database volume, and the backend will fail to connect.

Changing `ENCRYPTION_KEY` later makes a saved LeadDesk token unreadable; you would need to save it again.

## 4. Start LeadDesk (optional)

```powershell
cd ..\lead-desk\leaddesk-skeleton-project
docker compose up -d
cd ..\..\nxt-jarvis
```

LeadDesk UI: http://localhost:4200

## 5. Start Jarvis

```powershell
docker compose up -d --build
docker compose ps
```

The first build downloads several GB. Then check health:

```powershell
(Invoke-RestMethod http://localhost:4100/api/v1/system/health).data.dependencies
```

`database`, `aiService` and `ollama` must be `up`. `leadDesk` is `up` only if LeadDesk is running.

| Service | URL |
|---|---|
| Jarvis UI | http://localhost:4300 |
| Backend health | http://localhost:4100/api/v1/system/health |
| AI service health | http://localhost:8100/health |
| Voice service health | http://localhost:8200/health |
| PostgreSQL / Redis | `localhost:5433` / `localhost:6380` |

## 6. First use

1. Open http://localhost:4300/login, click **New here? Create an account**, and create one
   (password of 8+ characters). It is stored only in your local database.
2. Open **Chat** and send a message. The first reply is slower while the model loads.
3. Open **Memory**, add a fact, and search for it in different words.

Sign-in renews itself for 30 days.

## 7. Connect LeadDesk

1. In LeadDesk, open http://localhost:4200/settings/extensions and click **Generate Extension Token**.
   Copy the `ldext_...` token and the Organization ID. Generating a new token replaces the previous one,
   so anything already using it (such as the browser extension) needs the new token.
2. In Jarvis, open http://localhost:4300/leaddesk, paste the token and click **Connect**. The address from `.env` is
   used unless you enter another under **Advanced**, where you can also set the Organization ID.

## 8. Daily use

```powershell
docker compose up -d                    # start
docker compose stop                     # stop, keeps data
docker compose logs -f jarvis-backend   # follow logs
docker compose up -d --build            # apply code changes
docker compose up -d                    # apply .env changes
```

`docker compose down` also keeps data. **`docker compose down -v` deletes the database.**

## 9. Troubleshooting

| Symptom | Fix |
|---|---|
| Chat shows an AI error | Check that Ollama is running, then run `ollama list` and repeat step 2 if a model is missing. |
| `ollama` is `down` in health | Start Ollama from the Start menu; the first start can take a minute. Otherwise run `ollama serve`. |
| `leadDesk` is `down` | Start LeadDesk and check `LEADDESK_API_URL` (step 3), then run `docker compose up -d`. |
| LeadDesk reachable but not authenticated | Save the token again (step 7). |
| Memory search only matches exact words | `nomic-embed-text` missing. Pull it, then re-add memories created before that. |
| Replies are very slow | Use `qwen2.5:1.5b`; stop unused containers. |

## 10. Known limitations

See [Implementation Status](../../IMPLEMENTATION_STATUS.md#not-implemented) for the full list.

- **Voice:** English only by default, and needs Chrome or Edge at http://localhost:4300. The speech models are included in the image.
- **OpenJarvis SDK:** not installed; the AI service calls Ollama directly.
- **Internet:** needed for installation, image builds and model downloads only.
