import { PersonalItem } from '@prisma/client';
import { z } from 'zod';
import { AppError } from '../../common/errors/app-error';
import { matchTitles, words } from '../../common/text-match';
import { prisma } from '../../infrastructure/database/prisma';

export const itemSchema = z
  .object({
    kind: z.enum(['TODO', 'LIST_ITEM', 'EVENT']),
    title: z.string().trim().min(1).max(300),
    list: z.string().trim().min(1).max(60).optional(),
    dueAt: z.string().datetime().nullish(),
    startAt: z.string().datetime().nullish(),
    endAt: z.string().datetime().nullish(),
  })
  .refine((i) => i.kind !== 'LIST_ITEM' || i.list, 'Choose a list.')
  .refine((i) => i.kind !== 'EVENT' || i.startAt, 'Choose when the event starts.')
  .refine((i) => !i.startAt || !i.endAt || i.endAt > i.startAt, 'It must end after it starts.');

export const itemPatchSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  isDone: z.boolean().optional(),
  dueAt: z.string().datetime().nullable().optional(),
});

export const listKey = (name: string) => name.toLowerCase().replace(/\bgrocer(?:y|ies)\b/, 'shopping').trim();

/**
 * Home and personal life: to-dos, lists and events. Work tasks belong to LeadDesk and are never copied here.
 */
export class PersonalService {
  static openTodos(userId: string) {
    return prisma.personalItem.findMany({
      where: { userId, kind: 'TODO', isDone: false },
      orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      take: 200,
    });
  }

  static doneSince(userId: string, since: Date) {
    return prisma.personalItem.findMany({ where: { userId, kind: 'TODO', isDone: true, doneAt: { gte: since } } });
  }

  /** Personal events, and to-dos the user has given a time by approving a plan. */
  static eventsBetween(userId: string, from: Date, to: Date) {
    return prisma.personalItem.findMany({
      where: { userId, kind: { in: ['EVENT', 'TODO'] }, isDone: false, startAt: { gte: from, lt: to } },
      orderBy: { startAt: 'asc' },
      take: 200,
    });
  }

  static async everything(userId: string) {
    const items = await prisma.personalItem.findMany({
      where: {
        userId,
        OR: [
          { kind: { in: ['TODO', 'LIST_ITEM'] }, isDone: false },
          { kind: { in: ['TODO', 'LIST_ITEM'] }, doneAt: { gte: new Date(Date.now() - 24 * 3_600_000) } },
          { kind: 'EVENT', startAt: { gte: new Date(Date.now() - 24 * 3_600_000) } },
        ],
      },
      orderBy: [{ isDone: 'asc' }, { dueAt: { sort: 'asc', nulls: 'last' } }, { startAt: 'asc' }, { createdAt: 'asc' }],
      take: 500,
    });
    return {
      todos: items.filter((i) => i.kind === 'TODO'),
      listItems: items.filter((i) => i.kind === 'LIST_ITEM'),
      events: items.filter((i) => i.kind === 'EVENT'),
    };
  }

  static create(userId: string, input: z.infer<typeof itemSchema>) {
    return prisma.personalItem.create({
      data: { ...input, list: input.kind === 'LIST_ITEM' ? listKey(input.list!) : null, userId },
    });
  }

  static async update(userId: string, id: string, input: z.infer<typeof itemPatchSchema>) {
    await this.find(userId, id);
    const done = input.isDone === undefined ? {} : { doneAt: input.isDone ? new Date() : null };
    return prisma.personalItem.update({ where: { id }, data: { ...input, ...done } });
  }

  static async remove(userId: string, id: string) {
    const item = await this.find(userId, id);
    await prisma.personalItem.delete({ where: { id } });
    return item;
  }

  static async addToList(userId: string, list: string, titles: string[]) {
    const key = listKey(list);
    const open = await this.listItems(userId, key);
    const has = (title: string) => open.some((i) => words(i.title).join(' ') === words(title).join(' '));
    const added = titles.filter((t) => !has(t));
    if (added.length) {
      await prisma.personalItem.createMany({ data: added.map((title) => ({ userId, kind: 'LIST_ITEM' as const, list: key, title })) });
    }
    return { list: key, added, already: titles.filter(has), items: await this.listItems(userId, key) };
  }

  /** Open items on one list, or on all of them. */
  static listItems(userId: string, list?: string) {
    return prisma.personalItem.findMany({
      where: { userId, kind: 'LIST_ITEM', isDone: false, ...(list ? { list: listKey(list) } : {}) },
      orderBy: [{ list: 'asc' }, { createdAt: 'asc' }],
      take: 300,
    });
  }

  static async checkOff(userId: string, list: string, titles: string[]) {
    const open = await this.listItems(userId, list);
    const found: PersonalItem[] = [];
    const missing: string[] = [];
    for (const title of titles) {
      const matches = matchTitles(open, title);
      if (matches.length === 1) found.push(matches[0]);
      else missing.push(title);
    }
    await prisma.personalItem.updateMany({
      where: { userId, id: { in: found.map((i) => i.id) } },
      data: { isDone: true, doneAt: new Date() },
    });
    return { list: listKey(list), done: found.map((i) => i.title), missing, left: open.length - new Set(found.map((i) => i.id)).size };
  }

  static async clearList(userId: string, list: string) {
    const { count } = await prisma.personalItem.deleteMany({ where: { userId, kind: 'LIST_ITEM', list: listKey(list) } });
    return { list: listKey(list), count };
  }

  private static async find(userId: string, id: string) {
    const item = await prisma.personalItem.findFirst({ where: { id, userId } });
    if (!item) throw new AppError('NOT_FOUND', 'That item was not found.', 404);
    return item;
  }
}
