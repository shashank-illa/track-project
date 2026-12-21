import { Router } from 'express';
import { pingDatabase } from '../db/index.js';

export const healthRouter = Router();

healthRouter.get('/health', async (_req, res, next) => {
  try {
    const dbOk = await pingDatabase();
    res.status(200).json({
      status: 'ok',
      database: dbOk ? 'connected' : 'unreachable',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});