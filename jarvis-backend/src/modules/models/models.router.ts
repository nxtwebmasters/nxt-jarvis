import { Router } from 'express';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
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
