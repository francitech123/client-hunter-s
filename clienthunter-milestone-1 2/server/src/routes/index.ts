import { Router } from 'express';
import { healthRouter } from './health.js';
import { meRouter } from './me.js';
import { dashboardRouter } from './dashboard.js';

export const apiRouter = Router();
apiRouter.use(healthRouter);
apiRouter.use(meRouter);
apiRouter.use(dashboardRouter);
