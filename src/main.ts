import { API } from './utils/fca';
import { Config } from './types';
import { DatabaseManager } from './includes/database';
import { setupListeners } from './includes/listen';
import { UserController, ThreadController } from './includes/controllers';
import { Logger, Utils } from './utils';
import { startAutoMessageScheduler, stopAutoMessageScheduler } from './includes/handle/autoMessageScheduler';
import { startGreetingScheduler, stopGreetingScheduler } from './includes/handle/greetingScheduler';
import { startXSScheduler, stopXSScheduler } from './includes/handle/xsScheduler';
import path from 'path';

export async function main(api: API, config: Config): Promise<void> {
  Logger.info('Initializing bot...');

  // Initialize database
  const db = new DatabaseManager(config.database.path);

  // Initialize controllers
  const userController = new UserController(db);
  const threadController = new ThreadController(db);

  // Setup event listeners
  setupListeners(api, db);

  // Start auto message scheduler
  startAutoMessageScheduler(api);
  
  // Start greeting scheduler
  startGreetingScheduler(api);
  
  // Start XS scheduler
  startXSScheduler(api);

  // Get bot info
  const botInfo = await api.getUserInfo(api.getCurrentUserID());
  const botName = botInfo.name || 'Bot';

  Logger.success(`Bot "${botName}" is ready!`);
  Logger.info(`Prefix: ${config.prefix} | Database: ${config.database.path}`);
  Logger.info('Bot is running... Press Ctrl+C to stop.');

  // Handle shutdown gracefully
  process.on('SIGINT', () => {
    Logger.info('Shutting down gracefully...');
    stopAutoMessageScheduler();
    stopGreetingScheduler();
    stopXSScheduler();
    db.close();
    process.exit(0);
  });

  process.on('SIGTERM', () => {
    Logger.info('Shutting down gracefully...');
    stopAutoMessageScheduler();
    stopGreetingScheduler();
    stopXSScheduler();
    db.close();
    process.exit(0);
  });

  // Optional: Periodic tasks
  setInterval(async () => {
    // Add any periodic tasks here
  }, 60 * 60 * 1000); // Every hour
}

