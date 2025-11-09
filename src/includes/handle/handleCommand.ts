import { API } from '../../utils/fca';
import { DatabaseManager } from '../database';
import { UserController, ThreadController } from '../controllers';
import { Logger } from '../../utils';
import { Config } from '../../types';
import * as fs from 'fs';
import * as path from 'path';
import { commandRegistry, CommandConfig } from './commandRegistry';
import { PermissionLevel, hasPermission } from '../../utils/permission';

// Initialize registry on first load
let registryInitialized = false;

async function ensureRegistryInitialized(): Promise<void> {
  if (!registryInitialized) {
    const commandsDir = path.join(process.cwd(), 'src/modules/commands');
    await commandRegistry.initialize(commandsDir);
    registryInitialized = true;
  }
}

export async function handleCommandEvent(
  api: API,
  db: DatabaseManager,
  event: any
): Promise<void> {
  const { body, threadID, senderID, messageID } = event;

  // Load config
  const config: Config = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'config.json'), 'utf-8')
  );

  // Get thread settings
  const threadController = new ThreadController(db);
  const thread = await threadController.getThread(threadID);
  const prefix = thread?.settings.prefix || config.prefix;

  // Check if message starts with prefix
  if (!body || !body.startsWith(prefix)) {
    return;
  }

  // Extract command and args
  const args = body.slice(prefix.length).trim().split(/\s+/);
  const commandName = args[0].toLowerCase();
  
  Logger.debug(`Looking for command: ${commandName}`);

  // Ensure registry is initialized
  await ensureRegistryInitialized();

  // Get command from registry
  const commandData = commandRegistry.getCommand(commandName);

  if (!commandData) {
    // Command not found - send error message
    Logger.debug(`Command ${commandName} not found`);
    
    try {
      // Try to find sailenh command for unknown command handler
      const sailenhCommand = commandRegistry.getCommand('sailenh');
      if (sailenhCommand) {
        await sailenhCommand.command(api, event, { db, args: [commandName, prefix] });
      } else {
        await api.sendMessage(
          `❌ Lệnh "${commandName}" không tồn tại!\n💡 Sử dụng ${prefix}help để xem danh sách lệnh.`,
          threadID
        );
      }
    } catch (error: any) {
      Logger.debug(`Error calling unknown command handler: ${error.message}`);
      await api.sendMessage(
        `❌ Lệnh "${commandName}" không tồn tại!\n💡 Sử dụng ${prefix}help để xem danh sách lệnh.`,
        threadID
      );
    }
    return;
  }

  const { command, config: cmdConfig } = commandData;

  // Check adminOnly mode (except for auto commands)
  const autoCommands = ['automsg', 'autosend'];
  const isAutoCommand = autoCommands.includes(commandName.toLowerCase());

  if (!isAutoCommand) {
    try {
      // Try to get adminonly command to check mode
      const adminonlyCommand = commandRegistry.getCommand('adminonly');
      if (adminonlyCommand) {
        // Dynamic import to avoid circular dependency
        const adminonlyPath = path.join(process.cwd(), 'src/modules/commands');
        // Try to find adminonly in any category
        const adminonlyFiles = [
          path.join(adminonlyPath, 'Admin', 'adminonly.ts'),
          path.join(adminonlyPath, 'Admin Commands', 'adminonly.ts'),
        ];

        for (const filePath of adminonlyFiles) {
          if (fs.existsSync(filePath)) {
            try {
              // eslint-disable-next-line @typescript-eslint/no-require-imports
              const adminonlyModule = require(filePath);
              const isAdminOnlyMode = adminonlyModule.isAdminOnlyMode || adminonlyModule.default?.isAdminOnlyMode;
              
              if (isAdminOnlyMode && typeof isAdminOnlyMode === 'function') {
                const adminOnlyActive = isAdminOnlyMode(threadID);
                
                if (adminOnlyActive) {
                  const hasAccess = await hasPermission(senderID, PermissionLevel.ADMIN_AND_THREAD_ADMIN, threadID, api);
                  
                  if (!hasAccess) {
                    await api.sendMessage(
                      '❌ Chế độ Admin Only đang bật!\n' +
                      '📋 Chỉ admin và quản trị viên nhóm mới có thể sử dụng lệnh này.\n' +
                      '💡 Lệnh auto (automsg, autosend) vẫn hoạt động cho mọi người.',
                      threadID
                    );
                    return;
                  }
                }
              }
            } catch (e) {
              // Ignore errors
            }
            break;
          }
        }
      }
    } catch (error) {
      // Ignore errors when checking adminOnly mode
    }
  }

  // Check permissions
  let requiredLevel: number;

  if (cmdConfig.permissionLevel) {
    requiredLevel = cmdConfig.permissionLevel;
  } else if (cmdConfig.adminOnly) {
    requiredLevel = PermissionLevel.ADMIN_ONLY;
  } else {
    requiredLevel = PermissionLevel.EVERYONE;
  }

  const hasAccess = await hasPermission(senderID, requiredLevel, threadID, api);

  if (!hasAccess) {
    let errorMessage = '❌ Bạn không có quyền sử dụng lệnh này.';
    
    if (requiredLevel === PermissionLevel.ADMIN_ONLY) {
      errorMessage += '\n📋 Yêu cầu: Chỉ admin mới có thể sử dụng.';
    } else if (requiredLevel === PermissionLevel.ADMIN_AND_THREAD_ADMIN) {
      errorMessage += '\n📋 Yêu cầu: Admin hoặc quản trị viên nhóm.';
    }
    
    await api.sendMessage(errorMessage, threadID);
    return;
  }

  // Execute command
  try {
    await command(api, event, { db, args });
    
    // Add exp for using commands
    const userController = new UserController(db);
    await userController.addExp(senderID, 1);
    
    Logger.command(senderID, commandName);
  } catch (error: any) {
    Logger.error(`Error executing command ${commandName}: ${error.message}`);
    if (error.stack) {
      Logger.error(`Stack trace: ${error.stack}`);
    }
    
    await api.sendMessage(
      `❌ Đã xảy ra lỗi khi thực thi lệnh "${commandName}": ${error.message}`,
      threadID
    ).catch(() => {});
  }
}

export { CommandConfig };
