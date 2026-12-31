# JARVIS: Implementation Status

**Last updated:** 2026-12-31

"Verified" means exercised on a running stack, not only written. LeadDesk checks used a separate, temporary copy of LeadDesk.

## Phases

| Phase | Name | Status | Notes |
|---|---|---|---|
| 0 | Discovery and audit | Done | `ARCHITECTURE.md`, ADRs 001 to 004 |
| 1 | Foundation | Verified | Compose stack, sign-in with rotating refresh tokens and rate limits, health checks, settings |
| 2 | Local AI engine | Partial | Ollama models, routing, streaming and embeddings verified. **The OpenJarvis SDK is not installed**; `jarvis-ai` calls Ollama directly |
| 3 | Conversational assistant | Verified | Streaming, stop, regenerate, history, search; commands run real tools |
| 4 | Memory | Verified | Semantic search, saving by chat, relevant facts used in replies |
| 5 | LeadDesk integration | Verified | Tasks (create, list, complete, change), follow-ups, calendar, weekly report |
| 6 | Daily planner | Verified | Briefing, editable proposals, approval before commit, reviews |
| 7 | Voice | Verified with synthetic speech | Push to talk, spoken replies, "Hey Jarvis". Not yet tested with a real microphone or room noise |
| 8 | Email and calendar | Partial | Calendar works through LeadDesk. **No email or external calendar provider exists** |
| 9 | Agents | Verified | 9 agents limited to listed tools, with validation, approvals and execution history |
| 10 | Computer automation | Partial | Sandboxed file and page-reading adapters exist as API endpoints only. Not offered to the assistant or shown in the UI |
| 11 | Proactive automation | Verified | Reminders, four automations, retries, quiet hours, notifications |
| 12 | Testing and hardening | Partial | See below. No automated UI or end-to-end suite in the repository |
| 13 | Deployment | Verified on one Windows 11 PC | Docker Compose, guides, backup and restore |

## Blueprint scenarios

| Scenario | Result |
|---|---|
| Create a task in LeadDesk | Passed |
| "What are my outstanding tasks?" | Passed |
| "Plan my day", with approval before commit | Passed |
| "Remember that I prefer…", then recall | Passed |
| "Hey Jarvis, remind me to follow up…" by voice | Passed in Chrome with synthetic speech |
| Works offline | Voice tests pass with networking disabled. The rest uses only local services, but the whole app was not tested with the PC disconnected |

## Automated tests

| Suite | Result |
|---|---|
| `jarvis-backend` (Vitest) | 84 passed |
| `jarvis-ai` (Pytest) | 3 passed |
| `jarvis-voice` (Pytest, no network) | 4 passed |

## Not implemented

- Reading or sending email; Google, Outlook or CalDAV connections
- OpenJarvis SDK, and the traces and learning it provides
- Web research, browser control or desktop control by the assistant
- Password reset, and restricting who can register
- Prisma migrations (the schema is applied with `prisma db push`), OpenAPI documentation, npm lockfiles
- Redis runs but nothing uses it
- Model routing changes made through the API are lost when the backend restarts

## Design notes

- Common commands are recognised by rules in `jarvis-backend/src/modules/assistant/intent.ts`, because the 1.5B model invents
  details and the 4B model takes 19 to 46 seconds per tool choice on this CPU. The model handles everything else.
- Dates are always computed by code from the user's words. Results are written from real data, not by the model.
- Calendar changes, and any write the model chose, need the user's approval.
