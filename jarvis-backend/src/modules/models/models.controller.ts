import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { openJarvisProvider } from './openjarvis.provider';
import { modelRouterService } from './model-router.service';
import { sendError, sendSuccess } from '../../common/response';

const pullSchema = z.object({
  name: z.string().min(1),
  confirmed: z.literal(true, {
    errorMap: () => ({ message: 'Explicit user confirmation is required before downloading a model.' }),
  }),
});

const testSchema = z.object({
  model: z.string().optional(),
  prompt: z.string().min(1).default('Reply with "Jarvis local inference ready."'),
});

const routingUpdateSchema = z.object({
  profiles: z
    .object({
      lightweight: z.string().min(1).optional(),
      reasoning: z.string().min(1).optional(),
      strong_reasoning: z.string().min(1).optional(),
      coding: z.string().min(1).optional(),
    })
    .optional(),
});

export class ModelsController {
  static async list(_req: Request, res: Response, next: NextFunction) {
    try {
      const [health, models] = await Promise.all([
        openJarvisProvider.healthCheck(),
        openJarvisProvider.listModels().catch(() => []),
      ]);
      return sendSuccess(res, { health, models });
    } catch (err) {
      return next(err);
    }
  }

  static async recommendations(_req: Request, res: Response, next: NextFunction) {
    try {
      const data = await openJarvisProvider.getRecommendations();
      return sendSuccess(res, data);
    } catch (err) {
      return next(err);
    }
  }

  static getRouting(_req: Request, res: Response) {
    return sendSuccess(res, modelRouterService.getRoutingConfig());
  }

  static updateRouting(req: Request, res: Response) {
    const parsed = routingUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 'VALIDATION_ERROR', 'Invalid routing configuration.', 400, parsed.error.flatten());
    }
    const updated = modelRouterService.updateRoutingConfig(parsed.data as any);
    return sendSuccess(res, updated);
  }

  static async pull(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = pullSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Invalid model pull request.', 400, parsed.error.flatten());
      }
      const upstream = await openJarvisProvider.pullModel(parsed.data.name);
      const body = await upstream.text();
      const lines = body.split('\n').filter(Boolean);
      const last = JSON.parse(lines.at(-1) ?? '{}');
      if (last.status !== 'success') {
        return sendError(res, 'MODEL_PULL_FAILED', last.error ?? `Could not download ${parsed.data.name}.`, 502);
      }
      return sendSuccess(res, { model: parsed.data.name });
    } catch (err) {
      return next(err);
    }
  }

  static async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const name = req.params.name;
      if (!name) {
        return sendError(res, 'VALIDATION_ERROR', 'Model name is required.', 400);
      }
      await openJarvisProvider.deleteModel(name);
      return sendSuccess(res, { deleted: name });
    } catch (err) {
      return next(err);
    }
  }

  static async testInference(req: Request, res: Response, next: NextFunction) {
    try {
      const parsed = testSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', 'Invalid test payload.', 400);
      }
      const result = await openJarvisProvider.executeAgent({
        agentName: 'health-check',
        model: parsed.data.model,
        messages: [{ role: 'user', content: parsed.data.prompt }],
      });
      return sendSuccess(res, result);
    } catch (err) {
      return next(err);
    }
  }
}
