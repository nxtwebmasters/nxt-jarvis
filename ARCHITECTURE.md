# JARVIS — System Architecture

**Status:** Design document. See `IMPLEMENTATION_STATUS.md` for what is built.  
**Last Updated:** 2026-12-31  
**Workspace Root:** `c:\Users\UTONLINE\OneDrive\Documents\Nxtwebmasters\nxt-jarvis`

---

## 1. Architectural Mandate

- **JARVIS = Central Intelligence:** Reasoning, conversation management, personal contextual memory, planning, multi-agent orchestration, tool routing, automation, and proactive notifications.
- **LEADDESK = System of Record:** Authoritative owner of tasks, subtasks, workspaces, follow-ups, reminders, meetings, decisions, notes, calendar events, and productivity metrics.
- **Zero Duplication:** Jarvis never maintains a competing operational database of LeadDesk records. It may hold lightweight `operational_references` (IDs + metadata) and short-lived caches, while all mutations and authoritative reads go through the LeadDesk connector.
- **Personal life = Jarvis:** Routines, personal to-dos, lists and personal events live in Jarvis (`modules/personal/`) and are never written to LeadDesk.
- **Local-First, Zero Mandatory Paid AI:** All inference runs locally via **Stanford OpenJarvis + Ollama**. Cloud LLM providers are optional: nothing is sent to one until the user connects it with their own key (ADR-005).

---

## 2. Logical Topology

```text
                         +-------------------+
                         |       USER        |
                         +---------+---------+
                                   |
                   +---------------+---------------+
                   |                               |
             Web UI (Angular 20+)            Voice (Wake/STT/TTS)
                   |                               |
                   +---------------+---------------+
                                   | HTTP/REST + WebSockets
                         +---------v---------+
                         |   jarvis-backend  |
                         | Node.js / Express |
                         |    TypeScript     |
                         +----+----+----+----+
                              |    |    |
            +-----------------+    |    +-----------------+
            |                      |                      |
            v                      v                      v
  +---------+---------+  +---------+---------+  +---------+---------+
  |     jarvis-ai     |  |  Jarvis Postgres  |  |  Tool Connectors  |
  |  Python / FastAPI |  |    + pgvector     |  |                   |
  | Stanford OpenJarvis|  | (Memory, Auth,    |  | - LeadDesk Client |
  +---------+---------+  |  Jobs, Traces)    |  | - Calendar / Email|
            |            +-------------------+  | - Playwright/FS   |
            v                                   +---------+---------+
  +---------+---------+                                   |
  |   Ollama Runtime  |                                   v
  |  (Host / WSL2)    |                         +---------+---------+
  | Local Open Models |                         |  LeadDesk API     |
  +-------------------+                         |  (Port 4000)      |
                                                +-------------------+
```

---

## 3. Repository & Service Layout (`nxt-jarvis/`)

```text
nxt-jarvis/
├── ARCHITECTURE.md
├── IMPLEMENTATION_STATUS.md
├── master-development-plan-blueprint.md
├── docker-compose.yml
├── .env.example
├── docs/
│   ├── architecture/
│   ├── decisions/
│   │   ├── ADR-001-central-intelligence.md
│   │   ├── ADR-002-leaddesk-system-of-record.md
│   │   ├── ADR-003-openjarvis-integration.md
│   │   └── ADR-004-local-first-ai.md
│   ├── deployment/
│   ├── development/
│   └── product/
├── jarvis-frontend/        # Angular 20+ + Tailwind CSS (dark-first UI)
├── jarvis-backend/         # Node.js + Express + TypeScript + Prisma (modular monolith)
├── jarvis-ai/              # Python FastAPI service integrating Stanford OpenJarvis + Ollama
└── jarvis-voice/           # Python voice service (openWakeWord + faster-whisper + Kokoro and Piper TTS)
```

---

## 4. LeadDesk Integration Discovery (`../lead-desk/`)

Inspected `lead-desk/leaddesk-backend` and `lead-desk/leaddesk-frontend`:

- **Backend Stack:** Node.js, Express 4.21, TypeScript 5.6, Prisma 5.22, PostgreSQL (`PORT=4000`).
- **Frontend Stack:** Angular 19.2, PrimeNG 19, Tailwind CSS 3.4 (`http://localhost:4200`).
- **Authentication & Multi-Tenancy:**
  - Supports JWT Bearer tokens (`/api/v1/auth/login`, `/api/v1/auth/refresh`) **and** long-lived Extension/Service Tokens (`ldext_*`) via `x-extension-token` header or `Authorization: Bearer ldext_...`, stored as SHA-256 hash in `users.extensionTokenHash`.
  - Multi-tenant context via `x-org-id` header or `orgId` query param (`tenantContext` + `requirePermission(...)` RBAC).
- **Actual Domain Models (Prisma):**
  - `Task` (`INBOX | PLANNED | IN_PROGRESS | WAITING | COMPLETED | CANCELLED | ARCHIVED`, `Priority: LOW | MEDIUM | HIGH | URGENT`, `TaskType: TASK | DELEGATED | FOLLOW_UP | PERSONAL`, `Subtask`, `workspaceId` -> `Workspace`).
  - Note: LeadDesk uses **`Workspace`** (hierarchical) and **`Objective` / `KeyResult`** rather than a `Project` table.
  - `FollowUp`, `Reminder`, `CalendarEvent`, `InboxItem`, `Meeting`, `MeetingAction`, `Decision`, `Note`, `Contact`, `AppNotification`, `AuditLog`.
- **Reusable Existing Endpoints:**
  - `GET /api/v1/health`
  - `GET /api/v1/dashboard` & `GET /api/v1/dashboard/my-day`
  - `GET/POST /api/v1/tasks`, `GET/PATCH/DELETE /api/v1/tasks/:id`, `PATCH /api/v1/tasks/:id/status`, `POST /api/v1/tasks/bulk-status`, subtasks endpoints
  - `GET/POST /api/v1/followups`, `PATCH /api/v1/followups/:id`, `POST /api/v1/followups/:id/snooze|complete|convert-to-task`
  - `GET/POST /api/v1/calendar/events`, `DELETE /api/v1/calendar/events/:id`, `POST /api/v1/calendar/reschedule`
  - `GET/POST /api/v1/inbox`, `POST /api/v1/inbox/:id/convert|dismiss`
  - `GET /api/v1/orgs/my`, `GET /api/v1/orgs/:id`
  - `GET /api/v1/search?q=...`
  - `GET /api/v1/reports/weekly`
  - `GET /api/v1/notifications`
- **Identified Gap:** `Reminder` exists in `schema.prisma`, but `app.ts` does not yet mount a standalone `/api/v1/reminders` router. Jarvis stores personal reminders in its own scheduler, and if needed later could propose a minimal, backwards-compatible `/api/v1/reminders` or `/api/integrations/jarvis/reminders` extension in LeadDesk with regression tests.

---

## 5. OpenJarvis & Ollama Integration Architecture

- **Stanford OpenJarvis (`open-jarvis/OpenJarvis`):** Python-based local-first agent framework with five primitives: `Intelligence` (`ModelRegistry`, `IntelligenceConfig`), `Engine` (`InferenceEngine` ABC for Ollama/vLLM/SGLang/llama.cpp), `Agentic Logic` (`BaseAgent`, `ToolUsingAgent`), `Tools & Memory`, and `Learning & Traces`.
- **Current state:** the OpenJarvis SDK is not installed. `jarvis-ai` calls Ollama directly behind the same `AIProvider` interface, so the SDK can be added later.
- **Server Boundary:** OpenJarvis provides a FastAPI server (`openjarvis.server.app` / `jarvis serve`) and Python SDK.
- **Jarvis Integration Pattern:**
  - `jarvis-ai` runs as an independent Python FastAPI service that configures OpenJarvis with `preferred_engine = "ollama"` (`~/.openjarvis/config.toml` or programmatic config).
  - `jarvis-backend` communicates with `jarvis-ai` exclusively through an `AIProvider` TypeScript interface (`OpenJarvisProvider`), supporting health checks, model listing, streaming generation (SSE), and tool-calling agent execution with timeouts, cancellation (`AbortController`), and trace capture.

---

## 6. Local Hardware Assessment & Model Routing Strategy

- **Host OS:** Windows 11 64-bit (`NT 10.0.26300.0`).
- **CPU:** Intel 12th Gen (`Intel64 Family 6 Model 154 Stepping 4`), 12 logical processors.
- **RAM:** 15.69 GB total physical RAM (~4.62 GB available under typical desktop workload).
- **GPU:** No NVIDIA GPU (`nvidia-smi` not present); CPU/iGPU inference expected.
- **Container Runtime:** Docker 29.9.3 installed.
- **Deployment & Model Sizing Implications:**
  - Ollama should run natively on Windows (or WSL2) for direct hardware access, while PostgreSQL+pgvector, Redis, `jarvis-backend`, `jarvis-ai`, and `jarvis-frontend` can run via Docker Compose or locally.
  - Because total RAM is 16 GB without dedicated NVIDIA VRAM, Jarvis must **never** load multiple large models simultaneously.
  - **Recommended Model Profiles:**
    - `lightweight` (default chat, classification, task extraction): `qwen2.5:1.5b` (~1.0 GB) or `qwen2.5:3b` (~1.9 GB).
    - `reasoning` / `coding` (daily planning, synthesis, code): `qwen2.5:7b-instruct-q4_K_M` or `qwen2.5-coder:7b-q4_K_M` (~4.7 GB, loaded on demand with `keep_alive` tuning).
    - `embeddings` (semantic memory): `nomic-embed-text` (~274 MB).

---

## 7. Security & Privacy Boundaries

- LeadDesk credentials (`ldext_*` token or user JWT) are stored encrypted in `jarvis-backend` and never exposed to `jarvis-frontend` or LLM prompts.
- All LLM tool calls are validated server-side with Zod schemas against the Tool Registry before execution.
- Destructive or external-side-effect actions (sending emails, modifying calendar commitments, running approved scripts, deleting records) require explicit human approval via `approval_requests`.
- Only two modules reach the internet for the user. `modules/web/` does so while lookups are on, and only to Wikipedia and Open-Meteo; text that refers to the user is not sent. `modules/models/cloud/` contacts only AI services the user connected.
- AI service keys are encrypted per user in `system_settings`, never returned by the API and never logged. A saved key is not sent to a changed address, and redirects are refused.
- No unrestricted shell access is ever exposed to an LLM.

---

## 8. Request Flow in `jarvis-backend`

1. `assistant/intent.ts` and `assistant/personal.intent.ts` recognise clear commands by rules and works out dates in the user's timezone. Requests Jarvis cannot carry out get a fixed, honest answer.
2. The engine sends tasks and events to LeadDesk or to `modules/personal/`: personal if the user says so, if a personal item matches, or if LeadDesk is not connected.
3. Factual questions and corrections are checked online when allowed, and answered only from the extracts found. Otherwise the reply says it may be out of date.
4. Other short messages that mention tasks, lists, reminders or the calendar are offered to the model with the few tools that match.
5. `tools/tool-registry.service.ts` validates arguments with Zod. Calendar writes, and any write the model chose, become an `approval_requests` row instead of running.
6. `approvals/` runs an approved action exactly once. Requests expire after 24 hours.
7. Anything else is a streamed model reply, given relevant memories. If the model claims to have saved or scheduled something, a correction is added.

Voice audio reaches `jarvis-voice` only through the signed-in backend (`/api/v1/assistant/voice/*` and the `/ws/wake` WebSocket).
`scheduler/` checks for due jobs every 15 seconds; the UI polls for notifications.
