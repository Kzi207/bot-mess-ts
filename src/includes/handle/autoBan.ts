import { API } from '../../utils/fca';
import { EventData } from '../../types';
import { DatabaseManager } from '../database';
import { ThreadController } from '../controllers/threads';
import { Logger } from '../../utils';
import fs from 'fs';
import path from 'path';

interface MessageHistory {
  userID: string;
  messages: Array<{
    content: string;
    timestamp: number;
  }>;
}

interface AutoBanConfig {
  enabled: boolean;
  spamThreshold: number; // Số tin nhắn trong khoảng thời gian
  spamTimeWindow: number; // Khoảng thời gian (ms) để xem xét spam
  autoBanOnSpam: boolean;
  autoBanOnCurse: boolean;
  autoBanOnAdminCurse: boolean; // Mới: ban khi chửi admin
  warningBeforeBan: boolean;
  maxWarnings: number;
}

interface BannedUser {
  userID: string;
  userName: string;
  threadID: string;
  reason: string;
  bannedAt: number;
  bannedBy: string; // 'auto' hoặc admin userID
}

// Lưu lịch sử tin nhắn theo thread và user
const messageHistory = new Map<string, Map<string, MessageHistory>>();

// Danh sách từ chửi bot (có thể mở rộng)
const curseWords = [
  'bot ngu',
  'bot dốt',
  'bot chết',
  'bot ngu ngốc',
  'bot đần',
  'bot thảo',
  'fuck bot',
  'bot điên',
  'bot điên rồ',
  'bot chó',
  'bot lồn',
  'địt bot',
  'bot ngáo',
  'bot cặc'
];

// Danh sách từ chửi admin
const adminCurseWords = [
  'admin ngu',
  'admin dốt',
  'admin chết',
  'admin ngu ngốc',
  'admin đần',
  'admin thảo',
  'fuck admin',
  'admin điên',
  'admin điên rồ',
  'admin chó',
  'admin lồn',
  'địt admin',
  'admin ngáo',
  'admin cặc',
  'ad ngu',
  'ad dốt',
  'ad chết',
  'fuck ad',
  'ad điên',
  'ad chó',
  'địt ad',
  'khánh duy ngu',
  'kzi ngu'
];

// Warning count per user per thread
const warnings = new Map<string, Map<string, number>>();

/**
 * Get default auto ban config
 */
function getDefaultConfig(): AutoBanConfig {
  return {
    enabled: true,
    spamThreshold: 5, // 5 tin nhắn
    spamTimeWindow: 10 * 1000, // Trong 10 giây
    autoBanOnSpam: true,
    autoBanOnCurse: true,
    autoBanOnAdminCurse: true, // Mới: ban khi chửi admin
    warningBeforeBan: true,
    maxWarnings: 2
  };
}

/**
 * Load auto ban config
 */
function loadAutoBanConfig(): AutoBanConfig {
  const configPath = path.join(process.cwd(), 'data', 'autoBanConfig.json');
  try {
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, 'utf-8');
      // Validate JSON before parsing
      if (raw.trim()) {
        const config = JSON.parse(raw);
        return { ...getDefaultConfig(), ...config };
      }
    }
  } catch (e: any) {
    Logger.error(`Error loading auto ban config from ${configPath}: ${e.message}`);
    // If config file is corrupted, delete it and return default
    try {
      if (fs.existsSync(configPath)) {
        fs.unlinkSync(configPath);
        Logger.info(`Deleted corrupted auto ban config file, using defaults`);
      }
    } catch (deleteError) {
      // Ignore delete errors
    }
  }
  return getDefaultConfig();
}

/**
 * Save auto ban config
 */
function saveAutoBanConfig(config: AutoBanConfig): void {
  const dataDir = path.join(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const configPath = path.join(dataDir, 'autoBanConfig.json');
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
}

/**
 * Load banned users from ban.json
 */
function loadBannedUsers(): BannedUser[] {
  const banPath = path.join(process.cwd(), 'data', 'ban.json');
  try {
    if (fs.existsSync(banPath)) {
      const raw = fs.readFileSync(banPath, 'utf-8');
      if (raw.trim()) {
        const data = JSON.parse(raw);
        return data.bannedUsers || [];
      }
    }
  } catch (e: any) {
    Logger.error(`Error loading ban.json: ${e.message}`);
  }
  return [];
}

/**
 * Save banned users to ban.json
 */
function saveBannedUsers(users: BannedUser[]): void {
  const dataDir = path.join(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const banPath = path.join(dataDir, 'ban.json');
  fs.writeFileSync(banPath, JSON.stringify({ bannedUsers: users }, null, 2));
}

/**
 * Add user to ban list
 */
export function addToBanList(userID: string, userName: string, threadID: string, reason: string, bannedBy: string = 'auto'): void {
  const bannedUsers = loadBannedUsers();

  // Check if already banned in this thread
  const existing = bannedUsers.find(u => u.userID === userID && u.threadID === threadID);
  if (existing) {
    return; // Already banned
  }

  bannedUsers.push({
    userID,
    userName,
    threadID,
    reason,
    bannedAt: Date.now(),
    bannedBy
  });

  saveBannedUsers(bannedUsers);
}

/**
 * Remove user from ban list
 */
export function removeFromBanList(userID: string, threadID: string): boolean {
  const bannedUsers = loadBannedUsers();
  const filtered = bannedUsers.filter(u => !(u.userID === userID && u.threadID === threadID));

  if (filtered.length === bannedUsers.length) {
    return false; // User not found
  }

  saveBannedUsers(filtered);
  return true;
}

/**
 * Check if user is banned
 */
export function isUserBanned(userID: string, threadID: string): boolean {
  const bannedUsers = loadBannedUsers();
  return bannedUsers.some(u => u.userID === userID && u.threadID === threadID);
}

/**
 * Get all banned users in a thread
 */
export function getBannedUsersInThread(threadID: string): BannedUser[] {
  const bannedUsers = loadBannedUsers();
  return bannedUsers.filter(u => u.threadID === threadID);
}

/**
 * Get ban info for a user
 */
export function getBanInfo(userID: string, threadID: string): BannedUser | null {
  const bannedUsers = loadBannedUsers();
  return bannedUsers.find(u => u.userID === userID && u.threadID === threadID) || null;
}

/**
 * Check if message contains curse words
 */
function containsCurseWord(message: string): boolean {
  const lowerMessage = message.toLowerCase().trim();
  return curseWords.some(word => lowerMessage.includes(word.toLowerCase()));
}

/**
 * Check if message contains admin curse words
 */
function containsAdminCurseWord(message: string): boolean {
  const lowerMessage = message.toLowerCase().trim();
  return adminCurseWords.some(word => lowerMessage.includes(word.toLowerCase()));
}

/**
 * Check if user is spamming
 */
function isSpamming(userID: string, threadID: string, config: AutoBanConfig): boolean {
  if (!messageHistory.has(threadID)) {
    messageHistory.set(threadID, new Map());
  }

  const threadHistory = messageHistory.get(threadID)!;
  if (!threadHistory.has(userID)) {
    threadHistory.set(userID, { userID, messages: [] });
  }

  const userHistory = threadHistory.get(userID)!;
  const now = Date.now();

  // Lọc tin nhắn trong khoảng thời gian
  userHistory.messages = userHistory.messages.filter(
    msg => now - msg.timestamp < config.spamTimeWindow
  );

  // Kiểm tra nếu vượt ngưỡng
  if (userHistory.messages.length >= config.spamThreshold) {
    return true;
  }

  return false;
}

/**
 * Add message to history
 */
function addMessageToHistory(userID: string, threadID: string, content: string): void {
  if (!messageHistory.has(threadID)) {
    messageHistory.set(threadID, new Map());
  }

  const threadHistory = messageHistory.get(threadID)!;
  if (!threadHistory.has(userID)) {
    threadHistory.set(userID, { userID, messages: [] });
  }

  const userHistory = threadHistory.get(userID)!;
  userHistory.messages.push({
    content,
    timestamp: Date.now()
  });

  // Giữ tối đa 20 tin nhắn gần nhất
  if (userHistory.messages.length > 20) {
    userHistory.messages = userHistory.messages.slice(-20);
  }
}

/**
 * Get warning count
 */
function getWarningCount(userID: string, threadID: string): number {
  if (!warnings.has(threadID)) {
    warnings.set(threadID, new Map());
  }
  return warnings.get(threadID)!.get(userID) || 0;
}

/**
 * Increment warning count
 */
function incrementWarning(userID: string, threadID: string): number {
  if (!warnings.has(threadID)) {
    warnings.set(threadID, new Map());
  }
  const threadWarnings = warnings.get(threadID)!;
  const current = threadWarnings.get(userID) || 0;
  threadWarnings.set(userID, current + 1);
  return current + 1;
}

/**
 * Clear warnings for user
 */
function clearWarnings(userID: string, threadID: string): void {
  if (warnings.has(threadID)) {
    warnings.get(threadID)!.delete(userID);
  }
}

/**
 * Ban user automatically
 */
async function autoBanUser(
  api: API,
  db: DatabaseManager,
  userID: string,
  threadID: string,
  reason: string
): Promise<void> {
  try {
    // Lưu vào database (giữ nguyên logic cũ)
    const threadController = new ThreadController(db);
    await threadController.addBannedUser(threadID, userID);

    // Lấy tên người dùng
    let userName = userID;
    try {
      const userInfo = await api.getUserInfo(userID);
      userName = (userInfo as any)[userID]?.name || userID;
    } catch (e) {
      // Ignore
    }

    // Lưu vào ban.json
    addToBanList(userID, userName, threadID, reason, 'auto');

    await api.sendMessage(
      `🚫 Đã tự động ban ${userName}!\n📝 Lý do: ${reason}`,
      threadID
    );

    Logger.warn(`Auto-banned user ${userID} in thread ${threadID}: ${reason}`);
  } catch (error: any) {
    Logger.error(`Error auto-banning user: ${error.message}`);
  }
}

/**
 * Check and handle auto ban for message
 */
export async function checkAutoBan(
  api: API,
  db: DatabaseManager,
  event: EventData
): Promise<boolean> {
  try {
    const { senderID, threadID, body } = event;

    // Skip if no message body
    if (!body || !body.trim()) {
      return false;
    }

    // Load config
    const config = loadAutoBanConfig();

    // Skip if disabled
    if (!config.enabled) {
      return false;
    }

    // Check if user is admin (skip ban for admin)
    const configPath = path.join(process.cwd(), 'config.json');
    try {
      const botConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      if (botConfig.admin && Array.isArray(botConfig.admin) && botConfig.admin.includes(senderID)) {
        return false;
      }
    } catch (error: any) {
      Logger.error(`Error reading config.json in checkAutoBan: ${error.message}`);
      // Continue with ban check if config read fails
    }

    // Check if user is already banned
    const threadController = new ThreadController(db);
    const isBanned = await threadController.isUserBanned(threadID, senderID);
    if (isBanned) {
      return false;
    }

    const messageContent = body.trim();
    let shouldBan = false;
    let banReason = '';

    // Check for curse words
    if (config.autoBanOnCurse && containsCurseWord(messageContent)) {
      if (config.warningBeforeBan) {
        const warningCount = incrementWarning(senderID, threadID);
        const maxWarnings = config.maxWarnings || 2;

        if (warningCount >= maxWarnings) {
          shouldBan = true;
          banReason = 'Chửi bot';
          clearWarnings(senderID, threadID);
        } else {
          try {
            const userInfo = await api.getUserInfo(senderID);
            const userName = (userInfo as any)[senderID]?.name || senderID;
            await api.sendMessage(
              `⚠️ Cảnh báo ${warningCount}/${maxWarnings}: ${userName}, không được chửi bot!`,
              threadID
            );
          } catch (e) {
            // Ignore
          }
          return false;
        }
      } else {
        shouldBan = true;
        banReason = 'Chửi bot';
      }
    }

    // Check for admin curse words (chửi admin)
    if (!shouldBan && config.autoBanOnAdminCurse && containsAdminCurseWord(messageContent)) {
      if (config.warningBeforeBan) {
        const warningCount = incrementWarning(senderID, threadID);
        const maxWarnings = config.maxWarnings || 2;

        if (warningCount >= maxWarnings) {
          shouldBan = true;
          banReason = 'Chửi admin';
          clearWarnings(senderID, threadID);
        } else {
          try {
            const userInfo = await api.getUserInfo(senderID);
            const userName = (userInfo as any)[senderID]?.name || senderID;
            await api.sendMessage(
              `⚠️ Cảnh báo ${warningCount}/${maxWarnings}: ${userName}, không được chửi admin!`,
              threadID
            );
          } catch (e) {
            // Ignore
          }
          return false;
        }
      } else {
        shouldBan = true;
        banReason = 'Chửi admin';
      }
    }

    // Check for spam
    if (!shouldBan && config.autoBanOnSpam) {
      addMessageToHistory(senderID, threadID, messageContent);

      if (isSpamming(senderID, threadID, config)) {
        if (config.warningBeforeBan) {
          const warningCount = incrementWarning(senderID, threadID);
          const maxWarnings = config.maxWarnings || 2;

          if (warningCount >= maxWarnings) {
            shouldBan = true;
            banReason = 'Spam';
            clearWarnings(senderID, threadID);
            // Clear spam history
            if (messageHistory.has(threadID)) {
              messageHistory.get(threadID)!.delete(senderID);
            }
          } else {
            try {
              const userInfo = await api.getUserInfo(senderID);
              const userName = (userInfo as any)[senderID]?.name || senderID;
              await api.sendMessage(
                `⚠️ Cảnh báo ${warningCount}/${maxWarnings}: ${userName}, không được spam!`,
                threadID
              );
            } catch (e) {
              // Ignore
            }
            return false;
          }
        } else {
          shouldBan = true;
          banReason = 'Spam';
          // Clear spam history
          if (messageHistory.has(threadID)) {
            messageHistory.get(threadID)!.delete(senderID);
          }
        }
      }
    } else if (!shouldBan) {
      // Add to history even if not checking spam (for future checks)
      addMessageToHistory(senderID, threadID, messageContent);
    }

    // Ban user if needed
    if (shouldBan) {
      await autoBanUser(api, db, senderID, threadID, banReason);
      return true;
    }

    return false;
  } catch (error: any) {
    Logger.error(`Error in checkAutoBan: ${error.message}`);
    return false;
  }
}

/**
 * Export config management functions
 */
export function getAutoBanConfig(): AutoBanConfig {
  return loadAutoBanConfig();
}

export function updateAutoBanConfig(updates: Partial<AutoBanConfig>): void {
  const config = loadAutoBanConfig();
  const newConfig = { ...config, ...updates };
  saveAutoBanConfig(newConfig);
}

