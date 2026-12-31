# ADR-001: Jarvis as Central Intelligence Layer

**Status:** Accepted  
**Date:** 2026-12-31

## Context
Jarvis must unify personal AI reasoning, memory, voice, planning, and automation across multiple productivity tools, with LeadDesk as the primary task and work management system.

## Decision
Jarvis operates strictly as the **Central Intelligence Layer** (`jarvis-backend` + `jarvis-ai` + `jarvis-voice` + `jarvis-frontend`). It owns conversations, contextual memory, agent orchestration, tool routing, scheduling, and user approvals. It does not own operational work records.

## Consequences
- Clean separation between intelligence/orchestration and domain systems of record.
- All external actions are mediated through a server-side Tool Registry with Zod validation and audit logging.
