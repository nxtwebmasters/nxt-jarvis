import { afterEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/infrastructure/database/prisma';
import { AssistantService } from '../src/modules/assistant/assistant.service';

describe('chat history sent to the model', () => {
  afterEach(() => vi.restoreAllMocks());

  it('keeps the newest messages, oldest first', async () => {
    const all = Array.from({ length: 40 }, (_, i) => ({ content: `m${i}`, createdAt: new Date(i * 1000) }));
    vi.spyOn(prisma.message, 'findMany').mockImplementation(((args: any) => {
      const dir = args.orderBy.createdAt === 'desc' ? -1 : 1;
      const sorted = [...all].sort((a, b) => dir * (a.createdAt.getTime() - b.createdAt.getTime()));
      return Promise.resolve(sorted.slice(0, args.take));
    }) as any);

    const history = await AssistantService.loadRecentHistory('c');
    expect(history).toHaveLength(24);
    expect(history[0].content).toBe('m16');
    expect(history[23].content).toBe('m39');
  });
});
