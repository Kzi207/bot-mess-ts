import { API } from '../../utils/fca';
import { DatabaseManager } from '../database';
import { EventData, CommandContext } from '../../types';
import { Logger } from '../../utils';
import { callGeminiAPI, getGeminiApiKey } from '../gemini';
import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { createReadStream, createWriteStream } from 'fs';

// Store bot message IDs for reply tracking: threadID -> botMessageID
const botMessageIDs = new Map<string, string>();

/**
 * Xử lý reply cho chat AI - tiếp tục cuộc trò chuyện khi người dùng reply vào bot
 */
export async function handleSuReply(
  api: API,
  db: DatabaseManager,
  event: EventData
): Promise<boolean> {
  try {
    const { body, threadID, messageReply, senderID } = event;
    
    // Kiểm tra xem có reply không
    if (!messageReply) {
      return false;
    }
    
    // Kiểm tra xem reply có phải vào tin nhắn của bot không
    const botMessageID = botMessageIDs.get(threadID);
    const replyMessageID = messageReply.messageID || messageReply.id;
    
    Logger.debug(`[handleSuReply] Checking reply - botMessageID: ${botMessageID}, replyMessageID: ${replyMessageID}`);
    
    // Nếu không có botMessageID trong Map, có thể là bot chưa gửi tin nhắn nào trong thread này
    if (!botMessageID) {
      Logger.debug(`[handleSuReply] No bot message ID found for thread ${threadID}`);
      return false;
    }
    
    // Kiểm tra messageID có khớp không (thử cả messageID và id)
    if (replyMessageID !== botMessageID && messageReply.messageID !== botMessageID && messageReply.id !== botMessageID) {
      Logger.debug(`[handleSuReply] Message ID mismatch - expected: ${botMessageID}, got: ${replyMessageID}`);
      return false; // Không phải reply vào bot message của chúng ta
    }
    
    // Bỏ qua tin nhắn rỗng
    if (!body || !body.trim()) {
      Logger.debug(`[handleSuReply] Empty message body`);
      return false;
    }
    
    const message = body.trim();
    
    // Bỏ yêu cầu phải có từ "su" - chỉ cần reply vào bot là đủ
    Logger.info(`[handleSuReply] Reply to bot message detected, continuing conversation`);
    
    // Gọi Gemini API để tiếp tục cuộc trò chuyện
    try {
      const response = await callChatAPI(message, api, db, event);
      const botMessage = await api.sendMessage(response, threadID);
      
      // Cập nhật messageID mới của bot
      const newBotMessageID = botMessage?.messageID || botMessage?.id || '';
      if (newBotMessageID) {
        botMessageIDs.set(threadID, newBotMessageID);
        Logger.debug(`[handleSuReply] Updated bot message ID for thread ${threadID}: ${newBotMessageID}`);
      } else {
        Logger.warn(`[handleSuReply] Could not get new bot message ID`);
      }
      
      return true; // Đã xử lý
    } catch (error: any) {
      Logger.error(`Error in chat API reply: ${error.message}`);
      return false;
    }
  } catch (error: any) {
    Logger.error(`Error in handleSuReply: ${error.message}`);
    return false;
  }
}

/**
 * Kiểm tra tin nhắn có chứa từ khóa su/mi không
 */
function hasSuMiKeywords(text: string): boolean {
  if (!text) return false;
  const lowerText = text.toLowerCase();
  
  // Danh sách từ khóa: su, Su, mi, Mi, và các biến thể
  const keywords = ['su', 'mi'];
  
  // Tách text thành các từ và kiểm tra
  const words = lowerText.split(/\s+/);
  
  for (const word of words) {
    if (keywords.includes(word.toLowerCase())) {
      return true;
    }
  }
  
  return false;
}

/**
 * Kiểm tra tin nhắn có chứa từ "su" không
 */
function hasSuKeyword(text: string): boolean {
  if (!text) return false;
  const lowerText = text.toLowerCase();
  
  // Tách text thành các từ và kiểm tra
  const words = lowerText.split(/\s+/);
  
  return words.includes('su');
}

/**
 * Kiểm tra tin nhắn có chứa link nhạc không (YouTube, SoundCloud, Spotify, etc.)
 */
function hasMusicLink(text: string): boolean {
  if (!text) return false;
  
  const musicLinkPatterns = [
    /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/|soundcloud\.com\/|open\.spotify\.com\/track\/|spotify\.com\/track\/)/i,
    /(?:music\.)?youtube\.com/i,
    /soundcloud\.com/i,
    /spotify\.com/i
  ];
  
  for (const pattern of musicLinkPatterns) {
    if (pattern.test(text)) {
      return true;
    }
  }
  
  return false;
}

/**
 * Kiểm tra tin nhắn có chứa từ khóa nhạc không
 */
function hasMusicKeywords(text: string): boolean {
  if (!text) return false;
  const lowerText = text.toLowerCase();
  
  // Danh sách từ khóa nhạc
  const musicKeywords = [
    'nhạc',
    'bài',
    'hát',
    'music',
    'song',
    'bài hát',
    'tải nhạc',
    'play nhạc',
    'nghe nhạc',
    'bài nhạc'
  ];
  
  // Kiểm tra từng từ khóa
  for (const keyword of musicKeywords) {
    if (lowerText.includes(keyword)) {
      return true;
    }
  }
  
  return false;
}

/**
 * Phân tích tin nhắn bằng AI để xác định xem có phải yêu cầu tải nhạc không
 * Trả về tên bài hát nếu tìm thấy, null nếu không
 */
async function analyzeMusicRequest(
  message: string,
  api: API,
  db: DatabaseManager,
  event: EventData
): Promise<string | null> {
  try {
    const apiKey = getGeminiApiKey();
    if (!apiKey || apiKey.trim() === '') {
      return null;
    }
    
    // Tạo prompt để AI phân tích
    const analyzePrompt = `Phân tích tin nhắn sau và xác định xem người dùng có muốn tải/tìm bài hát không. Nếu có, hãy trích xuất TÊN BÀI HÁT. Nếu không, trả về "NO".
    
Tin nhắn: "${message}"

Yêu cầu:
- Chỉ trả về TÊN BÀI HÁT nếu người dùng muốn tải/tìm nhạc
- Nếu là link nhạc (YouTube, SoundCloud, Spotify), trả về tên bài hát từ link đó (nếu có thể) hoặc "NO"
- Nếu không phải yêu cầu nhạc, trả về "NO"
- Chỉ trả về tên bài hát, không có giải thích gì khác

Trả lời:`;
    
    const response = await callGeminiAPI(analyzePrompt, apiKey, `Bạn là một hệ thống phân tích. Hãy trả lời ngắn gọn, chỉ trả về tên bài hát hoặc "NO".`);
    
    const songName = response.trim();
    if (songName && songName.toUpperCase() !== 'NO' && songName.length > 0) {
      Logger.info(`[analyzeMusicRequest] Detected song request: "${songName}"`);
      return songName;
    }
    
    return null;
  } catch (error: any) {
    Logger.debug(`[analyzeMusicRequest] Error: ${error.message}`);
    return null;
  }
}

/**
 * Trích xuất query từ tin nhắn (bỏ các từ khóa trigger)
 */
function extractQuery(text: string, removeKeywords: string[] = []): string {
  if (!text) return '';
  
  let query = text.trim();
  
  // Loại bỏ các từ khóa trigger
  for (const keyword of removeKeywords) {
    const regex = new RegExp(`\\b${keyword}\\b`, 'gi');
    query = query.replace(regex, '').trim();
  }
  
  return query.trim();
}

/**
 * Chuẩn hóa chuỗi tiếng Việt - bỏ dấu
 */
function removeVietnameseTones(str: string): string {
  if (!str) return '';
  
  const vietnameseMap: { [key: string]: string } = {
    'à': 'a', 'á': 'a', 'ạ': 'a', 'ả': 'a', 'ã': 'a',
    'â': 'a', 'ầ': 'a', 'ấ': 'a', 'ậ': 'a', 'ẩ': 'a', 'ẫ': 'a',
    'ă': 'a', 'ằ': 'a', 'ắ': 'a', 'ặ': 'a', 'ẳ': 'a', 'ẵ': 'a',
    'è': 'e', 'é': 'e', 'ẹ': 'e', 'ẻ': 'e', 'ẽ': 'e',
    'ê': 'e', 'ề': 'e', 'ế': 'e', 'ệ': 'e', 'ể': 'e', 'ễ': 'e',
    'ì': 'i', 'í': 'i', 'ị': 'i', 'ỉ': 'i', 'ĩ': 'i',
    'ò': 'o', 'ó': 'o', 'ọ': 'o', 'ỏ': 'o', 'õ': 'o',
    'ô': 'o', 'ồ': 'o', 'ố': 'o', 'ộ': 'o', 'ổ': 'o', 'ỗ': 'o',
    'ơ': 'o', 'ờ': 'o', 'ớ': 'o', 'ợ': 'o', 'ở': 'o', 'ỡ': 'o',
    'ù': 'u', 'ú': 'u', 'ụ': 'u', 'ủ': 'u', 'ũ': 'u',
    'ư': 'u', 'ừ': 'u', 'ứ': 'u', 'ự': 'u', 'ử': 'u', 'ữ': 'u',
    'ỳ': 'y', 'ý': 'y', 'ỵ': 'y', 'ỷ': 'y', 'ỹ': 'y',
    'đ': 'd',
    'À': 'A', 'Á': 'A', 'Ạ': 'A', 'Ả': 'A', 'Ã': 'A',
    'Â': 'A', 'Ầ': 'A', 'Ấ': 'A', 'Ậ': 'A', 'Ẩ': 'A', 'Ẫ': 'A',
    'Ă': 'A', 'Ằ': 'A', 'Ắ': 'A', 'Ặ': 'A', 'Ẳ': 'A', 'Ẵ': 'A',
    'È': 'E', 'É': 'E', 'Ẹ': 'E', 'Ẻ': 'E', 'Ẽ': 'E',
    'Ê': 'E', 'Ề': 'E', 'Ế': 'E', 'Ệ': 'E', 'Ể': 'E', 'Ễ': 'E',
    'Ì': 'I', 'Í': 'I', 'Ị': 'I', 'Ỉ': 'I', 'Ĩ': 'I',
    'Ò': 'O', 'Ó': 'O', 'Ọ': 'O', 'Ỏ': 'O', 'Õ': 'O',
    'Ô': 'O', 'Ồ': 'O', 'Ố': 'O', 'Ộ': 'O', 'Ổ': 'O', 'Ỗ': 'O',
    'Ơ': 'O', 'Ờ': 'O', 'Ớ': 'O', 'Ợ': 'O', 'Ở': 'O', 'Ỡ': 'O',
    'Ù': 'U', 'Ú': 'U', 'Ụ': 'U', 'Ủ': 'U', 'Ũ': 'U',
    'Ư': 'U', 'Ừ': 'U', 'Ứ': 'U', 'Ự': 'U', 'Ử': 'U', 'Ữ': 'U',
    'Ỳ': 'Y', 'Ý': 'Y', 'Ỵ': 'Y', 'Ỷ': 'Y', 'Ỹ': 'Y',
    'Đ': 'D'
  };
  
  let result = str;
  for (const [vietnamese, latin] of Object.entries(vietnameseMap)) {
    result = result.replace(new RegExp(vietnamese, 'g'), latin);
  }
  return result;
}

/**
 * So sánh từng ký tự giữa 2 chuỗi
 * Trả về số ký tự khớp / tổng số ký tự
 */
function characterByCharacterMatch(str1: string, str2: string): number {
  if (!str1 || !str2) return 0;
  
  const s1 = str1.toLowerCase();
  const s2 = str2.toLowerCase();
  const minLen = Math.min(s1.length, s2.length);
  const maxLen = Math.max(s1.length, s2.length);
  
  if (maxLen === 0) return 1;
  
  let matches = 0;
  for (let i = 0; i < minLen; i++) {
    if (s1[i] === s2[i]) {
      matches++;
    }
  }
  
  // Bonus điểm nếu các ký tự đầu khớp (quan trọng với tên)
  const prefixMatches = Math.min(3, matches); // Tối đa 3 ký tự đầu
  const prefixBonus = prefixMatches * 0.1; // Bonus 0.1 mỗi ký tự đầu khớp
  
  return (matches / maxLen) + prefixBonus;
}

/**
 * Tính Jaro-Winkler similarity (tốt cho tên, ưu tiên phần đầu)
 */
function jaroWinklerSimilarity(str1: string, str2: string): number {
  if (!str1 || !str2) return 0;
  
  const s1 = str1.toLowerCase();
  const s2 = str2.toLowerCase();
  
  if (s1 === s2) return 1;
  
  // Jaro similarity
  const matchWindow = Math.floor(Math.max(s1.length, s2.length) / 2) - 1;
  if (matchWindow < 0) return 0;
  
  const s1Matches: boolean[] = new Array(s1.length).fill(false);
  const s2Matches: boolean[] = new Array(s2.length).fill(false);
  
  let matches = 0;
  let transpositions = 0;
  
  // Tìm matches
  for (let i = 0; i < s1.length; i++) {
    const start = Math.max(0, i - matchWindow);
    const end = Math.min(i + matchWindow + 1, s2.length);
    
    for (let j = start; j < end; j++) {
      if (s2Matches[j] || s1[i] !== s2[j]) continue;
      s1Matches[i] = true;
      s2Matches[j] = true;
      matches++;
      break;
    }
  }
  
  if (matches === 0) return 0;
  
  // Tìm transpositions
  let k = 0;
  for (let i = 0; i < s1.length; i++) {
    if (!s1Matches[i]) continue;
    while (!s2Matches[k]) k++;
    if (s1[i] !== s2[k]) transpositions++;
    k++;
  }
  
  // Jaro distance
  const jaro = (
    matches / s1.length +
    matches / s2.length +
    (matches - transpositions / 2) / matches
  ) / 3;
  
  // Winkler modification (ưu tiên prefix)
  let prefixLen = 0;
  for (let i = 0; i < Math.min(4, s1.length, s2.length); i++) {
    if (s1[i] === s2[i]) prefixLen++;
    else break;
  }
  
  const winklerBonus = Math.min(0.25, prefixLen * 0.1);
  return jaro + winklerBonus * (1 - jaro);
}

/**
 * Kiểm tra xem tất cả các ký tự trong search có xuất hiện trong target không
 * (có thể không liên tiếp)
 */
function containsAllCharacters(search: string, target: string): boolean {
  const searchChars = search.toLowerCase().replace(/\s+/g, '').split('');
  const targetLower = target.toLowerCase().replace(/\s+/g, '');
  
  for (const char of searchChars) {
    if (!targetLower.includes(char)) {
      return false;
    }
  }
  return true;
}

/**
 * Đếm số ký tự trong search xuất hiện trong target
 */
function countMatchingCharacters(search: string, target: string): number {
  const searchChars = search.toLowerCase().replace(/\s+/g, '').split('');
  const targetLower = target.toLowerCase().replace(/\s+/g, '');
  
  let matches = 0;
  for (const char of searchChars) {
    if (targetLower.includes(char)) {
      matches++;
    }
  }
  return matches;
}

/**
 * Tính độ tương đồng giữa 2 chuỗi (0-1, 1 là giống nhất)
 * Đơn giản: Chỉ cần trong tên có các chữ cái đúng là được
 */
function stringSimilarity(str1: string, str2: string): number {
  if (!str1 || !str2) return 0;
  
  const s1 = str1.toLowerCase().trim();
  const s2 = str2.toLowerCase().trim();
  
  // Nếu giống hệt nhau
  if (s1 === s2) return 1;
  
  // Chuẩn hóa không dấu để so sánh
  const s1NoTone = removeVietnameseTones(s1);
  const s2NoTone = removeVietnameseTones(s2);
  
  // Nếu giống nhau sau khi bỏ dấu
  if (s1NoTone === s2NoTone) return 1;
  
  // Kiểm tra chứa (có dấu)
  if (s1.includes(s2) || s2.includes(s1)) {
    return 0.95;
  }
  
  // Kiểm tra chứa (không dấu)
  if (s1NoTone.includes(s2NoTone) || s2NoTone.includes(s1NoTone)) {
    return 0.9;
  }
  
  // Kiểm tra xem tất cả ký tự trong s1 có trong s2 không (có dấu)
  if (containsAllCharacters(s1, s2)) {
    const matches = countMatchingCharacters(s1, s2);
    const matchRatio = matches / s1.replace(/\s+/g, '').length;
    return Math.min(0.85, matchRatio * 0.9);
  }
  
  // Kiểm tra xem tất cả ký tự trong s1 có trong s2 không (không dấu)
  if (containsAllCharacters(s1NoTone, s2NoTone)) {
    const matches = countMatchingCharacters(s1NoTone, s2NoTone);
    const matchRatio = matches / s1NoTone.replace(/\s+/g, '').length;
    return Math.min(0.8, matchRatio * 0.85);
  }
  
  // Kiểm tra xem tất cả ký tự trong s2 có trong s1 không (không dấu)
  if (containsAllCharacters(s2NoTone, s1NoTone)) {
    const matches = countMatchingCharacters(s2NoTone, s1NoTone);
    const matchRatio = matches / s2NoTone.replace(/\s+/g, '').length;
    return Math.min(0.8, matchRatio * 0.85);
  }
  
  // Đếm số ký tự khớp (không dấu)
  const matches = countMatchingCharacters(s1NoTone, s2NoTone);
  const totalChars = Math.max(s1NoTone.replace(/\s+/g, '').length, s2NoTone.replace(/\s+/g, '').length);
  
  if (totalChars === 0) return 0;
  
  // Nếu có ít nhất 60% ký tự khớp
  const matchRatio = matches / totalChars;
  if (matchRatio >= 0.6) {
    return matchRatio * 0.7;
  }
  
  return 0;
}

/**
 * Tính khoảng cách Levenshtein giữa 2 chuỗi
 */
function levenshteinDistance(str1: string, str2: string): number {
  const matrix: number[][] = [];
  
  for (let i = 0; i <= str2.length; i++) {
    matrix[i] = [i];
  }
  
  for (let j = 0; j <= str1.length; j++) {
    matrix[0][j] = j;
  }
  
  for (let i = 1; i <= str2.length; i++) {
    for (let j = 1; j <= str1.length; j++) {
      if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1       // deletion
        );
      }
    }
  }
  
  return matrix[str2.length][str1.length];
}

/**
 * Tìm người dùng theo tên trong nhóm với fuzzy matching
 * Trả về { userID, name, similarity } hoặc null
 */
export async function findUserByName(
  api: API,
  threadID: string,
  searchName: string,
  minSimilarity: number = 0.3
): Promise<{ userID: string; name: string; similarity: number } | null> {
  try {
    if (!searchName || !searchName.trim()) {
      return null;
    }
    
    const normalizedSearch = searchName.trim().toLowerCase();
    
    // Lấy thông tin thread để lấy danh sách thành viên
    const threadInfo = await api.getThreadInfo(threadID);
    if (!threadInfo) {
      Logger.debug(`[findUserByName] Cannot get thread info for ${threadID}`);
      return null;
    }
    
    // Lấy danh sách participant IDs
    const participantIDs = (threadInfo as any).participantIDs || (threadInfo as any).participants || [];
    
    if (participantIDs.length === 0) {
      Logger.debug(`[findUserByName] No participants in thread ${threadID}`);
      return null;
    }
    
    // Lấy thông tin của tất cả thành viên
    const usersInfo = await api.getUserInfo(participantIDs);
    
    let bestMatch: { userID: string; name: string; similarity: number } | null = null;
    let bestSimilarity = 0;
    
    // Tìm kiếm trong từng thành viên
    for (const userID of participantIDs) {
      try {
        const userInfo = (usersInfo as any)?.[userID] || (usersInfo as any);
        const userName = userInfo?.name || '';
        
        if (!userName) continue;
        
        // Tính độ tương đồng với từng phần của tên (ví dụ: "Khánh Duy" -> kiểm tra cả "Khánh", "Duy", "Khánh Duy")
        const nameParts = userName.toLowerCase().split(/\s+/);
        let maxSimilarity = 0;
        
        // Kiểm tra với toàn bộ tên
        maxSimilarity = Math.max(maxSimilarity, stringSimilarity(normalizedSearch, userName));
        
        // Kiểm tra với từng phần của tên
        for (const part of nameParts) {
          const similarity = stringSimilarity(normalizedSearch, part);
          maxSimilarity = Math.max(maxSimilarity, similarity);
        }
        
        // Cập nhật kết quả tốt nhất
        if (maxSimilarity > bestSimilarity && maxSimilarity >= minSimilarity) {
          bestSimilarity = maxSimilarity;
          bestMatch = {
            userID,
            name: userName,
            similarity: maxSimilarity
          };
        }
      } catch (error: any) {
        Logger.debug(`[findUserByName] Error processing user ${userID}: ${error.message}`);
        continue;
      }
    }
    
    if (bestMatch) {
      Logger.info(`[findUserByName] Found user "${bestMatch.name}" (${bestMatch.userID}) with similarity ${bestMatch.similarity.toFixed(2)}`);
    } else {
      Logger.debug(`[findUserByName] No match found for "${searchName}" (min similarity: ${minSimilarity})`);
    }
    
    return bestMatch;
  } catch (error: any) {
    Logger.error(`[findUserByName] Error: ${error.message}`);
    return null;
  }
}

/**
 * Thu thập thông tin ngữ cảnh để chèn vào prompt
 */
async function buildContextInfo(
  api: API,
  db: DatabaseManager,
  event: EventData
): Promise<string> {
  try {
    const { senderID, threadID } = event;
    const contextParts: string[] = [];
    
    // Lấy tên bot từ config
    const configPath = path.join(process.cwd(), 'config.json');
    let botName = 'Bot';
    try {
      if (fs.existsSync(configPath)) {
        const raw = fs.readFileSync(configPath, 'utf-8');
        // Validate JSON before parsing
        if (raw.trim()) {
          const ConfigModule = JSON.parse(raw);
          botName = ConfigModule.botName || 'Khánh Mi';
        }
      }
    } catch (error: any) {
      Logger.error(`Error reading bot name from config.json: ${error.message}`);
      Logger.error(`Config path: ${configPath}`);
      // Use default bot name
      botName = 'Khánh Mi';
    }
    
    contextParts.push(`🤖 Tên bot: ${botName}`);
    
    // Thông tin thời gian hiện tại
    const now = new Date();
    const vietnamTime = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'long'
    }).format(now);
    
    contextParts.push(`📅 Ngày giờ hiện tại: ${vietnamTime}`);
    
    // Thông tin người dùng
    try {
      const userInfo = await api.getUserInfo(senderID);
      const userName = (userInfo as any)?.[senderID]?.name || (userInfo as any)?.name || 'Người dùng';
      
      // Lấy thông tin từ database nếu có
      const { UserController } = await import('../controllers/users');
      const userController = new UserController(db);
      const user = await userController.getUser(senderID);
      
      contextParts.push(`👤 Tên người yêu cầu: ${userName}`);
      contextParts.push(`🆔 ID người dùng: ${senderID}`);
      
      if (user) {
        contextParts.push(`💰 Số dư: ${user.money} coins`);
        contextParts.push(`⭐ EXP: ${user.exp}`);
        contextParts.push(`🎖️ Level: ${user.level}`);
      }
    } catch (error: any) {
      Logger.debug(`Error getting user info: ${error.message}`);
      contextParts.push(`👤 Tên người yêu cầu: Người dùng`);
      contextParts.push(`🆔 ID người dùng: ${senderID}`);
    }
    
    // Thông tin nhóm (nếu là group chat)
    try {
      const threadInfo = await api.getThreadInfo(threadID);
      if (threadInfo) {
        const threadName = (threadInfo as any).name || (threadInfo as any).threadName || 'Nhóm chat';
        const participantCount = (threadInfo as any).participantIDs?.length || (threadInfo as any).participants?.length || 0;
        
        contextParts.push(`💬 Tên nhóm: ${threadName}`);
        contextParts.push(`👥 Số thành viên: ${participantCount}`);
        contextParts.push(`🆔 ID nhóm: ${threadID}`);
        
        // Lấy thông tin thread từ database nếu có
        try {
          const { ThreadController } = await import('../controllers/threads');
          const threadController = new ThreadController(db);
          const thread = await threadController.getThread(threadID);
          
          if (thread) {
            contextParts.push(`⚙️ Prefix nhóm: ${thread.settings.prefix || '!'}`);
          }
        } catch (error: any) {
          // Ignore thread db errors
        }
        
        // Lấy danh sách thành viên trong nhóm (giới hạn 20 thành viên đầu để tránh quá dài)
        try {
          const participantIDs = (threadInfo as any).participantIDs || (threadInfo as any).participants || [];
          if (participantIDs.length > 0) {
            const limitedParticipants = participantIDs.slice(0, 20);
            const participantsInfo = await api.getUserInfo(limitedParticipants);
            const memberNames: string[] = [];
            
            for (const pid of limitedParticipants) {
              const userInfo = (participantsInfo as any)?.[pid] || (participantsInfo as any);
              const name = userInfo?.name || '';
              if (name) {
                memberNames.push(name);
              }
            }
            
            if (memberNames.length > 0) {
              contextParts.push(`👥 Danh sách thành viên (${memberNames.length}/${participantCount}): ${memberNames.join(', ')}`);
              if (participantCount > 20) {
                contextParts.push(`ℹ️ Còn ${participantCount - 20} thành viên khác trong nhóm`);
              }
            }
          }
        } catch (error: any) {
          Logger.debug(`Error getting member list: ${error.message}`);
        }
      } else {
        // Có thể là private message
        contextParts.push(`💬 Loại chat: Tin nhắn riêng tư`);
      }
    } catch (error: any) {
      Logger.debug(`Error getting thread info: ${error.message}`);
      contextParts.push(`💬 ID nhóm/chat: ${threadID}`);
    }
    
    return contextParts.join('\n');
  } catch (error: any) {
    Logger.error(`Error building context info: ${error.message}`);
    // Trả về thông tin tối thiểu
    const now = new Date();
    const vietnamTime = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(now);
    
    return `📅 Ngày giờ hiện tại: ${vietnamTime}\n👤 ID người dùng: ${event.senderID}\n💬 ID nhóm/chat: ${event.threadID}`;
  }
}

/**
 * Lấy thông tin Facebook profile từ API v2
 */
async function getFacebookProfileInfo(uid: string): Promise<any | null> {
  try {
    const apiUrl = `https://adidaphat.site/facebook/getinfov2?uid=${uid}&apikey=apikeysumi`;
    const response = await axios.get(apiUrl, {
      timeout: 10000,
      headers: {
        'User-Agent': 'Mozilla/5.0'
      }
    });

    if (response.data && (response.data.id || response.data.uid)) {
      return response.data;
    }

    return null;
  } catch (error: any) {
    Logger.debug(`[getFacebookProfileInfo] Error fetching profile for ${uid}: ${error.message}`);
    return null;
  }
}

/**
 * Xử lý yêu cầu tìm kiếm/tag người dùng
 * Trả về true nếu đã xử lý, false nếu không phải yêu cầu tìm kiếm
 */
async function handleUserSearchRequest(
  message: string,
  api: API,
  db: DatabaseManager,
  event: EventData
): Promise<boolean> {
  try {
    const { threadID } = event;
    
    // Kiểm tra các từ khóa tìm kiếm người dùng
    // Pattern linh hoạt hơn: có thể là "tìm duy", "tag duy", "thông tin duy", "duy ở đâu", "ai là duy", v.v.
    const searchPatterns = [
      /(?:tìm|tag|mention|nhắc|gọi|call|tìm kiếm|search)\s+([^\s,\.!?]+)/i,
      /(?:thông tin|info|info của|thông tin về|thông tin)\s+([^\s,\.!?]+)/i,
      /([^\s,\.!?]+)\s+(?:ở đâu|ai|là ai|bạn nào)/i,
      /(?:ai|bạn nào|thành viên nào)\s+(?:là|tên|gọi là)\s+([^\s,\.!?]+)/i,
      /(?:tìm|cho tôi|show|hiện)\s+([^\s,\.!?]+)/i
    ];
    
    let searchName: string | null = null;
    
    for (const pattern of searchPatterns) {
      const match = message.match(pattern);
      if (match && match[1]) {
        searchName = match[1].trim();
        break;
      }
    }
    
    if (!searchName) {
      return false; // Không phải yêu cầu tìm kiếm
    }
    
    Logger.info(`[handleUserSearchRequest] Searching for user: "${searchName}"`);
    
    // Tìm người dùng
    const foundUser = await findUserByName(api, threadID, searchName, 0.3);
    
    if (!foundUser) {
      // Không tìm thấy, để AI trả lời tự nhiên
      return false;
    }
    
    // Tìm thấy người dùng - lấy thông tin từ Facebook API và database
    try {
      // Lấy thông tin từ database
      const { UserController } = await import('../controllers/users');
      const userController = new UserController(db);
      const userData = await userController.getUser(foundUser.userID);
      
      // Lấy thông tin Facebook profile từ API
      Logger.info(`[handleUserSearchRequest] Fetching Facebook profile for ${foundUser.userID}`);
      const fbProfile = await getFacebookProfileInfo(foundUser.userID);
      
      if (fbProfile) {
        Logger.info(`[handleUserSearchRequest] Facebook profile found: ${fbProfile.first_name || fbProfile.name}`);
      } else {
        Logger.warn(`[handleUserSearchRequest] Facebook profile not found for ${foundUser.userID}`);
      }
      
      // Tạo prompt cho Gemini với tất cả thông tin
      let userInfoPrompt = `Người dùng đã yêu cầu tìm thông tin về "${searchName}" và bạn đã tìm thấy: ${foundUser.name} (độ tương đồng: ${(foundUser.similarity * 100).toFixed(0)}%).\n\n`;
      userInfoPrompt += `THÔNG TIN NGƯỜI DÙNG:\n`;
      userInfoPrompt += `- Tên hiển thị trong nhóm: ${foundUser.name}\n`;
      userInfoPrompt += `- ID: ${foundUser.userID}\n\n`;
      
      // Thông tin từ Facebook API v2 - BẮT BUỘC phải thêm vào prompt dù có hay không
      userInfoPrompt += `THÔNG TIN FACEBOOK:\n`;
      if (fbProfile) {
        if (fbProfile.first_name || fbProfile.name) {
          userInfoPrompt += `- Tên: ${fbProfile.first_name || fbProfile.name}\n`;
        }
        if (fbProfile.username) {
          userInfoPrompt += `- Username: @${fbProfile.username}\n`;
        }
        if (fbProfile.link) {
          userInfoPrompt += `- Profile: ${fbProfile.link}\n`;
        } else if (fbProfile.link_profile) {
          userInfoPrompt += `- Profile: ${fbProfile.link_profile}\n`;
        }
        
        // Subscribers (v2) hoặc follower (v1)
        if (fbProfile.subscribers && fbProfile.subscribers.summary && fbProfile.subscribers.summary.total_count !== undefined) {
          userInfoPrompt += `- Followers: ${fbProfile.subscribers.summary.total_count.toLocaleString('vi-VN')}\n`;
        } else if (fbProfile.follower !== undefined && fbProfile.follower !== null) {
          userInfoPrompt += `- Followers: ${fbProfile.follower.toLocaleString('vi-VN')}\n`;
        }
        
        // Location (v2 là object, v1 là string)
        if (fbProfile.location) {
          if (typeof fbProfile.location === 'object' && fbProfile.location.name) {
            userInfoPrompt += `- Địa điểm: ${fbProfile.location.name}\n`;
          } else if (typeof fbProfile.location === 'string') {
            userInfoPrompt += `- Địa điểm: ${fbProfile.location}\n`;
          }
        }
        
        // Education (chỉ có ở v2)
        if (fbProfile.education && Array.isArray(fbProfile.education) && fbProfile.education.length > 0) {
          const education = fbProfile.education[0];
          if (education.school && education.school.name) {
            userInfoPrompt += `- Trường học: ${education.school.name}\n`;
            if (education.concentration && Array.isArray(education.concentration) && education.concentration.length > 0) {
              userInfoPrompt += `- Ngành học: ${education.concentration[0].name}\n`;
            }
            if (education.type) {
              userInfoPrompt += `- Loại: ${education.type}\n`;
            }
          }
        }
        
        if (fbProfile.relationship_status && fbProfile.relationship_status !== 'Không có') {
          userInfoPrompt += `- Tình trạng quan hệ: ${fbProfile.relationship_status}\n`;
        }
        if (fbProfile.love && fbProfile.love !== 'Không có') {
          userInfoPrompt += `- Người yêu: ${fbProfile.love}\n`;
        }
        
        // Created time (v2 format ISO, v1 format khác)
        if (fbProfile.created_time) {
          if (fbProfile.created_time.includes('T')) {
            // Format ISO 8601
            const date = new Date(fbProfile.created_time);
            const formattedDate = date.toLocaleDateString('vi-VN', { 
              year: 'numeric', 
              month: '2-digit', 
              day: '2-digit' 
            });
            userInfoPrompt += `- Tạo tài khoản: ${formattedDate}\n`;
          } else if (fbProfile.created_time !== 'Không có dữ liệu!') {
            userInfoPrompt += `- Tạo tài khoản: ${fbProfile.created_time}\n`;
          }
        }
        
        // Verified (v2)
        if (fbProfile.is_verified !== undefined) {
          userInfoPrompt += `- Tích xanh: ${fbProfile.is_verified ? 'Có' : 'Không'}\n`;
        } else if (fbProfile.tichxanh !== undefined) {
          userInfoPrompt += `- Tích xanh: ${fbProfile.tichxanh ? 'Có' : 'Không'}\n`;
        }
        
        if (fbProfile.website && fbProfile.website !== 'Không có dữ liệu!') {
          userInfoPrompt += `- Website: ${fbProfile.website}\n`;
        } else if (fbProfile.web && fbProfile.web !== 'Không có dữ liệu!') {
          userInfoPrompt += `- Website: ${fbProfile.web}\n`;
        }
        
        // Posts count (v2)
        if (fbProfile.posts && fbProfile.posts.data && Array.isArray(fbProfile.posts.data)) {
          userInfoPrompt += `- Số bài đăng gần đây: ${fbProfile.posts.data.length} bài\n`;
        }
      } else {
        userInfoPrompt += `- Không có thông tin từ Facebook API (có thể do API lỗi hoặc profile private)\n`;
      }
      userInfoPrompt += `\n`;
      
      // Thông tin từ database (bot)
      if (userData) {
        userInfoPrompt += `THÔNG TIN BOT (trong hệ thống bot này):\n`;
        userInfoPrompt += `- Số dư: ${userData.money} coins\n`;
        userInfoPrompt += `- EXP: ${userData.exp}\n`;
        userInfoPrompt += `- Level: ${userData.level}\n\n`;
      }
      
      userInfoPrompt += `\nHãy tạo một tin nhắn tự nhiên, thân thiện, vui tính để giới thiệu thông tin về người dùng này với phong cách của Khánh Mi (su). Yêu cầu QUAN TRỌNG:\n`;
      userInfoPrompt += `- Bắt đầu bằng một câu chào vui vẻ, thân thiện (ví dụ: "Ố là la, Duyyy! Su đây, đã thấy Duy rồi nhaa...")\n`;
      userInfoPrompt += `- Gọi họ bằng tên với "yyy" để thân thiện (ví dụ: "Duyyy")\n`;
      userInfoPrompt += `- BẮT BUỘC phải bao gồm THÔNG TIN FACEBOOK nếu có (tên, username, followers, location, relationship status, etc.) - đây là thông tin quan trọng!\n`;
      userInfoPrompt += `- Trình bày thông tin Facebook một cách tự nhiên, có thể nói "Để su lướt qua profile của [tên] cái nè" rồi liệt kê thông tin\n`;
      userInfoPrompt += `- Sử dụng dấu "*" để tạo bullet points cho các thông tin chính (Tên, ID, Số dư, EXP, Level)\n`;
      userInfoPrompt += `- Nếu số dư thấp hoặc level thấp, động viên họ một cách vui vẻ (ví dụ: "ui hơi lép vế nè, cố gắng kiếm thêm nha!")\n`;
      userInfoPrompt += `- Kết thúc bằng câu hỏi thân thiện xem có cần hỗ trợ gì không\n`;
      userInfoPrompt += `- Giữ tone vui vẻ, thân thiện, không quá formal\n`;
      userInfoPrompt += `- KHÔNG được bỏ qua thông tin Facebook nếu có - phải bao gồm trong tin nhắn!\n\n`;
      userInfoPrompt += `Hãy tạo tin nhắn ngay bây giờ, không cần giải thích thêm.`;
      
      // Gọi Gemini API để tạo tin nhắn tự nhiên
      const apiKey = getGeminiApiKey();
      if (apiKey && apiKey.trim() !== '') {
        try {
          const contextInfo = await buildContextInfo(api, db, event);
          const systemPrompt = `Bạn là Khánh Mi (biệt danh là su). Hãy tạo một tin nhắn tự nhiên, thân thiện, vui tính để giới thiệu thông tin người dùng. QUAN TRỌNG: Phải bao gồm TẤT CẢ thông tin Facebook được cung cấp (tên, username, followers, location, relationship status, etc.) vào trong tin nhắn. Sử dụng phong cách genz, gần gũi, có thể thêm emoji phù hợp. Không cần format cứng nhắc, hãy làm cho nó tự nhiên và thú vị như đang nói chuyện với bạn bè.`;
          
          const naturalResponse = await callGeminiAPI(userInfoPrompt, apiKey, systemPrompt, contextInfo);
          
          // Lưu messageID để có thể reply
          const botMessage = await api.sendMessage(naturalResponse, threadID);
          const botMessageID = botMessage?.messageID || botMessage?.id || '';
          if (botMessageID) {
            botMessageIDs.set(threadID, botMessageID);
          }
        } catch (geminiError: any) {
          Logger.error(`[handleUserSearchRequest] Gemini API error: ${geminiError.message}`);
          // Fallback về format cũ nếu Gemini lỗi
          throw geminiError;
        }
      } else {
        // Fallback nếu không có API key
        throw new Error('No Gemini API key');
      }
      
      // Nếu có avatar, gửi kèm avatar (v2 không có avatar trực tiếp, cần dùng Graph API)
      if (fbProfile && (fbProfile.avatar || fbProfile.id)) {
        try {
          const tempDir = path.join(process.cwd(), 'temp');
          if (!fs.existsSync(tempDir)) {
            fs.mkdirSync(tempDir, { recursive: true });
          }
          
          const avatarFileName = `avatar_${foundUser.userID}_${Date.now()}.jpg`;
          const avatarPath = path.join(tempDir, avatarFileName);
          
          // Lấy avatar URL (v2 dùng Graph API, v1 có sẵn trong fbProfile.avatar)
          const avatarUrl = fbProfile.avatar || `https://graph.facebook.com/${fbProfile.id || foundUser.userID}/picture?width=1500&height=1500&access_token=2712477385668128%7Cb429aeb53369951d411e1cae8e810640`;
          
          // Tải avatar về
          const avatarResponse = await axios.get(avatarUrl, { 
            responseType: 'stream',
            timeout: 10000,
            headers: {
              'User-Agent': 'Mozilla/5.0'
            }
          });
          
          const writer = createWriteStream(avatarPath);
          avatarResponse.data.pipe(writer);
          
          await new Promise<void>((resolve, reject) => {
            writer.on('finish', resolve);
            writer.on('error', reject);
          });
          
          // Gửi avatar
          await api.sendMessage({
            body: `📷 Avatar của @${foundUser.name}:`,
            attachment: createReadStream(avatarPath)
          }, threadID);
          
          // Xóa file tạm sau 5 giây
          setTimeout(() => {
            if (fs.existsSync(avatarPath)) {
              fs.unlinkSync(avatarPath);
            }
          }, 5000);
        } catch (avatarError: any) {
          Logger.debug(`[handleUserSearchRequest] Could not send avatar: ${avatarError.message}`);
        }
      }
      
      return true; // Đã xử lý
    } catch (error: any) {
      Logger.error(`[handleUserSearchRequest] Error getting user data: ${error.message}`);
      // Fallback: Gửi thông tin cơ bản nếu Gemini lỗi
      try {
        const { UserController } = await import('../controllers/users');
        const userController = new UserController(db);
        const userData = await userController.getUser(foundUser.userID);
        
        // Tạo tin nhắn fallback đơn giản
        let fallbackMessage = `🔍 Đã tìm thấy: @${foundUser.name}\n`;
        fallbackMessage += `📊 Độ tương đồng: ${(foundUser.similarity * 100).toFixed(0)}%\n`;
        fallbackMessage += `🆔 ID: ${foundUser.userID}\n`;
        
        if (userData) {
          fallbackMessage += `💰 Số dư: ${userData.money} coins\n`;
          fallbackMessage += `⭐ EXP: ${userData.exp}\n`;
          fallbackMessage += `🎖️ Level: ${userData.level}`;
        }
        
        await api.sendMessage(fallbackMessage, threadID);
        return true;
      } catch (sendError: any) {
        Logger.error(`[handleUserSearchRequest] Error sending fallback message: ${sendError.message}`);
        return false;
      }
    }
  } catch (error: any) {
    Logger.error(`[handleUserSearchRequest] Error: ${error.message}`);
    return false;
  }
}

/**
 * Gọi API chat AI (trợ lý ảo thân thiện) sử dụng Gemini
 */
async function callChatAPI(
  message: string,
  api: API,
  db: DatabaseManager,
  event: EventData
): Promise<string> {
  try {
    const apiKey = getGeminiApiKey();
    
    if (!apiKey || apiKey.trim() === '') {
      Logger.warn('Gemini API key chưa được cấu hình');
      return 'Xin lỗi, hệ thống AI chưa được cấu hình. Vui lòng liên hệ admin để thêm Gemini API key vào config.json';
    }

    // Thu thập thông tin ngữ cảnh
    const contextInfo = await buildContextInfo(api, db, event);

    // System prompt để bot trở thành trợ lý thân thiện
    const systemPrompt = `Hãy sử dụng các thông tin ngữ cảnh được cung cấp để trả lời phù hợp và tự nhiên hơn.`;

    const response = await callGeminiAPI(message, apiKey, systemPrompt, contextInfo);
    return response;
  } catch (error: any) {
    Logger.error(`Chat API error: ${error.message}`);
    
    // Fallback responses thân thiện
    const fallbackResponses = [
      'Mình đang gặp chút vấn đề kỹ thuật, bạn có thể thử lại sau không? 😊',
      'Xin lỗi, mình không thể phản hồi ngay lúc này. Hãy thử lại nhé!',
      'Mình chưa hiểu rõ lắm, bạn có thể giải thích thêm không?',
      'Bạn đang nói gì vậy? Mình muốn hiểu rõ hơn 😊'
    ];
    
    return fallbackResponses[Math.floor(Math.random() * fallbackResponses.length)];
  }
}

/**
 * Xử lý tin nhắn từ người dùng
 * - Kiểm tra từ khóa nhạc → gọi scl.ts  
 * - Chat bình thường có chứa từ "su" → gọi API chat AI (Gemini)
 */
export async function handleSu(
  api: API,
  db: DatabaseManager,
  event: EventData
): Promise<boolean> {
  try {
    const { body, threadID, senderID } = event;
    
    // Bỏ qua tin nhắn rỗng
    if (!body || !body.trim()) {
      return false;
    }
    
    const message = body.trim();
    
    // Lấy prefix từ config (cần thiết cho logic sau)
    const configPath = path.join(process.cwd(), 'config.json');
    let prefix = '!';
    try {
      if (fs.existsSync(configPath)) {
        const raw = fs.readFileSync(configPath, 'utf-8');
        // Validate JSON before parsing
        if (raw.trim()) {
          const ConfigModule = JSON.parse(raw);
          prefix = ConfigModule.prefix || '!';
        }
      }
    } catch (error: any) {
      Logger.error(`Error reading prefix from config.json: ${error.message}`);
      Logger.error(`Config path: ${configPath}`);
      // Use default prefix
      prefix = '!';
    }
    
    // 1. Kiểm tra link nhạc hoặc từ khóa nhạc → gọi scl.ts
    const isMusicRequest = hasMusicKeywords(message) || hasMusicLink(message);
    
    if (isMusicRequest) {
      Logger.info(`[handleSu] Detected music request, routing to scl.ts`);
      
      try {
        // Import và gọi scl command
        const sclModule = await import('../../modules/commands/Tiện ích/scl');
        const sclCommand = sclModule.default;
        
        if (sclCommand && typeof sclCommand === 'function') {
          let songName = '';
          
          // Nếu có link nhạc, cố gắng phân tích bằng AI
          if (hasMusicLink(message)) {
            Logger.info(`[handleSu] Music link detected, analyzing with AI...`);
            const analyzedSong = await analyzeMusicRequest(message, api, db, event);
            if (analyzedSong) {
              songName = analyzedSong;
            } else {
              // Nếu AI không phân tích được, lấy từ link hoặc toàn bộ message
              songName = message;
            }
          } else {
            // Trích xuất tên bài hát (bỏ các từ khóa nhạc)
            const musicKeywords = ['nhạc', 'bài', 'hát', 'music', 'song', 'play', 'tải', 'nghe'];
            songName = extractQuery(message, musicKeywords);
            
            // Nếu không có query, phân tích bằng AI
            if (!songName || songName.trim() === '') {
              Logger.info(`[handleSu] No clear song name, analyzing with AI...`);
              const analyzedSong = await analyzeMusicRequest(message, api, db, event);
              if (analyzedSong) {
                songName = analyzedSong;
              } else {
                songName = message; // Fallback: dùng toàn bộ message
              }
            }
          }
          
          const args = ['scl', ...songName.split(/\s+/)];
          
          // Tạo CommandContext
          const ctx: CommandContext = {
            db,
            args
          };
          
          // Gọi scl command
          await sclCommand(api, event, ctx);
          return true; // Đã xử lý
        }
      } catch (error: any) {
        Logger.error(`Error calling scl.ts: ${error.message}`);
      }
    }
    
    // 1.5. Kiểm tra xem có phải yêu cầu nhạc ẩn không (không có từ khóa rõ ràng) - chỉ khi có "su"
    if (!message.startsWith(prefix) && hasSuKeyword(message) && !isMusicRequest) {
      // Thử phân tích bằng AI xem có phải yêu cầu nhạc không
      const analyzedSong = await analyzeMusicRequest(message, api, db, event);
      if (analyzedSong) {
        Logger.info(`[handleSu] AI detected hidden music request: "${analyzedSong}"`);
        try {
          const sclModule = await import('../../modules/commands/Tiện ích/scl');
          const sclCommand = sclModule.default;
          
          if (sclCommand && typeof sclCommand === 'function') {
            const args = ['scl', ...analyzedSong.split(/\s+/)];
            const ctx: CommandContext = { db, args };
            await sclCommand(api, event, ctx);
            return true;
          }
        } catch (error: any) {
          Logger.error(`Error calling scl.ts from AI analysis: ${error.message}`);
        }
      }
    }
    
    // 1.7. Kiểm tra pattern "thông tin của [tên]" - không cần từ "su"
    if (!message.startsWith(prefix)) {
      // Pattern để bắt "thông tin của [tên]" - tên có thể có nhiều từ (ví dụ: "Trần Minh Tình")
      // Bắt từ khóa và lấy tất cả phần còn lại (bỏ dấu câu cuối nếu có)
      const infoPattern = /(?:thông tin của|thông tin về|info của|info về|tin của|tin về)\s+(.+)/i;
      const infoMatch = message.match(infoPattern);
      
      if (infoMatch && infoMatch[1]) {
        // Lấy toàn bộ phần còn lại sau từ khóa, bỏ dấu câu ở cuối
        const searchName = infoMatch[1].trim().replace(/[?!.,]+$/, '').trim();
        Logger.info(`[handleSu] Detected info request pattern for: "${searchName}"`);
        
        try {
          // Tìm user theo tên
          const foundUser = await findUserByName(api, threadID, searchName, 0.3);
          
          if (!foundUser) {
            await api.sendMessage(
              `❌ Không tìm thấy người dùng có tên "${searchName}" trong nhóm này.\n💡 Gợi ý: Thử tag trực tiếp hoặc nhập UID.`,
              threadID
            );
            return true; // Đã xử lý (dù không tìm thấy)
          }
          
          // Tìm thấy user, gọi API v2 để lấy thông tin
          const loadingMsg = await api.sendMessage(
            `✅ Tìm thấy: ${foundUser.name}\n📊 Độ tương đồng: ${(foundUser.similarity * 100).toFixed(0)}%\n🔍 Đang lấy thông tin chi tiết...`,
            threadID
          );
          
          // Gọi API v2
          const apiUrl = `https://adidaphat.site/facebook/getinfov2?uid=${foundUser.userID}&apikey=apikeysumi`;
          const response = await axios.get(apiUrl, {
            timeout: 30000,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
            }
          });
          
          const data = response.data;
          
          if (!data || !data.id) {
            try {
              await api.unsendMessage(loadingMsg);
            } catch (e) {
              // Ignore
            }
            await api.sendMessage('❌ Không tìm thấy thông tin người dùng này.', threadID);
            return true;
          }
          
          // Format thông tin giống như info.ts
          let infoMessage = '━━━━━━━━━━━━━━━━━━━━\n';
          infoMessage += '📋 THÔNG TIN FACEBOOK\n';
          infoMessage += '━━━━━━━━━━━━━━━━━━━━\n\n';
          
          // Basic Info
          infoMessage += `👤 Tên: ${data.name || 'N/A'}\n`;
          infoMessage += `🆔 ID: ${data.id}\n`;
          if (data.username) {
            infoMessage += `📝 Username: ${data.username}\n`;
          }
          if (data.link) {
            infoMessage += `🔗 Link: ${data.link}\n`;
          }
          if (data.is_verified !== undefined) {
            infoMessage += `✅ Verified: ${data.is_verified ? 'Có' : 'Không'}\n`;
          }
          
          infoMessage += '\n';
          
          // Personal Info
          if (data.first_name) {
            infoMessage += `📛 Tên đầu: ${data.first_name}\n`;
          }
          if (data.location) {
            if (typeof data.location === 'object' && data.location.name) {
              infoMessage += `📍 Địa điểm: ${data.location.name}\n`;
            } else if (typeof data.location === 'string') {
              infoMessage += `📍 Địa điểm: ${data.location}\n`;
            }
          }
          if (data.relationship_status) {
            infoMessage += `💑 Tình trạng: ${data.relationship_status}\n`;
          }
          if (data.website) {
            infoMessage += `🌐 Website: ${data.website}\n`;
          }
          if (data.locale) {
            infoMessage += `🌍 Ngôn ngữ: ${data.locale}\n`;
          }
          
          // Timestamps
          if (data.created_time) {
            const createdDate = new Date(data.created_time);
            infoMessage += `📅 Tạo tài khoản: ${createdDate.toLocaleString('vi-VN')}\n`;
          }
          if (data.updated_time) {
            const updatedDate = new Date(data.updated_time);
            infoMessage += `🕒 Cập nhật: ${updatedDate.toLocaleString('vi-VN')}\n`;
          }
          
          // Education
          if (data.education && data.education.length > 0) {
            infoMessage += '\n🎓 HỌC VẤN:\n';
            data.education.forEach((edu: any, index: number) => {
              if (edu.school) {
                infoMessage += `   ${index + 1}. ${edu.school.name}\n`;
                if (edu.concentration && edu.concentration.length > 0) {
                  infoMessage += `      Ngành: ${edu.concentration.map((c: any) => c.name).join(', ')}\n`;
                }
                if (edu.type) {
                  infoMessage += `      Loại: ${edu.type}\n`;
                }
              }
            });
          }
          
          // Subscribers
          if (data.subscribers?.summary?.total_count) {
            infoMessage += `\n👥 Người theo dõi: ${data.subscribers.summary.total_count.toLocaleString('vi-VN')}\n`;
          }
          
          // Posts count
          if (data.posts?.data) {
            infoMessage += `📰 Số bài viết (hiển thị): ${data.posts.data.length}\n`;
          }
          
          infoMessage += '\n━━━━━━━━━━━━━━━━━━━━';
          
          // Unsend loading message
          try {
            await api.unsendMessage(loadingMsg);
          } catch (e) {
            // Ignore
          }
          
          await api.sendMessage(infoMessage, threadID);
          return true; // Đã xử lý
          
        } catch (error: any) {
          Logger.error(`[handleSu] Error processing info request: ${error.message}`);
          await api.sendMessage(
            `❌ Lỗi khi lấy thông tin: ${error?.message || 'Unknown error'}`,
            threadID
          );
          return true; // Đã xử lý (dù có lỗi)
        }
      }
    }
    
    // 2. Chat bình thường có chứa từ "su" → gọi API chat AI (Gemini)
    // Chỉ xử lý nếu tin nhắn không bắt đầu bằng prefix (để tránh conflict với commands)
    // VÀ chỉ khi tin nhắn có chứa từ "su"
    
    if (!message.startsWith(prefix) && hasSuKeyword(message)) {
      Logger.info(`[handleSu] Message with "su" detected, calling Gemini API`);
      
      // Kiểm tra xem có phải yêu cầu tìm kiếm người dùng không
      const handledSearch = await handleUserSearchRequest(message, api, db, event);
      if (handledSearch) {
        return true; // Đã xử lý yêu cầu tìm kiếm
      }
      
      try {
        const response = await callChatAPI(message, api, db, event);
        const botMessage = await api.sendMessage(response, threadID);
        
        // Lưu messageID của bot để có thể reply tiếp
        const botMessageID = botMessage?.messageID || botMessage?.id || '';
        if (botMessageID) {
          botMessageIDs.set(threadID, botMessageID);
        }
        
        return true; // Đã xử lý
      } catch (error: any) {
        Logger.error(`Error in chat API: ${error.message}`);
        return false;
      }
    }
    
    return false; // Không xử lý, để handleCommand xử lý
  } catch (error: any) {
    Logger.error(`Error in handleSu: ${error.message}`);
    return false;
  }
}

