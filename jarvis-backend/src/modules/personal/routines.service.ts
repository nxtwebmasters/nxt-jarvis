import crypto from 'crypto';
import { Routine } from '@prisma/client';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error';
import { matchTitles } from '../../common/text-match';
import { localDateString } from '../../common/timezone';
import { prisma } from '../../infrastructure/database/prisma';
import { nextRun } from '../../common/cron';
import { UsersService } from '../users/users.service';

export interface RoutineStep {
  id: string;
  title: string;
  minutes: number;
}

const stepSchema = z.object({
  id: z.string().max(40).optional(),
  title: z.string().trim().min(1).max(120),
  minutes: z.number().int().min(1).max(240).default(5),
});

export const routineSchema = z.object({
  name: z.string().trim().min(1).max(80),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm.'),
  /** Day-of-week part of a cron expression. */
  days: z.string().regex(/^(?:\*|[0-6](?:-[0-6])?(?:,[0-6](?:-[0-6])?)*)$/, 'Choose the days.').default('*'),
  steps: z.array(stepSchema).min(1, 'Add at least one step.').max(30),
  isActive: z.boolean().default(true),
});

export type RoutineInput = z.input<typeof routineSchema>;

/** Whether a cron day-of-week field includes the calendar date. */
export function runsOn(days: string, date: string): boolean {
  if (days === '*') return true;
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return days.split(',').some((part) => {
    const [from, to = from] = part.split('-').map(Number);
    return day >= from && day <= to;
  });
}

const stepsOf = (routine: Routine) => routine.steps as unknown as RoutineStep[];
const bareName = (name: string) => name.replace(/\broutine\b/gi, '').trim();

export class RoutinesService {
  /** Routines with their progress on a date (today when omitted). */
  static async forDate(userId: string, date?: string) {
    const { timezone } = await UsersService.getSettings(userId);
    const day = date ?? localDateString(new Date(), timezone);
    const routines = await prisma.routine.findMany({
      where: { userId },
      orderBy: { time: 'asc' },
      include: { logs: { where: { date: day } } },
    });
    return routines.map(({ logs, ...routine }) => {
      const steps = stepsOf(routine);
      const done = ((logs[0]?.done as string[]) ?? []).filter((id) => steps.some((s) => s.id === id));
      return {
        ...routine,
        steps: steps.map((s) => ({ ...s, done: done.includes(s.id) })),
        minutes: steps.reduce((sum, s) => sum + s.minutes, 0),
        dueToday: routine.isActive && runsOn(routine.days, day),
        finished: done.length === steps.length,
      };
    });
  }

  static async create(userId: string, raw: RoutineInput) {
    const input = this.normalise(raw);
    const existing = await prisma.routine.findMany({ where: { userId } });
    if (existing.some((r) => bareName(r.name).toLowerCase() === bareName(input.name).toLowerCase())) {
      throw new AppError('CONFLICT', `You already have a ${bareName(input.name).toLowerCase()} routine. Change it on the **Home** page, or say "add … to my ${bareName(input.name).toLowerCase()} routine".`, 409);
    }
    const routine = await prisma.routine.create({ data: { ...input, steps: input.steps as any, userId } });
    await this.schedule(routine);
    return routine;
  }

  static async update(userId: string, id: string, raw: RoutineInput) {
    await this.find(userId, id);
    const input = this.normalise(raw);
    const routine = await prisma.routine.update({ where: { id }, data: { ...input, steps: input.steps as any } });
    await this.schedule(routine);
    return routine;
  }

  static async remove(userId: string, id: string) {
    const routine = await this.find(userId, id);
    await prisma.routine.delete({ where: { id } });
    return routine;
  }

  static async match(userId: string, name: string) {
    const routines = (await this.forDate(userId)).map((r) => ({ ...r, title: r.name }));
    const matches = matchTitles(routines.map((r) => ({ ...r, title: bareName(r.name) })), bareName(name));
    if (matches.length === 1) return matches[0];
    const names = routines.map((r) => `- ${r.name}`).join('\n');
    throw new AppError(
      'NOT_FOUND',
      routines.length
        ? `I could not find one routine called "${name}". You have:\n\n${names}`
        : 'You have no routines yet. Try "create a morning routine at 7am with make bed, exercise and breakfast".',
      404
    );
  }

  static async addSteps(userId: string, name: string, titles: string[]) {
    const routine = await this.match(userId, name);
    return this.update(userId, routine.id, {
      ...this.asInput(routine),
      steps: [...routine.steps, ...titles.map((title) => ({ title, minutes: 5 }))],
    });
  }

  static async setTime(userId: string, name: string, time: string) {
    const routine = await this.match(userId, name);
    return this.update(userId, routine.id, { ...this.asInput(routine), time });
  }

  /** Ticks steps for today; all of them when no step is given. */
  static async check(userId: string, id: string, stepId: string | null, done: boolean) {
    const routine = await this.find(userId, id);
    const { timezone } = await UsersService.getSettings(userId);
    const date = localDateString(new Date(), timezone);
    const all = stepsOf(routine).map((s) => s.id);
    if (stepId && !all.includes(stepId)) throw new AppError('NOT_FOUND', 'That step was not found.', 404);
    const log = await prisma.routineLog.findUnique({ where: { routineId_date: { routineId: id, date } } });
    const current = new Set((log?.done as string[]) ?? []);
    for (const step of stepId ? [stepId] : all) done ? current.add(step) : current.delete(step);
    await prisma.routineLog.upsert({
      where: { routineId_date: { routineId: id, date } },
      create: { routineId: id, date, done: [...current] },
      update: { done: [...current] },
    });
    return { left: all.filter((s) => !current.has(s)).length };
  }

  private static asInput(r: RoutineInput) {
    return { name: r.name, time: r.time, days: r.days, isActive: r.isActive, steps: r.steps };
  }

  private static normalise(raw: RoutineInput) {
    const input = routineSchema.parse(raw);
    return { ...input, steps: input.steps.map((s) => ({ id: s.id ?? crypto.randomUUID(), title: s.title, minutes: s.minutes })) };
  }

  /** Keeps one scheduled job per routine, which announces it at its time. */
  private static async schedule(routine: Routine) {
    const { timezone } = await UsersService.getSettings(routine.userId);
    const [hour, minute] = routine.time.split(':').map(Number);
    const cronExpr = `${minute} ${hour} * * ${routine.days}`;
    const data = { name: routine.name, cronExpr, isActive: routine.isActive, nextRunAt: nextRun(cronExpr, timezone), payload: {} };
    const { count } = await prisma.scheduledJob.updateMany({ where: { routineId: routine.id }, data });
    if (!count) {
      await prisma.scheduledJob.create({ data: { ...data, userId: routine.userId, jobType: 'ROUTINE', routineId: routine.id } });
    }
  }

  private static async find(userId: string, id: string) {
    const routine = await prisma.routine.findFirst({ where: { id, userId } });
    if (!routine) throw new AppError('NOT_FOUND', 'That routine was not found.', 404);
    return routine;
  }
}
