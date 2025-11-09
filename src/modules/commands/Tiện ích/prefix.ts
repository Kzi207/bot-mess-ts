import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import fs from 'fs';
import path from 'path';

export default async function prefixCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { db } = ctx;
    const { threadID } = event;
    
    // Load config
    const configPath = path.join(process.cwd(), 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    
    // Get thread settings
    const { ThreadController } = await import('../../../includes/controllers');
    const threadController = new ThreadController(db);
    const thread = await threadController.getThread(threadID);
    
    const threadPrefix = thread?.settings.prefix || config.prefix;
    const defaultPrefix = config.prefix;
    
    let message = '📋 PREFIX CỦA HỆ THỐNG\n';
    message += '━━━━━━━━━━━━━━━━━━━━━━━━\n\n';
    message += `🔖 Prefix mặc định: ${defaultPrefix}\n`;
    
    if (thread && thread.settings.prefix && thread.settings.prefix !== defaultPrefix) {
      message += `🔖 Prefix nhóm này: ${threadPrefix}\n\n`;
      message += `💡 Nhóm này có prefix riêng khác với prefix mặc định.`;
    } else {
      message += `\n💡 Nhóm này đang dùng prefix mặc định của hệ thống.`;
    }
    
    message += `\n\n📝 Cách sử dụng:\n`;
    message += `   • ${threadPrefix}help - Xem danh sách lệnh\n`;
    message += `   • ${threadPrefix}ping - Kiểm tra bot\n`;
    message += `   • ${threadPrefix}balance - Xem số dư\n`;
    message += `\n⚠️ Lưu ý: Phải dùng prefix "${threadPrefix}" trước mỗi lệnh!`;
    
    await api.sendMessage(message, threadID);
    
  } catch (error: any) {
    console.error('Error in prefix command:', error);
    await api.sendMessage('⚠️ Đã xảy ra lỗi khi xử lý lệnh.', event.threadID);
  }
}

prefixCommand.config = {
  name: 'prefix',
  description: 'Hiển thị prefix của hệ thống',
  usage: '!prefix (không cần prefix)',
  category: 'utility',
  cooldown: 5
};

