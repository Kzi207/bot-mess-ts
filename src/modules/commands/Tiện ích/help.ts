import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import { commandRegistry } from '../../../includes/handle/commandRegistry';
import { Utils } from '../../../utils';

// Category mapping với emoji và tên hiển thị
const categoryMap: Record<string, { emoji: string; name: string }> = {
  'admin': { emoji: '⚙️', name: 'ADMIN' },
  'coin': { emoji: '💰', name: 'COIN' },
  'economy': { emoji: '💰', name: 'COIN' },
  'game': { emoji: '🎮', name: 'GAME' },
  'nhóm': { emoji: '👥', name: 'NHÓM' },
  'spam': { emoji: '💬', name: 'SPAM' },
  'thống kê': { emoji: '📊', name: 'THỐNG KÊ' },
  'tiện ích': { emoji: '🛠️', name: 'TIỆN ÍCH' },
  'utility': { emoji: '🛠️', name: 'TIỆN ÍCH' },
  'tìm kiếm': { emoji: '🔍', name: 'TÌM KIẾM' },
  'ảnh': { emoji: '🖼️', name: 'ẢNH' },
  'auto': { emoji: '🤖', name: 'AUTO' },
  'other': { emoji: '📦', name: 'KHÁC' },
};

export default async function helpCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { args } = ctx;
  const { threadID } = event;

  // Ensure registry is initialized
  await commandRegistry.initialize(
    require('path').join(process.cwd(), 'src/modules/commands')
  );

  // If specific command requested
  if (args.length > 1) {
    const commandName = args[1].toLowerCase();
    const commandData = commandRegistry.getCommand(commandName);

    if (commandData) {
      const { config } = commandData;
      let helpMessage = '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
      helpMessage += `     📚 THÔNG TIN LỆNH: ${config.name.toUpperCase()}\n`;
      helpMessage += '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n';
      helpMessage += `📝 Mô tả: ${config.description || 'Không có mô tả'}\n`;
      helpMessage += `💻 Cách dùng: ${config.usage || `!${config.name}`}\n`;
      
      if (config.aliases && config.aliases.length > 0) {
        helpMessage += `🔗 Lệnh tắt: ${config.aliases.join(', ')}\n`;
      }
      
      if (config.cooldown) {
        helpMessage += `⏱️ Cooldown: ${config.cooldown}s\n`;
      }

      const categoryInfo = categoryMap[config.category?.toLowerCase() || 'other'] || categoryMap['other'];
      helpMessage += `📁 Danh mục: ${categoryInfo.emoji} ${categoryInfo.name}\n`;

      helpMessage += '\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━';
      
      await api.sendMessage(helpMessage, threadID);
      return;
    } else {
      await api.sendMessage(
        `❌ Không tìm thấy lệnh "${commandName}"!\n💡 Sử dụng !help để xem danh sách lệnh.`,
        threadID
      );
      return;
    }
  }

  // Show all commands grouped by category
  let helpMessage = '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
  helpMessage += '     📚 DANH SÁCH LỆNH BOT 📚\n';
  helpMessage += '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n';

  const allCategories = commandRegistry.getAllCategories();
  const sortedCategories = Array.from(new Set(allCategories.map(c => {
    const normalized = c.toLowerCase();
    return categoryMap[normalized]?.name || normalized.toUpperCase();
  }))).sort();

  // Group commands by category
  const commandsByCategory = new Map<string, string[]>();
  
  for (const category of allCategories) {
    const commands = commandRegistry.getCommandsByCategory(category);
    const categoryInfo = categoryMap[category?.toLowerCase() || 'other'] || categoryMap['other'];
    const displayName = categoryInfo.name;
    
    if (!commandsByCategory.has(displayName)) {
      commandsByCategory.set(displayName, []);
    }
    
    for (const cmd of commands) {
      commandsByCategory.get(displayName)!.push(cmd.name);
    }
  }

  // Display commands by category
  for (const categoryName of sortedCategories) {
    const commands = commandsByCategory.get(categoryName) || [];
    if (commands.length === 0) continue;

    const categoryInfo = Object.values(categoryMap).find(c => c.name === categoryName) || categoryMap['other'];
    helpMessage += `${categoryInfo.emoji} ${categoryName}\n`;
    helpMessage += '─'.repeat(40) + '\n';

    // Sort commands alphabetically
    commands.sort();

    // Display commands in 2 columns
    for (let i = 0; i < commands.length; i += 2) {
      const cmd1 = commands[i];
      const cmd2 = commands[i + 1];
      
      if (cmd2) {
        const leftCmd = `!${cmd1}`.padEnd(20);
        const rightCmd = `!${cmd2}`;
        helpMessage += `  ${leftCmd}  ${rightCmd}\n`;
      } else {
        helpMessage += `  !${cmd1}\n`;
      }
    }

    helpMessage += '\n';
  }

  helpMessage += '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
  helpMessage += '💡 Gõ !help <lệnh> để xem chi tiết về một lệnh cụ thể\n';
  helpMessage += '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
  helpMessage += '🏢 Bot Khánh Duy ';
  
  await api.sendMessage(helpMessage, threadID);
}

helpCommand.config = {
  name: 'help',
  description: 'Show available commands',
  usage: '!help [command]',
  category: 'tiện ích',
  permissionLevel: 3 // Tất cả mọi người
};
