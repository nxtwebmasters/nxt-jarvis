import { MemoryCategory, Prisma } from '@prisma/client';
import { prisma } from '../../infrastructure/database/prisma';
import { openJarvisProvider } from '../models/openjarvis.provider';
import { AppError } from '../../common/errors/app-error';

const SENSITIVE_PATTERN = /(password\s*[:=]|api[_-]?key\s*[:=]|secret\s*[:=]|Bearer\s+[A-Za-z0-9._-]{16,}|ldext_[A-Za-z0-9]+)/i;
// Measured with nomic-embed-text: related questions score above this and unrelated ones below.
const RELEVANT_SIMILARITY = 0.6;

export class MemoryService {
  static assertSafeContent(content: string): void {
    if (SENSITIVE_PATTERN.test(content)) {
      throw new AppError(
        'PRIVACY_VIOLATION',
        'Secrets, passwords, or authentication tokens must not be stored in personal memory.',
        400
      );
    }
  }

  static async create(
    userId: string,
    input: {
      category: MemoryCategory;
      content: string;
      source?: string;
      importance?: number;
      externalRef?: string;
      expiresAt?: string;
    }
  ) {
    const trimmed = input.content.trim();
    this.assertSafeContent(trimmed);

    // Duplicate detection
    const duplicate = await prisma.memory.findFirst({
      where: {
        userId,
        isDeleted: false,
        content: { equals: trimmed, mode: 'insensitive' },
      },
    });
    if (duplicate) {
      return { memory: duplicate, deduplicated: true };
    }

    const memory = await prisma.memory.create({
      data: {
        userId,
        category: input.category,
        content: trimmed,
        source: input.source ?? 'user',
        importance: input.importance ?? 0.5,
        externalRef: input.externalRef,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      },
    });

    // Best-effort local embedding via Ollama
    await this.updateEmbedding(memory.id, trimmed);

    return { memory, deduplicated: false };
  }

  static async list(userId: string, category?: MemoryCategory) {
    return prisma.memory.findMany({
      where: {
        userId,
        isDeleted: false,
        ...(category ? { category } : {}),
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: [{ importance: 'desc' }, { updatedAt: 'desc' }],
      take: 100,
    });
  }

  static async search(userId: string, query: string, category?: MemoryCategory, limit = 10) {
    let queryEmbedding: number[] | null = null;
    try {
      const vec = await openJarvisProvider.embed(`search_query: ${query}`);
      if (vec.length === 768) {
        queryEmbedding = vec;
      }
    } catch {
      queryEmbedding = null;
    }

    if (queryEmbedding) {
      const vectorLiteral = `[${queryEmbedding.join(',')}]`;
      const categoryClause = category ? Prisma.sql`AND category = ${category}::"MemoryCategory"` : Prisma.empty;
      const rows = await prisma.$queryRaw<
        Array<{
          id: string;
          category: string;
          content: string;
          source: string | null;
          importance: number;
          externalRef: string | null;
          createdAt: Date;
          score: number;
          similarity: number;
        }>
      >`
        SELECT
          id,
          category::text,
          content,
          source,
          importance,
          "externalRef",
          "createdAt",
          COALESCE(1 - (embedding <=> ${vectorLiteral}::vector), 0) AS similarity,
          (
            COALESCE(1 - (embedding <=> ${vectorLiteral}::vector), 0) * 0.7
            + CASE WHEN content ILIKE ${'%' + query + '%'} THEN 0.2 ELSE 0 END
            + (importance * 0.1)
          ) AS score
        FROM memories
        WHERE "userId" = ${userId}::uuid
          AND "isDeleted" = false
          AND ("expiresAt" IS NULL OR "expiresAt" > NOW())
          ${categoryClause}
        ORDER BY score DESC
        LIMIT ${limit}
      `;
      return { mode: 'hybrid_pgvector', results: rows };
    }

    // Keyword fallback when embedding runtime is offline
    const rows = await prisma.memory.findMany({
      where: {
        userId,
        isDeleted: false,
        ...(category ? { category } : {}),
        content: { contains: query, mode: 'insensitive' },
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: [{ importance: 'desc' }, { updatedAt: 'desc' }],
      take: limit,
    });
    return { mode: 'keyword_fallback', results: rows };
  }

  /** Only memories that are actually about the text, for answering questions and informing replies. */
  static async relevant(userId: string, text: string, limit: number) {
    const { mode, results } = await this.search(userId, text, undefined, limit);
    if (mode === 'keyword_fallback') return results;
    return (results as Array<{ content: string; similarity: number }>).filter((m) => m.similarity >= RELEVANT_SIMILARITY);
  }

  static async update(
    userId: string,
    id: string,
    data: { category?: MemoryCategory; content?: string; importance?: number }
  ) {
    const existing = await prisma.memory.findFirst({ where: { id, userId, isDeleted: false } });
    if (!existing) {
      throw new AppError('NOT_FOUND', 'Memory not found.', 404);
    }
    if (data.content) {
      this.assertSafeContent(data.content);
    }

    const updated = await prisma.memory.update({
      where: { id },
      data,
    });

    if (data.content) {
      await this.updateEmbedding(id, data.content);
    }
    return updated;
  }

  static async remove(userId: string, id: string) {
    const existing = await prisma.memory.findFirst({ where: { id, userId, isDeleted: false } });
    if (!existing) {
      throw new AppError('NOT_FOUND', 'Memory not found.', 404);
    }
    await prisma.memory.update({
      where: { id },
      data: { isDeleted: true },
    });
    return { deleted: true };
  }

  private static async updateEmbedding(memoryId: string, text: string): Promise<void> {
    try {
      const vec = await openJarvisProvider.embed(`search_document: ${text}`);
      if (vec.length === 768) {
        const vectorLiteral = `[${vec.join(',')}]`;
        await prisma.$executeRaw`
          UPDATE memories SET embedding = ${vectorLiteral}::vector WHERE id = ${memoryId}::uuid
        `;
      }
    } catch {
      // Embedding generation is best-effort; keyword search still works offline.
    }
  }
}
