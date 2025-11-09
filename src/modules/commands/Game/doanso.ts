import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import { Logger } from '../../../utils';

// ramdom tạo số bí mật
export const games = new Map<string, {
  secretNumber: number;
  attempts: number;
  maxAttempts: number;
  botMessageID: string; // ID của message bot gửi để reply
}>();

export async function handleDoansoReply(api: API, event: EventData): Promise<boolean> {
  const { body, threadID, messageReply } = event;
  
  const gameState = games.get(threadID);
  if (!gameState || messageReply?.messageID !== gameState.botMessageID) {
    return false; // ko reply đúng tin nhắn bot
  }

  const guess = parseInt(body || '0');
  
  if (isNaN(guess) || guess < 1 || guess > 100) {
    await api.sendMessage(
      '❌ Số phải từ 1 đến 100!\n' +
      `📊 Bạn còn ${gameState.maxAttempts - gameState.attempts} lần đoán.`,
      threadID
    );
    return true;
  }

  gameState.attempts++;

  // Check niếu khớp với số bí mật
  if (guess === gameState.secretNumber) {
    await api.sendMessage(
      `🎉 Chính xác! Bạn đã đoán đúng số ${gameState.secretNumber} sau ${gameState.attempts} lần đoán!`,
      threadID
    );
    games.delete(threadID);
    return true;
  }

  // Check điều kiện hết lượt đoán
  if (gameState.attempts >= gameState.maxAttempts) {
    await api.sendMessage(
      `❌ Hết lượt đoán!\n` +
      `🔮 Số bí mật là: ${gameState.secretNumber}`,
      threadID
    );
    games.delete(threadID);
    return true;
  }
  // Cung cấp gợi ý
  const remaining = gameState.maxAttempts - gameState.attempts;
  let hintMessage;
  if (guess < gameState.secretNumber) {
    hintMessage = await api.sendMessage(
      `📉 Số bạn đoán (${guess}) nhỏ hơn số bí mật\n` +
      `📊 Còn ${remaining} lần đoán`,
      threadID
    );
  } else {
    hintMessage = await api.sendMessage(
      `📈 Số bạn đoán (${guess}) lớn hơn số bí mật\n` +
      `📊 Còn ${remaining} lần đoán`,
      threadID
    );
  }

  
  if (hintMessage) {
    gameState.botMessageID = hintMessage.messageID || hintMessage.id || gameState.botMessageID;
  }

  return true;
}

export default async function doansoCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { threadID } = event;

  // Check if there's an ongoing game
  const gameState = games.get(threadID);

  // Start new game
  if (gameState) {
    await api.sendMessage(
      `⚠️ Đã có game đang diễn ra!\n` +
      `📊 Bạn đã đoán ${gameState.attempts} lần.\n` +
      `👉 Reply tin nhắn của bot và gõ số để đoán.`,
      threadID
    );
    return;
  }

  // Create new game
  const secretNumber = Math.floor(Math.random() * 100) + 1;
  
  const botMessage = await api.sendMessage(
    '🎮 Game đoán số bắt đầu!\n\n' +
    '📌 Quy tắc:\n' +
    '• Tôi đã chọn một số từ 1 đến 100\n' +
    '• Bạn có 7 lần đoán\n' +
    '• Sau mỗi lần đoán, tôi sẽ gợi ý cho bạn\n\n' +
    '👉 Reply tin nhắn này và gõ số để đoán\n' +
    '📝 Ví dụ: Gõ "50" hoặc "75"',
    threadID
  );

  // Store bot message ID
  const botMessageID = botMessage?.messageID || botMessage?.id || '';
  games.set(threadID, {
    secretNumber,
    attempts: 0,
    maxAttempts: 7,
    botMessageID
  });

  Logger.info(`New guessing game started in thread ${threadID}, secret number: ${secretNumber}`);
}

doansoCommand.config = {
  name: 'doanso',
  description: 'Chơi game đoán số từ 1 đến 100',
  usage: '!doanso [số]',
  category: 'game',
  permissionLevel: 3 // Tất cả mọi người
};

