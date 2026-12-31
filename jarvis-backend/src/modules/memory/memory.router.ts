import { Router } from 'express';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { MemoryController } from './memory.controller';

export const memoryRouter = Router();

memoryRouter.use(authenticateJwt);

memoryRouter.get('/', MemoryController.list);
memoryRouter.get('/search', MemoryController.search);
memoryRouter.post('/', MemoryController.create);
memoryRouter.patch('/:id', MemoryController.update);
memoryRouter.delete('/:id', MemoryController.remove);
