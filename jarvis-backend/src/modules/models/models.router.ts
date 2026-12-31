import { Router } from 'express';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { z } from 'zod';
import { parseBody, route } from '../../common/async-route';
import { CLOUD_PROVIDER_IDS, cloudModelName, generateCloud, listCloudModels, parseCloudModel } from './cloud/cloud-providers';
import { CloudAccountsService } from './cloud/cloud-accounts.service';
import { UsersService } from '../users/users.service';
import { modelRouterService } from './model-router.service';
import { openJarvisProvider } from './openjarvis.provider';
import { ModelsController } from './models.controller';

export const modelsRouter = Router();

modelsRouter.use(authenticateJwt);

modelsRouter.get('/', ModelsController.list);
modelsRouter.get('/recommendations', ModelsController.recommendations);
modelsRouter.get('/routing', ModelsController.getRouting);
modelsRouter.put('/routing', ModelsController.updateRouting);
modelsRouter.post('/pull', ModelsController.pull);
modelsRouter.post('/test', ModelsController.testInference);
modelsRouter.delete('/:name', ModelsController.remove);

const providerId = (value: unknown) => parseBody(z.enum(CLOUD_PROVIDER_IDS), value);
const connectSchema = z.object({
  apiKey: z.string().trim().min(8).max(500).regex(/^[\x21-\x7e]+$/, 'This does not look like a key.').optional(),
  baseUrl: z.string().trim().max(500).optional(),
  model: z.string().trim().min(1).max(150).optional(),
});

modelsRouter.get('/providers', route((req) => CloudAccountsService.overview(req.user!.userId)));
modelsRouter.put(
  '/providers',
  route(async (req) => {
    await CloudAccountsService.setFallback(req.user!.userId, parseBody(z.object({ fallback: z.boolean() }), req.body).fallback);
    return CloudAccountsService.overview(req.user!.userId);
  })
);
modelsRouter.put(
  '/providers/:id',
  route(async (req) => {
    const userId = req.user!.userId;
    const id = providerId(req.params.id);
    const connected = await CloudAccountsService.connect(userId, id, parseBody(connectSchema, req.body));
    // Chat follows along when it already used this service.
    const { defaultModel } = await UsersService.getSettings(userId);
    if (parseCloudModel(defaultModel)?.id === id) await UsersService.updateSettings(userId, { defaultModel: connected.name });
    return connected;
  })
);
modelsRouter.get(
  '/providers/:id/models',
  route(async (req) => ({ models: await listCloudModels(await CloudAccountsService.get(req.user!.userId, providerId(req.params.id))) }))
);
modelsRouter.post(
  '/providers/:id/test',
  route(async (req) => {
    const account = await CloudAccountsService.get(req.user!.userId, providerId(req.params.id));
    let content = '';
    let latencyMs: number | undefined;
    for await (const chunk of generateCloud(account, { messages: [{ role: 'user', content: 'Say hello in five words or fewer.' }] })) {
      content += chunk.content;
      latencyMs = chunk.latencyMs ?? latencyMs;
    }
    return { model: cloudModelName(account.id, account.model), content, latencyMs };
  })
);
modelsRouter.delete(
  '/providers/:id',
  route(async (req) => {
    const userId = req.user!.userId;
    const id = providerId(req.params.id);
    await CloudAccountsService.disconnect(userId, id);
    const { defaultModel } = await UsersService.getSettings(userId);
    if (parseCloudModel(defaultModel)?.id === id) {
      const { installedModels } = await openJarvisProvider.healthCheck();
      await UsersService.updateSettings(userId, { defaultModel: modelRouterService.resolveModel('simple_chat', installedModels).model });
    }
    return CloudAccountsService.overview(userId);
  })
);
