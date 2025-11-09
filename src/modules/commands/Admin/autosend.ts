import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { createReadStream } from 'fs';
import { Logger } from '../../../utils';
import { trackBotMessage } from '../../../includes/handle/messageTracker';

const dataDir = path.join(process.cwd(), 'data');
const thuebotDataPath = path.join(dataDir, 'thuebot.json');

interface ThuebotData {
  id: string;
  t_id: string;
  time_start: string;
  time_end: string;
}

function readThuebotData(): ThuebotData[] {
  try {
    if (!fs.existsSync(thuebotDataPath)) return [];
    const raw = fs.readFileSync(thuebotDataPath, 'utf-8');
    return raw && raw.trim() ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

/**
 * Download file from URL
 */
async function downloadFile(url: string, filePath: string): Promise<void> {
  const response = await axios({
    url,
    responseType: 'stream',
    method: 'GET',
    timeout: 60000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    }
  });
  
  const writer = fs.createWriteStream(filePath);
  response.data.pipe(writer);
  
  await new Promise<void>((resolve, reject) => {
    writer.on('finish', resolve);
    writer.on('error', reject);
  });
}

export default async function autosendCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { args } = ctx;
    const { threadID, senderID, attachments } = event;
    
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
        `❌ Lệnh không hợp lệ.\n\n📋 Cách sử dụng:\n` +
        `- !autosend <nội_dung> - Gửi tin nhắn text đến tất cả nhóm\n` +
        `- !autosend <nội_dung> <url_ảnh/video> - Gửi tin nhắn kèm ảnh/video\n` +
        `- !autosend reply <nội_dung> - Gửi nội dung từ tin nhắn bạn reply\n\n` +
        `📝 Ví dụ:\n` +
        `!autosend Thông báo quan trọng đến tất cả nhóm!\n` +
        `!autosend Chào mọi người! https://example.com/image.jpg\n` +
        `!autosend reply (reply vào tin nhắn có ảnh/video)\n\n` +
        `💡 Tùy chọn:\n` +
        `- Thêm "thuebot" vào cuối để chỉ gửi đến nhóm thuê bot\n` +
        `- Thêm "all" vào cuối để gửi đến tất cả nhóm\n\n` +
        `⚠️ Lưu ý: Bot sẽ gửi đến tất cả nhóm bot tham gia. Hãy cẩn thận!`,
        threadID
      );
      return;
    }
    
    const action = args[1].toLowerCase();
    
    // Kiểm tra nếu là reply
    if (action === 'reply' && event.messageReply) {
      const replyBody = event.messageReply.body || '';
      const replyAttachments = event.messageReply.attachments || [];
      
      if (!replyBody && replyAttachments.length === 0) {
        await api.sendMessage('❌ Tin nhắn bạn reply không có nội dung hoặc file.', threadID);
        return;
      }
      
      // Lấy nội dung từ args sau "reply"
      const customMessage = args.slice(2).join(' ') || replyBody;
      
      // Xử lý attachments từ reply
      let attachmentStreams: any[] = [];
      const tempFiles: string[] = [];
      
      if (replyAttachments.length > 0) {
        const tempDir = path.join(process.cwd(), 'temp');
        if (!fs.existsSync(tempDir)) {
          fs.mkdirSync(tempDir, { recursive: true });
        }
        
        for (let i = 0; i < replyAttachments.length; i++) {
          const att = replyAttachments[i];
          const url = att.url || att.previewUrl || '';
          
          if (url) {
            try {
              const ext = att.type === 'photo' ? 'jpg' : att.type === 'video' ? 'mp4' : 'file';
              const filePath = path.join(tempDir, `autosend_${Date.now()}_${i}.${ext}`);
              await downloadFile(url, filePath);
              attachmentStreams.push(createReadStream(filePath));
              tempFiles.push(filePath);
            } catch (error: any) {
              Logger.error(`Error downloading attachment: ${error.message}`);
            }
          }
        }
      }
      
      await sendToAllThreads(api, threadID, customMessage, attachmentStreams, tempFiles, args.includes('thuebot'));
      return;
    }
    
    // Lấy nội dung tin nhắn
    let message = '';
    let attachmentUrl = '';
    const tempFiles: string[] = [];
    
    // Tìm URL trong args
    const restArgs = args.slice(1);
    for (const arg of restArgs) {
      if (arg === 'thuebot' || arg === 'all') {
        continue; // Skip keywords
      }
      if (arg.startsWith('http://') || arg.startsWith('https://')) {
        attachmentUrl = arg;
      } else {
        message += (message ? ' ' : '') + arg;
      }
    }
    
    if (!message && !attachmentUrl) {
      await api.sendMessage('❌ Vui lòng nhập nội dung tin nhắn.', threadID);
      return;
    }
    
    // Download attachment nếu có
    let attachmentStreams: any[] = [];
    if (attachmentUrl) {
      try {
        const tempDir = path.join(process.cwd(), 'temp');
        if (!fs.existsSync(tempDir)) {
          fs.mkdirSync(tempDir, { recursive: true });
        }
        
        // Detect file type from URL or download to check
        const ext = attachmentUrl.match(/\.(jpg|jpeg|png|gif|mp4|mov|avi|webp)/i)?.[1] || 'jpg';
        const filePath = path.join(tempDir, `autosend_${Date.now()}.${ext}`);
        await downloadFile(attachmentUrl, filePath);
        attachmentStreams.push(createReadStream(filePath));
        tempFiles.push(filePath);
      } catch (error: any) {
        Logger.error(`Error downloading attachment: ${error.message}`);
        await api.sendMessage(`⚠️ Không thể tải file từ URL: ${error.message}`, threadID);
      }
    }
    
    // Kiểm tra nếu chỉ gửi đến nhóm thuê bot
    const onlyThuebot = args.includes('thuebot');
    
    await sendToAllThreads(api, threadID, message || '(Không có nội dung)', attachmentStreams, tempFiles, onlyThuebot);
    
  } catch (error: any) {
    console.error('Error in autosend command:', error);
    await api.sendMessage('⚠️ Đã xảy ra lỗi khi xử lý lệnh.', event.threadID);
  }
}

async function sendToAllThreads(
  api: API,
  senderThreadID: string,
  message: string,
  attachments: any[],
  tempFiles: string[],
  onlyThuebot: boolean = false
): Promise<void> {
  try {
    // Lấy danh sách nhóm (không gửi thông báo)
    let threadList: any[] = [];
    try {
      // Lấy tối đa 500 nhóm
      threadList = await api.getThreadList(500, null, ['INBOX']);
    } catch (error: any) {
      await api.sendMessage(`❌ Lỗi khi lấy danh sách nhóm: ${error.message}`, senderThreadID);
      return;
    }
    
    // Lọc nhóm thuê bot nếu cần
    let targetThreads = threadList;
    if (onlyThuebot) {
      const thuebotData = readThuebotData();
      const thuebotThreadIDs = new Set(thuebotData.map(t => t.t_id));
      targetThreads = threadList.filter((thread: any) => thuebotThreadIDs.has(thread.threadID));
    }
    
    if (targetThreads.length === 0) {
      await api.sendMessage(
        `📭 Không tìm thấy nhóm nào để gửi.${onlyThuebot ? '\n💡 Sử dụng !autosend (không có thuebot) để gửi đến tất cả nhóm.' : ''}`,
        senderThreadID
      );
      return;
    }
    
    let successCount = 0;
    let failCount = 0;
    const batchSize = 5; // Gửi 5 nhóm mỗi batch
    
    // Gửi im lặng, không hiển thị tiến độ
    for (let i = 0; i < targetThreads.length; i += batchSize) {
      const batch = targetThreads.slice(i, i + batchSize);
      
      // Gửi đến từng nhóm trong batch
      const promises = batch.map(async (thread: any) => {
        try {
          // Tạo lại stream cho mỗi tin nhắn nếu có attachment
          let messageAttachments: any[] | undefined = undefined;
          if (attachments.length > 0 && tempFiles.length > 0) {
            messageAttachments = tempFiles.map(filePath => {
              if (fs.existsSync(filePath)) {
                return createReadStream(filePath);
              }
              return null;
            }).filter(Boolean) as any[];
          }
          
          const result = await api.sendMessage(
            {
              body: message,
              attachment: messageAttachments && messageAttachments.length > 0 ? messageAttachments : undefined
            },
            thread.threadID
          );
          
          // Track message
          const messageID = (result as any)?.messageID || (result as any)?.id;
          if (messageID) {
            trackBotMessage(thread.threadID, messageID);
          }
          
          return { success: true, threadID: thread.threadID };
        } catch (error: any) {
          Logger.error(`Error sending to ${thread.threadID}: ${error.message}`);
          return { success: false, threadID: thread.threadID, error: error.message };
        }
      });
      
      const results = await Promise.all(promises);
      
      // Đếm kết quả
      results.forEach(result => {
        if (result.success) {
          successCount++;
        } else {
          failCount++;
        }
      });
      
      // Delay giữa các batch để tránh rate limit
      if (i + batchSize < targetThreads.length) {
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }
    
    // Cleanup temp files
    setTimeout(() => {
      tempFiles.forEach(filePath => {
        if (fs.existsSync(filePath)) {
          try {
            fs.unlinkSync(filePath);
          } catch (e) {
            // Ignore
          }
        }
      });
    }, 5 * 60 * 1000); // Delete after 5 minutes
    
    // Chỉ gửi kết quả cuối cùng
    await api.sendMessage(
      `✅ HOÀN THÀNH!\n\n` +
      `📊 Tổng số nhóm: ${targetThreads.length}\n` +
      `✅ Gửi thành công: ${successCount} nhóm\n` +
      `❌ Gửi thất bại: ${failCount} nhóm\n` +
      `📈 Tỷ lệ thành công: ${targetThreads.length > 0 ? ((successCount / targetThreads.length) * 100).toFixed(1) : 0}%`,
      senderThreadID
    );
    
  } catch (error: any) {
    Logger.error(`Error in sendToAllThreads: ${error.message}`);
    await api.sendMessage(`❌ Lỗi khi gửi tin nhắn: ${error.message}`, senderThreadID);
  }
}

autosendCommand.config = {
  name: 'autosend',
  description: 'Gửi thông báo đến toàn bộ nhóm bot tham gia',
  usage: '!autosend <nội_dung> [url_ảnh/video] [thuebot/all]',
  category: 'admin',
  adminOnly: true,
  cooldown: 10
};

