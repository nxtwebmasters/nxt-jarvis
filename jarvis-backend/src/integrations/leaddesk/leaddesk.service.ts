import { prisma } from '../../infrastructure/database/prisma';
import { LeadDeskAuth } from './leaddesk.auth';
import { LeadDeskClient } from './leaddesk.client';
import { LeadDeskCalendarEvent, LeadDeskFollowUp, LeadDeskTask } from './leaddesk.types';

async function audit(userId: string, action: string, resource: string, resourceId?: string, details?: unknown) {
  await prisma.auditLog.create({
    data: {
      userId,
      action,
      resource,
      resourceId,
      details: details as any,
    },
  });
}

export class LeadDeskService {
  private static async clientFor(userId: string): Promise<LeadDeskClient> {
    const creds = await LeadDeskAuth.getCredentials(userId);
    return new LeadDeskClient(creds);
  }

  static async getOverview(userId: string) {
    const client = await this.clientFor(userId);
    const [metrics, myDay] = await Promise.all([
      client.request('GET', '/dashboard'),
      client.request('GET', '/dashboard/my-day'),
    ]);
    return { metrics, myDay };
  }

  static async listTasks(userId: string, query?: { status?: string; priority?: string }) {
    const client = await this.clientFor(userId);
    const params = new URLSearchParams();
    if (query?.status) params.set('status', query.status);
    if (query?.priority) params.set('priority', query.priority);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const data = await client.request<{ tasks: LeadDeskTask[] }>('GET', `/tasks${qs}`);
    return data.tasks ?? [];
  }

  static async createTask(userId: string, payload: Record<string, unknown>) {
    const client = await this.clientFor(userId);
    const data = await client.request<{ task: LeadDeskTask }>('POST', '/tasks', payload);
    await audit(userId, 'LEADDESK_TASK_CREATE', 'leaddesk_task', data.task?.id, payload);
    return data.task;
  }

  static async updateTask(userId: string, taskId: string, payload: Record<string, unknown>) {
    const client = await this.clientFor(userId);
    const data = await client.request<{ task: LeadDeskTask }>('PATCH', `/tasks/${taskId}`, payload);
    await audit(userId, 'LEADDESK_TASK_UPDATE', 'leaddesk_task', taskId, payload);
    return data.task;
  }

  static async listFollowUps(userId: string) {
    const client = await this.clientFor(userId);
    const data = await client.request<{ followUps: LeadDeskFollowUp[] }>('GET', '/followups');
    return data.followUps ?? [];
  }

  static async createFollowUp(userId: string, payload: Record<string, unknown>) {
    const client = await this.clientFor(userId);
    const data = await client.request<{ followUp: LeadDeskFollowUp }>('POST', '/followups', payload);
    await audit(userId, 'LEADDESK_FOLLOWUP_CREATE', 'leaddesk_followup', data.followUp?.id, payload);
    return data.followUp;
  }

  static async listCalendarEvents(userId: string) {
    const client = await this.clientFor(userId);
    const data = await client.request<{ events: LeadDeskCalendarEvent[] }>('GET', '/calendar/events');
    return data.events ?? [];
  }

  static async createCalendarEvent(userId: string, payload: Record<string, unknown>) {
    const client = await this.clientFor(userId);
    const data = await client.request<{ event: LeadDeskCalendarEvent }>('POST', '/calendar/events', payload);
    await audit(userId, 'LEADDESK_CALENDAR_CREATE', 'leaddesk_calendar_event', data.event?.id, payload);
    return data.event;
  }

  static async listWorkspaces(userId: string) {
    const client = await this.clientFor(userId);
    const orgs = await client.request<any>('GET', '/orgs/my');
    return orgs;
  }

  static async getWeeklyReport(userId: string) {
    const client = await this.clientFor(userId);
    return client.request('GET', '/reports/weekly');
  }

  static async search(userId: string, query: string) {
    const client = await this.clientFor(userId);
    return client.request('GET', `/search?q=${encodeURIComponent(query)}`);
  }
}
