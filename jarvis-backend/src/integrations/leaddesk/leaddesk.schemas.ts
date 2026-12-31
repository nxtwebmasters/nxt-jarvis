import { z } from 'zod';

export const leadDeskConfigSchema = z.object({
  apiUrl: z.string().url().optional(),
  extensionToken: z.string().min(8),
  orgId: z.string().uuid().optional(),
});

export const createLeadDeskTaskSchema = z.object({
  title: z.string().min(1).max(300),
  description: z.string().optional(),
  status: z.enum(['INBOX', 'PLANNED', 'IN_PROGRESS', 'WAITING', 'COMPLETED', 'CANCELLED', 'ARCHIVED']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  type: z.enum(['TASK', 'DELEGATED', 'FOLLOW_UP', 'PERSONAL']).optional(),
  dueAt: z.string().optional(),
  workspaceId: z.string().uuid().optional(),
});

export const updateLeadDeskTaskSchema = z.object({
  title: z.string().min(1).max(300).optional(),
  description: z.string().optional(),
  status: z.enum(['INBOX', 'PLANNED', 'IN_PROGRESS', 'WAITING', 'COMPLETED', 'CANCELLED', 'ARCHIVED']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  dueAt: z.string().nullable().optional(),
});

export const createLeadDeskFollowUpSchema = z.object({
  contactName: z.string().min(1),
  subject: z.string().min(1),
  nextFollowUpAt: z.string().min(1),
  context: z.string().optional(),
  taskId: z.string().uuid().optional(),
});

export const createLeadDeskCalendarEventSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  eventType: z.enum(['MEETING', 'PERSONAL', 'TASK', 'REMINDER', 'OTHER']).default('MEETING'),
  startAt: z.string().min(1),
  endAt: z.string().optional(),
  allDay: z.boolean().default(false),
});
