import { AppError } from '../../common/errors/app-error';
import { localDateString } from '../../common/timezone';
import { LeadDeskService } from './leaddesk.service';
import { LeadDeskTask } from './leaddesk.types';

export type TaskFilter = 'open' | 'overdue' | 'today' | 'completed';

const CLOSED = ['COMPLETED', 'CANCELLED', 'ARCHIVED'];
const PRIORITY_WEIGHT = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 } as const;
const STOP_WORDS = new Set(['the', 'a', 'an', 'my', 'to', 'of', 'for', 'and', 'on', 'in', 'with', 'task']);

export const isOpen = (t: LeadDeskTask) => !CLOSED.includes(t.status);

export function scoreTask(task: LeadDeskTask, now = new Date()): number {
  let score = (PRIORITY_WEIGHT[task.priority] ?? 2) * 25;
  if (task.dueAt) {
    const hours = (new Date(task.dueAt).getTime() - now.getTime()) / 3_600_000;
    if (hours < 0) score += 60;
    else if (hours <= 24) score += 40;
    else if (hours <= 72) score += 15;
  }
  if (task.status === 'IN_PROGRESS') score += 10;
  return score;
}

const words = (s: string) =>
  s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w && !STOP_WORDS.has(w));

export function selectTasks(
  tasks: LeadDeskTask[],
  options: { filter: TaskFilter; priority?: string; query?: string },
  timezone: string,
  now = new Date()
): LeadDeskTask[] {
  const today = localDateString(now, timezone);
  const wanted = options.query ? words(options.query) : [];
  return tasks
    .filter((t) => {
      if (options.priority && t.priority !== options.priority) return false;
      if (wanted.length) {
        const text = words(`${t.title} ${t.description ?? ''}`).join(' ');
        if (!wanted.every((w) => text.includes(w))) return false;
      }
      if (options.filter === 'completed') return t.status === 'COMPLETED';
      if (!isOpen(t)) return false;
      if (options.filter === 'overdue') return Boolean(t.dueAt && new Date(t.dueAt) < now);
      if (options.filter === 'today') return Boolean(t.dueAt && localDateString(new Date(t.dueAt), timezone) <= today);
      return true;
    })
    .sort((a, b) => scoreTask(b, now) - scoreTask(a, now));
}

/** Finds the one open task the user means, or explains why it cannot. */
export function matchTask(tasks: LeadDeskTask[], description: string): LeadDeskTask {
  const wanted = words(description);
  const open = tasks.filter(isOpen);
  const exact = open.filter((t) => words(t.title).join(' ') === wanted.join(' '));
  const matches = exact.length ? exact : open.filter((t) => wanted.length && wanted.every((w) => words(t.title).includes(w)));
  if (matches.length === 1) return matches[0];
  if (!matches.length) {
    throw new AppError('TASK_NOT_FOUND', `I could not find an open LeadDesk task matching "${description}". Nothing was changed.`, 404);
  }
  const names = matches.slice(0, 5).map((t) => `- ${t.title}`).join('\n');
  throw new AppError('TASK_AMBIGUOUS', `More than one open task matches "${description}". Nothing was changed. Which one do you mean?\n\n${names}`, 409);
}

export async function changeTask(userId: string, description: string, patch: Record<string, unknown>) {
  const task = matchTask(await LeadDeskService.listTasks(userId), description);
  return LeadDeskService.updateTask(userId, task.id, patch);
}
