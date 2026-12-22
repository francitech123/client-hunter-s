import { app } from './app.js';
import { env } from './config/env.js';
import { logger } from './services/logger.js';

const server = app.listen(env.PORT, () => {
  logger.info(`ClientHunter API listening on http://localhost:${env.PORT}`);
});

function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down`);
  server.close(() => process.exit(0));
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
