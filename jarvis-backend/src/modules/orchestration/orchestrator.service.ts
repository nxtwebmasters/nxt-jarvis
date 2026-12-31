import { prisma } from '../../infrastructure/database/prisma';
import { AppError } from '../../common/errors/app-error';
import { AssistantEngine } from '../assistant/assistant.engine';
import { detectIntent } from '../assistant/intent';
import { parseCloudModel } from '../models/cloud/cloud-providers';
import { ModelPlan } from '../models/model-plan';
import { UsersService } from '../users/users.service';
import { AGENT_DEFINITIONS } from './agent.definitions';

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
    if (/\b(routine|shopping|grocery|groceries|chores?|household|home)\b/.test(lower)) return 'home-agent';
    if (/\b(plan my day|schedule|morning briefing|agenda)\b/.test(lower)) return 'daily-planner';
    if (/\b(task|leaddesk|follow[- ]?up|overdue|priority)\b/.test(lower)) return 'leaddesk-agent';
    if (/\b(remember|recall|memory|prefer)\b/.test(lower)) return 'memory-agent';
    if (/\b(review|completed today|weekly summary)\b/.test(lower)) return 'daily-review';
    if (/\b(email|inbox|draft reply)\b/.test(lower)) return 'email-agent';
    if (/\b(calendar|meeting|conflict)\b/.test(lower)) return 'calendar-agent';
    if (/\b(expense|budget|finance)\b/.test(lower)) return 'finance-agent';
    if (/\b(research|explain|summari[sz]e)\b/.test(lower)) return 'research-agent';
    return 'personal-assistant';
  }

  static async execute(userId: string, instruction: string, requestedAgent?: string) {
    const context = await UsersService.getDateContext(userId);
    let agentName = this.selectAgent(instruction, requestedAgent);
    if (!requestedAgent) {
      // A recognised command goes to an agent that can carry it out.
      const intent = detectIntent(instruction, context);
      if ((intent && intent.kind !== 'tool') || (intent && !AGENT_DEFINITIONS[agentName].allowedTools.includes(intent.tool))) {
        agentName = 'personal-assistant';
      }
    }
    const def = AGENT_DEFINITIONS[agentName];

    const execution = await prisma.agentExecution.create({
      data: { userId, agentName, status: 'RUNNING', input: { instruction } },
    });

    try {
      const { defaultModel } = await UsersService.getSettings(userId);
      // Local agents pick a model for the job; a cloud model chosen for chat does every job.
      const plan = await ModelPlan.create(userId, def.operationType, parseCloudModel(defaultModel) ? [defaultModel] : []);
      let content = '';
      const result = await AssistantEngine.run({
        userId,
        message: instruction,
        context,
        plan,
        history: [],
        systemPrompt: def.systemPrompt,
        allowedTools: def.allowedTools,
        agentExecutionId: execution.id,
        onText: (text) => {
          content += text;
        },
      });

      return await prisma.agentExecution.update({
        where: { id: execution.id },
        data: {
          status: result.approval ? 'AWAITING_APPROVAL' : 'COMPLETED',
          output: { content, model: plan.model, ...(result.approval ? { approval: result.approval } : {}) },
          completedAt: new Date(),
        },
        include: { toolExecutions: true },
      });
    } catch (err: any) {
      const message = err instanceof AppError ? err.message : 'Agent execution failed.';
      await prisma.agentExecution.update({
        where: { id: execution.id },
        data: { status: 'FAILED', error: message, completedAt: new Date() },
      });
      throw err;
    }
  }

  static async listExecutions(userId: string) {
    return prisma.agentExecution.findMany({
      where: { userId },
      orderBy: { startedAt: 'desc' },
      take: 30,
      include: { toolExecutions: { select: { toolName: true, status: true, durationMs: true } } },
    });
  }
}
