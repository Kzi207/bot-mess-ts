import { API } from '../../utils/fca';
import { EventData } from '../../types';
import { Logger } from '../../utils';
import fs from 'fs';
import path from 'path';

type ReplyHandler = (api: API, event: EventData, db?: any) => Promise<boolean>;

interface RegisteredHandler {
  handler: ReplyHandler;
  modulePath: string;
  priority: number; // Lower number = higher priority
}

class ReplyHandlerRegistry {
  private handlers: RegisteredHandler[] = [];
  private initialized = false;

  /**
   * Register a reply handler
   */
  register(handler: ReplyHandler, modulePath: string, priority = 100): void {
    this.handlers.push({ handler, modulePath, priority });
    // Sort by priority
    this.handlers.sort((a, b) => a.priority - b.priority);
  }

  /**
   * Auto-discover reply handlers from command modules
   */
  async autoDiscover(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    // List of known handler modules to load (using absolute paths from process.cwd)
    const handlerModules = [
      // Core handlers (higher priority)
      {
        path: path.join(process.cwd(), 'src/includes/handle/handlesu'),
        handlerName: 'handleSuReply',
        priority: 30
      },

      // Game commands
      {
        path: path.join(process.cwd(), 'src/modules/commands/Game/doanso'),
        handlerName: 'handleDoansoReply',
        priority: 50
      },
      {
        path: path.join(process.cwd(), 'src/modules/commands/Game/dovui'),
        handlerName: 'handleDovuiReply',
        priority: 50
      },
      {
        path: path.join(process.cwd(), 'src/modules/commands/Game/quiz'),
        handlerName: 'handleQuizReply',
        priority: 50
      },
      {
        path: path.join(process.cwd(), 'src/modules/commands/Game/dhbc'),
        handlerName: 'handleDhbcReply',
        priority: 50
      },

      // Admin commands
      {
        path: path.join(process.cwd(), 'src/modules/commands/Admin/ban'),
        handlerName: 'handleBanReply',
        priority: 80
      },
      {
        path: path.join(process.cwd(), 'src/modules/commands/Admin/thuebot'),
        handlerName: 'handleThuebotReply',
        priority: 80
      },

      // Utility commands
      {
        path: path.join(process.cwd(), 'src/modules/commands/Tiện ích/spt'),
        handlerName: 'handleSptReply',
        priority: 100
      },
      {
        path: path.join(process.cwd(), 'src/modules/commands/Tiện ích/scl'),
        handlerName: 'handleSclReply',
        priority: 100
      },
      {
        path: path.join(process.cwd(), 'src/modules/commands/Tiện ích/ytb'),
        handlerName: 'handleYtbReply',
        priority: 100
      },
    ];

    // Load all handlers
    for (const moduleConfig of handlerModules) {
      try {
        // Use require for CommonJS compatibility
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const module = require(moduleConfig.path);
        const handler = module[moduleConfig.handlerName] as ReplyHandler;

        if (handler && typeof handler === 'function') {
          this.register(handler, moduleConfig.path, moduleConfig.priority);
          Logger.debug(`Registered reply handler: ${moduleConfig.handlerName} from ${moduleConfig.path}`);
        } else {
          Logger.debug(`Handler ${moduleConfig.handlerName} not found in ${moduleConfig.path}`);
        }
      } catch (error: any) {
        Logger.debug(`Could not load reply handler from ${moduleConfig.path}: ${error.message}`);
      }
    }

    // Auto-discover additional handlers by scanning command directories
    await this.scanForHandlers();
  }

  /**
   * Scan command directories for additional reply handlers
   */
  private async scanForHandlers(): Promise<void> {
    const commandsDir = path.join(process.cwd(), 'src/modules/commands');

    if (!fs.existsSync(commandsDir)) {
      return;
    }

    const categories = fs.readdirSync(commandsDir);

    for (const category of categories) {
      const categoryPath = path.join(commandsDir, category);
      const stat = fs.statSync(categoryPath);

      if (!stat.isDirectory()) continue;

      const files = fs.readdirSync(categoryPath);

      for (const file of files) {
        if (!file.endsWith('.ts') && !file.endsWith('.js')) continue;

        // Skip if already registered
        if (this.handlers.some(h => h.modulePath.includes(file))) continue;

        try {
          // Try to require the module (for CommonJS compatibility)
          const fullPath = path.join(categoryPath, file);
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          const module = require(fullPath);

          // Check for common handler patterns
          const handlerNames = Object.keys(module).filter((key: string) => {
            return (
              key.includes('Reply') &&
              typeof module[key] === 'function' &&
              key !== 'handleReply'
            );
          });

          for (const handlerName of handlerNames) {
            const handler = module[handlerName] as ReplyHandler;
            if (handler && typeof handler === 'function') {
              // Determine priority based on category
              let priority = 100;
              if (category.includes('Game')) priority = 50;
              if (category.includes('Admin')) priority = 80;

              this.register(handler, fullPath, priority);
              Logger.debug(`Auto-registered reply handler: ${handlerName} from ${fullPath}`);
            }
          }
        } catch (error: any) {
          // Silently skip modules that can't be loaded
          Logger.debug(`Could not scan reply handler from ${file}: ${error.message}`);
        }
      }
    }
  }

  /**
   * Process a reply event through all registered handlers
   */
  async processReply(api: API, event: EventData, db?: any): Promise<boolean> {
    if (!this.initialized) {
      await this.autoDiscover();
    }

    for (const { handler } of this.handlers) {
      try {
        const handled = await handler(api, event, db);
        if (handled) {
          Logger.debug(`Reply handled by handler from ${handler.name || 'unknown'}`);
          return true;
        }
      } catch (error: any) {
        Logger.error(`Error in reply handler ${handler.name || 'unknown'}: ${error.message}`);
        // Continue to next handler
      }
    }

    return false;
  }

  /**
   * Get all registered handlers (for debugging)
   */
  getHandlers(): RegisteredHandler[] {
    return [...this.handlers];
  }

  /**
   * Clear all handlers (for testing)
   */
  clear(): void {
    this.handlers = [];
    this.initialized = false;
  }
}

// Singleton instance
export const replyHandlerRegistry = new ReplyHandlerRegistry();

