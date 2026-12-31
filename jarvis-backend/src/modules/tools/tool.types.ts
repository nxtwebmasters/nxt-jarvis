import { z } from 'zod';
import { DateContext } from '../../common/natural-date';

export interface ToolContext extends DateContext {
  userId: string;
  /** The user's own words, used to resolve dates and priorities the model may get wrong. */
  message: string;
}

export interface JarvisTool {
  name: string;
  category: 'leaddesk' | 'memory' | 'calendar' | 'planner' | 'reminders' | 'conversations' | 'personal' | 'web';
  description: string;
  /** Write tools chosen by the model, rather than clearly commanded by the user, need confirmation. */
  access: 'read' | 'write';
  /** Always needs confirmation, even when clearly commanded. */
  requiresApproval: boolean;
  timeoutMs?: number;
  /** JSON Schema shown to the model. */
  parameters: Record<string, unknown>;
  /** Validates arguments on the server, whatever produced them. */
  inputSchema: z.ZodTypeAny;
  /** Turns the model's arguments into real ones, or into a question for the user. */
  fromModel?: (args: Record<string, unknown>, ctx: ToolContext) => Record<string, unknown> | { clarify: string };
  /** Whether there is anything to act on, for phrases that are only sometimes a command. */
  matches?: (userId: string, args: any) => Promise<boolean>;
  execute: (userId: string, args: any) => Promise<unknown>;
  /** One line describing the pending action, shown before the user confirms it. */
  describe?: (args: any, timezone: string) => string;
  /** Markdown answer built only from the actual result. */
  render: (result: any, args: any, timezone: string) => string;
}
