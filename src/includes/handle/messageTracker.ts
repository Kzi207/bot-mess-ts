import fs from 'fs';
import path from 'path';

interface BotMessage {
  messageID: string;
  threadID: string;
  timestamp: number;
}

const dataDir = path.join(process.cwd(), 'data');
const messageTrackerPath = path.join(dataDir, 'bot_messages.json');

// Đảm bảo thư mục data tồn tại
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

/**
 * Read bot messages from file
 */
function readBotMessages(): Record<string, BotMessage[]> {
  try {
    if (!fs.existsSync(messageTrackerPath)) return {};
    const raw = fs.readFileSync(messageTrackerPath, 'utf-8');
    return raw && raw.trim() ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

/**
 * Save bot messages to file
 */
function saveBotMessages(data: Record<string, BotMessage[]>): void {
  fs.writeFileSync(messageTrackerPath, JSON.stringify(data, null, 2));
}

/**
 * Track a bot message
 */
export function trackBotMessage(threadID: string, messageID: string): void {
  try {
    const data = readBotMessages();
    
    if (!data[threadID]) {
      data[threadID] = [];
    }
    
    // Add message
    data[threadID].push({
      messageID,
      threadID,
      timestamp: Date.now()
    });
    
    // Limit to last 1000 messages per thread to avoid file size issues
    if (data[threadID].length > 1000) {
      data[threadID] = data[threadID].slice(-1000);
    }
    
    saveBotMessages(data);
  } catch (error) {
    console.error('Error tracking bot message:', error);
  }
}

/**
 * Get all bot messages for a thread
 */
export function getBotMessages(threadID: string): BotMessage[] {
  const data = readBotMessages();
  return data[threadID] || [];
}

/**
 * Clear bot messages for a thread
 */
export function clearBotMessages(threadID: string): number {
  const data = readBotMessages();
  const count = data[threadID]?.length || 0;
  delete data[threadID];
  saveBotMessages(data);
  return count;
}

/**
 * Remove specific messages after unsending
 */
export function removeBotMessages(threadID: string, messageIDs: string[]): void {
  const data = readBotMessages();
  if (data[threadID]) {
    data[threadID] = data[threadID].filter(msg => !messageIDs.includes(msg.messageID));
    saveBotMessages(data);
  }
}

