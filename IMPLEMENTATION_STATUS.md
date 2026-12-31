# JARVIS: Implementation Status

**Last updated:** 2027-01-01

"Verified" means exercised on a running stack, not only written. LeadDesk checks used a separate, temporary copy of LeadDesk.

## Phases

| Phase | Name | Status | Notes |
|---|---|---|---|
| 0 | Discovery and audit | Done | `ARCHITECTURE.md`, ADRs 001 to 005 |
| 1 | Foundation | Verified | Compose stack, sign-in with rotating refresh tokens and rate limits, health checks, settings |
| 2 | Local AI engine | Partial | Ollama models, routing, streaming and embeddings verified. **The OpenJarvis SDK is not installed**; `jarvis-ai` calls Ollama directly |
| 3 | Conversational assistant | Verified | Streaming, stop, regenerate, history, search; commands run real tools |
| 4 | Memory | Verified | Semantic search, saving by chat, relevant facts used in replies |
| 5 | LeadDesk integration | Verified | Tasks (create, list, complete, change), follow-ups, calendar, weekly report. Newer LeadDesk versions limit extension tokens to reading and adding tasks; Jarvis then says what is unavailable and keeps the rest working (checked against a stand-in with the same limits) |
| 6 | Daily planner | Verified | Work and personal planning, around meetings and routines, with or without LeadDesk. Editable proposals, approval before commit, briefing, reviews |
| 7 | Voice | Verified with synthetic speech | Starts listening by itself; one "Hey Jarvis" opens a conversation with follow-ups, interruption and goodbyes. Natural voice (Kokoro) with Piper as fallback. In the test runs on this PC, commands were answered about 3 to 5 s after the speaker stopped. A question to the local model took 9 to 20 s, with a filler phrase after 3 to 5 s; the laptop was on battery and busy. Not yet tested with a real microphone, loudspeaker echo or room noise |
| 8 | Email and calendar | Partial | Calendar works through LeadDesk. **No email or external calendar provider exists** |
| 9 | Agents | Verified | 10 agents limited to listed tools, with validation, approvals and execution history |
| 10 | Computer automation | Partial | Sandboxed file and page-reading adapters exist as API endpoints only. Not offered to the assistant or shown in the UI |
| 11 | Proactive automation | Verified | Reminders, four automations, retries, quiet hours, notifications |
| 12 | Testing and hardening | Partial | See below. No automated UI or end-to-end suite in the repository |
| 13 | Deployment | Verified on one Windows 11 PC | Docker Compose, guides, backup and restore |

## Beyond the blueprint

| Feature | Status |
|---|---|
| Home: routines, personal to-dos, lists, personal events | Verified by chat, voice and UI |
| Internet lookups (Wikipedia, Open-Meteo), off by default | Verified. Answers are only as good as the article found and a small model's reading of it |
| Cloud models: Claude, OpenAI, Gemini, Groq, OpenRouter, any OpenAI-compatible service | Request formats verified against mock servers, and the real services were reached and refused an invalid key. **Not yet tested with a real key.** Tool use, follow-ups and switching between cloud and local verified live with a stand-in service |
| Smart-home devices | Not implemented |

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
| `jarvis-backend` (Vitest) | 151 passed |
| `jarvis-ai` (Pytest) | 3 passed |
| `jarvis-voice` (Pytest, no network) | 6 passed |

## Not implemented

- Reading or sending email; Google, Outlook or CalDAV connections
- OpenJarvis SDK, and the traces and learning it provides
- Browser control or desktop control by the assistant, and web research beyond Wikipedia and weather lookups
- Password reset, and restricting who can register
- Prisma migrations (the schema is applied with `prisma db push`), OpenAPI documentation, npm lockfiles
- Redis runs but nothing uses it
- Model routing changes made through the API are lost when the backend restarts

## Design notes

- Common commands are recognised by rules in `jarvis-backend/src/modules/assistant/intent.ts`, because the 1.5B model invents
  details and the 4B model takes 19 to 46 seconds per tool choice on this CPU. The model handles everything else.
- Dates are always computed by code from the user's words. Results are written from real data, not by the model.
- LeadDesk calendar changes, deletions, and any write the model chose need the user's approval.
- A local model is offered only the tools that match the words in a message. Offering all of them took 16 seconds to read on this CPU. A cloud model gets all of them.
- Results from tools are worded twice: laid out for the screen, and as sentences for speech (`jarvis-backend/src/common/spoken.ts`).
- LeadDesk stays the system of record for work. Personal items are never written to it, and its tasks are never copied into Jarvis. When LeadDesk refuses calendar writes, the planner reserves the time as an event in Jarvis; the task itself stays in LeadDesk.
