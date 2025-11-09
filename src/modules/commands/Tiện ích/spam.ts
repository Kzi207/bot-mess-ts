import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import { Logger } from '../../../utils';

interface SpamState {
  threadID: string;
  message: string;
  count: number;
  interval: NodeJS.Timeout;
  currentCount: number;
}

const activeSpams = new Map<string, SpamState>();

/**
 * Start spamming messages
 */
async function startSpam(
  api: API,
  threadID: string,
  message: string,
  count: number
): Promise<void> {
  let currentCount = 0;
  
  // Hàm spam
  const spamInterval = setInterval(async () => {
    if (currentCount >= count) {
      // Hoàn thành spam
      clearInterval(spamInterval);
      activeSpams.delete(threadID);
      try {
        await api.sendMessage(`✅ Đã spam xong ${count} tin nhắn!`, threadID);
      } catch (e) {
        // Ignore
      }
      return;
    }
    
    try {
      await api.sendMessage(message, threadID);
      currentCount++;
      
      // Update state
      const state = activeSpams.get(threadID);
      if (state) {
        state.currentCount = currentCount;
      }
    } catch (error: any) {
      Logger.error(`Error spamming in ${threadID}: ${error.message}`);
      // Dừng spam nếu có lỗi
      clearInterval(spamInterval);
      activeSpams.delete(threadID);
      try {
        await api.sendMessage(`❌ Lỗi khi spam. Đã dừng lại.`, threadID);
      } catch (e) {
        // Ignore
      }
    }
  }, 1000); // Spam mỗi 1 giây
  
  // Lưu state
  activeSpams.set(threadID, {
    threadID,
    message,
    count,
    interval: spamInterval,
    currentCount: 0
  });
}

export default async function spamCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { args } = ctx;
    const { threadID, senderID } = event;
    
    if (!args[1]) {
      await api.sendMessage(
        `❌ Lệnh không hợp lệ.\n\n📋 Cách sử dụng:\n` +
        `- !spam <text> <số_lần> - Spam text với số lần chỉ định\n` +
        `- !spam stop - Dừng spam đang chạy\n\n` +
        `📝 Ví dụ:\n` +
        `!spam Hello 10\n` +
        `!spam Xin chào mọi người! 5`,
        threadID
      );
      return;
    }
    
    const action = args[1].toLowerCase();
    
    // Kiểm tra nếu muốn dừng spam
    if (action === 'stop') {
      const spamState = activeSpams.get(threadID);
      if (!spamState) {
        await api.sendMessage('⚠️ Không có spam nào đang chạy trong nhóm này.', threadID);
        return;
      }
      
      // Dừng spam
      clearInterval(spamState.interval);
      activeSpams.delete(threadID);
      
      await api.sendMessage(
        `✅ Đã dừng spam!\n📊 Đã spam: ${spamState.currentCount}/${spamState.count} tin nhắn`,
        threadID
      );
      return;
    }
    
    // Kiểm tra nếu đã có spam đang chạy
    if (activeSpams.has(threadID)) {
      const spamState = activeSpams.get(threadID);
      await api.sendMessage(
        `⚠️ Đang có spam chạy trong nhóm này!\n📊 Đã spam: ${spamState?.currentCount}/${spamState?.count} tin nhắn\n💡 Sử dụng !spam stop để dừng.`,
        threadID
      );
      return;
    }
    
    // Lấy số lần spam
    const count = parseInt(args[args.length - 1]);
    
    if (isNaN(count) || count < 1 || count > 100) {
      await api.sendMessage(
        '❌ Số lần spam không hợp lệ!\n📝 Phải là số từ 1 đến 100.',
        threadID
      );
      return;
    }
    
    // Lấy nội dung tin nhắn (bỏ số lần ở cuối)
    const messageParts = args.slice(1, -1);
    const message = messageParts.join(' ') || 'Spam';
    
    if (!message || message.trim().length === 0) {
      await api.sendMessage('❌ Vui lòng nhập nội dung tin nhắn!', threadID);
      return;
    }
    
    // Bắt đầu spam
    await api.sendMessage(
      `🚀 Bắt đầu spam!\n📝 Nội dung: ${message}\n🔢 Số lần: ${count}\n💡 Sử dụng !spam stop để dừng.`,
      threadID
    );
    
    // Bắt đầu spam sau 1 giây
    setTimeout(() => {
      startSpam(api, threadID, message, count);
    }, 1000);
    
  } catch (error: any) {
    Logger.error(`Error in spam command: ${error.message}`);
    await api.sendMessage('⚠️ Đã xảy ra lỗi khi xử lý lệnh.', event.threadID);
  }
}

spamCommand.config = {
  name: 'spam',
  description: 'Spam tin nhắn với số lần chỉ định',
  usage: '!spam <text> <số_lần> hoặc !spam stop',
  category: 'utility',
  cooldown: 5
};

// Export để có thể stop từ bên ngoài nếu cần
export function stopSpam(threadID: string): void {
  const spamState = activeSpams.get(threadID);
  if (spamState) {
    clearInterval(spamState.interval);
    activeSpams.delete(threadID);
  }
}

