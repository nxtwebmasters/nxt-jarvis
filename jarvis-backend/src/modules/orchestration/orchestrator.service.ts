import { prisma } from '../../infrastructure/database/prisma';
import { AppError } from '../../common/errors/app-error';
import { openJarvisProvider } from '../models/openjarvis.provider';
import { modelRouterService } from '../models/model-router.service';
import { toolRegistryService } from '../tools/tool-registry.service';
import { AGENT_DEFINITIONS } from './agent.definitions';

const MAX_AGENT_TURNS = 4;

export class OrchestratorService {
  static listAgents() {
    return Object.values(AGENT_DEFINITIONS).map((a) => ({
      name: a.name,
      title: a.title,
      description: a.description,
      operationType: a.operationType,
      allowedTools: a.allowedTools,
    }));
  }

  static selectAgent(instruction: string, requestedAgent?: string): string {
    if (requestedAgent && AGENT_DEFINITIONS[requestedAgent]) {
      return requestedAgent;
    }
    const lower = instruction.toLowerCase();
    if (/\b(plan my day|schedule|morning briefing|agenda)\b/.test(lower)) return 'daily-planner';
    if (/\b(task|leaddesk|follow[- ]?up|overdue|priority)\b/.test(lower)) return 'leaddesk-agent';
    if (/\b(remember|recall|memory|prefer)\b/.test(lower)) return 'memory-agent';
    if (/\b(review|completed today|weekly summary)\b/.test(lower)) return 'daily-review';
    if (/\b(email|inbox|draft reply)\b/.test(lower)) return 'email-agent';
    if (/\b(calendar|meeting|conflict)\b/.test(lower)) return 'calendar-agent';
    if (/\b(expense|budget|finance)\b/.test(lower)) return 'finance-agent';
    if (/\b(browser|automate|playwright|file)\b/.test(lower)) return 'automation-agent';
    return 'personal-assistant';
  }

  static async execute(userId: string, instruction: string, requestedAgent?: string) {
    const agentName = this.selectAgent(instruction, requestedAgent);
    const def = AGENT_DEFINITIONS[agentName];
    if (!def) {
      throw new AppError('AGENT_NOT_FOUND', `Agent "${agentName}" not found.`, 404);
    }

    const execution = await prisma.agentExecution.create({
      data: {
        userId,
        agentName,
        status: 'RUNNING',
        input: { instruction },
      },
    });

    try {
      const health = await openJarvisProvider.healthCheck();
      const resolved = modelRouterService.resolveModel(def.operationType, health.installedModels);

      const messages: Array<{ role: 'system' | 'user' | 'assistant' | 'tool'; content: string }> = [
        { role: 'system', content: def.systemPrompt },
        { role: 'user', content: instruction },
      ];

      let finalContent = '';
      for (let turn = 0; turn < MAX_AGENT_TURNS; turn++) {
        const result = await openJarvisProvider.executeAgent({
          agentName,
          model: resolved.model,
          messages,
        });

        finalContent = result.content;
        if (!result.toolCalls.length) {
          break;
        }

        for (const call of result.toolCalls) {
          if (!def.allowedTools.includes(call.name)) {
            throw new AppError(
              'TOOL_FORBIDDEN',
              `Agent "${agentName}" is not authorized to call tool "${call.name}".`,
              403
            );
          }
          const toolResult = await toolRegistryService.executeTool(
            userId,
            call.name,
            call.arguments,
            execution.id
          );
          messages.push({
            role: 'tool',
            content: JSON.stringify({ tool: call.name, result: toolResult }),
          });
        }
      }

      const completed = await prisma.agentExecution.update({
        where: { id: execution.id },
        data: {
          status: 'COMPLETED',
          output: { content: finalContent, model: resolved.model },
          completedAt: new Date(),
        },
        include: { toolExecutions: true },
      });

      return completed;
    } catch (err: any) {
      await prisma.agentExecution.update({
        where: { id: execution.id },
        data: {
          status: 'FAILED',
          error: err?.message ?? 'Agent execution failed',
          completedAt: new Date(),
        },
      });
      throw err;
    }
  }

  static async listExecutions(userId: string) {
    return prisma.agentExecution.findMany({
      where: { userId },
      orderBy: { startedAt: 'desc' },
      take: 30,
      include: { toolExecutions: true },
    });
  }

  static async listApprovals(userId: string) {
    return prisma.approvalRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }
}
