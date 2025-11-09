import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import { UserController } from '../../../includes/controllers';
import { Utils, Logger } from '../../../utils';

export default async function tuongtacCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { db, args } = ctx;
    const userController = new UserController(db);
    const { threadID } = event;
    
    // Kiểm tra nếu là lệnh "all"
    if (args[1]?.toLowerCase() === 'all') {
      const page = args[2] ? parseInt(args[2]) : 1;
      await showAllMembersStats(api, event, userController, threadID, page, db);
      return;
    }
    
    // Lấy userID từ mentions hoặc args hoặc mặc định là người gửi
    let userID: string = event.senderID;
    let userName: string = '';
    
    // Kiểm tra mentions trước (nếu có tag người dùng)
    if (event.mentions && Object.keys(event.mentions).length > 0) {
      userID = Object.keys(event.mentions)[0];
    } else if (args[1]) {
      // Nếu không có mention, lấy từ args
      userID = args[1];
    }
    
    // Lấy thông tin tương tác từ database
    const interaction = db.getUserInteraction(userID, threadID);
    
    // Lấy tên người dùng từ API
    try {
      const userInfo = await api.getUserInfo(userID);
      userName = (userInfo as any)[userID]?.name || userID;
    } catch (e) {
      userName = userID;
    }
    
    // Lấy thông tin thread
    let threadName = '';
    try {
      const threadInfo = await api.getThreadInfo(threadID);
      threadName = (threadInfo as any).name || threadID;
    } catch (e) {
      threadName = threadID;
    }
    
    // Xây dựng message theo format yêu cầu
    let message = '━━━━━━━━━━━━━━━━━━━━━━━━\n';
    message += '📊 THỐNG KÊ TƯƠNG TÁC\n';
    message += '━━━━━━━━━━━━━━━━━━━━━━━━\n\n';
    message += `🆔 UID: ${userID}\n`;
    message += `📦 UID Box: ${threadID}\n`;
    message += `👤 Tên: ${userName}\n`;
    message += `🔢 Số lần: ${Utils.formatNumber(interaction.messageCount)}\n`;
    message += `🎖️ Level: ${interaction.level}\n`;
    message += '\n━━━━━━━━━━━━━━━━━━━━━━━━';
    
    await api.sendMessage(message, threadID);
    
  } catch (error: any) {
    console.error('Error in tuongtac command:', error);
    await api.sendMessage(
      `❌ Đã xảy ra lỗi khi kiểm tra tương tác: ${error?.message || 'Unknown error'}`,
      event.threadID
    );
  }
}

/**
 * Show stats for all members in thread
 */
async function showAllMembersStats(
  api: API,
  event: EventData,
  userController: UserController,
  threadID: string,
  page: number = 1,
  db: any
): Promise<void> {
  try {
    
    // Lấy tất cả interactions từ database
    const allInteractions = db.getAllUserInteractions(threadID);
    
    if (allInteractions.length === 0) {
      await api.sendMessage('❌ Chưa có dữ liệu tương tác trong nhóm này.', threadID);
      return;
    }
    
    // Lấy thông tin user từ API
    const userIDs = allInteractions.map(i => i.userID);
    const userInfoMap = await api.getUserInfo(userIDs);
    
    // Thu thập thống kê
    const stats: Array<{
      userID: string;
      name: string;
      messageCount: number;
      level: number;
    }> = [];
    
    for (const interaction of allInteractions) {
      try {
        const userName = (userInfoMap as any)[interaction.userID]?.name || interaction.userID;
        stats.push({
          userID: interaction.userID,
          name: userName,
          messageCount: interaction.messageCount,
          level: interaction.level
        });
      } catch (error) {
        // Bỏ qua nếu không lấy được thông tin
      }
    }
    
    // Sắp xếp theo số tin nhắn giảm dần
    stats.sort((a, b) => b.messageCount - a.messageCount);
    
    // Chia thành các trang (20 người/trang)
    const itemsPerPage = 20;
    const totalPages = Math.ceil(stats.length / itemsPerPage);
    
    // Kiểm tra số trang hợp lệ
    if (page < 1 || page > totalPages) {
      await api.sendMessage(
        `❌ Số trang không hợp lệ!\n📄 Trang hợp lệ: 1 - ${totalPages}`,
        threadID
      );
      return;
    }
    
    // Hiển thị trang được yêu cầu
    await sendStatsPage(api, threadID, stats, page, totalPages, itemsPerPage);
    
  } catch (error: any) {
    Logger.error(`Error showing all members stats: ${error.message}`);
    await api.sendMessage(
      `❌ Lỗi khi lấy thống kê: ${error.message || 'Unknown error'}`,
      threadID
    );
  }
}

/**
 * Send a page of stats
 */
async function sendStatsPage(
  api: API,
  threadID: string,
  stats: Array<{
    userID: string;
    name: string;
    messageCount: number;
    level: number;
  }>,
  page: number,
  totalPages: number,
  itemsPerPage: number
): Promise<void> {
  const startIndex = (page - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const pageStats = stats.slice(startIndex, endIndex);
  
  let message = `📊 THỐNG KÊ TƯƠNG TÁC TẤT CẢ THÀNH VIÊN\n`;
  message += `━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
  message += `📄 Trang ${page}/${totalPages}\n`;
  message += `👥 Tổng số: ${stats.length} thành viên\n\n`;
  
  pageStats.forEach((stat, index) => {
    const rank = startIndex + index + 1;
    const rankEmoji = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : '🔹';
    
    message += `${rankEmoji} #${rank}. ${stat.name}\n`;
    message += `   🆔 UID: ${stat.userID}\n`;
    message += `   🔢 Số lần: ${Utils.formatNumber(stat.messageCount)}\n`;
    message += `   🎖️ Level: ${stat.level}\n\n`;
  });
  
  if (totalPages > 1) {
    message += `━━━━━━━━━━━━━━━━━━━━━━━━\n`;
    message += `💡 Sử dụng !tuongtac all <số_trang> để xem trang khác\n`;
    message += `📝 Ví dụ: !tuongtac all 2`;
  }
  
  message += `\n━━━━━━━━━━━━━━━━━━━━━━━━`;
  
  await api.sendMessage(message, threadID);
}

tuongtacCommand.config = {
  name: 'tuongtac',
  description: 'Kiểm tra thống kê tương tác của người dùng',
  usage: '!tuongtac [@tag/userID/all] hoặc !tuongtac all [số_trang]',
  category: 'utility',
  cooldown: 5
};

