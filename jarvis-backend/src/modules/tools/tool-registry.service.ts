import { prisma } from '../../infrastructure/database/prisma';
import { AppError } from '../../common/errors/app-error';
import { leadDeskTools } from '../../integrations/leaddesk/leaddesk.tools';
import { UsersService } from '../users/users.service';
import { assistantTools } from './assistant.tools';
import { personalTools } from './personal.tools';
import { JarvisTool } from './tool.types';

export interface ToolOutcome {
  /** Markdown shown to the user. */
  text: string;
  /** Set when the user must confirm before anything happens. */
  approval?: { id: string; description: string };
}

interface RunOptions {
  /** True when the model, not a clear command from the user, chose this tool. */
  chosenByModel?: boolean;
  agentExecutionId?: string;
}

const modelName = (name: string) => name.replace(/\./g, '_');

/** What a message must mention for a tool to be offered to the model. Deleting is only done on a direct command. */
const TOPICS: Array<[RegExp, RegExp]> = [
  [/\b(?:tasks?|to-?dos?|chores?|deadlines?|overdue|priorit\w+|work)\b/i, /^(?:leaddesk\.tasks\.|personal\.todo\.add)/],
  [/\bfollow[- ]?ups?\b/i, /^leaddesk\.followups\./],
  [/\b(?:meetings?|calendar|appointments?|events?|book|schedule|agenda)\b/i, /^(?:calendar\.|personal\.event\.)/],
  [/\b(?:remind\w*|timers?)\b/i, /^reminders\./],
  [/\b(?:lists?|shopping)\b/i, /^lists\.(?:add|show|check)/],
  [/\broutines?\b/i, /^routines\.(?:create|list|show|add_steps)/],
  [/\b(?:remember|memory)\b/i, /^(?:memory\.|conversations\.)/],
  [/\bmy (?:day|week|schedule|agenda|priorities)\b/i, /^planner\.(?:propose|briefing)/],
];

export class ToolRegistryService {
  private readonly tools = new Map<string, JarvisTool>([...leadDeskTools, ...assistantTools, ...personalTools].map((t) => [t.name, t]));

  listTools() {
    return Array.from(this.tools.values()).map(({ name, category, description, access, requiresApproval }) => ({
      name,
      category,
      description,
      access,
      requiresApproval,
    }));
  }

  get(name: string): JarvisTool {
    const tool = this.tools.get(name);
    if (!tool) throw new AppError('TOOL_NOT_FOUND', `Tool "${name}" is not registered.`, 404);
    return tool;
  }

  /**
   * The tools worth offering for a message, or all that a model may use when it is null.
   * Reading all of them takes a small model on a CPU over ten seconds.
   */
  forModel(message: string | null, allowed?: string[]): Array<Record<string, unknown>> {
    return Array.from(this.tools.values())
      .filter((t) => (!allowed || allowed.includes(t.name)) && TOPICS.some(([topic, names]) => names.test(t.name) && (message === null || topic.test(message))))
      .map((t) => ({
        type: 'function',
        function: { name: modelName(t.name), description: t.description, parameters: t.parameters },
      }));
  }

  fromModelName(name: string): string | undefined {
    return Array.from(this.tools.keys()).find((key) => key === name || modelName(key) === name);
  }

  private validate(tool: JarvisTool, rawArgs: unknown): any {
    const parsed = tool.inputSchema.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      throw new AppError('TOOL_VALIDATION_ERROR', `Invalid arguments for tool ${tool.name}.`, 400, parsed.error.flatten());
    }
    return parsed.data;
  }

  /** Runs a tool for the user, or asks for confirmation when it changes something they did not plainly command. */
  async run(userId: string, toolName: string, rawArgs: unknown, options: RunOptions = {}): Promise<ToolOutcome> {
    const tool = this.get(toolName);
    const args = this.validate(tool, rawArgs);
    const { timezone } = await UsersService.getSettings(userId);

    if (tool.requiresApproval || (options.chosenByModel && tool.access === 'write')) {
      const description = tool.describe?.(args, timezone) ?? tool.description;
      const approval = await prisma.approvalRequest.create({
        data: { userId, actionType: `TOOL:${tool.name}`, description, payload: args },
      });
      return {
        text: `${description}?\n\nNothing happens until you confirm.`,
        approval: { id: approval.id, description },
      };
    }

    const result = await this.execute(userId, tool, args, options.agentExecutionId);
    const outcome: ToolOutcome = { text: tool.render(result, args, timezone) };
    const proposal = result as { approvalId?: string | null; date?: string };
    if (tool.name === 'planner.propose' && proposal.approvalId) {
      outcome.approval = { id: proposal.approvalId, description: `Add this plan to your day, ${proposal.date}` };
    }
    return outcome;
  }

  /** Runs a tool the user has confirmed. */
  async runApproved(userId: string, toolName: string, rawArgs: unknown): Promise<string> {
    const tool = this.get(toolName);
    const args = this.validate(tool, rawArgs);
    const { timezone } = await UsersService.getSettings(userId);
    return tool.render(await this.execute(userId, tool, args), args, timezone);
  }

  private async execute(userId: string, tool: JarvisTool, args: any, agentExecutionId?: string): Promise<unknown> {
    const started = Date.now();
    const record = (data: { status: 'COMPLETED' | 'FAILED'; result?: any; error?: string }) =>
      agentExecutionId
        ? prisma.toolExecution.create({
            data: { agentExecutionId, toolName: tool.name, arguments: args, durationMs: Date.now() - started, ...data },
          })
        : Promise.resolve();

    let timer: NodeJS.Timeout | undefined;
    try {
      const result = await Promise.race([
        tool.execute(userId, args),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new AppError('TOOL_TIMEOUT', 'That took too long, so I do not know if it finished. Please check before trying again.', 504)),
            tool.timeoutMs ?? 20_000
          );
        }),
      ]);
      // Store a plain JSON copy: results can contain dates and undefined values.
      await record({ status: 'COMPLETED', result: JSON.parse(JSON.stringify(result ?? null)) ?? undefined });
      return result;
    } catch (err: any) {
      await record({ status: 'FAILED', error: err?.message ?? 'Tool failed' });
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}

export const toolRegistryService = new ToolRegistryService();
