# Jarvis: Complete Setup and User Guide

For anyone installing and using Jarvis on a Windows 11 PC. No programming knowledge is needed beyond pasting
commands into PowerShell.

**Contents**

- [What Jarvis does today](#what-jarvis-does-today)
- **Part 1, Setup:** [Prerequisites](#1-prerequisites) · [Models](#2-install-the-ai-models) · [Configuration](#3-configure-jarvis) · [Start](#4-start-jarvis) · [Account](#5-create-your-account) · [LeadDesk](#6-connect-leaddesk)
- **Part 2, Using Jarvis:** [Test checklist](#test-checklist) · [Today](#today) · [Chat](#chat) · [Voice](#voice) · [Planner](#planner) · [Reminders](#reminders-and-automations) · [LeadDesk](#leaddesk) · [Memory](#memory) · [Agents](#agents) · [AI models](#ai-models) · [Settings](#settings) · [Limits](#what-jarvis-cannot-do)
- **Part 3, Running it:** [Start and stop](#start-stop-and-update) · [Backup](#back-up-and-restore) · [Troubleshooting](#troubleshooting) · [Privacy](#privacy-and-security)

---

## What Jarvis does today

Jarvis is a private assistant that runs on your PC. You can type or talk to it.

| Feature | Needs LeadDesk? |
|---|---|
| Chat, drafting and summaries with a local AI model | No |
| Voice: push to talk, spoken replies, "Hey Jarvis" | No |
| Reminders | No |
| Memory: facts and preferences used in later answers | No |
| Create, list, change and complete tasks and follow-ups | Yes |
| Plan your day, book calendar events, briefings and reviews | Yes |

It does not read or send email. See [What Jarvis cannot do](#what-jarvis-cannot-do).

---

# Part 1: Setup

Allow about an hour, mostly downloads. You do this once.

## 1. Prerequisites

| You need | Notes |
|---|---|
| Windows 11, 16 GB RAM | No graphics card required |
| 20 GB+ free disk space | For Docker images and AI models |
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

The first run takes several minutes. When it finishes, open **http://localhost:4300**. The sign-in page should appear.

## 5. Create your account

Click **New here? Create an account**, then enter your name, email and a password of at least 8 characters. You stay
signed in for 30 days on that browser.

The account exists only on your PC. There is no password reset, so store the password safely.

On the **Today** page, everything under **System** should say **Working** (LeadDesk only if you started it).

## 6. Connect LeadDesk

Skip this if you don't use LeadDesk.

1. Sign in to LeadDesk and open http://localhost:4200/settings/extensions.
2. Click **Generate Extension Token** and copy the token (`ldext_...`).
   A new token replaces the old one, so update anything else that uses it, such as the browser extension.
3. In Jarvis, open **LeadDesk**, paste the token and click **Connect**. The badge should read **Connected**.

If you belong to several LeadDesk organisations, open **Advanced** and enter the Organization ID too.

Finally, check your timezone and working hours in **Settings**.

Setup is complete.

---

# Part 2: Using Jarvis

Use Chrome or Edge. You can type or say what you want in ordinary English; the pages are there when you prefer to click.

## Test checklist

Try these in **Chat** after connecting LeadDesk. Together they cover the main features.

| Say this | What should happen |
|---|---|
| `Create a high priority task to send the invoice to Acme by Friday` | The task appears in LeadDesk with that priority and date |
| `What are my outstanding tasks?` | Your real LeadDesk tasks are listed |
| `Plan my day` (or `Plan tomorrow` if it is late) | A schedule appears; nothing is added until you click **Confirm** |
| `Schedule a meeting with Sara tomorrow at 2pm for 30 minutes` | Jarvis asks first, then adds it to your LeadDesk calendar |
| `Remember that I prefer deep work in the morning` | It is saved, and shown on the **Memory** page |
| `What do you remember about me?` | Your saved facts are listed |
| `Remind me in 2 minutes to stretch` | A reminder pops up in about two minutes |
| `Mark send the invoice as done` | The task is completed in LeadDesk |
| **Voice** page: turn on "Hey Jarvis", then say "Hey Jarvis, remind me to call Ali tomorrow at 3" | Jarvis replies aloud and saves the reminder |

To test offline, disconnect from the internet and repeat them.

## Today

The start page: your briefing, top tasks, calendar, next reminders, anything waiting for your approval, and whether
each part of Jarvis is working.

## Chat

- **Commands** such as those above are answered in under a second, using your real data.
- **Everything else** goes to the AI model, which takes from a few seconds to a minute. The first answer after a break is slowest.
- **Confirm / Cancel:** Jarvis asks before changing your calendar, and before any change it had to guess from loose
  wording. You can also type "yes" or "no". Requests expire after 24 hours.
- **Speak** dictates a message. **Read replies aloud** speaks the answers.
- Press **Enter** to send and **Shift+Enter** for a new line.

If a detail is missing, Jarvis asks. "Remind me to call Ali" is followed by "When should I remind you?".

The default model is small. Check facts and figures, and paste in the text you want it to work with. In long
conversations it only sees the latest 24 messages, so start a **New chat** when you change topic.

More commands:

- `Move the invoice task to Monday` · `Set the priority of the invoice task to urgent`
- `Which tasks are overdue?` · `What should I work on next?`
- `Create a follow-up with Bilal about the contract next Tuesday` · `Show my follow-ups`
- `Remind me every weekday at 9am to check email` · `What are my reminders?`
- `What's on my calendar tomorrow?` · `Morning briefing` · `Evening review` · `Weekly report`
- `What did we discuss about pricing?` (searches your earlier chats)

## Voice

Allow the microphone when the browser asks.

- **Talk:** click, speak, and pause. Jarvis answers aloud. Click again to stop it.
- **Hey Jarvis:** turn it on, then say "Hey Jarvis" followed by your request, in one breath if you like. It works on every page
  while the Jarvis tab stays open, and must be turned on again after you reload the page.

Answer "yes" or "no" aloud when Jarvis asks for confirmation. Speech is recognised in English. Audio is processed on your PC and not kept.

## Planner

1. Pick a day and click **Suggest a plan**. Jarvis fits one-hour blocks for your open tasks into the free time in your working hours.
2. Change start times or remove blocks. Moving a block does not check for clashes, so look before you approve.
3. Click **Approve and add to calendar**. Each block becomes a `[Focus]` event in LeadDesk.

Urgent, high-priority and overdue tasks come first. Tasks already planned that day are skipped. The page also has the
end-of-day review and the LeadDesk weekly report.

## Reminders and automations

**Reminders** can run once or repeat. They appear in the browser, so click **Allow notifications** and keep a Jarvis tab open.
If the PC was off, a missed reminder appears the next time you start Jarvis.

**Automations** send the morning briefing, deadline check, evening review and weekly report to **Notifications** at the times you choose.
**Run now** tries one immediately. Automations need LeadDesk.

## LeadDesk

View, add and complete tasks, and see follow-ups. Jarvis keeps no copy. Use LeadDesk itself at http://localhost:4200 for everything else.

## Memory

Add, edit, forget and search facts. Search works by meaning: "what beverage do I like" finds "My favourite drink is green tea".
Relevant facts are used in chat answers. Entries that look like passwords or keys are refused, but the check is basic, so don't store secrets.

## Agents

Specialists for one-off jobs such as drafting an email from notes or summarising a pasted document. Each card lists
what the agent can use. Leave **Choose for me** selected if unsure.

## AI models

Shows installed models and installs or deletes them. Choose the chat model in **Settings**. On a PC without a graphics
card, larger models such as `qwen3.5:4b` give better answers but can take 20 to 60 seconds. Do not delete `nomic-embed-text`; Memory needs it.

## Settings

Your name, timezone, working hours, chat model, spoken reminders and quiet hours. During quiet hours briefings and alerts
arrive silently; reminders still show.

## What Jarvis cannot do

- Read or send email or messages, or connect directly to Google or Outlook calendars. It uses the LeadDesk calendar.
- Look things up on the internet, make calls, buy things, or control other programs.
- Recover a forgotten password.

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

## Troubleshooting

Check **System** on the Today page first.

| Problem | Fix |
|---|---|
| http://localhost:4300 does not open | Start Docker Desktop, wait a minute, run `docker compose up -d` |
| AI is **Not responding** | Start Ollama from the Start menu and wait a minute; its first start can be slow. If it still fails, run `ollama serve` in PowerShell and leave that window open |
| Commands work but ordinary chat fails | Same as above. Also run `ollama list`; if `qwen2.5:1.5b` is missing, pull it |
| Replies are very slow | Close heavy apps, stop unused Docker containers, and choose `qwen2.5:1.5b` in Settings |
| Jarvis misunderstood a command | Say it more directly, like the examples in [Chat](#chat) |
| LeadDesk is **Not responding** | Start LeadDesk, check `LEADDESK_API_URL` in `.env`, run `docker compose up -d` |
| LeadDesk says **Access token needed** | Generate a new token and connect again |
| LeadDesk connects but lists are empty | Connect again with the Organization ID under **Advanced** |
| The microphone does not work | Use http://localhost:4300 in Chrome or Edge, and allow the microphone from the icon in the address bar |
| "Hey Jarvis" is missed or triggers by itself | Set `WAKE_THRESHOLD` in `.env` lower (0.3) or higher (0.7), then run `docker compose up -d` |
| No sound for reminders | Turn on **Read reminders aloud** in Settings, and click anywhere on the page once after opening it |
| Memory search misses obvious matches | Run `ollama pull nomic-embed-text`, then edit and save memories added before that |
| Times are wrong | Set your timezone in Settings |
| "Port is already allocated" | Another program uses 4300, 4100, 8100, 8200, 5433 or 6380. Stop it and start again |
| Backend keeps restarting | Run the backend logs command. If it mentions authentication, restore the original `POSTGRES_PASSWORD` |

## Privacy and security

- Chat, memories and AI processing stay on your PC. The internet is needed only for installation, updates and
  model downloads.
- If the project folder is inside OneDrive, `.env` and its secrets are copied to your OneDrive account. Move the
  folder outside OneDrive if you want everything fully local.
- Jarvis can only be opened from this PC. `JARVIS_BIND_ADDRESS` in `.env` can change that, but anyone who can reach Jarvis
  can create an account, so do not open it to a network you don't trust or to the internet.

## Addresses

| Service | Address |
|---|---|
| Jarvis | http://localhost:4300 |
| Jarvis system health | http://localhost:4100/api/v1/system/health |
| AI service | http://localhost:8100/health |
| Voice service | http://localhost:8200/health |
| LeadDesk | http://localhost:4200 |
