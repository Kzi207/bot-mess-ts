import * as fs from 'fs';
import * as path from 'path';
import { Logger } from '../../utils';

export interface CommandConfig {
  name: string;
  description: string;
  usage: string;
  category: string;
  adminOnly?: boolean;
  permissionLevel?: number;
  permissions?: string[];
  cooldown?: number;
  aliases?: string[];
  noPrefix?: boolean;
}

export interface CommandFunction {
  (api: any, event: any, ctx: any): Promise<void>;
  config?: CommandConfig;
}

export class CommandRegistry {
  private commands: Map<string, { command: CommandFunction; config: CommandConfig; filePath: string }> = new Map();
  private aliases: Map<string, string> = new Map();
  private commandsByCategory: Map<string, CommandConfig[]> = new Map();
  private initialized = false;

  /**
   * Initialize command registry by loading all commands
   */
  async initialize(commandsDir: string): Promise<void> {
    if (this.initialized) {
      return;
    }

    Logger.info('Initializing command registry...');
    const startTime = Date.now();

    await this.loadCommands(commandsDir);
    
    const loadTime = Date.now() - startTime;
    Logger.success(`Command registry initialized: ${this.commands.size} commands loaded in ${loadTime}ms`);
    this.initialized = true;
  }

  /**
   * Load all commands from directory recursively
   */
  private async loadCommands(dir: string): Promise<void> {
    const entries = fs.readdirSync(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        // Recursively load from subdirectories
        await this.loadCommands(fullPath);
      } else if (entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.js'))) {
        // Skip data directories and cache
        if (entry.name === 'data' || entry.name === 'cache' || entry.name.startsWith('_')) {
          continue;
        }

        try {
          await this.loadCommand(fullPath);
        } catch (error: any) {
          Logger.error(`Failed to load command from ${fullPath}: ${error.message}`);
        }
      }
    }
  }

  /**
   * Load a single command file
   */
  private async loadCommand(filePath: string): Promise<void> {
    try {
      // Use require for ts-node-dev compatibility
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const commandModule = require(filePath);
      const command = commandModule.default as CommandFunction;

      if (!command || typeof command !== 'function') {
        return;
      }

      const config = command.config as CommandConfig;
      if (!config || !config.name) {
        return;
      }

      // Register command
      this.commands.set(config.name.toLowerCase(), { command, config, filePath });

      // Register aliases
      if (config.aliases && Array.isArray(config.aliases)) {
        for (const alias of config.aliases) {
          this.aliases.set(alias.toLowerCase(), config.name.toLowerCase());
        }
      }

      // Group by category
      const category = config.category || 'other';
      if (!this.commandsByCategory.has(category)) {
        this.commandsByCategory.set(category, []);
      }
      this.commandsByCategory.get(category)!.push(config);

      Logger.debug(`Loaded command: ${config.name} (category: ${category})`);
    } catch (error: any) {
      // Silently skip files that can't be loaded
      if (!error.message.includes('Cannot find module')) {
        Logger.debug(`Skipping ${filePath}: ${error.message}`);
      }
    }
  }

  /**
   * Get command by name (supports aliases)
   */
  getCommand(commandName: string): { command: CommandFunction; config: CommandConfig; filePath: string } | null {
    const normalizedName = commandName.toLowerCase();
    
    // Check direct name
    if (this.commands.has(normalizedName)) {
      return this.commands.get(normalizedName)!;
    }

    // Check aliases
    if (this.aliases.has(normalizedName)) {
      const actualName = this.aliases.get(normalizedName)!;
      return this.commands.get(actualName) || null;
    }

    return null;
  }

  /**
   * Get all commands
   */
  getAllCommands(): Map<string, { command: CommandFunction; config: CommandConfig; filePath: string }> {
    return this.commands;
  }

  /**
   * Get commands by category
   */
  getCommandsByCategory(category: string): CommandConfig[] {
    return this.commandsByCategory.get(category) || [];
  }

  /**
   * Get all categories
   */
  getAllCategories(): string[] {
    return Array.from(this.commandsByCategory.keys());
  }

  /**
   * Reload a specific command file
   */
  async reloadCommand(filePath: string): Promise<boolean> {
    try {
      // Remove old command if exists
      const oldCommand = Array.from(this.commands.values()).find(c => c.filePath === filePath);
      if (oldCommand) {
        this.commands.delete(oldCommand.config.name.toLowerCase());
        
        // Remove from aliases
        if (oldCommand.config.aliases) {
          for (const alias of oldCommand.config.aliases) {
            this.aliases.delete(alias.toLowerCase());
          }
        }

        // Remove from category
        const category = oldCommand.config.category || 'other';
        const categoryCommands = this.commandsByCategory.get(category);
        if (categoryCommands) {
          const index = categoryCommands.findIndex(c => c.name === oldCommand.config.name);
          if (index !== -1) {
            categoryCommands.splice(index, 1);
          }
        }
      }

      // Clear require cache
      delete require.cache[require.resolve(filePath)];

      // Reload command
      await this.loadCommand(filePath);
      return true;
    } catch (error: any) {
      Logger.error(`Failed to reload command ${filePath}: ${error.message}`);
      return false;
    }
  }

  /**
   * Reload all commands
   */
  async reloadAll(commandsDir: string): Promise<void> {
    Logger.info('Reloading all commands...');
    this.commands.clear();
    this.aliases.clear();
    this.commandsByCategory.clear();
    this.initialized = false;
    await this.initialize(commandsDir);
  }
}

// Singleton instance
export const commandRegistry = new CommandRegistry();

