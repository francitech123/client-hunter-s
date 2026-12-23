import { Router } from 'express';
import { schedulerEnabled } from '../scheduler/index.js';

export const healthRouter = Router();

healthRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString(), scheduler: schedulerEnabled() });
});
