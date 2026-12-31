import { z } from 'zod';
import { prisma } from '../../infrastructure/database/prisma';
import { AppError } from '../../common/errors/app-error';
import { JarvisTool } from './tool.types';
import { leadDeskTools } from '../../integrations/leaddesk/leaddesk.tools';
import { MemoryService } from '../memory/memory.service';

export class ToolRegistryService {
  private readonly tools = new Map<string, JarvisTool>();

  constructor() {
    this.registerDefaults();
  }

  private registerDefaults(): void {
    for (const t of leadDeskTools) {
      this.register({
        name: t.name,
        category: 'leaddesk',
        description: t.description,
        requiresApproval: t.requiresApproval,
        inputSchema: t.inputSchema,
        execute: t.execute,
      });
    }

    this.register({
      name: 'memory.search',
      category: 'memory',
      description: 'Search personal contextual memory using hybrid pgvector + keyword search.',
      requiresApproval: false,
      inputSchema: z.object({ query: z.string().min(1), limit: z.number().int().min(1).max(20).default(5) }),
      execute: (userId, args) => MemoryService.search(userId, args.query, undefined, args.limit),
    });

    this.register({
      name: 'memory.save',
      category: 'memory',
      description: 'Save a user preference, decision, or project context into personal memory.',
      requiresApproval: false,
      inputSchema: z.object({
        category: z.enum(['SHORT_TERM', 'LONG_TERM', 'PROJECT', 'OPERATIONAL_REF']).default('LONG_TERM'),
        content: z.string().min(1),
        importance: z.number().min(0).max(1).default(0.7),
      }),
      execute: (userId, args) => MemoryService.create(userId, args),
    });
  }

  register(tool: JarvisTool): void {
    this.tools.set(tool.name, tool);
  }

  listTools() {
    return Array.from(this.tools.values()).map((t) => ({
      name: t.name,
      category: t.category,
      description: t.description,
      requiresApproval: t.requiresApproval,
    }));
  }

  async executeTool(
    userId: string,
    toolName: string,
    rawArgs: unknown,
    agentExecutionId?: string
  ): Promise<unknown> {
    const tool = this.tools.get(toolName);
    if (!tool) {
      throw new AppError('TOOL_NOT_FOUND', `Tool "${toolName}" is not registered.`, 404);
    }

    const parsed = tool.inputSchema.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      throw new AppError('TOOL_VALIDATION_ERROR', `Invalid arguments for tool ${toolName}.`, 400, parsed.error.flatten());
    }

    if (tool.requiresApproval) {
      const approval = await prisma.approvalRequest.create({
        data: {
          userId,
          actionType: `TOOL:${toolName}`,
          description: `Approval required to execute ${toolName}.`,
          payload: parsed.data as any,
        },
      });
      return { status: 'AWAITING_APPROVAL', approvalId: approval.id };
    }

    const started = Date.now();
    try {
      const timeoutMs = tool.timeoutMs ?? 20_000;
      const result = await Promise.race([
        tool.execute(userId, parsed.data),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Tool execution timeout')), timeoutMs)),
      ]);

      if (agentExecutionId) {
        await prisma.toolExecution.create({
          data: {
            agentExecutionId,
            toolName,
            status: 'COMPLETED',
            arguments: parsed.data as any,
            result: result as any,
            durationMs: Date.now() - started,
          },
        });
      }
      return result;
    } catch (err: any) {
      if (agentExecutionId) {
        await prisma.toolExecution.create({
          data: {
            agentExecutionId,
            toolName,
            status: 'FAILED',
            arguments: parsed.data as any,
            error: err?.message ?? 'Tool failed',
            durationMs: Date.now() - started,
          },
        });
      }
      throw err;
    }
  }
}

export const toolRegistryService = new ToolRegistryService();
