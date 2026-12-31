# ADR-005: Optional Cloud Models

**Status:** Accepted
**Date:** 2027-01-01

## Context
The models that run at a usable speed on the target PC are small. The user asked to connect Claude, OpenAI, Gemini or any other
available API, for better answers and for when no local model is available. ADR-004 left cloud providers disabled.

## Decision
1. Local models stay the default. A cloud service is used only after the user connects it with their own key.
2. Three adapters cover all services (`jarvis-backend/src/modules/models/cloud/`):
   - Claude through the official SDK.
   - OpenAI through the Responses API, because its current models do not accept tools together with reasoning in Chat Completions. Requests set `store: false`.
   - Gemini, Groq, OpenRouter and custom addresses through OpenAI-compatible Chat Completions.
3. `ModelPlan` decides who answers. If the chosen model fails before saying anything, another may step in, and the reply says so. Local to cloud
   needs the fallback option, which the user can turn off.
4. Rules still recognise clear commands first. A cloud model may choose a tool, but every change it chooses needs approval.
5. Embeddings, speech recognition and speech always stay local.

## Consequences
- The user's message, recent conversation and matching memories reach the chosen service. The UI and guide say so.
- Costs are between the user and the service. Jarvis does not track or limit spending.
- Claude Opus 5.6, the suggested Claude model, requires Anthropic's 30-day data retention.
