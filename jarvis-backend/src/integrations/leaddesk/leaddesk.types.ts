export type LeadDeskTaskStatus =
  | 'INBOX'
  | 'PLANNED'
  | 'IN_PROGRESS'
  | 'WAITING'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'ARCHIVED';

export type LeadDeskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type LeadDeskTaskType = 'TASK' | 'DELEGATED' | 'FOLLOW_UP' | 'PERSONAL';

export interface LeadDeskTask {
  id: string;
  title: string;
  description?: string | null;
  status: LeadDeskTaskStatus;
  priority: LeadDeskPriority;
  type: LeadDeskTaskType;
  dueAt?: string | null;
  completedAt?: string | null;
  workspaceId?: string | null;
  orgId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LeadDeskFollowUp {
  id: string;
  contactName: string;
  organization?: string | null;
  subject: string;
  status: 'OPEN' | 'WAITING' | 'COMPLETED' | 'CANCELLED';
  nextFollowUpAt: string;
}

export interface LeadDeskCalendarEvent {
  id: string;
  title: string;
  description?: string | null;
  eventType?: 'MEETING' | 'PERSONAL' | 'TASK' | 'REMINDER' | 'OTHER';
  /** Set on listed events, where task deadlines and follow-ups are included. */
  type?: 'MEETING' | 'TASK' | 'FOLLOW_UP' | 'PERSONAL';
  startAt: string;
  endAt?: string | null;
  allDay: boolean;
}

export interface LeadDeskCredentials {
  apiUrl: string;
  extensionToken: string;
  orgId?: string;
}
