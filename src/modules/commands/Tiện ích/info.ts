import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';
import { findUserByName } from '../../../includes/handle/handlesu';

interface FacebookUserInfo {
  id: string;
  is_verified?: boolean;
  updated_time?: string;
  education?: Array<{
    concentration?: Array<{
      id: string;
      name: string;
    }>;
    school?: {
      id: string;
      name: string;
    };
    type?: string;
    id?: string;
  }>;
  created_time?: string;
  posts?: {
    data?: Array<any>;
    paging?: any;
  };
  username?: string;
  link?: string;
  name?: string;
  locale?: string;
  location?: {
    id: string;
    name: string;
  };
  website?: string;
  relationship_status?: string;
  first_name?: string;
  subscribers?: {
    data?: any[];
    summary?: {
      total_count?: number;
    };
  };
}

export default async function infoCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { args } = ctx;
    
    // Get UID from mentions, args, or default to sender
    let targetUID = event.senderID;
    let isSearchByName = false;
    let searchName = '';
    let loadingMsg: any;
    
    // Check if there are mentions
    const mentionedUsers = Object.keys(event.mentions || {});
    if (mentionedUsers.length > 0) {
      targetUID = mentionedUsers[0]; // Use first mentioned user
    } else if (args[1]) {
      // Check if args[1] is a UID (numeric string)
      if (/^\d+$/.test(args[1])) {
        targetUID = args[1];
      } else {
        // Try to extract UID from Facebook profile link
        const uidMatch = args[1].match(/(?:facebook\.com\/|m\.facebook\.com\/)(?:profile\.php\?id=)?([\w.]+)/);
        if (uidMatch && /^\d+$/.test(uidMatch[1])) {
          // If it's a profile link with numeric ID
          targetUID = uidMatch[1];
        } else {
          // It's a name, search for user in thread
          isSearchByName = true;
          searchName = args.slice(1).join(' '); // Join all args in case name has spaces
        }
      }
    }
    
    // If searching by name, find user first
    if (isSearchByName && searchName) {
      const loadingSearchMsg = await api.sendMessage(`🔍 Đang tìm kiếm "${searchName}" trong nhóm...`, event.threadID);
      
      try {
        const foundUser = await findUserByName(api, event.threadID, searchName, 0.3);
        
        // Try to unsend loading message
        try {
          await api.unsendMessage(loadingSearchMsg);
        } catch (e) {
          // Ignore error
        }
        
        if (!foundUser) {
          await api.sendMessage(
            `❌ Không tìm thấy người dùng có tên "${searchName}" trong nhóm này.\n💡 Gợi ý: Thử tag trực tiếp hoặc nhập UID.`,
            event.threadID
          );
          return;
        }
        
        // Confirm found user and update loading message
        try {
          await api.unsendMessage(loadingSearchMsg);
        } catch (e) {
          // Ignore error
        }
        
        const confirmMsg = await api.sendMessage(
          `✅ Tìm thấy: ${foundUser.name}\n📊 Độ tương đồng: ${(foundUser.similarity * 100).toFixed(0)}%\n🔍 Đang lấy thông tin chi tiết...`,
          event.threadID
        );
        
        targetUID = foundUser.userID;
        
        // Use confirm message as loading message
        loadingMsg = confirmMsg;
        
        // Wait a bit before continuing
        await new Promise(resolve => setTimeout(resolve, 500));
      } catch (error: any) {
        // Try to unsend loading message
        try {
          await api.unsendMessage(loadingSearchMsg);
        } catch (e) {
          // Ignore error
        }
        
        await api.sendMessage(
          `❌ Lỗi khi tìm kiếm: ${error?.message || 'Unknown error'}`,
          event.threadID
        );
        return;
      }
    } else {
      // Send loading message only if not searching by name
      loadingMsg = await api.sendMessage('🔍 Đang tìm kiếm thông tin...', event.threadID);
    }
    
    try {
      // Call API
      const apiUrl = `https://adidaphat.site/facebook/getinfov2?uid=${targetUID}&apikey=apikeysumi`;
      const response = await axios.get(apiUrl, {
        timeout: 30000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });
      
      const data: FacebookUserInfo = response.data;
      
      if (!data || !data.id) {
        await api.sendMessage('❌ Không tìm thấy thông tin người dùng này.', event.threadID);
        return;
      }
      
      // Format and build info message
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
        infoMessage += `📍 Địa điểm: ${data.location.name}\n`;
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
        data.education.forEach((edu, index) => {
          if (edu.school) {
            infoMessage += `   ${index + 1}. ${edu.school.name}\n`;
            if (edu.concentration && edu.concentration.length > 0) {
              infoMessage += `      Ngành: ${edu.concentration.map(c => c.name).join(', ')}\n`;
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
      
      // Try to unsend loading message, if fails continue
      try {
        await api.unsendMessage(loadingMsg);
      } catch (e) {
        // Ignore error
      }
      
      await api.sendMessage(infoMessage, event.threadID);
      
    } catch (error: any) {
      // Try to unsend loading message
      try {
        await api.unsendMessage(loadingMsg);
      } catch (e) {
        // Ignore error
      }
      
      if (axios.isAxiosError(error)) {
        if (error.response) {
          await api.sendMessage(
            `❌ Lỗi API: ${error.response.status} - ${error.response.statusText}\nVui lòng thử lại sau.`,
            event.threadID
          );
        } else if (error.request) {
          await api.sendMessage(
            '❌ Không thể kết nối đến API.\nVui lòng thử lại sau.',
            event.threadID
          );
        } else {
          await api.sendMessage(
            `❌ Lỗi: ${error.message}`,
            event.threadID
          );
        }
      } else {
        await api.sendMessage(
          `❌ Đã xảy ra lỗi: ${error?.message || 'Unknown error'}`,
          event.threadID
        );
      }
    }
    
  } catch (error: any) {
    console.error('Error in info command:', error);
    await api.sendMessage(
      '⚠️ Đã xảy ra lỗi khi xử lý lệnh.',
      event.threadID
    );
  }
}

infoCommand.config = {
  name: 'info',
  description: 'Lấy thông tin Facebook của người dùng',
  usage: '!info [uid/@tag/tên]',
  category: 'utility',
  permissionLevel: 3, // Tất cả mọi người
  cooldown: 10
};

