import { app } from './app.js';
import { env } from './config/env.js';
import { logger } from './services/logger.js';
import { startScheduler, stopScheduler } from './scheduler/index.js';

const server = app.listen(env.PORT, () => {
  logger.info(`ClientHunter API listening on http://localhost:${env.PORT}`);
});

startScheduler();

function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down`);
  stopScheduler();
  server.close(() => process.exit(0));
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
