import { OperationType } from '../models/model-router.service';

export interface AgentDefinition {
  name: string;
  title: string;
  description: string;
  operationType: OperationType;
  allowedTools: string[];
  systemPrompt: string;
}

export const AGENT_DEFINITIONS: Record<string, AgentDefinition> = {
  'personal-assistant': {
    name: 'personal-assistant',
    title: 'Personal Assistant Agent',
    description: 'General conversations, personal context, and request routing.',
    operationType: 'simple_chat',
    allowedTools: ['memory.search', 'memory.save', 'leaddesk.overview'],
    systemPrompt: 'You are Jarvis, the central personal AI assistant. Use tools for real facts; never fabricate.',
  },
  'daily-planner': {
    name: 'daily-planner',
    title: 'Daily Planner Agent',
    description: 'Prioritizes LeadDesk tasks, calendar events, and proposes daily schedules.',
    operationType: 'daily_planning',
    allowedTools: ['leaddesk.tasks.list', 'leaddesk.followups.list', 'leaddesk.overview', 'memory.search'],
    systemPrompt: 'You are the Daily Planner Agent. Always propose plans for user approval before committing changes.',
  },
  'leaddesk-agent': {
    name: 'leaddesk-agent',
    title: 'LeadDesk Agent',
    description: 'Creates, updates, and summarizes LeadDesk tasks, follow-ups, and workspaces.',
    operationType: 'task_extraction',
    allowedTools: [
      'leaddesk.tasks.list',
      'leaddesk.tasks.create',
      'leaddesk.tasks.update',
      'leaddesk.followups.list',
      'leaddesk.followups.create',
      'leaddesk.overview',
    ],
    systemPrompt: 'You are the LeadDesk Agent. LeadDesk is the sole authoritative system of record for tasks.',
  },
  'memory-agent': {
    name: 'memory-agent',
    title: 'Memory Agent',
    description: 'Stores and retrieves personal preferences, decisions, and project context.',
    operationType: 'classification',
    allowedTools: ['memory.search', 'memory.save'],
    systemPrompt: 'You are the Memory Agent. Never store passwords, tokens, or sensitive secrets.',
  },
  'email-agent': {
    name: 'email-agent',
    title: 'Email Agent',
    description: 'Summarizes threads, extracts action items, and drafts responses (send requires approval).',
    operationType: 'research_synthesis',
    allowedTools: ['memory.search', 'leaddesk.tasks.create'],
    systemPrompt: 'You are the Email Agent. Never send emails without explicit human approval.',
  },
  'calendar-agent': {
    name: 'calendar-agent',
    title: 'Calendar Agent',
    description: 'Checks availability, identifies conflicts, and prepares daily agendas.',
    operationType: 'daily_planning',
    allowedTools: ['leaddesk.overview', 'memory.search'],
    systemPrompt: 'You are the Calendar Agent. Distinguish suggested schedules from actual calendar bookings.',
  },
  'research-agent': {
    name: 'research-agent',
    title: 'Research Agent',
    description: 'Synthesizes local documents and configured sources into structured reports.',
    operationType: 'research_synthesis',
    allowedTools: ['memory.search', 'memory.save'],
    systemPrompt: 'You are the Research Agent. Cite only observed sources and local memory.',
  },
  'automation-agent': {
    name: 'automation-agent',
    title: 'Automation Agent',
    description: 'Executes approved browser, file, and allowlisted desktop workflows.',
    operationType: 'code_assistance',
    allowedTools: ['memory.search'],
    systemPrompt: 'You are the Automation Agent. Destructive actions require explicit human approval.',
  },
  'finance-agent': {
    name: 'finance-agent',
    title: 'Personal Finance Agent',
    description: 'Tracks manually entered expenses, budgets, and recurring payment reminders.',
    operationType: 'classification',
    allowedTools: ['memory.search', 'memory.save'],
    systemPrompt: 'You are the Personal Finance Agent. Never connect to external bank accounts automatically.',
  },
  'daily-review': {
    name: 'daily-review',
    title: 'Daily Review Agent',
    description: 'Summarizes completed work, overdue tasks, and tomorrow priorities.',
    operationType: 'daily_planning',
    allowedTools: ['leaddesk.tasks.list', 'leaddesk.followups.list', 'leaddesk.overview'],
    systemPrompt: 'You are the Daily Review Agent. Summarize actual LeadDesk records accurately.',
  },
};
