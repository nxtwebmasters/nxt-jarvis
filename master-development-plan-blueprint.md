# JARVIS — Personal AI Operating System
## Master Product Requirements, Technical Architecture & End-to-End Development Plan

**Project:** Jarvis Personal AI Assistant  
**Integrated application:** LeadDesk  
**Development environment:** Google Antigravity IDE  
**AI foundation:** Stanford OpenJarvis + Ollama  
**Architecture:** Local-first, modular, multi-agent, API-driven  
**Primary objective:** Build a completely self-hosted personal AI assistant without mandatory paid LLM subscriptions or commercial AI API keys.

---

# 1. PROJECT VISION

Build Jarvis as a fully functional personal AI operating system that can understand, remember, plan, organize, automate and execute daily activities.

Jarvis must operate as a central intelligence layer that connects different applications and services, with LeadDesk serving as its primary productivity management system.

The assistant should be capable of:

- Understanding natural language through text and voice.
- Remembering conversations, personal context and preferences.
- Planning daily, weekly and monthly activities.
- Managing tasks, projects, reminders and deadlines.
- Integrating with LeadDesk through APIs.
- Managing emails and calendar events when integrations are configured.
- Operating a local computer and browser.
- Running specialized AI agents.
- Performing scheduled and background operations.
- Monitoring outstanding work and proactively notifying the user.
- Operating without internet connectivity for supported local functionality.
- Improving its responses using interaction history and feedback.

The end result should feel like having a personal AI employee who understands the user's responsibilities and helps manage both professional and personal life.

## 1.1 Foundational architectural principle

This principle is mandatory and must not be changed during development.

**JARVIS = CENTRAL INTELLIGENCE**

Jarvis is responsible for:
- Intelligence and reasoning.
- Conversation management.
- Personal contextual memory.
- Planning and decision-making.
- Agent orchestration.
- Tool selection.
- Automation.
- Integrations.
- Proactive assistance.

**LEADDESK = SYSTEM OF RECORD**

LeadDesk is responsible for:
- Tasks.
- Projects.
- Reminders.
- Work commitments.
- Deadlines.
- Productivity records.
- Task status.
- Workflows.
- Productivity analytics.

Jarvis must never become a competing database for LeadDesk operational records.

Jarvis can cache information temporarily and maintain contextual references, but LeadDesk remains authoritative for its own business data.

LeadDesk must remain fully functional even when Jarvis is offline.

## 1.2 Development principles

1. Open-source first.
2. Local inference by default.
3. No mandatory paid AI APIs.
4. No hard dependency on commercial LLM providers.
5. Modular and replaceable components.
6. Secure API-based application integration.
7. Privacy-first personal memory.
8. Human approval for sensitive actions.
9. Responsive user interface.
10. Production-quality implementation rather than a demonstration prototype.

---

# 2. TECHNOLOGY STACK

Use the following stack unless repository inspection identifies a compelling compatibility issue.

| Layer | Technology |
|---|---|
| Frontend | Angular 20+ |
| Styling | Tailwind CSS |
| Backend | Node.js + Express + TypeScript |
| AI engine | Stanford OpenJarvis |
| Local LLM runtime | Ollama |
| Main model | Hardware-compatible open-weight model |
| Database | PostgreSQL |
| ORM | Prisma |
| Semantic search | pgvector |
| Voice recognition | faster-whisper |
| Speech synthesis | Piper or compatible maintained open-source TTS |
| Wake word | openWakeWord |
| Browser automation | Playwright |
| Desktop automation | Platform-specific automation adapter |
| Real-time communication | WebSockets |
| Background jobs | Persistent job scheduler |
| Cache | Redis, optional |
| Deployment | Docker Compose |
| API documentation | OpenAPI / Swagger |
| Testing | Jest or Vitest, Supertest, Playwright |

### Important implementation decision

OpenJarvis is Python-based.

Do not rewrite OpenJarvis in Node.js.

Run it as an independent Python AI service. Node.js should communicate with it through a well-defined adapter and API boundary.

The Node.js application remains the primary application backend.

Use official OpenJarvis interfaces wherever possible. Do not copy its entire source code into another application or create a competing inference framework.

Official repository:

https://github.com/open-jarvis/OpenJarvis

Documentation:

https://open-jarvis.github.io/OpenJarvis/

---

# 3. HIGH-LEVEL SYSTEM ARCHITECTURE

Implement the following logical architecture.

```text
                    USER
                      |
          +-----------+-----------+
          |                       |
      Voice Input              Web UI
          |                       |
          +-----------+-----------+
                      |
                JARVIS FRONTEND
                 Angular App
                      |
                 Node.js API
                      |
             JARVIS ORCHESTRATOR
                      |
          +-----------+-----------+
          |           |           |
       AI ENGINE    MEMORY     TOOL ROUTER
          |           |           |
      OpenJarvis   PostgreSQL   Tool Registry
          |           |           |
        Ollama     pgvector    Integrations
          |                       |
     Local Models          +------+------+
                           |      |      |
                        LeadDesk Email Calendar
                           |
                      Other Apps
```

The architecture must contain independent modules.

### Core modules

1. Identity and authentication.
2. Conversation manager.
3. AI inference adapter.
4. Agent orchestration.
5. Tool registry.
6. Personal memory.
7. Task and productivity integration.
8. Calendar integration.
9. Email integration.
10. Voice engine.
11. Desktop automation.
12. Browser automation.
13. Notification engine.
14. Scheduler.
15. Analytics and reporting.
16. System administration.

Each module must expose clear interfaces and must not tightly couple itself to other modules.

---

# 4. JARVIS APPLICATION MODULES

## MODULE 01 — Main Dashboard

Create an attractive, modern, futuristic AI dashboard.

The dashboard should be the primary interface for interacting with Jarvis.

### Dashboard sections

**A. Welcome section**
- Greeting based on local time.
- Current date and time.
- Personalized welcome.
- Assistant availability.
- Current AI model.
- Local inference status.

**B. Daily overview**
- Today's priorities.
- Upcoming meetings.
- Pending tasks.
- Overdue tasks.
- Important reminders.
- Recent activities.

**C. Assistant interaction**
- Chat interface.
- Voice activation.
- Conversation history.
- Suggested commands.
- Active agent status.

**D. System health**
- Ollama availability.
- Active model.
- CPU usage.
- RAM usage.
- GPU usage when supported.
- Database connectivity.
- AI engine health.
- Voice engine status.

**E. Quick actions**
- Add task.
- Create reminder.
- Plan my day.
- Summarize pending work.
- Search memory.
- Start voice conversation.

The interface must be responsive and support desktop, tablet and mobile layouts.

Design direction:
- Dark-first visual experience.
- Navy and charcoal surfaces.
- Subtle blue and cyan accents.
- Modern typography.
- Smooth transitions.
- Clean dashboard cards.
- Minimal unnecessary visual effects.
- Accessible contrast and keyboard navigation.

Do not sacrifice usability for futuristic styling.

## MODULE 02 — Conversational AI

Build a complete chat interface.

### Features

- Streaming responses.
- Conversation history.
- Multiple conversations.
- Conversation search.
- Markdown rendering.
- Code highlighting.
- File attachment support.
- Context-aware conversations.
- Regenerate response.
- Stop generation.
- Clear conversation.
- Conversation titles.
- Agent selection.
- Model selection.
- Response feedback.

### Natural language examples

"Jarvis, plan my day."

"Jarvis, what should I prioritize?"

"Jarvis, what did I discuss with Ahmed last week?"

"Jarvis, create a reminder for tomorrow."

"Jarvis, summarize my pending LeadDesk tasks."

"Jarvis, find the decision we made regarding the release."

The assistant must use tools to perform real operations rather than pretending to have performed them.

## MODULE 03 — AI MODEL MANAGEMENT

Use Ollama as the default inference runtime.

### Requirements

- Detect installed Ollama.
- Check whether the Ollama service is running.
- List installed models.
- Pull models.
- Delete models.
- Switch active models.
- Display model information.
- Display model availability.
- Detect inference failures.
- Monitor generation latency.
- Configure model parameters.
- Configure context limits.
- Support model-specific tool-calling capabilities.

### Model selection

Do not hardcode a model as suitable for every machine.

Build a model recommendation engine that evaluates:

- Available RAM.
- GPU vendor.
- GPU VRAM.
- CPU capabilities.
- Model parameter count.
- Quantization.
- Context window.
- Tool-calling compatibility.
- Expected inference performance.

Use a small local model for lightweight operations and a stronger local model for complex reasoning where hardware permits.

Evaluate suitable open-weight model families, including Qwen, Gemma and other compatible models.

Do not automatically download large models without user approval.

### Model routing

Implement a model router.

Example:

| Operation | Model profile |
|---|---|
| Simple conversation | Lightweight |
| Task extraction | Lightweight |
| Daily planning | Reasoning |
| Research synthesis | Strong reasoning |
| Code assistance | Coding-capable |
| Classification | Lightweight |

Model profiles must be configurable.

Cloud inference must remain disabled by default.

## MODULE 04 — OPENJARVIS INTEGRATION

Integrate Stanford OpenJarvis as the AI framework.

### Responsibilities

- Model inference.
- Agent execution.
- Tool execution.
- Memory capabilities where appropriate.
- Interaction tracing.
- Model and agent configuration.
- Learning and evaluation capabilities.

### Implementation tasks

1. Clone or install the official OpenJarvis project in a separate service directory.
2. Inspect its current architecture and supported interfaces.
3. Identify supported Ollama configuration.
4. Configure local model inference.
5. Implement an OpenJarvis adapter.
6. Expose a stable internal interface to Node.js.
7. Implement health checks.
8. Implement error handling.
9. Implement timeouts and cancellation.
10. Capture execution traces.
11. Document supported and unsupported features.

Do not duplicate OpenJarvis functionality unnecessarily.

Do not assume all built-in agents are automatically production-ready for personal productivity. Evaluate and configure each capability.

### Integration abstraction

Create a provider interface similar to:

```typescript
interface AIProvider {
  initialize(): Promise<void>;

  healthCheck(): Promise<AIHealth>;

  generate(
    request: AIRequest
  ): AsyncIterable<AIResponseChunk>;

  executeAgent(
    request: AgentRequest
  ): Promise<AgentResult>;

  listModels(): Promise<ModelInfo[]>;

  shutdown(): Promise<void>;
}
```

The exact adapter implementation must match the actual OpenJarvis API discovered during development.

---

# 5. MULTI-AGENT SYSTEM

Build a central orchestrator with specialized agents.

The orchestrator must determine which agent or tools are appropriate for each request.

## Agent 01 — Personal Assistant Agent

Responsibilities:
- General conversations.
- Personal context.
- Understanding user instructions.
- Routing requests.
- Managing assistant preferences.

## Agent 02 — Daily Planner Agent

Responsibilities:
- Retrieve LeadDesk tasks.
- Retrieve calendar events.
- Identify available time.
- Evaluate deadlines.
- Prioritize work.
- Create daily schedules.
- Suggest schedule adjustments.

Example:

"Jarvis, organize my day based on my pending tasks and meetings."

The agent should retrieve actual data, create a proposed plan and ask for approval before changing commitments.

## Agent 03 — LeadDesk Agent

This is a critical agent.

Responsibilities:
- Retrieve tasks.
- Create tasks.
- Update tasks.
- Change priorities.
- Update statuses.
- Retrieve projects.
- Create projects where authorized.
- Manage reminders.
- Track deadlines.
- Retrieve productivity insights.
- Identify blockers.
- Identify overdue work.

All operational data must come from LeadDesk APIs.

## Agent 04 — Memory Agent

Responsibilities:
- Store contextual memories.
- Retrieve historical conversations.
- Retrieve relevant project context.
- Remember user preferences.
- Remember important decisions.
- Retrieve past commitments.
- Avoid duplicate memories.
- Manage memory expiration and correction.

## Agent 05 — Email Agent

Responsibilities:
- Retrieve email when an integration is configured.
- Summarize conversations.
- Identify action items.
- Extract deadlines.
- Draft responses.
- Identify pending follow-ups.
- Search email history.

Email sending requires explicit authorization.

## Agent 06 — Calendar Agent

Responsibilities:
- Retrieve calendar events.
- Check availability.
- Create events.
- Reschedule events.
- Identify schedule conflicts.
- Prepare daily agendas.

Use configured calendar integrations. Do not invent calendar events.

## Agent 07 — Research Agent

Responsibilities:
- Research topics.
- Search configured web sources.
- Retrieve local documents.
- Summarize information.
- Produce structured research reports.
- Save useful research references.

Web research requires an internet connection. Local document retrieval must work offline.

## Agent 08 — Automation Agent

Responsibilities:
- Browser automation.
- File operations.
- Desktop interactions.
- Running approved scripts.
- Repetitive task automation.

Use Playwright for browser workflows.

Never expose unrestricted shell access to an LLM.

## Agent 09 — Personal Finance Agent

Responsibilities:
- Track manually entered expenses.
- Manage budgets.
- Track recurring payments.
- Generate spending summaries.
- Maintain personal financial reminders.

Do not connect to bank accounts without an explicitly configured and authorized integration.

## Agent 10 — Daily Review Agent

Responsibilities:
- Summarize completed work.
- Identify incomplete tasks.
- Identify overdue tasks.
- Review daily productivity.
- Prepare tomorrow's priorities.
- Generate weekly summaries.

### Agent orchestration requirements

- Central task delegation.
- Agent execution state.
- Tool permission checks.
- Timeouts.
- Retry policies.
- Cancellation.
- Error reporting.
- Execution history.
- Human approval checkpoints.
- Prevention of infinite agent loops.

Agents must not independently create uncontrolled background workloads.

---

# 6. LEADDESK INTEGRATION

## MOST IMPORTANT INTEGRATION

LeadDesk is an existing application and must remain independently functional.

Before implementation, Antigravity must locate the actual LeadDesk repository and inspect:

- Existing folder structure.
- Frontend architecture.
- Backend architecture.
- Database schema.
- Prisma models.
- Authentication.
- Existing task APIs.
- Project APIs.
- Reminder functionality.
- User permissions.
- Existing integrations.
- Existing business rules.

Do not assume proposed endpoint names or schemas already exist.

Do not replace existing functionality with a new implementation.

## 6.1 Integration architecture

Create a dedicated LeadDesk connector inside Jarvis.

```text
jarvis-backend/
  src/
    integrations/
      leaddesk/
        leaddesk.client.ts
        leaddesk.auth.ts
        leaddesk.tools.ts
        leaddesk.schemas.ts
        leaddesk.types.ts
        leaddesk.service.ts
        leaddesk.health.ts
```

This connector must be the only standard route through which Jarvis accesses LeadDesk operational data.

## 6.2 Integration capabilities

### Task management

- List tasks.
- Retrieve task details.
- Create tasks.
- Update tasks.
- Change priorities.
- Change statuses.
- Add descriptions.
- Set deadlines.
- Retrieve overdue tasks.
- Retrieve tasks by project.
- Retrieve tasks by status.
- Retrieve tasks by date.

### Project management

- List projects.
- Retrieve project details.
- Create projects where authorized.
- Update project details.
- Retrieve project tasks.
- Retrieve project progress.

### Reminder management

- Create reminders.
- Retrieve reminders.
- Update reminders.
- Complete reminders.
- Cancel reminders.
- Retrieve upcoming reminders.

### Productivity management

- Daily summaries.
- Weekly summaries.
- Pending work.
- Overdue activities.
- Task completion trends.
- Project progress.
- Workload distribution.
- Follow-up reports.

## 6.3 Suggested integration endpoints

First inspect existing LeadDesk APIs.

Reuse existing endpoints where suitable.

Only add missing endpoints after documenting the requirement.

Suggested integration API:

```text
GET    /api/integrations/jarvis/overview

GET    /api/integrations/jarvis/tasks
POST   /api/integrations/jarvis/tasks
GET    /api/integrations/jarvis/tasks/:id
PATCH  /api/integrations/jarvis/tasks/:id

GET    /api/integrations/jarvis/projects
POST   /api/integrations/jarvis/projects

GET    /api/integrations/jarvis/reminders
POST   /api/integrations/jarvis/reminders

GET    /api/integrations/jarvis/follow-ups

GET    /api/integrations/jarvis/insights
```

These are proposed contracts, not assumptions about existing APIs.

## 6.4 Authentication and authorization

Implement:

- Dedicated Jarvis service identity.
- Scoped API permissions.
- Secure token storage.
- Token rotation.
- User-level authorization.
- Audit logging.
- Request validation.
- Rate limiting.
- Idempotency keys.

Never expose LeadDesk credentials in the frontend or AI prompts.

## 6.5 LeadDesk integration scenarios

Example:

User:

"Jarvis, create a high-priority task in LeadDesk to review the production release tomorrow."

Expected execution:

1. Understand request.
2. Extract task title.
3. Extract priority.
4. Interpret the date using the user's timezone.
5. Identify the appropriate project if specified.
6. Validate all required fields.
7. Ask for clarification if required.
8. Call LeadDesk API.
9. Confirm the saved task using the API response.
10. Record the action in Jarvis's execution history.

Another example:

"Jarvis, what are my outstanding tasks?"

Expected execution:

1. Retrieve tasks from LeadDesk.
2. Filter relevant statuses.
3. Identify overdue work.
4. Organize by priority.
5. Generate a concise response.

Do not use locally duplicated task records as the authoritative source.

---

# 7. PERSONAL MEMORY SYSTEM

Implement a persistent memory architecture.

The memory system should distinguish different categories of information.

### Memory categories

**Short-term memory**
- Current conversation.
- Recent messages.
- Current operation context.

**Long-term memory**
- User preferences.
- Important decisions.
- Recurring routines.
- Personal context.
- Relevant historical information.

**Project memory**
- Project summaries.
- Architecture decisions.
- Technical context.
- Historical discussions.
- Important project references.

**Operational references**
- LeadDesk task identifiers.
- Project identifiers.
- External integration references.

These references must not become duplicate operational records.

### Memory architecture

Use PostgreSQL and pgvector where appropriate.

Suggested logical entities:

```text
conversations
messages
memories
memory_embeddings
memory_categories
memory_sources
memory_feedback
project_context
user_preferences
```

### Memory capabilities

- Semantic search.
- Keyword search.
- Hybrid retrieval.
- Memory importance scoring.
- Duplicate detection.
- Memory expiration.
- User corrections.
- Memory deletion.
- Source tracking.
- Conversation summarization.

### Important privacy rules

- Memory must be inspectable.
- Users must be able to correct and delete memories.
- Sensitive information must not be collected unnecessarily.
- Do not silently infer and persist sensitive personal attributes.
- Do not store passwords or authentication secrets in memory.
- Keep memory local by default.

---

# 8. VOICE ASSISTANT

Build a natural voice interaction experience.

The user should be able to communicate with Jarvis without typing.

## 8.1 Voice input

Use:
- OpenWakeWord.
- Faster Whisper.
- Local microphone processing.

Capabilities:

- Wake-word detection.
- Speech recognition.
- Conversation transcription.
- Voice activity detection.
- Noise handling.
- Language selection.
- Push-to-talk fallback.

Default wake phrase:

"Hey Jarvis"

Make wake phrase configuration possible.

## 8.2 Voice output

Use Piper or another maintained local open-source TTS engine.

Capabilities:

- Natural spoken responses.
- Voice selection.
- Speech speed.
- Volume control.
- Interruption.
- Streaming where supported.

## 8.3 Voice interaction flow

```text
Microphone
    |
Wake Word Detection
    |
Speech Recognition
    |
Conversation Manager
    |
AI Orchestrator
    |
Agent / Tool Execution
    |
Response Generation
    |
Text-to-Speech
    |
Audio Output
```

The assistant must be able to handle interruptions and avoid responding to its own speaker output.

The user should also be able to disable continuous microphone listening.

---

# 9. DAILY ROUTINE AND PROACTIVE MANAGEMENT

This is one of the most important product features.

Jarvis should actively help organize the user's day.

## 9.1 Morning briefing

At a configurable time:

- Retrieve today's LeadDesk tasks.
- Retrieve upcoming calendar events.
- Identify deadlines.
- Identify overdue tasks.
- Review important pending follow-ups.
- Generate a prioritized schedule.

Example output:

"Good morning. You have six outstanding tasks today, two meetings and one approaching deadline. Your highest priority is the release review."

## 9.2 Daily planner

Create a planning engine that considers:

- Priority.
- Due date.
- Estimated duration.
- Available working hours.
- Calendar commitments.
- Dependencies.
- Existing schedule.
- User-defined working hours.
- Personal breaks.

Generate a proposed schedule.

Allow the user to:

- Accept the plan.
- Reject the plan.
- Modify priorities.
- Move tasks.
- Recalculate the schedule.

Only approved changes should be committed to LeadDesk or external calendars.

## 9.3 Reminders

Support:

- One-time reminders.
- Recurring reminders.
- Deadline reminders.
- Follow-up reminders.
- Location-independent reminders.
- Natural-language scheduling.

Example:

"Remind me to follow up with the client after lunch."

The system should resolve the time using configured working hours and timezone, or ask for clarification.

## 9.4 Evening review

At a configurable time:

- Retrieve completed tasks.
- Retrieve unfinished tasks.
- Identify missed deadlines.
- Summarize achievements.
- Suggest carry-forward tasks.
- Prepare tomorrow's priorities.

## 9.5 Weekly review

Generate:

- Completed work.
- Outstanding work.
- Project progress.
- Overdue tasks.
- Workload distribution.
- Important decisions.
- Suggested improvements.

---

# 10. EMAIL INTEGRATION

Create a provider-independent email integration layer.

Potential providers:

- Gmail.
- Microsoft Outlook / Microsoft Graph.
- IMAP-compatible services.

Capabilities:

- Retrieve emails.
- Search emails.
- Summarize threads.
- Identify action items.
- Extract deadlines.
- Identify unanswered messages.
- Draft responses.
- Categorize important emails.
- Generate follow-up reminders.

Important:

Email integration must be optional.

Do not require paid AI services.

Use provider-supported authentication and APIs.

Never send or forward emails without explicit authorization, except for separately configured and clearly bounded automation rules.

---

# 11. CALENDAR INTEGRATION

Support:

- Google Calendar.
- Microsoft Outlook Calendar.
- CalDAV-compatible calendars.
- Local calendar data where appropriate.

Capabilities:

- Read events.
- Create events.
- Update events.
- Cancel events.
- Check availability.
- Identify conflicts.
- Generate daily agendas.
- Coordinate task scheduling.

Jarvis should distinguish between:

1. Suggested schedule.
2. Approved schedule.
3. Actual calendar events.

Never present an uncommitted suggestion as an actual calendar booking.

---

# 12. COMPUTER AND BROWSER AUTOMATION

Build an automation engine that can execute approved operations.

### Browser automation

Use Playwright.

Features:

- Open websites.
- Navigate pages.
- Search information.
- Fill forms.
- Download documents.
- Extract structured information.
- Perform approved browser workflows.

### Desktop automation

Support platform-specific adapters.

Potential capabilities:

- Open applications.
- Search files.
- Create documents.
- Manage folders.
- Execute approved local scripts.
- Read configured directories.
- Interact with supported desktop applications.

### Safety requirements

Never provide unrestricted command execution to an LLM.

Implement:

- Allowlisted commands.
- Sandboxed execution.
- User confirmation.
- Timeouts.
- Execution logs.
- Restricted filesystem access.
- Credential protection.

Destructive operations must require confirmation.

---

# 13. NOTIFICATION ENGINE

Build a unified notification system.

Supported channels:

- In-app notifications.
- Desktop notifications.
- Browser notifications.
- Local audio alerts.
- Optional email notifications.

Notification categories:

- Upcoming deadlines.
- Overdue tasks.
- Calendar events.
- Pending follow-ups.
- Agent failures.
- Background task completion.
- System health warnings.

Provide notification preferences, quiet hours and notification history.

Avoid duplicate notifications.

---

# 14. AUTOMATION AND BACKGROUND JOBS

Implement a persistent scheduling system.

Do not rely exclusively on in-memory JavaScript timers.

Scheduled jobs must survive backend restarts.

Capabilities:

- Morning briefing.
- Evening review.
- Weekly report.
- Task monitoring.
- Deadline monitoring.
- Reminder delivery.
- Scheduled research.
- Periodic health checks.

Every background operation should have:

- Unique identifier.
- Execution status.
- Scheduled time.
- Start time.
- Completion time.
- Retry policy.
- Failure details.
- Cancellation support.

Ensure jobs are idempotent and do not create duplicate tasks or reminders.

---

# 15. JARVIS TOOL REGISTRY

Create a central tool registry.

Agents must access capabilities through registered tools rather than directly interacting with arbitrary services.

Suggested tool categories:

```text
tools/
  leaddesk/
    tasks/
    projects/
    reminders/

  memory/
    search/
    save/
    update/

  calendar/
    events/
    availability/

  email/
    search/
    summarize/
    draft/

  browser/
    navigate/
    search/
    extract/

  filesystem/
    read/
    search/
    create/

  system/
    health/
    notifications/
    approved_commands/
```

Each tool must define:

- Name.
- Description.
- Input schema.
- Output schema.
- Permissions.
- Execution timeout.
- Error handling.
- Audit requirements.

Validate all tool arguments.

Never trust an LLM-generated tool call without server-side validation.

---

# 16. DATABASE ARCHITECTURE

Use PostgreSQL as the primary Jarvis application database.

LeadDesk remains independently responsible for its own operational records.

Suggested Jarvis database entities:

```text
users
user_preferences

conversations
messages

memories
memory_embeddings
memory_sources

agents
agent_executions
agent_permissions

tool_registry
tool_executions

integrations
integration_credentials

scheduled_jobs
job_executions

notifications
notification_preferences

approval_requests
audit_logs

model_registry
model_settings

system_settings
```

Use Prisma migrations.

Requirements:

- Foreign key constraints.
- Proper indexing.
- Transaction management.
- Data validation.
- Soft deletion where appropriate.
- Database backup.
- Migration rollback strategy.
- Auditability.

Do not store duplicate LeadDesk task or project records.

---

# 17. SECURITY AND PRIVACY

Security must be designed into the architecture, not added at the end.

Implement:

### Authentication
- Secure user authentication.
- Session management.
- Password hashing.
- Optional local-only authentication.
- Configurable access control.

### Authorization
- Agent-specific permissions.
- Tool-specific permissions.
- Integration-specific permissions.
- User approval for sensitive operations.

### Secrets
- Environment variables.
- Encrypted credential storage.
- No credentials in source code.
- No secrets in logs.
- No secrets in model prompts.

### AI safety
- Prompt injection protection.
- Tool argument validation.
- Restricted system access.
- Untrusted document isolation.
- Human approval for consequential actions.
- Audit logging.

### Data privacy
- Local-first storage.
- No telemetry sent externally by default.
- No mandatory cloud accounts.
- User-controlled retention.
- Export and deletion facilities.

---

# 18. FRONTEND APPLICATION STRUCTURE

Create the following Angular modules.

```text
src/app/
  core/
    auth/
    guards/
    interceptors/
    services/

  layout/
    sidebar/
    header/
    navigation/

  features/
    dashboard/
    assistant/
    conversations/
    voice/
    tasks/
    planner/
    calendar/
    email/
    memory/
    agents/
    automations/
    notifications/
    integrations/
    models/
    settings/
    system-health/

  shared/
    components/
    directives/
    pipes/
    models/
```

### Main navigation

1. Dashboard.
2. Chat with Jarvis.
3. My Day.
4. Planner.
5. LeadDesk.
6. Calendar.
7. Email.
8. Memory.
9. AI Agents.
10. Automations.
11. Notifications.
12. Integrations.
13. Model Management.
14. Settings.

The LeadDesk section should link to or display the actual LeadDesk application functionality.

Do not create a parallel task-management application that competes with LeadDesk.

---

# 19. BACKEND APPLICATION STRUCTURE

Suggested structure:

```text
jarvis-backend/
  src/
    config/

    modules/
      auth/
      users/
      conversations/
      memory/
      orchestration/
      agents/
      tools/
      models/
      planner/
      notifications/
      integrations/
      automation/
      scheduler/
      analytics/
      system-health/

    integrations/
      leaddesk/
      gmail/
      outlook/
      google-calendar/
      caldav/

    infrastructure/
      database/
      queue/
      logger/
      security/

    common/
      errors/
      middleware/
      validation/
      types/

    app.ts
    server.ts
```

Use a modular monolith for the application backend initially.

Do not introduce unnecessary microservices.

OpenJarvis and voice processing should run as independent services because they have different runtimes and resource requirements.

---

# 20. API DESIGN

Use REST APIs for application operations and WebSockets for streaming conversations and real-time status updates.

Example API groups:

```text
/api/v1/auth

/api/v1/users

/api/v1/conversations
/api/v1/messages

/api/v1/assistant/chat
/api/v1/assistant/voice

/api/v1/agents
/api/v1/agents/executions

/api/v1/memory

/api/v1/planner
/api/v1/notifications

/api/v1/integrations

/api/v1/models

/api/v1/automation

/api/v1/system/health
```

Requirements:

- Versioned APIs.
- Consistent response format.
- Centralized exception handling.
- Input validation.
- Pagination.
- Authentication.
- Rate limiting.
- OpenAPI documentation.

---

# 21. DEPLOYMENT ARCHITECTURE

The initial deployment should be local-first.

Use Docker Compose for application services, with native installation options for components where GPU or hardware access makes containerization inconvenient.

Suggested services:

```text
docker-compose.yml

services:

  jarvis-frontend:
    Angular application

  jarvis-backend:
    Node.js API

  jarvis-ai:
    OpenJarvis Python service

  jarvis-voice:
    Voice processing service

  postgres:
    PostgreSQL + pgvector

  redis:
    Optional job coordination/cache
```

Ollama can initially run natively on the host.

Do not assume GPU passthrough will work identically on Windows, Linux and macOS.

Create environment-specific deployment instructions.

### Installation requirements

Provide:

- Windows installation.
- Windows + WSL2 installation.
- Linux installation.
- Docker Compose deployment.
- Ollama setup.
- Model installation.
- Database initialization.
- First-run setup wizard.
- Backup and restore.

### First-run setup wizard

The user should be able to:

1. Detect available hardware.
2. Check Ollama installation.
3. Select a local model.
4. Initialize PostgreSQL.
5. Configure the AI engine.
6. Configure microphone and voice.
7. Connect LeadDesk.
8. Set timezone.
9. Set working hours.
10. Configure notification preferences.
11. Run a system health check.

---

# 22. DEVELOPMENT PHASES

Antigravity must implement the project incrementally.

Do not attempt to generate the entire codebase in one operation.

Each phase must finish with working functionality, tests and documentation.

## PHASE 0 — REPOSITORY DISCOVERY AND TECHNICAL AUDIT

Tasks:

1. Inspect the available workspace.
2. Identify the LeadDesk repository.
3. Inspect the existing frontend.
4. Inspect the existing backend.
5. Inspect the existing Prisma schema.
6. Identify existing authentication and authorization.
7. Identify existing API contracts.
8. Review the official OpenJarvis repository.
9. Review supported Ollama integration.
10. Inspect local hardware and operating system.
11. Create an architecture decision record.
12. Create an implementation backlog.

Deliverables:

- Architecture document.
- Existing LeadDesk integration report.
- Dependency inventory.
- Hardware assessment.
- Implementation roadmap.
- Risk register.

Do not modify existing LeadDesk code during this phase.

## PHASE 1 — PROJECT FOUNDATION

Implement:

- Repository structure.
- Angular application.
- Node.js backend.
- Python AI service skeleton.
- PostgreSQL.
- Prisma.
- Docker Compose.
- Environment configuration.
- Logging.
- Authentication.
- Health checks.

Acceptance criteria:

- All core services start successfully.
- Database migrations work.
- Frontend communicates with backend.
- Backend communicates with AI service.
- Health endpoints report accurate status.

## PHASE 2 — LOCAL AI ENGINE

Implement:

- OpenJarvis integration.
- Ollama connection.
- Model detection.
- Model selection.
- Model health checks.
- Streaming inference.
- Conversation processing.
- Tool-calling adapter.

Acceptance criteria:

- Jarvis can respond using a local model.
- No paid AI API key is needed.
- Model failures are handled correctly.
- Inference status is visible in the dashboard.

## PHASE 3 — CONVERSATIONAL ASSISTANT

Implement:

- Chat interface.
- Conversation persistence.
- Context management.
- Streaming responses.
- Conversation search.
- Tool invocation.
- Response cancellation.

Acceptance criteria:

- Conversations survive restarts.
- Assistant responses stream correctly.
- Errors are displayed appropriately.
- Context is maintained across messages.

## PHASE 4 — MEMORY ENGINE

Implement:

- Short-term memory.
- Long-term memory.
- Embeddings.
- Semantic retrieval.
- Hybrid search.
- Memory categories.
- User memory controls.

Acceptance criteria:

- Jarvis can recall previously stored context.
- Memory is persisted locally.
- Users can inspect, correct and delete memories.
- Operational LeadDesk data is not duplicated.

## PHASE 5 — LEADDESK INTEGRATION

Implement:

- Dedicated integration connector.
- Authentication.
- Task retrieval.
- Task creation.
- Task updates.
- Project retrieval.
- Reminder management.
- Productivity overview.
- Follow-up retrieval.
- Audit logging.

Acceptance criteria:

- Jarvis can retrieve real LeadDesk data.
- Jarvis can create and update authorized records.
- LeadDesk remains independently functional.
- All changes are reflected in LeadDesk.
- No duplicate source of truth exists.

This phase is a release-critical milestone.

## PHASE 6 — DAILY PLANNER

Implement:

- Morning briefing.
- Daily task aggregation.
- Priority calculation.
- Deadline analysis.
- Calendar integration interface.
- Time-block suggestions.
- Schedule approval.
- Evening review.
- Weekly summary.

Acceptance criteria:

- Jarvis creates schedules based on actual data.
- The user can approve or modify plans.
- Unapproved schedule changes are not committed.
- Timezone handling is correct.

## PHASE 7 — VOICE ASSISTANT

Implement:

- Microphone interface.
- Wake-word detection.
- Speech-to-text.
- Text-to-speech.
- Voice conversation.
- Interruptions.
- Push-to-talk.
- Voice settings.

Acceptance criteria:

- User can speak to Jarvis.
- Jarvis can execute a LeadDesk task operation through voice.
- Spoken responses are generated locally.
- Microphone controls work reliably.

## PHASE 8 — EMAIL AND CALENDAR

Implement optional providers.

- Gmail.
- Microsoft Graph.
- Google Calendar.
- Outlook Calendar.
- CalDAV.

Acceptance criteria:

- Provider connections are optional.
- Authentication is secure.
- Email summaries work.
- Calendar availability is accurate.
- Sending messages requires authorization.

## PHASE 9 — AUTONOMOUS AGENTS

Implement:

- Agent registry.
- Central orchestrator.
- Planner agent.
- LeadDesk agent.
- Memory agent.
- Research agent.
- Email agent.
- Calendar agent.
- Automation agent.
- Daily review agent.

Acceptance criteria:

- Agents use authorized tools.
- Agent executions are observable.
- Failed operations are recoverable.
- Agent loops are prevented.
- Sensitive actions require approval.

## PHASE 10 — COMPUTER AUTOMATION

Implement:

- Playwright integration.
- Browser workflows.
- File operations.
- Desktop adapters.
- Approved scripts.
- Execution history.

Acceptance criteria:

- Browser tasks can be completed.
- Filesystem access is restricted.
- Dangerous commands are blocked.
- Automation failures are reported accurately.

## PHASE 11 — PROACTIVE AUTOMATION

Implement:

- Persistent job scheduling.
- Morning briefings.
- Evening reviews.
- Deadline monitoring.
- Follow-up monitoring.
- Notifications.
- Weekly reports.

Acceptance criteria:

- Jobs survive restarts.
- Duplicate jobs are prevented.
- Notifications respect preferences.
- Background tasks are observable.

## PHASE 12 — TESTING AND HARDENING

Implement:

- Unit tests.
- Integration tests.
- End-to-end tests.
- Security tests.
- API contract tests.
- Offline tests.
- Performance tests.
- Failure recovery tests.

Acceptance criteria:

- All critical workflows pass.
- No critical security vulnerabilities remain.
- LeadDesk integration is reliable.
- Offline core functionality is verified.
- Installation documentation is complete.

## PHASE 13 — FINAL DEPLOYMENT

Deliver:

- Production-ready local application.
- Installation scripts.
- Docker Compose configuration.
- Environment examples.
- Database migrations.
- Backup and restore.
- User documentation.
- Developer documentation.
- Troubleshooting guide.
- Release checklist.

---

# 23. TESTING STRATEGY

Testing must be continuous throughout development.

### Unit testing

Test:

- Services.
- Controllers.
- Tool schemas.
- Agent routing.
- Memory retrieval.
- Scheduling logic.
- Permission checks.

### Integration testing

Test:

- Node.js to OpenJarvis.
- OpenJarvis to Ollama.
- Node.js to PostgreSQL.
- Jarvis to LeadDesk.
- Voice to assistant.
- Agent to tool execution.

### End-to-end testing

Critical scenarios:

**Scenario 1**

User: "Jarvis, create a task in LeadDesk."

Expected: A real task is created and verified.

**Scenario 2**

User: "What are my outstanding tasks?"

Expected: Real LeadDesk data is retrieved and summarized.

**Scenario 3**

User: "Plan my day."

Expected: Real tasks and configured calendar data are used to generate a schedule.

**Scenario 4**

User: "Remember that I prefer important work to be scheduled in the morning."

Expected: Preference is stored and retrieved later.

**Scenario 5**

User: "Hey Jarvis, remind me to follow up tomorrow."

Expected: Voice is transcribed and a persistent reminder is created through the appropriate system.

**Scenario 6**

Disconnect internet.

Expected:

- Local chat continues.
- Local memory works.
- LeadDesk works if hosted locally or reachable over the LAN.
- Local task management integration works.
- Voice works.
- Local automations work.

External email, cloud calendar and web research may be unavailable.

---

# 24. PERFORMANCE AND RESOURCE MANAGEMENT

Jarvis must adapt to available hardware.

Requirements:

- Hardware detection.
- Model compatibility checks.
- Configurable model sizes.
- Lazy model loading where supported.
- Model unloading.
- Inference timeouts.
- Memory monitoring.
- CPU/GPU monitoring.
- Background workload limits.

Do not assume the user's machine can run large models.

The application must remain useful with small quantized models and CPU-only inference, even if performance is reduced.

Provide a diagnostic report showing which features are fully supported, degraded or unavailable on the current machine.

---

# 25. NON-GOALS AND RESTRICTIONS

The following are explicitly prohibited:

1. Do not require OpenAI API keys.
2. Do not require Anthropic API keys.
3. Do not require Gemini API keys.
4. Do not make cloud inference mandatory.
5. Do not rebuild LeadDesk.
6. Do not duplicate LeadDesk's operational database.
7. Do not put AI business logic inside the Angular frontend.
8. Do not expose database credentials to agents.
9. Do not provide unrestricted terminal access.
10. Do not send emails without authorization.
11. Do not silently perform destructive actions.
12. Do not create fake tasks or calendar events.
13. Do not claim an operation succeeded without verifying its result.
14. Do not implement all agents as separate independent LLM services without justification.
15. Do not introduce unnecessary microservices.
16. Do not hardcode user-specific schedules or business data.
17. Do not commit secrets, model weights or personal data to Git.
18. Do not modify existing LeadDesk behavior without explicit technical justification and regression tests.

---

# 26. DOCUMENTATION REQUIREMENTS

Maintain these documents:

```text
docs/
  architecture/
    overview.md
    system-design.md
    data-flow.md
    agent-architecture.md
    leaddesk-integration.md
    security.md

  development/
    setup.md
    development-workflow.md
    testing.md
    troubleshooting.md

  deployment/
    windows.md
    linux.md
    docker.md
    backup-restore.md

  product/
    requirements.md
    feature-roadmap.md
    user-guide.md

  decisions/
    ADR-001-central-intelligence.md
    ADR-002-leaddesk-system-of-record.md
    ADR-003-openjarvis-integration.md
    ADR-004-local-first-ai.md
```

Update documentation whenever implementation decisions change.

---

# 27. DEFINITION OF DONE

A feature is not complete merely because its interface exists.

Every feature must include:

- Working frontend.
- Working backend.
- Real data integration.
- Input validation.
- Authorization.
- Error handling.
- Logging.
- Tests.
- Documentation.
- Appropriate empty states.
- Loading states.
- Failure states.

Do not use hardcoded mock responses in production functionality.

Use mock data only for clearly identified development and testing environments.

---

# 28. ANTIGRAVITY EXECUTION INSTRUCTIONS

This section is particularly important.

You are acting as the autonomous senior software architect, technical lead and implementation engineer for this project.

Your responsibility is to develop Jarvis end to end using the requirements above.

Follow these instructions strictly.

### A. First inspect, then implement

Do not immediately start generating source files.

First:

1. Inspect the current workspace.
2. Identify all existing repositories.
3. Identify the LeadDesk repository.
4. Understand the existing application architecture.
5. Review existing database models.
6. Review existing APIs.
7. Inspect the official OpenJarvis repository and current documentation.
8. Identify operating system and hardware capabilities.
9. Prepare a detailed implementation plan.

Do not assume LeadDesk is empty or needs rebuilding.

### B. Use Plan Mode

Before making significant changes:

- Generate an implementation plan.
- Break the work into phases.
- Identify dependencies.
- Identify integration risks.
- Identify files that will be modified.
- Identify expected database changes.
- Identify required configuration.

Use the plan to organize development work.

### C. Work incrementally

Implement one phase at a time.

For every phase:

1. Explain the intended implementation.
2. Make the changes.
3. Run relevant tests.
4. Resolve failures.
5. Update documentation.
6. Update the implementation checklist.
7. Record architectural decisions.

Do not mark a feature complete simply because code was generated.

### D. Preserve existing functionality

LeadDesk is an existing application.

Do not replace its frontend, backend, authentication, schema or business rules.

Inspect its actual capabilities and integrate with them.

If an API is missing, design the smallest compatible extension.

Run regression tests after LeadDesk changes.

### E. Prefer real functionality

Avoid placeholder implementations.

If an external integration has not been configured, display a clear setup requirement.

If a local model is unavailable, display a meaningful error and recovery instructions.

Never simulate successful task creation, email sending or automation.

### F. Maintain a development checklist

Create:

`IMPLEMENTATION_STATUS.md`

Track:

- Phase.
- Feature.
- Status.
- Files changed.
- Tests performed.
- Test results.
- Outstanding issues.
- Dependencies.
- Next actions.

Update this file continuously.

### G. Maintain an architecture decision log

Create an ADR before making significant architectural changes.

Do not silently change the foundational architecture.

### H. Autonomous execution

Continue to the next implementation task whenever dependencies are satisfied.

Do not stop after generating a plan or creating an initial dashboard.

Do not ask the user to approve ordinary implementation decisions that are already covered by this specification.

However, stop and request clarification or authorization when:

- An existing repository cannot be safely identified.
- A destructive database operation is proposed.
- Credentials or external account authorization are needed.
- A significant architectural conflict is discovered.
- A feature would require a paid service contrary to project requirements.
- An existing LeadDesk business rule is unclear and changing it could affect production data.

Do not fabricate missing credentials or configuration.

### I. Quality expectations

Write maintainable, modular, typed code.

Use:

- TypeScript strict mode.
- Dependency injection where appropriate.
- Clear service boundaries.
- Centralized error handling.
- Secure secret management.
- Consistent naming conventions.
- Automated testing.
- Database migrations.
- API documentation.

Avoid unnecessary abstractions and overengineering.

### J. Final delivery

At the end, provide:

1. Implemented features.
2. Project architecture.
3. Repository structure.
4. Setup instructions.
5. Local model installation instructions.
6. LeadDesk integration instructions.
7. Database setup instructions.
8. Voice setup instructions.
9. Test results.
10. Known limitations.
11. Outstanding work.
12. Instructions to run Jarvis.

Do not claim full completion if any required phase remains unimplemented.

---

# 29. INITIAL EXECUTION COMMAND

Start by performing a complete technical discovery of the workspace and preparing the implementation plan.

Your first response must include:

1. Repositories discovered.
2. Existing LeadDesk architecture.
3. Existing OpenJarvis compatibility findings.
4. Hardware and environment findings.
5. Architectural risks.
6. Proposed implementation sequence.
7. Files and repositories that will be affected.

Then begin Phase 0 and proceed through the roadmap.

The objective is not to produce a prototype or a static dashboard.

**The objective is to deliver a functioning, locally hosted, intelligent personal assistant with real LeadDesk integration, persistent memory, voice interaction, multi-agent capabilities, proactive scheduling and safe automation.**

---

# FINAL ARCHITECTURAL CONTRACT

These principles must remain true throughout development:

| Responsibility | Owner |
|---|---|
| Central intelligence | Jarvis |
| Reasoning and orchestration | Jarvis |
| Personal contextual memory | Jarvis |
| AI agents | Jarvis |
| Model inference | OpenJarvis + Ollama |
| Tasks | LeadDesk |
| Projects | LeadDesk |
| Reminders | LeadDesk |
| Productivity records | LeadDesk |
| Calendar events | Configured calendar provider |
| Emails | Configured email provider |
| Computer automation | Jarvis automation engine |
| Application integration | Secured APIs |

**ONE CENTRAL INTELLIGENCE.**

**MULTIPLE CONNECTED APPLICATIONS.**

**ONE UNIFIED PERSONAL PRODUCTIVITY ECOSYSTEM.**

**LOCAL-FIRST. OPEN-SOURCE. NO MANDATORY PAID AI SUBSCRIPTIONS.**
