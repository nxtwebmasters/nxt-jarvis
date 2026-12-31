# ADR-002: LeadDesk as Authoritative System of Record

**Status:** Accepted  
**Date:** 2026-12-31

## Context
Inspection of `lead-desk/leaddesk-backend` confirms a mature Express + Prisma + PostgreSQL application already managing `Task`, `Subtask`, `Workspace`, `FollowUp`, `Reminder`, `CalendarEvent`, `InboxItem`, `Meeting`, `Decision`, `Note`, `Contact`, and `AppNotification` with JWT + `ldext_*` extension-token authentication and multi-tenant RBAC.

## Decision
1. LeadDesk remains the sole authoritative system of record for all work, task, workspace, follow-up, and productivity data.
2. Jarvis will integrate exclusively through a dedicated `jarvis-backend/src/integrations/leaddesk/` connector using existing `/api/v1/*` endpoints and `x-extension-token` / JWT + `x-org-id` headers.
3. Jarvis will never duplicate LeadDesk operational tables in its own PostgreSQL database. It may store only lightweight `operational_references` (entity type, LeadDesk UUID, label).
4. LeadDesk code will not be modified unless a critical integration gap (e.g., standalone reminder endpoint) is documented and covered by regression tests.

## Consequences
- LeadDesk remains 100% functional when Jarvis is offline.
- Zero split-brain or sync-conflict bugs between Jarvis and LeadDesk.
