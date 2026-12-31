import { z } from 'zod';

export const createConversationSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  agentName: z.string().min(1).max(100).default('personal-assistant'),
  modelName: z.string().optional(),
});

export const updateConversationSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  isPinned: z.boolean().optional(),
  agentName: z.string().min(1).max(100).optional(),
  modelName: z.string().optional(),
});

export const messageFeedbackSchema = z.object({
  score: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
});
