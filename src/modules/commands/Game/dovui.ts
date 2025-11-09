import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';
import { Logger } from '../../../utils';

const DOVUI_API = 'https://adidaphat.site/game/dovui';

interface DovuiApiResponse {
  author: string;
  data: {
    ID: number;
    question: string;
    option: string[];
    correct: string;
  };
}

interface GameData {
  correct: string;
  correctLetter: string; // A, B, C, hoặc D
  timeout: NodeJS.Timeout;
  botMessageID: string;
  options: string[];
}

const activeGames = new Map<string, GameData>();

/**
 * Get question from API
 */
async function getQuestionFromAPI(): Promise<DovuiApiResponse['data']> {
  try {
    const response = await axios.get<DovuiApiResponse>(DOVUI_API, {
      timeout: 30000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });
    
    if (!response.data || !response.data.data) {
      throw new Error('API không trả về câu hỏi');
    }
    
    return response.data.data;
  } catch (error: any) {
    if (axios.isAxiosError(error)) {
      throw new Error(`Lỗi API: ${error.message}`);
    }
    throw error;
  }
}

/**
 * Find correct letter (A, B, C, D) based on correct answer
 */
function findCorrectLetter(options: string[], correct: string): string {
  const index = options.findIndex(opt => opt.trim() === correct.trim());
  if (index === -1) {
    // Try case-insensitive match
    const lowerCorrect = correct.toLowerCase().trim();
    const foundIndex = options.findIndex(opt => opt.toLowerCase().trim() === lowerCorrect);
    if (foundIndex !== -1) {
      return String.fromCharCode(65 + foundIndex); // A, B, C, D
    }
    // If still not found, return the first letter of correct answer or A
    return 'A';
  }
  return String.fromCharCode(65 + index); // A=65, B=66, C=67, D=68
}

export default async function dovuiCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { threadID } = event;

    // Kiểm tra nếu nhóm đang có game chưa xong
    if (activeGames.has(threadID)) {
      await api.sendMessage("⚠️ Nhóm này đang có câu hỏi chưa kết thúc!", threadID);
      return;
    }

    // Lấy câu hỏi từ API
    let questionData: DovuiApiResponse['data'];
    try {
      questionData = await getQuestionFromAPI();
      Logger.info(`Got question from API: ID ${questionData.ID}`);
    } catch (error: any) {
      await api.sendMessage(
        `❌ Lỗi khi lấy câu hỏi từ API: ${error.message}\nVui lòng thử lại sau.`,
        threadID
      );
      return;
    }

    // Format options với A, B, C, D
    const options = questionData.option || [];
    const formattedOptions = options.map((opt, index) => {
      const letter = String.fromCharCode(65 + index); // A, B, C, D
      return `${letter}. ${opt.trim()}`;
    });

    // Tìm đáp án đúng
    const correctLetter = findCorrectLetter(options, questionData.correct);

    // Format message
    const msg = `🧠 ĐỐ VUI\n━━━━━━━━━━━━━━━\n${questionData.question.trim()}\n\n${formattedOptions.join('\n')}\n━━━━━━━━━━━━━━━\n⏳ Trả lời bằng cách *reply* A, B, C hoặc D (trong 30 giây)!`;

    const sentMessage = await api.sendMessage(msg, threadID);
    const botMessageID = sentMessage?.messageID || sentMessage?.id || "";

    // Đặt thời gian chờ
    const timeout = setTimeout(async () => {
      activeGames.delete(threadID);
      try {
        await api.sendMessage(
          `⏰ Hết giờ! Đáp án đúng là: ${correctLetter}. ${questionData.correct}`,
          threadID
        );
      } catch (error) {
        // Ignore timeout message errors
      }
    }, 30000);

    activeGames.set(threadID, {
      correct: questionData.correct,
      correctLetter,
      timeout,
      botMessageID,
      options
    });
  } catch (err: any) {
    Logger.error(`Error in dovui command: ${err.message}`);
    await api.sendMessage("❌ Có lỗi khi bắt đầu trò chơi!", event.threadID);
  }
}

/**
 * Handle reply for dovui game
 */
export async function handleDovuiReply(api: API, event: EventData): Promise<boolean> {
  try {
    const { threadID, body, messageReply } = event;

    const game = activeGames.get(threadID);
    if (!game) {
      return false; // Not a dovui game
    }

    // Kiểm tra messageID - có thể là messageID hoặc id
    const replyMessageID = messageReply?.messageID || messageReply?.id;
    if (replyMessageID !== game.botMessageID) {
      return false; // Not a reply to this dovui message
    }

    const answer = (body || "").trim().toUpperCase();
    if (!["A", "B", "C", "D"].includes(answer)) {
      // Không phải đáp án hợp lệ
      return false;
    }

    // Cleanup game state trước
    clearTimeout(game.timeout);
    activeGames.delete(threadID);

    // Gửi phản hồi
    if (answer === game.correctLetter) {
      await api.sendMessage(
        `🎉 Chính xác! Đáp án đúng là: ${game.correctLetter}. ${game.correct}\nBạn thật thông minh! 🧠✨`,
        threadID
      );
    } else {
      await api.sendMessage(
        `❌ Sai rồi! Đáp án đúng là: ${game.correctLetter}. ${game.correct}`,
        threadID
      );
    }
    
    return true;
  } catch (err: any) {
    Logger.error(`Error in handleDovuiReply: ${err.message}`);
    // Cleanup game state nếu có lỗi
    const { threadID } = event;
    const game = activeGames.get(threadID);
    if (game) {
      clearTimeout(game.timeout);
      activeGames.delete(threadID);
    }
    return false;
  }
}

dovuiCommand.config = {
  name: 'dovui',
  description: 'Trò chơi đố vui từ API (30s trả lời)',
  usage: '!dovui',
  category: 'game',
  permissionLevel: 3, // Tất cả mọi người
  cooldown: 5
};

