import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { OrchestratorService } from './orchestrator.service';
import { toolRegistryService } from '../tools/tool-registry.service';
import { sendError, sendSuccess } from '../../common/response';

const executeSchema = z.object({
  instruction: z.string().min(1),
  agentName: z.string().optional(),
});

export const agentsRouter = Router();

agentsRouter.use(authenticateJwt);

agentsRouter.get('/', (_req: Request, res: Response) => {
  return sendSuccess(res, { agents: OrchestratorService.listAgents() });
});

agentsRouter.get('/tools', (_req: Request, res: Response) => {
  return sendSuccess(res, { tools: toolRegistryService.listTools() });
});

agentsRouter.get('/executions', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const executions = await OrchestratorService.listExecutions(req.user!.userId);
    return sendSuccess(res, { executions });
  } catch (err) {
    return next(err);
  }
});

agentsRouter.get('/approvals', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const approvals = await OrchestratorService.listApprovals(req.user!.userId);
    return sendSuccess(res, { approvals });
  } catch (err) {
    return next(err);
  }
});

agentsRouter.post('/execute', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = executeSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 'VALIDATION_ERROR', 'instruction is required.', 400);
    }
    const execution = await OrchestratorService.execute(
      req.user!.userId,
      parsed.data.instruction,
      parsed.data.agentName
    );
    return sendSuccess(res, { execution });
  } catch (err) {
    return next(err);
  }
});
