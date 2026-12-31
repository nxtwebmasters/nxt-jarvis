import { z } from 'zod';

export const memoryCategorySchema = z.enum(['SHORT_TERM', 'LONG_TERM', 'PROJECT', 'OPERATIONAL_REF']);

export const createMemorySchema = z.object({
  category: memoryCategorySchema.default('LONG_TERM'),
  content: z.string().min(1).max(10000),
  source: z.string().max(200).optional(),
  importance: z.number().min(0).max(1).default(0.5),
  externalRef: z.string().max(200).optional(),
  expiresAt: z.string().datetime().optional(),
});

export const updateMemorySchema = z.object({
  category: memoryCategorySchema.optional(),
  content: z.string().min(1).max(10000).optional(),
  importance: z.number().min(0).max(1).optional(),
});

export const searchMemorySchema = z.object({
  query: z.string().min(1),
  category: memoryCategorySchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});
