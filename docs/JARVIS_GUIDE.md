# Jarvis: Complete Setup and User Guide

> **Jarvis is moving into Nxt Work Suite.** New abilities are added only there. Your data can be moved with `scripts/export-for-nxt-suite.ps1`, and this app can be backed up and stopped with `scripts/retire-jarvis.ps1 -Stop`. The steps are in `ASSISTANT_GUIDE.md` in the `leaddesk-skeleton-project` repository.

For anyone installing and using Jarvis on a Windows 11 PC. No programming knowledge is needed beyond pasting
commands into PowerShell.

**Contents**

- [What Jarvis does today](#what-jarvis-does-today)
- **Part 1, Setup:** [Prerequisites](#1-prerequisites) · [Models](#2-install-the-ai-models) · [Configuration](#3-configure-jarvis) · [Start](#4-start-jarvis) · [Account](#5-create-your-account) · [LeadDesk](#6-connect-leaddesk)
- **Part 2, Using Jarvis:** [Test checklist](#test-checklist) · [Today](#today) · [Chat](#chat) · [Voice](#voice) · [Home](#home) · [Planner](#planner) · [Reminders](#reminders-and-automations) · [LeadDesk](#leaddesk) · [Memory](#memory) · [Agents](#agents) · [AI models](#ai-models) · [Settings](#settings) · [Limits](#what-jarvis-cannot-do)
- **Part 3, Running it:** [Start and stop](#start-stop-and-update) · [Backup](#back-up-and-restore) · [Troubleshooting](#troubleshooting) · [Privacy](#privacy-and-security)

---

## What Jarvis does today

Jarvis is a private assistant that runs on your PC. You can type or talk to it. It can also use an AI service such as Claude, Gemini or OpenAI, if you connect one.

| Feature | Needs LeadDesk? |
|---|---|
| Chat, drafting and summaries with a local AI model | No |
| Voice: say "Hey Jarvis" once, then hold a conversation | No |
| Better answers from Claude, OpenAI, Gemini and others (optional, with your own key) | No |
| Daily routines, personal to-dos, shopping and other lists, personal events | No |
| Plan your day or evening, morning briefing, evening review | No (adds your work when connected) |
| Reminders and timers | No |
| Checking facts and the weather online (off until you turn it on) | No |
| Memory: facts and preferences used in later answers | No |
| Work tasks, follow-ups, work calendar and weekly report | Yes |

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

If you belong to several LeadDesk organisations, open **Advanced** and enter the Organization ID too. For a LeadDesk that is not on this PC,
enter its address there as well, ending in `/api/v1`.

**What the token allows.** Newer versions of LeadDesk limit extension tokens to reading and adding tasks. Jarvis then cannot complete or
change tasks, or use follow-ups, the LeadDesk calendar or the weekly report. The **LeadDesk** page says so when this applies.
A new token has the same limits; only a change to LeadDesk itself can lift them.

## 7. Make it yours

Open **Settings** and check:

- **Timezone, working hours and work days**, and when your own day starts and ends.
- **Names and words Jarvis should recognise**, such as `Ali, Sana, Karachi`. This helps with names it mishears.
- **Internet lookups**, if you want current facts and the weather. Read [Privacy](#privacy-and-security) first.

Then open **Home** and set up a morning routine.

Setup is complete.

---

# Part 2: Using Jarvis

Use Chrome or Edge. You can type or say what you want in ordinary English; the pages are there when you prefer to click.

## Test checklist

Try these in **Chat**. The first table works straight away.

| Say this | What should happen |
|---|---|
| `Create a morning routine at 7am with make bed, exercise and breakfast` | The routine is on the **Home** page and announces itself at 7 |
| `I did exercise` | That step is ticked off for today |
| `Add milk, eggs and bread to my shopping list` | Three items on the list |
| `I bought milk` | Milk is ticked off |
| `Add fix the kitchen tap to my personal to-do list` | A personal to-do |
| `Plan my evening` | A plan for your to-dos; nothing is saved until you click **Confirm** |
| `Good morning` | Your briefing |
| `Set a 2 minute timer` | A notification in two minutes |
| `Who is the current president of Pakistan?` | With **Internet lookups** on, an answer with its sources. Off, a warning that it may be out of date |

After connecting LeadDesk:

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
| Say "Hey Jarvis, remind me to call Ali tomorrow at 3", wait for the answer, then say "What's on my shopping list?" | Jarvis answers both aloud, the second without "Hey Jarvis" |

To test offline, disconnect from the internet and repeat them.

## Today

The start page: your briefing, today's routines and personal to-dos to tick off, work tasks, calendar, next reminders, anything waiting for your approval, and whether
each part of Jarvis is working.

## Chat

- **Commands** such as those above are answered in under a second, using your real data.
- **Everything else** goes to the AI model. It usually starts within a few seconds; long answers, and the first one after a break, take longer.
- **Confirm / Cancel:** Jarvis asks before changing your calendar, and before any change it had to guess from loose
  wording. You can also type "yes" or "no". Requests expire after 24 hours.
- **Speak** dictates a message. **Read replies aloud** speaks the answers.
- Press **Enter** to send and **Shift+Enter** for a new line.

If a detail is missing, Jarvis asks. "Remind me to call Ali" is followed by "When should I remind you?".

**Facts.** The model's own knowledge is old, and it can be wrong. With **Internet lookups** on, Jarvis checks questions such as
"who is…" against Wikipedia and shows its sources. If you correct it ("No, the president is…"), it checks that too, or offers to
remember what you said.

**Work or home?** With LeadDesk connected, "create a task…" goes to LeadDesk, and "create a personal task…" stays in Jarvis.
Without LeadDesk, everything stays in Jarvis.

The default model is small. Check important figures, and paste in the text you want it to work with. In long
conversations it only sees the latest 24 messages, so start a **New chat** when you change topic.

More commands for home:

- `Good night` · `Plan my personal day` · `Plan my weekend`
- `What are my routines?` · `Start my evening routine` · `Add stretching to my morning routine` · `Move my morning routine to 6:30am`
- `We're out of milk` · `What's on my shopping list?` · `Add passport to my packing list` · `Clear my packing list`
- `I have a dentist appointment tomorrow at 4pm` · `Cancel the reminder to call Ali`
- `What's the weather tomorrow?` (needs Internet lookups)

For work and reminders:

- `Move the invoice task to Monday` · `Set the priority of the invoice task to urgent`
- `Which tasks are overdue?` · `What should I work on next?`
- `Create a follow-up with Bilal about the contract next Tuesday` · `Show my follow-ups`
- `Remind me every weekday at 9am to check email` · `What are my reminders?`
- `What's on my calendar tomorrow?` · `Morning briefing` · `Evening review` · `Weekly report`
- `What did we discuss about pricing?` (searches your earlier chats)

## Voice

The first time, click **Allow** in the blue bar at the top and accept the browser's question. After that Jarvis starts listening by
itself whenever its tab is open, on every page.

- **Talk:** click, speak, and pause. Jarvis answers aloud. Click again to stop it.
- Commands are usually answered in 3 to 5 seconds. Questions to the local model can take 10 seconds or more, longer on battery; Jarvis says
  something like "Let me see" meanwhile.
- If it mishears a name, add it under **Names and words** in Settings.
- **Hey Jarvis:** say it once with your request, in one breath if you like. Or say only "Hey Jarvis" and wait for "Yes?".
- **Then just talk.** After each answer Jarvis listens for about 9 more seconds. The top bar shows "Go on, I'm listening". If you say nothing,
  it goes back to waiting for "Hey Jarvis".
- **Interrupt** it at any time with "Hey Jarvis". **Finish** with "that's all", "thank you" or "good night".
- During those 9 seconds it hears everyone in the room. Say "that's all" before talking to someone else.
- **Choose a voice** in Settings; **Try it** plays a sample. The natural voices need more computing power. If replies start too slowly,
  choose **Basic**, or connect an AI service so that your PC only has to speak.
- If the top bar says "Click anywhere to let me listen", the browser is blocking sound. Click once. To stop it asking, click the icon left of
  the address, open **Site settings**, and set **Sound** to **Allow**.
- Only one tab listens at a time.

Answer "yes" or "no" aloud when Jarvis asks for confirmation. Speech is recognised in English. Audio is processed on your PC and not kept.

## Home

Your life outside work. All of it stays on this PC and never goes to LeadDesk.

- **Routines:** a time, the days, and steps to tick off. Jarvis announces each one when it is due. Ticks start fresh every day.
- **To-dos:** with an optional due date. The Planner finds time for them.
- **Lists:** shopping, packing, or any name you like.
- **Personal events:** they appear in your day, and plans are made around them.

## Planner

1. Pick a day, choose work, personal or both, and click **Suggest a plan**. One-hour work blocks go into your working hours on work days.
   Half-hour blocks for personal to-dos go into the rest of the day, after work first. Meetings, events and routines are kept free.
2. Change start times or remove blocks. Moving a block does not check for clashes, so look before you approve.
3. Click **Approve plan**. Work blocks become `[Focus]` events in LeadDesk. Personal ones are saved in Jarvis.
   If LeadDesk does not let Jarvis use its calendar, work blocks are saved in Jarvis too, and Jarvis cannot see your work meetings.

Urgent, high-priority and overdue tasks come first. Tasks already planned that day are skipped. The page also has the
end-of-day review and the LeadDesk weekly report.

## Reminders and automations

**Reminders** can run once or repeat. They appear in the browser, so click **Allow notifications** and keep a Jarvis tab open.
If the PC was off, a missed reminder appears the next time you start Jarvis.

**Automations** send the morning briefing, deadline check, evening review and weekly report to **Notifications** at the times you choose.
**Run now** tries one immediately. The briefing and evening review include your home life and work without LeadDesk; the deadline check and
weekly report need it. Routines are set up on the **Home** page.

## LeadDesk

View, add and complete tasks, and see follow-ups. With a [limited token](#6-connect-leaddesk) you can only view and add tasks. Jarvis keeps no copy. Use LeadDesk itself at http://localhost:4200 for everything else.

## Memory

Add, edit, forget and search facts. Search works by meaning: "what beverage do I like" finds "My favourite drink is green tea".
Relevant facts are used in chat answers. Entries that look like passwords or keys are refused, but the check is basic, so don't store secrets.

## Agents

Specialists for one-off jobs such as drafting an email from notes or summarising a pasted document. Each card lists
what the agent can use. Leave **Choose for me** selected if unsure.

## AI models

**On this computer** lists the free, private models, and installs or deletes them. Choose the chat model in **Settings**. On a PC without a graphics
card, larger models such as `qwen3.5:4b` give better answers but can take 20 to 60 seconds. Do not delete `nomic-embed-text`; Memory needs it.

**AI services on the internet** give better and faster answers, using your own account with a company:

1. Click **Connect** next to the service, then **Get a key**, and create a key on its website.
2. Paste the key and click **Connect**. Jarvis checks it with the service.
3. Click **Use for chat**. Under **Change** you can pick another model, test it, or disconnect.

| Service | Good to know |
|---|---|
| Claude, OpenAI | Paid by use. A chat subscription such as ChatGPT Plus or Claude Pro does not include a key |
| Gemini, Groq | Check their site for current free limits |
| OpenRouter | One key for many companies' models. Names ending in `:free` cost nothing |
| Other service | Any OpenAI-compatible address: Mistral, DeepSeek, LM Studio and others |

**Use a connected service when the local model cannot answer** is on by default and only matters once you have connected one. If your
chosen service fails, the local model answers instead. Either way, the reply says so.

With a service answering, Jarvis asks for a "yes" more often, because it confirms every change that a model, rather than a clear command, decided on.

## Settings

Your name, timezone, working hours and days, when your own day starts and ends, chat model, Jarvis's voice, internet lookups and town, names to
recognise, spoken reminders and quiet hours. During quiet hours briefings and alerts
arrive silently; reminders still show.

## What Jarvis cannot do

- Read or send email or messages, or connect directly to Google or Outlook calendars. It uses the LeadDesk calendar.
- Follow live news, prices or sports scores. Internet lookups cover Wikipedia and the weather only.
- Control lights, plugs, TVs or other smart devices.
- Make calls, buy things, or control other programs.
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

Keep a private copy of `.env` too. Without the same `ENCRYPTION_KEY`, a restored LeadDesk token and AI service keys
cannot be read and must be saved again. LeadDesk tasks are stored in LeadDesk and need their own backup.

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
| An AI service "did not accept the key" | Copy the key again, without spaces, or create a new one. Check that the account has credit |
| Facts are out of date | Turn on **Internet lookups** in Settings |
| Replies are very slow | Close heavy apps, stop unused Docker containers, and choose `qwen2.5:1.5b` in Settings |
| Jarvis misunderstood a command | Say it more directly, like the examples in [Chat](#chat) |
| LeadDesk is **Not responding** | Start LeadDesk, check `LEADDESK_API_URL` in `.env`, run `docker compose up -d` |
| LeadDesk says **Access token needed** | Generate a new token and connect again |
| "LeadDesk does not let Jarvis's access token…" | LeadDesk limits [what the token allows](#6-connect-leaddesk). Do that step in LeadDesk |
| LeadDesk connects but lists are empty | Connect again with the Organization ID under **Advanced** |
| The microphone does not work | Use http://localhost:4300 in Chrome or Edge, and allow the microphone from the icon in the address bar |
| Jarvis does not listen by itself | Open **Voice** and turn on "Hey Jarvis". Check that no other Jarvis tab is open |
| Speech starts late or has gaps | Plug in the charger, pause OneDrive syncing, or choose the **Basic** voice in Settings |
| "Hey Jarvis" is missed or triggers by itself | Set `WAKE_THRESHOLD` in `.env` lower (0.3) or higher (0.7), then run `docker compose up -d` |
| No sound for reminders | Turn on **Read reminders aloud** in Settings, and click anywhere on the page once after opening it |
| Memory search misses obvious matches | Run `ollama pull nomic-embed-text`, then edit and save memories added before that |
| Times are wrong | Set your timezone in Settings |
| "Port is already allocated" | Another program uses 4300, 4100, 8100, 8200, 5433 or 6380. Stop it and start again |
| Backend keeps restarting | Run the backend logs command. If it mentions authentication, restore the original `POSTGRES_PASSWORD` |

## Privacy and security

- With a local model, chat, memories, home data and AI processing stay on your PC. The internet is needed only for installation, updates,
  model downloads, and the two options below.
- **AI services** receive nothing until you connect one. When one answers, it gets your message, up to 24 recent messages of that conversation
  (which can include tasks or lists shown in it) and up to 3 saved memories that fit the question. Its own privacy rules then apply. Your voice
  recordings, passwords and LeadDesk token are never sent. Clear commands, such as adding to a list, still run on your PC, but become part of the conversation.
- Keys are stored encrypted and are never shown again.
- **Internet lookups** are off by default. When on, the text of a factual question, or of a correction to one, goes to Wikipedia,
  and a town name goes to Open-Meteo. Questions that mention you, such as "my" or "our", are never looked up. Names in a factual
  question are sent, so turn lookups off if that matters to you.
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
