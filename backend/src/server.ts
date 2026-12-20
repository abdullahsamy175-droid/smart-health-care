import { createApp } from './app.js';
import { env } from './config/env.js';
import { closeDatabase, pingDatabase } from './db/client.js';
import { logger } from './lib/logger.js';
import { startReminderScheduler } from './services/reminders/service.js';

async function main() {
  const { httpServer, apollo } = await createApp();

  await new Promise<void>((resolve) => httpServer.listen(env.PORT, resolve));
  const dbUp = await pingDatabase();
  logger.info(
    { database: dbUp ? 'connected' : 'disconnected' },
    `GraphQL API ready at http://localhost:${env.PORT}/graphql`,
  );
  const stopReminders = startReminderScheduler();

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down');
    stopReminders();
    await apollo.stop(); // drains in-flight requests and closes the HTTP server
    await closeDatabase();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start server');
  process.exit(1);
});
