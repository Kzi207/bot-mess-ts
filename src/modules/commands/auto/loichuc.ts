import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import fs from 'fs';
import path from 'path';

interface GreetingConfig {
  threadID: string;
  enabled: boolean;
  morningEnabled: boolean;
  afternoonEnabled: boolean;
  eveningEnabled: boolean;
  morningTime?: string; // Format: "HH:mm" (default: 08:00)
  afternoonTime?: string; // Format: "HH:mm" (default: 13:00)
  eveningTime?: string; // Format: "HH:mm" (default: 20:00)
  lastSent?: {
    morning?: number;
    afternoon?: number;
    evening?: number;
  };
  customMessages?: {
    morning?: string[];
    afternoon?: string[];
    evening?: string[];
  };
}

const dataDir = path.join(process.cwd(), 'data');
const loichucDataPath = path.join(dataDir, 'loichuc.json');

// Đảm bảo thư mục data tồn tại
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Lời chúc mặc định
const defaultGreetings = {
  morning: [
    '🌅 Chào buổi sáng! Chúc mọi người một ngày làm việc hiệu quả và tràn đầy năng lượng! 💪',
    '☀️ Buổi sáng tốt lành! Hãy bắt đầu ngày mới với tinh thần tích cực nhé! 🌟',
    '🌞 Chúc mọi người buổi sáng an lành! Mong các bạn có một ngày tuyệt vời! ✨',
    '🌤️ Chào buổi sáng đẹp trời! Đừng quên ăn sáng đầy đủ để có năng lượng cả ngày nhé! 🍳',
    '🌅 Chúc mọi người buổi sáng vui vẻ! Hãy luôn mỉm cười và tích cực! 😊'
  ],
  afternoon: [
    '🌆 Chào buổi chiều! Chúc mọi người buổi chiều làm việc hiệu quả! 💼',
    '☀️ Buổi chiều tốt lành! Đã đến giờ nghỉ trưa rồi, nhớ nghỉ ngơi một chút nhé! ☕',
    '🌤️ Chúc mọi người buổi chiều vui vẻ! Hãy giữ tinh thần lạc quan! 🌈',
    '🌇 Chào buổi chiều! Đừng quên uống nước và nghỉ ngơi hợp lý nhé! 💧',
    '🌆 Chúc mọi người buổi chiều an lành! Hãy tiếp tục cố gắng! 💪'
  ],
  evening: [
    '🌙 Chào buổi tối! Chúc mọi người buổi tối vui vẻ và thư giãn! 🌃',
    '🌆 Chúc mọi người buổi tối tốt lành! Hãy nghỉ ngơi sau một ngày làm việc vất vả! 🛋️',
    '🌙 Buổi tối an lành! Chúc các bạn có những giây phút thư giãn tuyệt vời! ⭐',
    '🌃 Chào buổi tối! Hãy dành thời gian cho bản thân và gia đình nhé! 👨‍👩‍👧‍👦',
    '🌙 Chúc mọi người buổi tối vui vẻ! Đừng quên ngủ đủ giấc để ngày mai tràn đầy năng lượng! 😴'
  ]
};

function readGreetingData(): Record<string, GreetingConfig> {
  try {
    if (!fs.existsSync(loichucDataPath)) return {};
    const raw = fs.readFileSync(loichucDataPath, 'utf-8');
    return raw && raw.trim() ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function saveGreetingData(data: Record<string, GreetingConfig>): void {
  fs.writeFileSync(loichucDataPath, JSON.stringify(data, null, 2));
}

function getRandomGreeting(messages: string[]): string {
  return messages[Math.floor(Math.random() * messages.length)];
}

export default async function loichucCommand(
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
    
    const data = readGreetingData();
    const currentConfig = data[threadID] || {
      threadID,
      enabled: false,
      morningEnabled: true,
      afternoonEnabled: true,
      eveningEnabled: true,
      morningTime: '08:00',
      afternoonTime: '13:00',
      eveningTime: '20:00',
      lastSent: {},
      customMessages: {}
    };
    
    if (!args[1]) {
      await api.sendMessage(
        `❌ Lệnh không hợp lệ.\n\n📋 Các lệnh:\n` +
        `- !loichuc on - Bật tự động gửi lời chúc\n` +
        `- !loichuc off - Tắt tự động gửi lời chúc\n` +
        `- !loichuc status - Xem trạng thái\n` +
        `- !loichuc time <sáng|chiều|tối> <HH:mm> - Đặt giờ gửi\n` +
        `- !loichuc toggle <sáng|chiều|tối> - Bật/tắt từng buổi\n` +
        `- !loichuc add <sáng|chiều|tối> <lời chúc> - Thêm lời chúc tùy chỉnh\n` +
        `- !loichuc list - Xem danh sách lời chúc tùy chỉnh\n` +
        `- !loichuc del <sáng|chiều|tối> <số thứ tự> - Xóa lời chúc\n` +
        `- !loichuc reset - Đặt lại lời chúc về mặc định\n\n` +
        `💡 Ví dụ:\n` +
        `!loichuc on\n` +
        `!loichuc time sáng 07:30\n` +
        `!loichuc add sáng Chúc mọi người buổi sáng tốt lành!`,
        threadID
      );
      return;
    }
    
    const action = args[1].toLowerCase();
    
    switch (action) {
      case 'on': {
        currentConfig.enabled = true;
        data[threadID] = currentConfig;
        saveGreetingData(data);
        await api.sendMessage(
          `✅ Đã bật tự động gửi lời chúc!\n\n` +
          `⏰ Giờ gửi:\n` +
          `- Sáng: ${currentConfig.morningTime || '08:00'} ${currentConfig.morningEnabled ? '✅' : '❌'}\n` +
          `- Chiều: ${currentConfig.afternoonTime || '13:00'} ${currentConfig.afternoonEnabled ? '✅' : '❌'}\n` +
          `- Tối: ${currentConfig.eveningTime || '20:00'} ${currentConfig.eveningEnabled ? '✅' : '❌'}`,
          threadID
        );
        break;
      }
      
      case 'off': {
        currentConfig.enabled = false;
        data[threadID] = currentConfig;
        saveGreetingData(data);
        await api.sendMessage('✅ Đã tắt tự động gửi lời chúc.', threadID);
        break;
      }
      
      case 'status': {
        const statusEmoji = currentConfig.enabled ? '✅' : '❌';
        const morningEmoji = currentConfig.morningEnabled ? '✅' : '❌';
        const afternoonEmoji = currentConfig.afternoonEnabled ? '✅' : '❌';
        const eveningEmoji = currentConfig.eveningEnabled ? '✅' : '❌';
        
        await api.sendMessage(
          `📊 TRẠNG THÁI LỜI CHÚC\n\n` +
          `🔄 Tự động: ${statusEmoji} ${currentConfig.enabled ? 'Bật' : 'Tắt'}\n\n` +
          `⏰ Lịch gửi:\n` +
          `- 🌅 Sáng (${currentConfig.morningTime || '08:00'}): ${morningEmoji}\n` +
          `- 🌆 Chiều (${currentConfig.afternoonTime || '13:00'}): ${afternoonEmoji}\n` +
          `- 🌙 Tối (${currentConfig.eveningTime || '20:00'}): ${eveningEmoji}\n\n` +
          `📝 Lời chúc tùy chỉnh:\n` +
          `- Sáng: ${currentConfig.customMessages?.morning?.length || 0} lời chúc\n` +
          `- Chiều: ${currentConfig.customMessages?.afternoon?.length || 0} lời chúc\n` +
          `- Tối: ${currentConfig.customMessages?.evening?.length || 0} lời chúc`,
          threadID
        );
        break;
      }
      
      case 'time': {
        const period = args[2]?.toLowerCase();
        const time = args[3];
        
        if (!period || !['sáng', 'chiều', 'tối'].includes(period)) {
          await api.sendMessage('❌ Vui lòng chọn: sáng, chiều, hoặc tối.', threadID);
          return;
        }
        
        if (!time || !/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/.test(time)) {
          await api.sendMessage('❌ Định dạng giờ không hợp lệ. Sử dụng HH:mm (ví dụ: 08:00, 13:30, 20:15)', threadID);
          return;
        }
        
        if (period === 'sáng') {
          currentConfig.morningTime = time;
        } else if (period === 'chiều') {
          currentConfig.afternoonTime = time;
        } else {
          currentConfig.eveningTime = time;
        }
        
        data[threadID] = currentConfig;
        saveGreetingData(data);
        
        await api.sendMessage(
          `✅ Đã đặt giờ gửi lời chúc ${period} thành ${time}!`,
          threadID
        );
        break;
      }
      
      case 'toggle': {
        const period = args[2]?.toLowerCase();
        
        if (!period || !['sáng', 'chiều', 'tối'].includes(period)) {
          await api.sendMessage('❌ Vui lòng chọn: sáng, chiều, hoặc tối.', threadID);
          return;
        }
        
        if (period === 'sáng') {
          currentConfig.morningEnabled = !currentConfig.morningEnabled;
        } else if (period === 'chiều') {
          currentConfig.afternoonEnabled = !currentConfig.afternoonEnabled;
        } else {
          currentConfig.eveningEnabled = !currentConfig.eveningEnabled;
        }
        
        data[threadID] = currentConfig;
        saveGreetingData(data);
        
        const enabled = period === 'sáng' ? currentConfig.morningEnabled 
          : period === 'chiều' ? currentConfig.afternoonEnabled 
          : currentConfig.eveningEnabled;
        
        await api.sendMessage(
          `✅ Đã ${enabled ? 'bật' : 'tắt'} lời chúc ${period}!`,
          threadID
        );
        break;
      }
      
      case 'add': {
        const period = args[2]?.toLowerCase();
        const message = args.slice(3).join(' ');
        
        if (!period || !['sáng', 'chiều', 'tối'].includes(period)) {
          await api.sendMessage('❌ Vui lòng chọn: sáng, chiều, hoặc tối.', threadID);
          return;
        }
        
        if (!message) {
          await api.sendMessage('❌ Vui lòng nhập lời chúc.', threadID);
          return;
        }
        
        const key = period === 'sáng' ? 'morning' : period === 'chiều' ? 'afternoon' : 'evening';
        if (!currentConfig.customMessages) {
          currentConfig.customMessages = {};
        }
        if (!currentConfig.customMessages[key]) {
          currentConfig.customMessages[key] = [];
        }
        
        currentConfig.customMessages[key].push(message);
        data[threadID] = currentConfig;
        saveGreetingData(data);
        
        await api.sendMessage(
          `✅ Đã thêm lời chúc ${period}!\n\n📝 Nội dung: ${message}`,
          threadID
        );
        break;
      }
      
      case 'list': {
        let message = '📋 DANH SÁCH LỜI CHÚC TÙY CHỈNH\n\n';
        
        const periods = [
          { key: 'morning', name: '🌅 Sáng', vi: 'sáng' },
          { key: 'afternoon', name: '🌆 Chiều', vi: 'chiều' },
          { key: 'evening', name: '🌙 Tối', vi: 'tối' }
        ];
        
        periods.forEach(({ key, name }) => {
          const customMessages = currentConfig.customMessages || {};
          const custom = (customMessages[key as keyof typeof customMessages] || []) as string[];
          const defaultCount = defaultGreetings[key as keyof typeof defaultGreetings].length;
          
          message += `${name}:\n`;
          message += `  • Mặc định: ${defaultCount} lời chúc\n`;
          
          if (custom.length > 0) {
            message += `  • Tùy chỉnh: ${custom.length} lời chúc\n`;
            custom.forEach((msg: string, idx: number) => {
              message += `    ${idx + 1}. ${msg.substring(0, 60)}${msg.length > 60 ? '...' : ''}\n`;
            });
          } else {
            message += `  • Tùy chỉnh: Chưa có\n`;
          }
          message += '\n';
        });
        
        message += `💡 Sử dụng !loichuc del <sáng|chiều|tối> <số> để xóa lời chúc tùy chỉnh.`;
        
        await api.sendMessage(message, threadID);
        break;
      }
      
      case 'del': {
        const period = args[2]?.toLowerCase();
        const index = parseInt(args[3]) - 1;
        
        if (!period || !['sáng', 'chiều', 'tối'].includes(period)) {
          await api.sendMessage('❌ Vui lòng chọn: sáng, chiều, hoặc tối.', threadID);
          return;
        }
        
        if (isNaN(index) || index < 0) {
          await api.sendMessage('❌ Số thứ tự không hợp lệ.', threadID);
          return;
        }
        
        const key = period === 'sáng' ? 'morning' : period === 'chiều' ? 'afternoon' : 'evening';
        const custom = currentConfig.customMessages?.[key] || [];
        
        if (index >= custom.length) {
          await api.sendMessage(`❌ Không tìm thấy lời chúc số ${index + 1}.`, threadID);
          return;
        }
        
        const removed = custom.splice(index, 1)[0];
        if (!currentConfig.customMessages) {
          currentConfig.customMessages = {};
        }
        currentConfig.customMessages[key] = custom;
        data[threadID] = currentConfig;
        saveGreetingData(data);
        
        await api.sendMessage(
          `✅ Đã xóa lời chúc ${period} số ${index + 1}!\n\n📝 Đã xóa: ${removed}`,
          threadID
        );
        break;
      }
      
      case 'reset': {
        currentConfig.customMessages = {};
        data[threadID] = currentConfig;
        saveGreetingData(data);
        await api.sendMessage('✅ Đã đặt lại lời chúc về mặc định!', threadID);
        break;
      }
      
      default:
        await api.sendMessage(
          `❌ Lệnh không hợp lệ. Sử dụng !loichuc để xem hướng dẫn.`,
          threadID
        );
        break;
    }
  } catch (error: any) {
    console.error('Error in loichuc command:', error);
    await api.sendMessage('⚠️ Đã xảy ra lỗi khi xử lý lệnh.', event.threadID);
  }
}

loichucCommand.config = {
  name: 'loichuc',
  description: 'Quản lý tự động gửi lời chúc buổi sáng, chiều, tối',
  usage: '!loichuc [on/off/status/time/toggle/add/list/del/reset]',
  category: 'admin',
  adminOnly: true,
  cooldown: 5
};

// Export functions for scheduler
export function getGreetingConfigs(): Record<string, GreetingConfig> {
  return readGreetingData();
}

export function updateGreetingLastSent(threadID: string, period: 'morning' | 'afternoon' | 'evening'): void {
  const data = readGreetingData();
  const config = data[threadID];
  if (config) {
    if (!config.lastSent) {
      config.lastSent = {};
    }
    config.lastSent[period] = Date.now();
    saveGreetingData(data);
  }
}

export function getGreetingMessage(threadID: string, period: 'morning' | 'afternoon' | 'evening'): string | null {
  const data = readGreetingData();
  const config = data[threadID];
  
  if (!config || !config.enabled) return null;
  
  // Check if this period is enabled
  if (period === 'morning' && !config.morningEnabled) return null;
  if (period === 'afternoon' && !config.afternoonEnabled) return null;
  if (period === 'evening' && !config.eveningEnabled) return null;
  
  // Get custom messages first, fallback to default
  const customMessages = config.customMessages?.[period] || [];
  const defaultMessages = defaultGreetings[period];
  
  const allMessages = [...customMessages, ...defaultMessages];
  
  if (allMessages.length === 0) return null;
  
  return getRandomGreeting(allMessages);
}

