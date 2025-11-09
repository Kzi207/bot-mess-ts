import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import fs from 'fs';
import path from 'path';

interface AutoMessage {
  id: string;
  threadID: string;
  message: string;
  videoUrl?: string;
  interval: number; // milliseconds
  lastSent?: number;
  active: boolean;
  createdBy: string;
  createdAt: number;
}

const dataDir = path.join(process.cwd(), 'data');
const automsgDataPath = path.join(dataDir, 'automsg.json');

// Đảm bảo thư mục data tồn tại
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

function readAutoMsgData(): AutoMessage[] {
  try {
    if (!fs.existsSync(automsgDataPath)) return [];
    const raw = fs.readFileSync(automsgDataPath, 'utf-8');
    return raw && raw.trim() ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function saveAutoMsgData(data: AutoMessage[]): void {
  fs.writeFileSync(automsgDataPath, JSON.stringify(data, null, 2));
}

function generateId(): string {
  return `automsg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

export default async function automsgCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { args } = ctx;
    const { threadID, senderID } = event;
    
    // Load config để kiểm tra admin
    const configPath = path.join(process.cwd(), 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    
    // Kiểm tra quyền admin
    if (!config.admin.includes(senderID)) {
      await api.sendMessage('❌ Bạn không có quyền sử dụng lệnh này.', threadID);
      return;
    }
    
    if (!args[1]) {
      await api.sendMessage(
        `❌ Lệnh không hợp lệ.\n\n📋 Các lệnh:\n` +
        `- !automsg add <số_phút> <nội_dung> <video_url> - Thêm lịch tự động\n` +
        `- !automsg list - Xem danh sách lịch\n` +
        `- !automsg del <id> - Xóa lịch\n` +
        `- !automsg toggle <id> - Bật/tắt lịch\n` +
        `- !automsg clear - Xóa tất cả lịch trong nhóm này\n\n` +
        `💡 Ví dụ:\n` +
        `!automsg add 30 Chào mọi người! https://example.com/video.mp4\n` +
        `!automsg add 60 Nhớ uống nước nhé!`,
        threadID
      );
      return;
    }
    
    const action = args[1].toLowerCase();
    const data = readAutoMsgData();
    
    switch (action) {
      case 'add': {
        const intervalMinutes = parseInt(args[2]);
        if (isNaN(intervalMinutes) || intervalMinutes < 1) {
          await api.sendMessage('❌ Số phút không hợp lệ. Vui lòng nhập số nguyên dương.', threadID);
          return;
        }
        
        // Lấy message từ args[3] đến hết (có thể có video URL)
        const restArgs = args.slice(3);
        if (restArgs.length === 0) {
          await api.sendMessage('❌ Vui lòng nhập nội dung tin nhắn.', threadID);
          return;
        }
        
        // Tìm video URL trong args (URL thường có http:// hoặc https://)
        let message = '';
        let videoUrl: string | undefined = undefined;
        
        for (const arg of restArgs) {
          if (arg.startsWith('http://') || arg.startsWith('https://')) {
            videoUrl = arg;
          } else {
            message += (message ? ' ' : '') + arg;
          }
        }
        
        if (!message && !videoUrl) {
          await api.sendMessage('❌ Vui lòng nhập nội dung tin nhắn hoặc video URL.', threadID);
          return;
        }
        
        const newSchedule: AutoMessage = {
          id: generateId(),
          threadID: threadID,
          message: message || '(Không có nội dung)',
          videoUrl: videoUrl,
          interval: intervalMinutes * 60 * 1000, // Convert to milliseconds
          active: true,
          createdBy: senderID,
          createdAt: Date.now()
        };
        
        data.push(newSchedule);
        saveAutoMsgData(data);
        
        await api.sendMessage(
          `✅ Đã thêm lịch tự động gửi tin nhắn!\n\n` +
          `📝 ID: ${newSchedule.id}\n` +
          `⏰ Khoảng cách: ${intervalMinutes} phút\n` +
          `💬 Nội dung: ${newSchedule.message}\n` +
          `${newSchedule.videoUrl ? `🎥 Video: ${newSchedule.videoUrl}\n` : ''}` +
          `🔄 Trạng thái: ${newSchedule.active ? 'Bật' : 'Tắt'}\n\n` +
          `💡 Lưu ý: Tin nhắn sẽ được gửi tự động sau mỗi ${intervalMinutes} phút.`,
          threadID
        );
        break;
      }
      
      case 'list': {
        const threadSchedules = data.filter(s => s.threadID === threadID);
        
        if (threadSchedules.length === 0) {
          await api.sendMessage('📭 Chưa có lịch tự động nào trong nhóm này.', threadID);
          return;
        }
        
        let message = `📋 DANH SÁCH LỊCH TỰ ĐỘNG (${threadSchedules.length})\n\n`;
        
        threadSchedules.forEach((schedule, index) => {
          const intervalMinutes = schedule.interval / (60 * 1000);
          const lastSentText = schedule.lastSent 
            ? `\n🕒 Gửi lần cuối: ${new Date(schedule.lastSent).toLocaleString('vi-VN')}`
            : '\n🕒 Chưa gửi lần nào';
          
          message += `${index + 1}. ID: ${schedule.id}\n`;
          message += `   ⏰ Khoảng cách: ${intervalMinutes} phút\n`;
          message += `   💬 Nội dung: ${schedule.message.substring(0, 50)}${schedule.message.length > 50 ? '...' : ''}\n`;
          if (schedule.videoUrl) {
            message += `   🎥 Video: Có\n`;
          }
          message += `   🔄 Trạng thái: ${schedule.active ? '✅ Bật' : '❌ Tắt'}${lastSentText}\n\n`;
        });
        
        message += `💡 Sử dụng !automsg del <id> để xóa hoặc !automsg toggle <id> để bật/tắt.`;
        
        await api.sendMessage(message, threadID);
        break;
      }
      
      case 'del': {
        const id = args[2];
        if (!id) {
          await api.sendMessage('❌ Vui lòng nhập ID của lịch cần xóa.', threadID);
          return;
        }
        
        const index = data.findIndex(s => s.id === id && s.threadID === threadID);
        if (index === -1) {
          await api.sendMessage('❌ Không tìm thấy lịch với ID này trong nhóm.', threadID);
          return;
        }
        
        const removed = data.splice(index, 1)[0];
        saveAutoMsgData(data);
        
        await api.sendMessage(
          `✅ Đã xóa lịch tự động!\n\n` +
          `📝 ID: ${removed.id}\n` +
          `💬 Nội dung: ${removed.message.substring(0, 50)}${removed.message.length > 50 ? '...' : ''}`,
          threadID
        );
        break;
      }
      
      case 'toggle': {
        const id = args[2];
        if (!id) {
          await api.sendMessage('❌ Vui lòng nhập ID của lịch cần bật/tắt.', threadID);
          return;
        }
        
        const schedule = data.find(s => s.id === id && s.threadID === threadID);
        if (!schedule) {
          await api.sendMessage('❌ Không tìm thấy lịch với ID này trong nhóm.', threadID);
          return;
        }
        
        schedule.active = !schedule.active;
        saveAutoMsgData(data);
        
        await api.sendMessage(
          `✅ Đã ${schedule.active ? 'bật' : 'tắt'} lịch tự động!\n\n` +
          `📝 ID: ${schedule.id}\n` +
          `🔄 Trạng thái: ${schedule.active ? '✅ Bật' : '❌ Tắt'}`,
          threadID
        );
        break;
      }
      
      case 'clear': {
        const beforeCount = data.filter(s => s.threadID === threadID).length;
        const filtered = data.filter(s => s.threadID !== threadID);
        saveAutoMsgData(filtered);
        
        await api.sendMessage(
          `✅ Đã xóa ${beforeCount} lịch tự động trong nhóm này.`,
          threadID
        );
        break;
      }
      
      default:
        await api.sendMessage(
          `❌ Lệnh không hợp lệ. Sử dụng !automsg để xem hướng dẫn.`,
          threadID
        );
        break;
    }
  } catch (error: any) {
    console.error('Error in automsg command:', error);
    await api.sendMessage('⚠️ Đã xảy ra lỗi khi xử lý lệnh.', event.threadID);
  }
}

automsgCommand.config = {
  name: 'automsg',
  description: 'Quản lý lịch tự động gửi tin nhắn kèm video',
  usage: '!automsg [add/list/del/toggle/clear]',
  category: 'admin',
  adminOnly: true,
  cooldown: 5
};

// Export function để scheduler sử dụng
export function getAutoMsgSchedules(): AutoMessage[] {
  return readAutoMsgData();
}

export function updateScheduleLastSent(id: string): void {
  const data = readAutoMsgData();
  const schedule = data.find(s => s.id === id);
  if (schedule) {
    schedule.lastSent = Date.now();
    saveAutoMsgData(data);
  }
}

