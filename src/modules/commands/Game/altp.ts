import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import { Logger } from '../../../utils';
import { UserController } from '../../../includes/controllers';
import fs from 'fs';
import path from 'path';

interface QuizQuestion {
  question: string;
  options: string[];
  correct: string;
  category: string;
  level: string;
}

interface QuizData {
  quiz: QuizQuestion[];
}

let quizQuestions: QuizQuestion[] = [];
let questionsByLevel: {
  easy: QuizQuestion[];
  medium: QuizQuestion[];
  hard: QuizQuestion[];
  veryHard: QuizQuestion[];
} = {
  easy: [],
  medium: [],
  hard: [],
  veryHard: []
};

/**
 * Load quiz questions from JSON file
 */
function loadQuizQuestions(): void {
  try {
    const quizPath = path.join(process.cwd(), 'src/modules/commands/Tiện ích/data/quiz.json');
    if (!fs.existsSync(quizPath)) {
      quizQuestions = [];
      return;
    }
    const raw = fs.readFileSync(quizPath, 'utf-8');
    if (!raw || !raw.trim()) {
      quizQuestions = [];
      return;
    }
    const data = JSON.parse(raw) as QuizData;
    quizQuestions = data.quiz || [];
    
    // Phân loại câu hỏi theo level
    questionsByLevel = {
      easy: quizQuestions.filter(q => q.level === 'Dễ'),
      medium: quizQuestions.filter(q => q.level === 'Trung bình'),
      hard: quizQuestions.filter(q => q.level === 'Khó'),
      veryHard: quizQuestions.filter(q => q.level === 'Rất khó')
    };
    
    Logger.info(`Loaded ${quizQuestions.length} quiz questions (Easy: ${questionsByLevel.easy.length}, Medium: ${questionsByLevel.medium.length}, Hard: ${questionsByLevel.hard.length}, VeryHard: ${questionsByLevel.veryHard.length})`);
  } catch (error: any) {
    Logger.error(`Error loading quiz questions: ${error.message}`);
    quizQuestions = [];
    questionsByLevel = { easy: [], medium: [], hard: [], veryHard: [] };
  }
}

/**
 * Get question for specific level (1-15)
 * Level 1-5: Dễ
 * Level 6-10: Trung bình
 * Level 11-14: Khó
 * Level 15: Rất khó
 */
function getQuestionForLevel(level: number): QuizQuestion | null {
  if (quizQuestions.length === 0) {
    loadQuizQuestions();
  }
  
  let targetLevel: 'easy' | 'medium' | 'hard' | 'veryHard';
  
  if (level <= 5) {
    targetLevel = 'easy';
  } else if (level <= 10) {
    targetLevel = 'medium';
  } else if (level <= 14) {
    targetLevel = 'hard';
  } else {
    targetLevel = 'veryHard';
  }
  
  const available = questionsByLevel[targetLevel];
  if (available.length === 0) {
    // Fallback to any question if specific level is empty
    if (quizQuestions.length === 0) {
      return null;
    }
    return quizQuestions[Math.floor(Math.random() * quizQuestions.length)];
  }
  
  // Random select from level
  return available[Math.floor(Math.random() * available.length)];
}

// Mốc phần thưởng theo cấp độ (giống Ai là triệu phú)
const REWARDS = [
  0,      // Câu 0 (không có)
  1000,   // Câu 1
  2000,   // Câu 2
  5000,   // Câu 3 - MỐC AN TOÀN
  10000,  // Câu 4
  20000,  // Câu 5
  50000,  // Câu 6 - MỐC AN TOÀN
  100000, // Câu 7
  200000, // Câu 8
  500000, // Câu 9 - MỐC AN TOÀN
  1000000,// Câu 10
  2000000,// Câu 11
  5000000,// Câu 12 - MỐC AN TOÀN
  10000000,// Câu 13
  20000000,// Câu 14
  50000000,// Câu 15 - CÂU CUỐI (Triệu phú)
];

// Mốc an toàn (đảm bảo)
const SAFE_MILESTONES = [3, 6, 9, 12];

interface QuizGameData {
  userID: string;
  currentLevel: number;
  totalReward: number;
  botMessageID: string;
  timeout: NodeJS.Timeout;
  question: string;
  options: string[];
  correct: string;
  correctLetter: string;
  questionData: QuizQuestion;
  usedQuestions: number[]; // Track used question indices to avoid repeats
  lifelines: {
    used5050: boolean;
    usedAudience: boolean;
    usedCall: boolean;
  };
}

const activeQuizzes = new Map<string, QuizGameData>(); // threadID -> game

/**
 * Format số tiền với dấu phẩy
 */
function formatMoney(amount: number): string {
  return amount.toLocaleString('vi-VN');
}

/**
 * Find correct letter (A, B, C, D) from options array
 */
function findCorrectLetter(options: string[], correct: string): string {
  // Correct might be "A", "B", "C", or "D" or full option text
  const correctUpper = correct.trim().toUpperCase();
  
  // If correct is already a letter
  if (['A', 'B', 'C', 'D'].includes(correctUpper)) {
    return correctUpper;
  }
  
  // Try to find by matching option text
  for (let i = 0; i < options.length; i++) {
    const option = options[i].trim();
    // Remove "A. ", "B. " prefix if exists
    const optionText = option.replace(/^[A-D]\.\s*/i, '').trim().toLowerCase();
    const correctText = correct.trim().toLowerCase();
    
    if (optionText === correctText || option.includes(correct)) {
      return String.fromCharCode(65 + i); // A=65, B=66, etc.
    }
  }
  
  // Default to first option
  return 'A';
}

/**
 * Use 50:50 lifeline - remove 2 wrong answers
 */
function use5050(options: string[], correct: string): { remainingOptions: string[], remainingLetters: string[] } {
  const correctIndex = options.findIndex(opt => opt.trim().toLowerCase() === correct.trim().toLowerCase());
  const correctLetter = String.fromCharCode(65 + correctIndex);
  
  // Get indices of wrong answers
  const wrongIndices: number[] = [];
  for (let i = 0; i < options.length; i++) {
    if (i !== correctIndex) {
      wrongIndices.push(i);
    }
  }
  
  // Randomly remove 2 wrong answers
  const indicesToKeep = [correctIndex];
  while (indicesToKeep.length < 2 && wrongIndices.length > 0) {
    const randomIndex = Math.floor(Math.random() * wrongIndices.length);
    indicesToKeep.push(wrongIndices[randomIndex]);
    wrongIndices.splice(randomIndex, 1);
  }
  
  indicesToKeep.sort((a, b) => a - b);
  
  const remainingOptions = indicesToKeep.map(i => options[i]);
  const remainingLetters = indicesToKeep.map(i => String.fromCharCode(65 + i));
  
  return { remainingOptions, remainingLetters };
}

/**
 * Send next question
 */
async function sendNextQuestion(
  api: API,
  threadID: string,
  game: QuizGameData,
  userController: UserController
): Promise<void> {
  try {
    if (game.currentLevel >= 15) {
      // Đã hoàn thành tất cả câu hỏi
      const finalReward = REWARDS[15];
      await userController.addMoney(game.userID, finalReward);
      
      const user = await userController.getUser(game.userID);
      await api.sendMessage(
        `🎉🎉🎉 CHÚC MỪNG! 🎉🎉🎉\n\n` +
        `🏆 Bạn đã trở thành TRIỆU PHÚ!\n` +
        `💰 Phần thưởng: ${formatMoney(finalReward)} coins\n` +
        `📊 Tổng số dư: ${formatMoney(user.money)} coins\n\n` +
        `🌟 Bạn đã vượt qua tất cả 15 câu hỏi!\n` +
        `✨ Tài năng và may mắn của bạn thật tuyệt vời!`,
        threadID
      );
      
      clearTimeout(game.timeout);
      activeQuizzes.delete(threadID);
      return;
    }
    
    // Lấy câu hỏi mới theo level
    const questionData = getQuestionForLevel(game.currentLevel + 1);
    if (!questionData) {
      await api.sendMessage(
        `❌ Không thể lấy câu hỏi. Vui lòng thử lại sau.`,
        threadID
      );
      clearTimeout(game.timeout);
      activeQuizzes.delete(threadID);
      return;
    }
    
    // Parse options (remove "A. ", "B. " prefix if exists)
    const options = questionData.options.map(opt => {
      return opt.replace(/^[A-D]\.\s*/i, '').trim();
    });
    
    const correctLetter = findCorrectLetter(questionData.options, questionData.correct);
    
    game.currentLevel++;
    game.question = questionData.question;
    game.options = options;
    game.correct = questionData.correct;
    game.correctLetter = correctLetter;
    game.questionData = questionData;
    
    const currentReward = REWARDS[game.currentLevel];
    const nextReward = game.currentLevel < 15 ? REWARDS[game.currentLevel + 1] : 0;
    const isSafeMilestone = SAFE_MILESTONES.includes(game.currentLevel);
    
    // Get level name
    let levelName = '';
    if (game.currentLevel <= 5) {
      levelName = 'Dễ';
    } else if (game.currentLevel <= 10) {
      levelName = 'Trung bình';
    } else if (game.currentLevel <= 14) {
      levelName = 'Khó';
    } else {
      levelName = 'Rất khó';
    }
    
    const formattedOptions = game.options.map((opt, index) => {
      const letter = String.fromCharCode(65 + index);
      return `${letter}. ${opt.trim()}`;
    });
    
    let message = `🎮 AI LÀ TRIỆU PHÚ 🎮\n`;
    message += `━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
    message += `📊 Câu hỏi số: ${game.currentLevel}/15\n`;
    message += `📚 Độ khó: ${levelName}\n`;
    message += `💰 Phần thưởng hiện tại: ${formatMoney(currentReward)} coins\n`;
    if (nextReward > 0) {
      message += `💰 Phần thưởng tiếp theo: ${formatMoney(nextReward)} coins\n`;
    }
    if (isSafeMilestone) {
      message += `🛡️ MỐC AN TOÀN! Nếu sai, bạn vẫn giữ được ${formatMoney(REWARDS[game.currentLevel - 1])} coins\n`;
    }
    message += `\n━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
    message += `❓ ${game.question.trim()}\n\n`;
    message += formattedOptions.join('\n');
    message += `\n\n━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
    
    // Hiển thị quyền trợ giúp còn lại
    const lifelinesInfo: string[] = [];
    if (!game.lifelines.used5050) {
      lifelinesInfo.push('50:50');
    }
    if (!game.lifelines.usedAudience) {
      lifelinesInfo.push('Hỏi khán giả');
    }
    if (!game.lifelines.usedCall) {
      lifelinesInfo.push('Gọi điện');
    }
    
    if (lifelinesInfo.length > 0) {
      message += `💡 Quyền trợ giúp: ${lifelinesInfo.join(', ')}\n`;
      message += `   (Reply "5050", "audience" hoặc "call" để dùng)\n\n`;
    }
    
    message += `⏰ Trả lời bằng cách *reply* A, B, C hoặc D (trong 30 giây)\n`;
    message += `💵 Hoặc reply "stop" để dừng và nhận phần thưởng tại mốc an toàn gần nhất`;
    
    const sentMessage = await api.sendMessage(message, threadID);
    game.botMessageID = sentMessage?.messageID || sentMessage?.id || game.botMessageID;
    
    // Set timeout
    clearTimeout(game.timeout);
    game.timeout = setTimeout(async () => {
      const currentGame = activeQuizzes.get(threadID);
      if (currentGame && currentGame.currentLevel === game.currentLevel) {
        // Timeout - game over
        const safeReward = getSafeReward(game.currentLevel);
        if (safeReward > 0) {
          await userController.addMoney(game.userID, safeReward);
          const user = await userController.getUser(game.userID);
          await api.sendMessage(
            `⏰ Hết giờ!\n\n` +
            `💔 Bạn đã dừng lại ở câu ${game.currentLevel}\n` +
            `💰 Phần thưởng nhận được: ${formatMoney(safeReward)} coins\n` +
            `📊 Tổng số dư: ${formatMoney(user.money)} coins\n\n` +
            `📝 Đáp án đúng là: ${game.correctLetter}. ${game.correct}`,
            threadID
          );
        } else {
          await api.sendMessage(
            `⏰ Hết giờ!\n\n` +
            `💔 Bạn không nhận được phần thưởng nào.\n` +
            `📝 Đáp án đúng là: ${game.correctLetter}. ${game.correct}`,
            threadID
          );
        }
        clearTimeout(game.timeout);
        activeQuizzes.delete(threadID);
      }
    }, 30000);
    
  } catch (error: any) {
    Logger.error(`Error sending next question: ${error.message}`);
    await api.sendMessage(
      `❌ Lỗi khi lấy câu hỏi: ${error.message}`,
      threadID
    );
  }
}

/**
 * Get safe reward for current level
 */
function getSafeReward(level: number): number {
  // Tìm mốc an toàn gần nhất (nhỏ hơn hoặc bằng level hiện tại)
  for (let i = SAFE_MILESTONES.length - 1; i >= 0; i--) {
    if (SAFE_MILESTONES[i] <= level) {
      return REWARDS[SAFE_MILESTONES[i]];
    }
  }
  return 0; // Không có mốc an toàn
}

/**
 * Start quiz game
 */
export default async function quizCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { threadID, senderID } = event;
    const { db } = ctx;
    const userController = new UserController(db);
    
    // Kiểm tra nếu đang có game
    if (activeQuizzes.has(threadID)) {
      const existingGame = activeQuizzes.get(threadID)!;
      if (existingGame.userID !== senderID) {
        await api.sendMessage(
          `⚠️ Đã có người khác đang chơi quiz trong nhóm này!\n` +
          `👤 Người chơi hiện tại đang ở câu ${existingGame.currentLevel}/15`,
          threadID
        );
        return;
      } else {
        await api.sendMessage(
          `ℹ️ Bạn đang chơi quiz ở câu ${existingGame.currentLevel}/15\n` +
          `💰 Phần thưởng hiện tại: ${formatMoney(REWARDS[existingGame.currentLevel])} coins\n` +
          `💡 Reply tin nhắn câu hỏi để tiếp tục!`,
          threadID
        );
        return;
      }
    }
    
    // Load quiz questions if not loaded
    if (quizQuestions.length === 0) {
      loadQuizQuestions();
    }
    
    if (quizQuestions.length === 0) {
      await api.sendMessage(
        `❌ Không thể tải câu hỏi từ file quiz.json. Vui lòng kiểm tra lại.`,
        threadID
      );
      return;
    }
    
    // Bắt đầu game mới
    const game: QuizGameData = {
      userID: senderID,
      currentLevel: 0,
      totalReward: 0,
      botMessageID: '',
      timeout: setTimeout(() => {}, 0),
      question: '',
      options: [],
      correct: '',
      correctLetter: 'A',
      questionData: quizQuestions[0], // Temporary
      usedQuestions: [],
      lifelines: {
        used5050: false,
        usedAudience: false,
        usedCall: false
      }
    };
    
    activeQuizzes.set(threadID, game);
    
    // Gửi câu hỏi đầu tiên
    await sendNextQuestion(api, threadID, game, userController);
    
    Logger.info(`New quiz game started in thread ${threadID} by user ${senderID}`);
    
  } catch (error: any) {
    Logger.error(`Error in quiz command: ${error.message}`);
    await api.sendMessage(
      `❌ Lỗi khi bắt đầu quiz: ${error.message}`,
      event.threadID
    );
  }
}

/**
 * Handle quiz reply
 */
export async function handleQuizReply(
  api: API,
  event: EventData,
  db: any
): Promise<boolean> {
  try {
    const { threadID, senderID, body, messageReply } = event;
    const userController = new UserController(db);
    
    const game = activeQuizzes.get(threadID);
    if (!game) {
      return false; // Not a quiz game
    }
    
    // Chỉ người chơi mới có thể trả lời
    if (game.userID !== senderID) {
      return false;
    }
    
    const replyMessageID = messageReply?.messageID || messageReply?.id;
    if (replyMessageID !== game.botMessageID) {
      return false; // Not a reply to quiz message
    }
    
    const answer = (body || "").trim().toUpperCase();
    
    // Xử lý lệnh dừng
    if (answer === 'STOP' || answer === 'DỪNG') {
      clearTimeout(game.timeout);
      const safeReward = getSafeReward(game.currentLevel);
      
      if (safeReward > 0) {
        await userController.addMoney(game.userID, safeReward);
        const user = await userController.getUser(game.userID);
        await api.sendMessage(
          `✅ Bạn đã quyết định dừng lại!\n\n` +
          `📊 Đã trả lời đúng: ${game.currentLevel}/15 câu\n` +
          `💰 Phần thưởng nhận được: ${formatMoney(safeReward)} coins\n` +
          `📈 Tổng số dư: ${formatMoney(user.money)} coins\n\n` +
          `🎯 Quyết định thông minh!`,
          threadID
        );
      } else {
        await api.sendMessage(
          `✅ Bạn đã quyết định dừng lại!\n\n` +
          `📊 Đã trả lời đúng: ${game.currentLevel}/15 câu\n` +
          `⚠️ Bạn chưa đạt mốc an toàn nào, không nhận được phần thưởng.\n\n` +
          `💡 Hãy cố gắng đạt ít nhất câu 3 để có phần thưởng!`,
          threadID
        );
      }
      
      activeQuizzes.delete(threadID);
      return true;
    }
    
    // Xử lý quyền trợ giúp 50:50
    if (answer === '5050' || answer === '50:50') {
      if (game.lifelines.used5050) {
        await api.sendMessage('❌ Bạn đã dùng quyền trợ giúp 50:50 rồi!', threadID);
        return true;
      }
      
      game.lifelines.used5050 = true;
      const result = use5050(game.options, game.correct);
      
      let message = `💡 50:50 - Loại bỏ 2 đáp án sai!\n\n`;
      message += `📋 Đáp án còn lại:\n`;
      result.remainingLetters.forEach((letter, index) => {
        const optionIndex = letter.charCodeAt(0) - 65;
        message += `${letter}. ${game.options[optionIndex].trim()}\n`;
      });
      
      await api.sendMessage(message, threadID);
      return true;
    }
    
    // Xử lý hỏi khán giả
    if (answer === 'AUDIENCE' || answer === 'KHÁN GIẢ') {
      if (game.lifelines.usedAudience) {
        await api.sendMessage('❌ Bạn đã dùng quyền hỏi khán giả rồi!', threadID);
        return true;
      }
      
      game.lifelines.usedAudience = true;
      
      // Giả lập kết quả khán giả (ưu tiên đáp án đúng)
      const correctIndex = game.correctLetter.charCodeAt(0) - 65;
      const percentages = [0, 0, 0, 0];
      percentages[correctIndex] = 45 + Math.floor(Math.random() * 30); // 45-75%
      
      let remainingPercent = 100 - percentages[correctIndex];
      for (let i = 0; i < 4; i++) {
        if (i !== correctIndex) {
          const percent = Math.floor(Math.random() * remainingPercent * 0.6);
          percentages[i] = percent;
          remainingPercent -= percent;
        }
      }
      percentages[correctIndex] += remainingPercent; // Add remaining to correct
      
      let message = `💡 Kết quả khán giả:\n\n`;
      game.options.forEach((opt, index) => {
        const letter = String.fromCharCode(65 + index);
        message += `${letter}. ${opt.trim()}: ${percentages[index]}%\n`;
      });
      message += `\n💬 Khán giả tin rằng đáp án ${game.correctLetter} là đúng nhất!`;
      
      await api.sendMessage(message, threadID);
      return true;
    }
    
    // Xử lý gọi điện
    if (answer === 'CALL' || answer === 'GỌI' || answer === 'GỌI ĐIỆN') {
      if (game.lifelines.usedCall) {
        await api.sendMessage('❌ Bạn đã dùng quyền gọi điện rồi!', threadID);
        return true;
      }
      
      game.lifelines.usedCall = true;
      
      // Giả lập gọi điện (có thể đúng hoặc sai)
      const isCorrect = Math.random() > 0.3; // 70% đúng
      const randomName = ['Bạn thân', 'Giáo viên', 'Chuyên gia', 'Đồng nghiệp'][Math.floor(Math.random() * 4)];
      
      let message = `💡 Cuộc gọi đến ${randomName}...\n\n`;
      if (isCorrect) {
        message += `📞 "Tôi nghĩ đáp án ${game.correctLetter} là đúng."\n`;
        message += `💬 "${game.correct}"`;
      } else {
        // Random wrong answer
        const wrongOptions = game.options
          .map((opt, idx) => ({ opt, idx }))
          .filter((_, idx) => String.fromCharCode(65 + idx) !== game.correctLetter);
        const randomWrong = wrongOptions[Math.floor(Math.random() * wrongOptions.length)];
        message += `📞 "Tôi nghĩ đáp án ${String.fromCharCode(65 + randomWrong.idx)} là đúng."\n`;
        message += `💬 "${randomWrong.opt}"\n\n`;
        message += `⚠️ Lưu ý: Đây chỉ là gợi ý, bạn cần tự quyết định!`;
      }
      
      await api.sendMessage(message, threadID);
      return true;
    }
    
    // Kiểm tra đáp án
    if (!["A", "B", "C", "D"].includes(answer)) {
      return false; // Invalid answer
    }
    
    clearTimeout(game.timeout);
    
    if (answer === game.correctLetter) {
      // Đúng - tiếp tục câu hỏi tiếp theo
      await api.sendMessage(
        `✅ Đúng rồi! 🎉\n\n` +
        `💰 Bạn đã đạt phần thưởng: ${formatMoney(REWARDS[game.currentLevel])} coins\n` +
        `📊 Đang chuyển sang câu hỏi tiếp theo...`,
        threadID
      );
      
      // Đợi 2 giây trước khi gửi câu tiếp
      await new Promise(resolve => setTimeout(resolve, 2000));
      await sendNextQuestion(api, threadID, game, userController);
      
    } else {
      // Sai - game over
      const safeReward = getSafeReward(game.currentLevel - 1);
      
      if (safeReward > 0) {
        await userController.addMoney(game.userID, safeReward);
        const user = await userController.getUser(game.userID);
        await api.sendMessage(
          `❌ Sai rồi! 💔\n\n` +
          `📝 Đáp án đúng là: ${game.correctLetter}. ${game.correct}\n\n` +
          `📊 Bạn đã trả lời đúng: ${game.currentLevel - 1}/15 câu\n` +
          `💰 Phần thưởng nhận được: ${formatMoney(safeReward)} coins\n` +
          `📈 Tổng số dư: ${formatMoney(user.money)} coins\n\n` +
          `🎮 Game kết thúc! Cảm ơn bạn đã tham gia!`,
          threadID
        );
      } else {
        await api.sendMessage(
          `❌ Sai rồi! 💔\n\n` +
          `📝 Đáp án đúng là: ${game.correctLetter}. ${game.correct}\n\n` +
          `📊 Bạn đã trả lời đúng: ${game.currentLevel - 1}/15 câu\n` +
          `⚠️ Bạn chưa đạt mốc an toàn nào, không nhận được phần thưởng.\n\n` +
          `💡 Hãy cố gắng đạt ít nhất câu 3 để có phần thưởng!`,
          threadID
        );
      }
      
      activeQuizzes.delete(threadID);
    }
    
    return true;
  } catch (err: any) {
    Logger.error(`Error in handleQuizReply: ${err.message}`);
    const { threadID } = event;
    const game = activeQuizzes.get(threadID);
    if (game) {
      clearTimeout(game.timeout);
      activeQuizzes.delete(threadID);
    }
    return false;
  }
}

quizCommand.config = {
  name: 'altp',
  description: 'Trò chơi Ai là Triệu phú với 15 câu hỏi và phần thưởng tăng dần',
  usage: '!altp',
  category: 'game',
  permissionLevel: 3, // Tất cả mọi người
  cooldown: 10
};

