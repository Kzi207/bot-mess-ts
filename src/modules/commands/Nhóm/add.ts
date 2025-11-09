import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';
import fs from 'fs';
import path from 'path';

// Bot UIDs to add when using 'bot' command
const BOT_UIDS = [
  '100085130240990',
  '100087652159146',
  '100090522207138',
  '100073889114412'
];

/**
 * Extract UID from Facebook URL or profile link
 */
async function getUID(input: string): Promise<string | null> {
  try {
    // If it's already a UID (numeric)
    if (/^\d+$/.test(input.trim())) {
      return input.trim();
    }

    // Extract UID from Facebook URL
    const urlPatterns = [
      /(?:facebook\.com|fb\.com|m\.facebook\.com)\/(?:profile\.php\?id=)?([\w.]+)/,
      /facebook\.com\/(?:people\/)?([^\/\?]+)/,
      /uid=(\d+)/,
      /id=(\d+)/,
    ];

    for (const pattern of urlPatterns) {
      const match = input.match(pattern);
      if (match && match[1]) {
        const potentialUID = match[1];
        // If it's numeric, return it
        if (/^\d+$/.test(potentialUID)) {
          return potentialUID;
        }
      }
    }

    // Try to get UID from API if it's a username
    try {
      const apiUrl = `https://adidaphat.site/facebook/getinfov2?uid=${encodeURIComponent(input)}&apikey=apikeysumi`;
      const response = await axios.get(apiUrl, { timeout: 10000 });
      if (response.data && response.data.id) {
        return response.data.id;
      }
    } catch (error) {
      // Ignore API errors
    }

    return null;
  } catch (error) {
    return null;
  }
}

export default async function addCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { threadID, messageID, messageReply } = event;
    const { args } = ctx;

    // Load config to check admin
    const configPath = path.join(process.cwd(), 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));

    // Check admin permission
    if (!config.admin.includes(event.senderID)) {
      return api.sendMessage('❌ Bạn không có quyền sử dụng lệnh này.', threadID);
    }

    if (!args[1]) {
      return api.sendMessage(
        '❌ Vui lòng nhập UID hoặc link Facebook!\n\n' +
        '📝 Cách sử dụng:\n' +
        `  • ${config.prefix}add <UID>\n` +
        `  • ${config.prefix}add <link Facebook>\n` +
        `  • ${config.prefix}add bot - Thêm bot vào nhóm\n\n` +
        '💡 Ví dụ:\n' +
        `  • ${config.prefix}add 1000123456789\n` +
        `  • ${config.prefix}add https://www.facebook.com/profile.php?id=1000123456789`,
        threadID
      );
    }

    // Get thread info
    let threadInfo: any;
    try {
      threadInfo = await api.getThreadInfo(threadID);
    } catch (error) {
      return api.sendMessage('❌ Không thể lấy thông tin nhóm.', threadID);
    }

    const participantIDs = threadInfo.participantIDs || [];
    const approvalMode = threadInfo.approvalMode || false;
    const adminIDs = threadInfo.adminIDs || [];
    const botID = api.getCurrentUserID();

    // Handle 'bot' command
    if (args[1].toLowerCase() === 'bot') {
      let successCount = 0;
      let failCount = 0;
      let alreadyInCount = 0;

      for (const botUID of BOT_UIDS) {
        try {
          if (participantIDs.includes(botUID)) {
            alreadyInCount++;
            continue;
          }

          await new Promise<void>((resolve, reject) => {
            api.addUserToGroup(botUID, threadID, (err: any) => {
              if (err) {
                reject(err);
              } else {
                resolve();
              }
            });
          });

          successCount++;
          // Delay between adds to avoid rate limit
          await new Promise(resolve => setTimeout(resolve, 1000));
        } catch (error) {
          failCount++;
        }
      }

      let message = '✅ Kết quả thêm bot:\n';
      if (successCount > 0) {
        message += `✅ Thêm thành công: ${successCount} bot\n`;
      }
      if (alreadyInCount > 0) {
        message += `⚠️ Đã có trong nhóm: ${alreadyInCount} bot\n`;
      }
      if (failCount > 0) {
        message += `❌ Thất bại: ${failCount} bot\n`;
      }

      return api.sendMessage(message, threadID);
    }

    // Get input (from args or reply)
    const input = args.slice(1).join(' ') || (messageReply?.body || '');

    if (!input) {
      return api.sendMessage('❌ Vui lòng nhập UID hoặc link Facebook!', threadID);
    }

    // Check if input is a Facebook link
    let uidUser: string | null = null;

    if (input.includes('.com/') || input.includes('facebook.com') || input.includes('fb.com')) {
      // It's a link, extract UID
      uidUser = await getUID(input);
      
      if (!uidUser) {
        return api.sendMessage(
          '❌ Không thể lấy UID từ link này.\n' +
          '💡 Vui lòng kiểm tra lại link hoặc sử dụng UID trực tiếp.',
          threadID
        );
      }
    } else {
      // Assume it's a UID
      if (/^\d+$/.test(input.trim())) {
        uidUser = input.trim();
      } else {
        // Try to get UID from API
        uidUser = await getUID(input);
        
        if (!uidUser) {
          return api.sendMessage(
            '❌ UID không hợp lệ!\n' +
            '💡 Vui lòng nhập UID (số) hoặc link Facebook.',
            threadID
          );
        }
      }
    }

    // Check if user is already in group
    if (participantIDs.includes(uidUser)) {
      return api.sendMessage('❎ Thành viên đã có mặt trong nhóm', threadID, messageID);
    }

    // Add user to group
    api.addUserToGroup(uidUser, threadID, (err: any) => {
      if (err) {
        return api.sendMessage(
          '❎ Không thể thêm thành viên vào nhóm\n' +
          `📝 Lỗi: ${err.message || 'Unknown error'}`,
          threadID,
          messageID
        );
      }

      // Check approval mode
      if (approvalMode && !adminIDs.some((admin: any) => {
        const adminID = typeof admin === 'string' ? admin : admin.id;
        return adminID === botID;
      })) {
        return api.sendMessage(
          '✅ Đã thêm người dùng vào danh sách phê duyệt',
          threadID,
          messageID
        );
      }

      return api.sendMessage(
        '✅ Thêm thành viên vào nhóm thành công',
        threadID,
        messageID
      );
    });

  } catch (error: any) {
    console.error('Error in add command:', error);
    await api.sendMessage(
      `❌ Đã có lỗi xảy ra: ${error.message || 'Unknown error'}`,
      event.threadID
    );
  }
}

addCommand.config = {
  name: 'add',
  description: 'Thêm người dùng vào nhóm bằng link hoặc UID',
  usage: '!add <UID/link> hoặc !add bot',
  category: 'nhóm',
  permissionLevel: 1, // Chỉ admin
  cooldown: 0
};

