# Jarvis: Complete Setup and User Guide

For anyone installing and using Jarvis on a Windows 11 PC. No programming knowledge is needed beyond pasting
commands into PowerShell.

**Contents**

- [What Jarvis does today](#what-jarvis-does-today)
- **Part 1, Setup:** [Prerequisites](#1-prerequisites) · [Models](#2-install-the-ai-models) · [Configuration](#3-configure-jarvis) · [Start](#4-start-jarvis) · [Account](#5-create-your-account) · [LeadDesk](#6-connect-leaddesk)
- **Part 2, Using Jarvis:** [Dashboard](#dashboard) · [Chat](#chat-with-jarvis) · [Memory](#memory) · [LeadDesk](#leaddesk) · [Planner](#planner) · [AI Agents](#ai-agents) · [Voice](#voice) · [AI Models](#ai-models) · [A typical day](#a-typical-day)
- **Part 3, Running it:** [Start and stop](#start-stop-and-update) · [Backup](#back-up-and-restore) · [Automatic briefings](#automatic-daily-briefing-advanced) · [Troubleshooting](#troubleshooting) · [Privacy](#privacy-and-security)

---

## What Jarvis does today

| Feature | Status | Needs LeadDesk? |
|---|---|---|
| Chat with a local AI model | Works | No |
| Memory: save facts and search them by meaning | Works | No |
| LeadDesk tasks and follow-ups: view, add tasks | Available once connected | Yes |
| Planner: daily briefing and schedule proposal | Available once connected | Yes |
| AI Agents | Partial: text answers only, no access to your data | No |
| Voice | Not usable from the UI yet | No |
| Email | No screen or setup available yet | No |

**Chat, Memory and LeadDesk are separate.** Chat does not read your saved memories or your tasks. Use the Memory,
LeadDesk and Planner pages for real data, and don't rely on chat answers about your tasks or calendar.

---

# Part 1: Setup

Allow about an hour, mostly downloads. You do this once.

## 1. Prerequisites

| You need | Notes |
|---|---|
| Windows 11, 16 GB RAM | No graphics card required |
| 15 GB+ free disk space | For Docker images and AI models |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | Keep the WSL2 option on during installation |
| [Ollama for Windows](https://ollama.com/download/windows) | Runs the AI models |
| The `nxt-jarvis` folder | This project |
| LeadDesk (the `lead-desk` folder) | Optional; needed for tasks and Planner |

Start Docker Desktop and Ollama, open a **new** PowerShell window, and check both:

```powershell
docker info --format '{{.ServerVersion}}'
ollama --version
```

Each should print a version. If `ollama` is not recognised, run this in the same window, then try again:

```powershell
$env:Path += ";$env:LOCALAPPDATA\Programs\Ollama"
```

## 2. Install the AI models

```powershell
ollama pull qwen2.5:1.5b
ollama pull nomic-embed-text
ollama list
```

| Model | Size | Purpose |
|---|---|---|
| `qwen2.5:1.5b` | ~1 GB | **Required.** Chat |
| `nomic-embed-text` | ~275 MB | **Required.** Lets Memory search by meaning |
| `qwen2.5:7b-instruct-q4_K_M` | ~4.7 GB | Optional. Better but slower answers from planning and research agents |

Install `qwen2.5:1.5b` even if you have other models. Without it, Jarvis may pick a model that cannot chat.

## 3. Configure Jarvis

Go to the project folder (change the path if yours is elsewhere):

```powershell
cd "$HOME\OneDrive\Documents\Nxtwebmasters\nxt-jarvis"
```

**If a `.env` file already exists, keep it** and only check the values below. Otherwise create it:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Set these values:

1. **Secrets.** Run this three times and paste a different result into `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`
   and `ENCRYPTION_KEY`:

   ```powershell
   -join ((1..2) | ForEach-Object { [guid]::NewGuid().ToString('N') })
   ```

2. **LeadDesk address.** It must be exactly this, not `localhost`:

   ```ini
   LEADDESK_API_URL=http://host.docker.internal:4000/api/v1
   ```

3. **Database password (optional).** Change `POSTGRES_PASSWORD` only *before* the first start. Changing it later
   locks Jarvis out of its own database.

Never share `.env` or commit it to git.

## 4. Start Jarvis

If you use LeadDesk, start it first:

```powershell
docker compose -f ..\lead-desk\leaddesk-skeleton-project\docker-compose.yml up -d
```

Then start Jarvis from the `nxt-jarvis` folder:

```powershell
docker compose up -d --build
```

The first run takes several minutes. When it finishes, open **http://localhost:4300**. The Dashboard should show
`UP` for PostgreSQL, the AI Service and Ollama, and for LeadDesk if you started it.

## 5. Create your account

1. Click **Account / Sign In** in the sidebar, then **Need an account? Register**.
2. Enter a display name, email and a password of at least 8 characters.
3. Click **Create Account**.

The account exists only on your PC. There is no password reset, so store the password safely.

> **You are signed out after 15 minutes.** Pages then show errors or look empty. Sign in again to continue; your
> data is safe.

## 6. Connect LeadDesk

Skip this if you don't use LeadDesk.

1. Sign in to LeadDesk and open http://localhost:4200/settings/extensions.
2. Click **Generate Extension Token**. Copy the token (`ldext_...`) and the Organization ID.
   A new token replaces the old one, so update anything else that uses it, such as the browser extension.
3. In Jarvis, open **LeadDesk** and fill in:

   | Field | Value |
   |---|---|
   | API URL | `http://host.docker.internal:4000/api/v1` (**replace** the pre-filled `localhost` address) |
   | Extension Token | your `ldext_...` token |
   | Organization UUID | your Organization ID |

4. Click **Save & Verify**. The badge should read **Connected & Authenticated**.

Setup is complete.

---

# Part 2: Using Jarvis

Use a normal-width browser window. The sidebar is hidden on narrow windows and phones.

## Dashboard

Shows whether each part of Jarvis is running. Start here when something seems wrong, and click **Refresh Health**
to check again. The memory figures describe Docker's share of your PC, not the whole machine.

## Chat with Jarvis

Type a message and press **Enter**. The first reply after a break is slower while the model loads.

| To do this | Do this |
|---|---|
| Start a new conversation | **+ New** |
| Reopen an old one | Click it in the list |
| Find an old one | **Search history...** |
| Delete one | **×** (immediate, no confirmation) |
| Stop a long reply | **Stop** (the partial reply is not saved) |
| Rate a reply | **Helpful** / **Needs work** (stored only; it does not change later answers) |

**Start a new conversation when you change topic.** Jarvis sends only the most recent 24 messages to the model, so in a
long conversation it forgets the beginning. Repeat important details if you need them later.

Chat suits drafting, rewriting, brainstorming, explaining and summarising text you paste in. The default model is
small, so check facts, figures and dates. Good prompts are specific:

- `Rewrite this email to be shorter and friendlier: <paste>`
- `List the action items in these notes as bullet points: <paste>`
- `Give me five subject lines for a follow-up to a client who has not replied.`

The empty chat screen suggests "Plan my day" and "Remember I prefer...". These do **not** create a plan or save a
memory. Use the Planner and Memory pages.

## Memory

Your searchable notebook of facts and preferences.

**Save:** choose a category, type one fact, and click **Save Memory**.

| Category | Use for | Example |
|---|---|---|
| Long-Term | Lasting preferences and facts | I prefer deep work in the morning. |
| Project | Decisions and context | The Acme launch moved to March. |
| Short-Term | Temporary notes | Waiting on the revised quote from Ali. |

Categories are labels only; Short-Term items are not deleted automatically.

**Search:** type a question or a few words and click **Search**. You don't need the exact wording: "what beverage do
I like" finds "My favourite drink is green tea". Results are ranked by relevance, so the first is the best match and
lower ones may be unrelated. **Clear search** returns to the full list.

`Search mode: hybrid_pgvector` means search by meaning is working. `keyword_fallback` means only exact words are
matched; see [Troubleshooting](#troubleshooting).

**Change:** there is no edit button. Delete the entry and add it again.

Jarvis rejects entries that look like passwords, keys or tokens. The check is basic, so don't store secrets here.

## LeadDesk

Shows live tasks and follow-ups from LeadDesk.

- **Add a task:** type a title, choose a priority, click **Add to LeadDesk**. It is created in LeadDesk immediately.
- **Update the lists:** click **Refresh LeadDesk**.
- **Edit, complete or delete tasks, or set due dates:** do this in LeadDesk at http://localhost:4200.

## Planner

Needs a connected LeadDesk.

**Briefing.** Opening the page shows a count of open and overdue tasks, today's events and open follow-ups.

**Schedule.**

1. Click **Propose Today's Schedule**. Jarvis fills one-hour blocks with your open tasks, avoiding calendar events.
2. Review the blocks. Nothing has been added to your calendar yet.
3. Click **Approve & Commit to LeadDesk** to create a `[Focus]` calendar event for each block, or **Reject**.

Tasks are ordered by priority and due date, with overdue tasks boosted. Set both in LeadDesk for useful results.

> **Check the times before approving.** The planner fills your working day (09:00–18:00) in your account's timezone,
> which is taken from your browser when you register. It always starts at 09:00, so a plan made in the afternoon
> includes hours that have already passed. Approved events must be removed one by one in LeadDesk.

Click **Propose** once, and approve only one proposal a day, or you may get duplicate events.

## AI Agents

Sends an instruction to one of 10 specialised assistants (planning, research, email drafting and so on).

1. Pick an agent, or leave **Auto-route** to let Jarvis choose from words in your instruction.
2. Type the instruction and click **Execute**. The answer appears under **Recent Executions**.

**Agents cannot use any tools yet.** They cannot read or change LeadDesk, save memories, open files, browse or send
email. If an agent says it did one of these things, it did not. Treat this page as chat with a specialised starting
point, and paste in any information the agent needs.

## Voice

**Not usable yet.** The page shows the voice engine's status, but **Push to Talk** records without producing text,
and Jarvis cannot speak because no voice file is included. "Hey Jarvis" does not wake it.

## AI Models

- **Test Inference** checks that the default model answers.
- **Installed Ollama Models** lists what is on your PC. **Delete** is immediate, with no confirmation. Don't delete
  `qwen2.5:1.5b` or `nomic-embed-text`.
- **Model Routing Profiles** shows which model each kind of work prefers. If that model isn't installed, Jarvis uses
  `qwen2.5:1.5b`.
- **Recommendations** suggests models for your hardware.

Install models with `ollama pull <name>` in PowerShell. The **Install** and **Pull** buttons show no progress and can
report a failure on large downloads. Installing an extra model does not make chat use it; chat always uses the
default.

## A typical day

1. **Morning:** start Docker Desktop and Ollama, open http://localhost:4300 and sign in.
2. **Planner:** read the briefing. Propose a schedule if you want one, and check the times.
3. **During the day:** add tasks on the LeadDesk page, use Chat for writing and thinking, and save decisions in Memory.
4. **Evening:** complete tasks in LeadDesk so tomorrow's briefing is accurate.

---

# Part 3: Running and maintaining Jarvis

Run these commands from the `nxt-jarvis` folder.

## Start, stop and update

| Action | Command |
|---|---|
| Start | `docker compose up -d` |
| Stop (keeps data) | `docker compose stop` |
| See what is running | `docker compose ps` |
| Apply `.env` changes | `docker compose up -d` |
| Apply code changes | `docker compose up -d --build` |
| View backend logs | `docker compose logs --tail 50 jarvis-backend` |

Once started, Jarvis comes back by itself whenever Docker Desktop starts, unless you stopped it.

> **Never run `docker compose down -v`.** It permanently deletes your account, chats and memories.

## Back up and restore

**Back up** accounts, chats, memories and settings:

```powershell
New-Item -ItemType Directory -Force "$HOME\jarvis-backups" | Out-Null
docker exec jarvis-postgres pg_dump -U jarvis -d jarvis_db --clean --if-exists -f /tmp/jarvis.sql
docker cp jarvis-postgres:/tmp/jarvis.sql "$HOME\jarvis-backups\jarvis-$(Get-Date -Format yyyy-MM-dd).sql"
```

Keep a private copy of `.env` too. Without the same `ENCRYPTION_KEY`, a restored LeadDesk token cannot be read and
must be saved again. LeadDesk tasks are stored in LeadDesk and need their own backup.

**Restore.** This replaces everything currently in Jarvis. Change the date to match your file:

```powershell
docker compose stop jarvis-backend
docker cp "$HOME\jarvis-backups\jarvis-2027-01-01.sql" jarvis-postgres:/tmp/restore.sql
docker exec jarvis-postgres psql -U jarvis -d jarvis_db -v ON_ERROR_STOP=1 -f /tmp/restore.sql
docker compose start jarvis-backend
```

If you changed `POSTGRES_USER` or `POSTGRES_DB` in `.env`, use those names instead of `jarvis` and `jarvis_db`.

## Automatic daily briefing (advanced)

Jarvis can prepare a briefing every day, but there is no screen for it, and results are only visible through
PowerShell. Connect LeadDesk first: a job that fails is retried every minute until it succeeds.

Sign in:

```powershell
$base = 'http://localhost:4100/api/v1'
$cred = Get-Credential -Message 'Jarvis email and password'
$body = @{ email = $cred.UserName; password = $cred.GetNetworkCredential().Password } | ConvertTo-Json
$login = Invoke-RestMethod "$base/auth/login" -Method Post -ContentType 'application/json' -Body $body
$headers = @{ Authorization = "Bearer $($login.data.accessToken)" }
```

Create a briefing for 8:00 AM local time, starting tomorrow. Run this **once**; there is no delete option, so
repeating it creates duplicates:

```powershell
$job = @{
  name     = 'Morning briefing'
  jobType  = 'MORNING_BRIEFING'      # or EVENING_REVIEW
  cronExpr = 'daily'
  runAt    = (Get-Date).Date.AddDays(1).AddHours(8).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
} | ConvertTo-Json
Invoke-RestMethod "$base/scheduler" -Method Post -Headers $headers -ContentType 'application/json' -Body $job
```

Any `cronExpr` value simply means "repeat every 24 hours"; real cron schedules are not supported. If your PC was off
at the due time, the job runs when Jarvis next starts, and later runs shift to that time.

Read the results:

```powershell
(Invoke-RestMethod "$base/notifications" -Headers $headers).data.notifications | Format-List title, body, createdAt
```

## Troubleshooting

Check the Dashboard first.

| Problem | Fix |
|---|---|
| http://localhost:4300 does not open | Start Docker Desktop, wait a minute, run `docker compose up -d` |
| Pages are empty or show token errors | Your 15-minute sign-in expired. Sign in again |
| "An unexpected error" or token constraint error right after registering | Wait a few seconds and sign in again |
| Ollama is `DOWN` | Start Ollama from the Start menu, then **Refresh Health** |
| Chat fails, or says `terminated` | Run `ollama list`. If `qwen2.5:1.5b` is missing, pull it |
| Chat forgets something you said earlier | Only the latest 24 messages are used. Repeat the detail, or start a **+ New** chat |
| Replies are very slow | Close heavy apps and stop Docker containers you aren't using |
| Memory shows `keyword_fallback` | Run `ollama pull nomic-embed-text`. Delete and re-add memories saved before that |
| LeadDesk is `DOWN` or **Offline** | Start LeadDesk, check `LEADDESK_API_URL` in `.env`, run `docker compose up -d` |
| **Reachable (Token Needed)** after saving | Check the API URL field does not say `localhost`, then save the token again |
| LeadDesk connects but lists are empty | Save again with the Organization ID filled in |
| Planner shows an error | Connect LeadDesk first |
| Planner times are in the wrong timezone | The timezone is set when you register and cannot be changed on screen. Register again from a browser in the right timezone |
| "Port is already allocated" | Another program uses 4300, 4100, 8100, 8200, 5433 or 6380. Stop it and start again |
| Backend keeps restarting | Run the backend logs command. If it mentions authentication, restore the original `POSTGRES_PASSWORD` |

## Privacy and security

- Chat, memories and AI processing stay on your PC. The internet is needed only for installation, updates and
  model downloads.
- If the project folder is inside OneDrive, `.env` and its secrets are copied to your OneDrive account. Move the
  folder outside OneDrive if you want everything fully local.
- Jarvis is meant for one PC. Do not expose its ports to the internet: anyone who can reach it can register an
  account, and the model controls work without signing in.
- If other people use your network, make sure Windows Firewall blocks incoming access to these ports.

## Addresses

| Service | Address |
|---|---|
| Jarvis | http://localhost:4300 |
| Jarvis system health | http://localhost:4100/api/v1/system/health |
| AI service | http://localhost:8100/health |
| Voice service | http://localhost:8200/health |
| LeadDesk | http://localhost:4200 |
