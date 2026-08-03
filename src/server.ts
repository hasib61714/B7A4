import type { Server } from 'http';
import app from './app';
import { config } from './config';
import { logger } from './shared/logger';
import { disconnectDatabase, prisma } from './shared/prisma';

let server: Server;

const bootstrap = async (): Promise<void> => {
  try {
    await prisma.$connect();
    logger.info('Database connection established');

    server = app.listen(config.port, () => {
      logger.info(`FixItNow API listening on port ${config.port} [${config.env}]`);
      logger.info(`Docs: ${config.serverUrl}${config.apiPrefix}/docs`);
    });
  } catch (error) {
    logger.error('Failed to start the server', error);
    process.exit(1);
  }
};

/** Stops accepting connections, drains in-flight requests, then closes the pool. */
const shutdown = async (signal: string): Promise<void> => {
  logger.info(`${signal} received - shutting down gracefully`);

  const closeServer = new Promise<void>((resolve) => {
    if (!server) return resolve();
    server.close(() => resolve());
  });

  await closeServer;
  await disconnectDatabase();
  logger.info('Shutdown complete');
  process.exit(0);
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection - shutting down', reason);
  void shutdown('unhandledRejection');
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception - shutting down', error);
  process.exit(1);
});

void bootstrap();

export default app;
