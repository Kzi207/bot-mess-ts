import { API } from '../../utils/fca';
import { Logger } from '../../utils';
import fs from 'fs';
import path from 'path';

/**
 * Lấy icon reaction từ config.json
 */
function getUnsendReaction(): string {
  try {
    const configPath = path.join(process.cwd(), 'config.json');
    if (!fs.existsSync(configPath)) {
      return '😡';
    }
    
    const raw = fs.readFileSync(configPath, 'utf-8');
    if (!raw.trim()) {
      return '😡';
    }
    
    const config = JSON.parse(raw);
    return config.unsendReaction || '😡';
  } catch (error: any) {
    Logger.error(`[REACTION] Error reading config: ${error.message}`);
    return '😡';
  }
}

/**
 * Kiểm tra reaction có khớp với config không
 */
function isReactionMatch(receivedReaction: any, configReaction: string): boolean {
  if (!receivedReaction) return false;
  
  const received = String(receivedReaction).trim();
  const config = String(configReaction).trim();
  
  // So sánh trực tiếp
  if (received === config) return true;
  
  // Map các reaction angry tương đương
  const angryReactions = ['😡', '😠', 'angry', 'Angry', 'ANGRY'];
  const configIsAngry = angryReactions.includes(config);
  const receivedIsAngry = angryReactions.includes(received);
  
  if (configIsAngry && receivedIsAngry) return true;
  
  return false;
}

/**
 * Kiểm tra message có phải của bot không
 */
async function isBotMessage(api: API, threadID: string, messageID: string): Promise<boolean> {
  const botID = api.getCurrentUserID();
  
  // Method 1: Kiểm tra từ messageTracker
  try {
    const { getBotMessages } = await import('./messageTracker');
    const botMessages = getBotMessages(threadID);
    const found = botMessages.some(msg => msg.messageID === messageID);
    if (found) {
      Logger.debug(`[REACTION] Message found in tracker`);
      return true;
    }
  } catch (e) {
    // Ignore tracker errors
  }
  
  // Method 2: Kiểm tra từ thread history
  try {
    const history = await api.getThreadHistory(threadID, 50, null);
    const msg = history.find((m: any) => m.messageID === messageID);
    
    if (msg) {
      const senderID = msg.senderID || (msg as any).authorID || (msg as any).userID;
      const isBot = senderID === botID;
      Logger.debug(`[REACTION] History check: senderID=${senderID}, botID=${botID}, isBot=${isBot}`);
      return isBot;
    }
  } catch (e: any) {
    Logger.debug(`[REACTION] History check failed: ${e.message}`);
  }
  
  return false;
}

/**
 * Thử unsend message với nhiều phương pháp
 */
async function tryUnsendMessage(api: API, messageID: string, threadID: string): Promise<boolean> {
  const methods = [
    // Method 1: unsendMessage(messageID)
    async () => {
      await api.unsendMessage(messageID);
      return 1;
    },
    // Method 2: unsendMessage(messageID, threadID)
    async () => {
      await (api as any).unsendMessage(messageID, threadID);
      return 2;
    },
    // Method 3: unsendMessage({messageID, threadID})
    async () => {
      await (api as any).unsendMessage({ messageID, threadID });
      return 3;
    },
    // Method 4: deleteMessage(messageID, threadID)
    async () => {
      await (api as any).deleteMessage(messageID, threadID);
      return 4;
    },
    // Method 5: removeMessage(messageID)
    async () => {
      await (api as any).removeMessage(messageID);
      return 5;
    }
  ];
  
  for (const method of methods) {
    try {
      const methodNum = await method();
      Logger.info(`[REACTION] ✅ Method ${methodNum} succeeded: unsent message ${messageID}`);
      return true;
    } catch (error: any) {
      Logger.debug(`[REACTION] Method failed: ${error.message}`);
      continue;
    }
  }
  
  return false;
}

/**
 * Xử lý reaction event từ Facebook
 */
export async function handleReaction(api: API, event: any): Promise<void> {
  try {
    // Try autoxs reaction handler first
    try {
      const { handleAutoxsReaction } = await import('../../modules/commands/Nhóm/autoxs');
      const handled = await handleAutoxsReaction(api, event);
      if (handled) {
        return; // Handled by autoxs
      }
    } catch (error: any) {
      // Ignore if autoxs handler doesn't exist or fails
      Logger.debug(`[REACTION] Autoxs handler: ${error.message}`);
    }
    
    // Fallback to camxuc handler
    try {
      const { handleReactionFromCamxuc } = await import('../../modules/commands/Tiện ích/camxuc');
      await handleReactionFromCamxuc(api, event);
    } catch (error: any) {
      Logger.error(`[REACTION] ❌ Error calling handleReactionFromCamxuc: ${error.message}`);
      if (error.stack) {
        Logger.debug(`[REACTION] Stack: ${error.stack}`);
      }
    }
  } catch (error: any) {
    Logger.error(`[REACTION] ❌ Error in handleReaction: ${error.message}`);
  }
}
