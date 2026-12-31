import { z } from 'zod';
import { LeadDeskService } from './leaddesk.service';
import { createLeadDeskFollowUpSchema, createLeadDeskTaskSchema, updateLeadDeskTaskSchema } from './leaddesk.schemas';

export interface LeadDeskToolDef {
  name: string;
  description: string;
  requiresApproval: boolean;
  inputSchema: z.ZodTypeAny;
  execute: (userId: string, args: any) => Promise<unknown>;
}

export const leadDeskTools: LeadDeskToolDef[] = [
  {
    name: 'leaddesk.tasks.list',
    description: 'Retrieve authoritative tasks from LeadDesk, optionally filtered by status or priority.',
    requiresApproval: false,
    inputSchema: z.object({
      status: z.string().optional(),
      priority: z.string().optional(),
    }),
    execute: (userId, args) => LeadDeskService.listTasks(userId, args),
  },
  {
    name: 'leaddesk.tasks.create',
    description: 'Create a new task in LeadDesk (authoritative system of record).',
    requiresApproval: false,
    inputSchema: createLeadDeskTaskSchema,
    execute: (userId, args) => LeadDeskService.createTask(userId, args),
  },
  {
    name: 'leaddesk.tasks.update',
    description: 'Update an existing task in LeadDesk (title, status, priority, dueAt).',
    requiresApproval: false,
    inputSchema: z.object({
      taskId: z.string().uuid(),
      patch: updateLeadDeskTaskSchema,
    }),
    execute: (userId, args) => LeadDeskService.updateTask(userId, args.taskId, args.patch),
  },
  {
    name: 'leaddesk.followups.list',
    description: 'Retrieve open and waiting follow-ups from LeadDesk.',
    requiresApproval: false,
    inputSchema: z.object({}),
    execute: (userId) => LeadDeskService.listFollowUps(userId),
  },
  {
    name: 'leaddesk.followups.create',
    description: 'Create a follow-up reminder in LeadDesk.',
    requiresApproval: false,
    inputSchema: createLeadDeskFollowUpSchema,
    execute: (userId, args) => LeadDeskService.createFollowUp(userId, args),
  },
  {
    name: 'leaddesk.overview',
    description: 'Retrieve executive My Day overview and productivity metrics from LeadDesk.',
    requiresApproval: false,
    inputSchema: z.object({}),
    execute: (userId) => LeadDeskService.getOverview(userId),
  },
];
