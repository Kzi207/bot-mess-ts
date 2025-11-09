import { API } from '../../../utils/fca';
import { EventData } from '../../../types';
import { commandRegistry } from '../../../includes/handle/commandRegistry';
import path from 'path';

/**
 * Handle unknown command
 */
export async function handleUnknownCommand(
  api: API,
  event: EventData,
  commandName: string,
  prefix: string
): Promise<void> {
  try {
    const { threadID } = event;
    
    // Ensure registry is initialized
    const commandsDir = path.join(process.cwd(), 'src/modules/commands');
    await commandRegistry.initialize(commandsDir);
    
    // Gợi ý lệnh tương tự
    const suggestions = findSimilarCommands(commandName);
    
    let message = `❌ Lệnh "${commandName}" không tồn tại trong hệ thống!\n\n`;
    
    if (suggestions.length > 0) {
      message += `💡 Có thể bạn muốn dùng:\n`;
      suggestions.slice(0, 3).forEach(cmd => {
        message += `   • ${prefix}${cmd}\n`;
      });
      message += `\n`;
    }
    
    message += `📝 Sử dụng ${prefix}help để xem danh sách tất cả lệnh.`;
    
    await api.sendMessage(message, threadID);
  } catch (error: any) {
    console.error('Error in handleUnknownCommand:', error);
    await api.sendMessage(
      `❌ Lệnh "${commandName}" không tồn tại!\n💡 Sử dụng ${prefix}help để xem danh sách lệnh.`,
      event.threadID
    );
  }
}

/**
 * Find similar commands using command registry
 */
function findSimilarCommands(commandName: string): string[] {
  try {
    const allCommands = commandRegistry.getAllCommands();
    const commandNames = Array.from(allCommands.keys());
    
    // Simple similarity check (contains, starts with, or character match)
    const lowerCommandName = commandName.toLowerCase();
    const similar: Array<{ name: string; score: number }> = [];
    
    for (const cmd of commandNames) {
      const lowerCmd = cmd.toLowerCase();
      
      // Exact match (shouldn't happen, but just in case)
      if (lowerCmd === lowerCommandName) {
        continue;
      }
      
      // Check if command name contains the input or vice versa
      if (lowerCmd.includes(lowerCommandName) || lowerCommandName.includes(lowerCmd)) {
        const score = lowerCmd.includes(lowerCommandName) ? 2 : 1;
        similar.push({ name: cmd, score });
      } else {
        // Simple character match scoring (Levenshtein-like)
        let matches = 0;
        const minLen = Math.min(lowerCommandName.length, lowerCmd.length);
        const maxLen = Math.max(lowerCommandName.length, lowerCmd.length);
        
        // Check prefix match
        for (let i = 0; i < minLen; i++) {
          if (lowerCommandName[i] === lowerCmd[i]) {
            matches++;
          } else {
            break;
          }
        }
        
        // Check character similarity
        if (matches < minLen) {
          let charMatches = 0;
          for (let i = 0; i < minLen; i++) {
            if (lowerCommandName[i] === lowerCmd[i]) {
              charMatches++;
            }
          }
          matches = Math.max(matches, charMatches);
        }
        
        // Only suggest if similarity is reasonable
        if (matches >= Math.min(3, Math.max(1, lowerCommandName.length - 2))) {
          similar.push({ name: cmd, score: matches / maxLen });
        }
      }
    }
    
    // Sort by score and return names
    similar.sort((a, b) => b.score - a.score);
    return similar.slice(0, 5).map(s => s.name);
    
  } catch (error) {
    return [];
  }
}

export default async function sailenhCommand(
  api: API,
  event: EventData,
  ctx: any
): Promise<void> {
  const { args } = ctx;
  const commandName = args?.[0] || 'unknown';
  const prefix = args?.[1] || '!';
  
  // Call handleUnknownCommand with proper parameters
  await handleUnknownCommand(api, event, commandName, prefix);
}

sailenhCommand.config = {
  name: 'sailenh',
  description: 'Thông báo khi lệnh không tồn tại',
  usage: 'Tự động gọi khi dùng lệnh sai',
  category: 'tiện ích',
  permissionLevel: 3 // Tất cả mọi người
};


