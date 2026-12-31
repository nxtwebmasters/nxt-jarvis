import { Router } from 'express';
import { z } from 'zod';
import { parseBody, route } from '../../common/async-route';
import { authenticateJwt } from '../../common/middleware/auth.middleware';
import { PersonalService, itemPatchSchema, itemSchema } from './personal.service';
import { RoutinesService, routineSchema } from './routines.service';

export const personalRouter = Router();

personalRouter.use(authenticateJwt);
personalRouter.get(
  '/',
  route(async (req) => {
    const [items, routines] = await Promise.all([
      PersonalService.everything(req.user!.userId),
      RoutinesService.forDate(req.user!.userId),
    ]);
    return { ...items, routines };
  })
);
personalRouter.post('/items', route((req) => PersonalService.create(req.user!.userId, parseBody(itemSchema, req.body)), 201));
personalRouter.patch('/items/:id', route((req) => PersonalService.update(req.user!.userId, req.params.id, parseBody(itemPatchSchema, req.body))));
personalRouter.delete('/items/:id', route((req) => PersonalService.remove(req.user!.userId, req.params.id)));
personalRouter.post(
  '/lists',
  route((req) => {
    const { list, titles } = parseBody(
      z.object({ list: z.string().trim().min(1).max(60), titles: z.array(z.string().trim().min(1).max(300)).min(1).max(50) }),
      req.body
    );
    return PersonalService.addToList(req.user!.userId, list, titles);
  }, 201)
);
personalRouter.post('/routines', route((req) => RoutinesService.create(req.user!.userId, parseBody(routineSchema, req.body)), 201));
personalRouter.put('/routines/:id', route((req) => RoutinesService.update(req.user!.userId, req.params.id, parseBody(routineSchema, req.body))));
personalRouter.delete('/routines/:id', route((req) => RoutinesService.remove(req.user!.userId, req.params.id)));
personalRouter.post(
  '/routines/:id/check',
  route((req) => {
    const { stepId, done } = parseBody(z.object({ stepId: z.string().nullable().default(null), done: z.boolean() }), req.body);
    return RoutinesService.check(req.user!.userId, req.params.id, stepId, done);
  })
);
