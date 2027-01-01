-- One JSON document with the personal data of one Jarvis account. Passwords, tokens and AI keys are not included.
\set ON_ERROR_STOP on
CREATE FUNCTION pg_temp.iso(t timestamp) RETURNS text LANGUAGE sql AS $$ SELECT to_char(t, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;
WITH me AS (SELECT id FROM users WHERE lower(email) = lower(:'email'))
SELECT json_build_object(
  'source', 'jarvis',
  'version', 1,
  'items', (SELECT coalesce(json_agg(json_build_object('id', id, 'kind', kind, 'title', title, 'list', list, 'isDone', "isDone", 'doneAt', pg_temp.iso("doneAt"),
      'dueAt', pg_temp.iso("dueAt"), 'startAt', pg_temp.iso("startAt"), 'endAt', pg_temp.iso("endAt"), 'createdAt', pg_temp.iso("createdAt")) ORDER BY "createdAt"), '[]')
    FROM personal_items WHERE "userId" IN (SELECT id FROM me)),
  'routines', (SELECT coalesce(json_agg(json_build_object('id', id, 'name', name, 'time', time, 'days', days, 'steps', steps, 'isActive', "isActive", 'createdAt', pg_temp.iso("createdAt"))), '[]')
    FROM routines WHERE "userId" IN (SELECT id FROM me)),
  'routineLogs', (SELECT coalesce(json_agg(json_build_object('routineId', l."routineId", 'date', l.date, 'done', l.done)), '[]')
    FROM routine_logs l JOIN routines r ON r.id = l."routineId" WHERE r."userId" IN (SELECT id FROM me)),
  'reminders', (SELECT coalesce(json_agg(json_build_object('id', id, 'title', name, 'remindAt', pg_temp.iso(coalesce("nextRunAt", "runAt")),
      'repeatDays', split_part("cronExpr", ' ', 5),
      'repeatTime', lpad(split_part("cronExpr", ' ', 2), 2, '0') || ':' || lpad(split_part("cronExpr", ' ', 1), 2, '0'))), '[]')
    FROM scheduled_jobs WHERE "userId" IN (SELECT id FROM me) AND "jobType" = 'REMINDER' AND "isActive" AND coalesce("nextRunAt", "runAt") IS NOT NULL),
  'memories', (SELECT coalesce(json_agg(json_build_object('content', content, 'createdAt', pg_temp.iso("createdAt")) ORDER BY "createdAt"), '[]')
    FROM memories WHERE "userId" IN (SELECT id FROM me) AND NOT "isDeleted" AND ("expiresAt" IS NULL OR "expiresAt" > now())),
  'conversations', (SELECT coalesce(json_agg(json_build_object('id', c.id, 'title', c.title, 'createdAt', pg_temp.iso(c."createdAt"), 'updatedAt', pg_temp.iso(c."updatedAt"),
      'messages', (SELECT coalesce(json_agg(json_build_object('id', m.id, 'role', m.role, 'content', m.content, 'createdAt', pg_temp.iso(m."createdAt")) ORDER BY m."createdAt"), '[]')
        FROM messages m WHERE m."conversationId" = c.id AND m.role IN ('user', 'assistant')))), '[]')
    FROM conversations c WHERE :'chats' = 'yes' AND c."userId" IN (SELECT id FROM me))
) FROM me;
