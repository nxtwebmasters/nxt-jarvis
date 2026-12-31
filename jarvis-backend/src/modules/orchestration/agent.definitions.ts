import { OperationType } from '../models/model-router.service';

export interface AgentDefinition {
  name: string;
  title: string;
  description: string;
  operationType: OperationType;
  allowedTools: string[];
  systemPrompt: string;
}

const agents: AgentDefinition[] = [
  {
    name: 'personal-assistant',
    title: 'Personal Assistant',
    description: 'General help, plus your tasks, reminders, calendar and memory.',
    operationType: 'simple_chat',
    allowedTools: [
      'leaddesk.tasks.list',
      'leaddesk.tasks.create',
      'leaddesk.tasks.complete',
      'leaddesk.tasks.change',
      'leaddesk.followups.list',
      'leaddesk.followups.create',
      'planner.propose',
      'planner.briefing',
      'planner.evening_review',
      'planner.weekly_review',
      'calendar.list',
      'calendar.create',
      'reminders.create',
      'reminders.list',
      'memory.search',
      'memory.save',
      'conversations.search',
    ],
    systemPrompt: '',
  },
  {
    name: 'daily-planner',
    title: 'Daily Planner',
    description: 'Builds a schedule and briefing from your LeadDesk tasks and calendar.',
    operationType: 'daily_planning',
    allowedTools: ['planner.propose', 'planner.briefing', 'leaddesk.tasks.list', 'calendar.list'],
    systemPrompt: 'Help the user plan their time: priorities, focus blocks, breaks and trade-offs.',
  },
  {
    name: 'leaddesk-agent',
    title: 'LeadDesk',
    description: 'Lists, creates, completes and changes LeadDesk tasks and follow-ups.',
    operationType: 'task_extraction',
    allowedTools: [
      'leaddesk.tasks.list',
      'leaddesk.tasks.create',
      'leaddesk.tasks.complete',
      'leaddesk.tasks.change',
      'leaddesk.followups.list',
      'leaddesk.followups.create',
    ],
    systemPrompt: 'Help the user manage work in LeadDesk, the system of record for their tasks.',
  },
  {
    name: 'memory-agent',
    title: 'Memory',
    description: 'Saves and finds facts, preferences and earlier conversations.',
    operationType: 'classification',
    allowedTools: ['memory.search', 'memory.save', 'conversations.search'],
    systemPrompt: 'Help the user recall what they asked you to remember. Never ask for passwords or tokens.',
  },
  {
    name: 'calendar-agent',
    title: 'Calendar',
    description: 'Shows your LeadDesk calendar and books events once you confirm.',
    operationType: 'daily_planning',
    allowedTools: ['calendar.list', 'calendar.create', 'planner.propose', 'reminders.create', 'reminders.list'],
    systemPrompt: 'Help the user with their calendar.',
  },
  {
    name: 'daily-review',
    title: 'Daily Review',
    description: 'Reviews what you finished today or this week, and what is left.',
    operationType: 'daily_planning',
    allowedTools: ['planner.evening_review', 'planner.weekly_review', 'leaddesk.tasks.list'],
    systemPrompt: 'Help the user reflect on their work and decide what to do next.',
  },
  {
    name: 'email-agent',
    title: 'Email Drafts',
    description: 'Writes and improves emails from text you paste in. It cannot read or send mail.',
    operationType: 'research_synthesis',
    allowedTools: ['memory.search'],
    systemPrompt:
      'Write clear, polite emails, or summarise ones the user pastes in. Give only the email, ready to copy. Use placeholders in [brackets] for facts you do not have.',
  },
  {
    name: 'research-agent',
    title: 'Research & Summaries',
    description: 'Explains topics and summarises text you paste in. It has no internet access.',
    operationType: 'research_synthesis',
    allowedTools: ['memory.search', 'conversations.search'],
    systemPrompt:
      'Give structured explanations and summaries with short headings. Say so when you are unsure, and never invent sources or links.',
  },
  {
    name: 'finance-agent',
    title: 'Personal Finance',
    description: 'Helps with budgets and sums you type in. It has no access to accounts.',
    operationType: 'classification',
    allowedTools: ['memory.search', 'memory.save', 'reminders.create', 'reminders.list'],
    systemPrompt: 'Help with personal budgeting using only the figures the user gives. Show the arithmetic.',
  },
];

export const AGENT_DEFINITIONS: Record<string, AgentDefinition> = Object.fromEntries(agents.map((a) => [a.name, a]));
