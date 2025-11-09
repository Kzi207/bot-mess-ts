import { API } from "../../../utils/fca";
import { EventData, CommandContext } from "../../../types";
import { Logger } from "../../../utils";

export default async function checklocCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { threadID, messageID, senderID, body } = event;
    const { db } = ctx;

    // Kiểm tra quyền cơ bản
    const botID = api.getCurrentUserID();
    const threadInfo = await new Promise<any>((resolve, reject) => {
      api.getThreadInfo(threadID, (err, info) => (err ? reject(err) : resolve(info)));
    });

    if (!threadInfo.adminIDs.some((a: any) => a.id === botID)) {
      await api.sendMessage("⚠️ Bot cần quyền quản trị viên để kick người!", threadID, messageID);
      return;
    }

    // Parse threshold từ lệnh
    const args = body?.trim().split(/\s+/) || [];
    args.shift(); // Bỏ "checkloc"
    
    if (args.length === 0) {
      await api.sendMessage(
        "👉 Cú pháp: !checkloc <số_tin_nhắn>\n\n" +
        "📝 Ví dụ: !checkloc 0 → Kick những người có 0 tin nhắn trong tuần\n" +
        "📝 Ví dụ: !checkloc 5 → Kick những người có dưới 5 tin nhắn trong tuần",
        threadID,
        messageID
      );
      return;
    }

    const threshold = parseInt(args[0], 10);
    if (isNaN(threshold) || threshold < 0) {
      await api.sendMessage(
        "❌ Số tin nhắn phải là số nguyên >= 0!",
        threadID,
        messageID
      );
      return;
    }

    // Lấy thông tin thread để lấy danh sách thành viên
    const participants = threadInfo.participantIDs || [];
    const userInfoMap = new Map<string, any>();
    
    // Lấy thông tin user
    for (const user of threadInfo.userInfo || []) {
      userInfoMap.set(user.id, user);
    }

    // Lấy danh sách người dùng có số tin nhắn dưới ngưỡng từ database
    const usersBelowThreshold = db.getUsersBelowThreshold(threadID, threshold);
    const usersBelowThresholdMap = new Map<string, number>();
    for (const user of usersBelowThreshold) {
      usersBelowThresholdMap.set(user.userID, user.messageCount);
    }

    // Lọc những người thực sự có trong nhóm và không phải admin/bot
    const usersToKick: Array<{ userID: string; name: string; messageCount: number }> = [];
    
    // Kiểm tra tất cả thành viên trong nhóm
    for (const participantID of participants) {
      // Không kick bot hoặc chính người gọi lệnh
      if (participantID === botID || participantID === senderID) {
        continue;
      }

      // Không kick admin của nhóm
      const isAdmin = threadInfo.adminIDs?.some((a: any) => a.id === participantID);
      if (isAdmin) {
        continue;
      }

      // Lấy số tin nhắn (nếu không có trong database thì = 0)
      const messageCount = usersBelowThresholdMap.get(participantID) ?? 0;
      
      // Chỉ kick nếu số tin nhắn < threshold
      if (messageCount < threshold) {
        const userInfo = userInfoMap.get(participantID);
        const userName = userInfo?.name || `User ${participantID}`;
        
        usersToKick.push({
          userID: participantID,
          name: userName,
          messageCount: messageCount
        });
      }
    }

    if (usersToKick.length === 0) {
      await api.sendMessage(
        `✅ Không có người nào cần kick (tất cả đều là admin hoặc không có trong nhóm).`,
        threadID,
        messageID
      );
      return;
    }

    // Gửi thông báo và kick từng người
    let successCount = 0;
    let failCount = 0;
    const failList: string[] = [];

    await api.sendMessage(
      `🔍 Đã tìm thấy ${usersToKick.length} người có số tin nhắn < ${threshold} trong tuần.\n` +
      `⏳ Đang kick...`,
      threadID,
      messageID
    );

    for (const user of usersToKick) {
      try {
        await new Promise<void>((resolve, reject) => {
          // @ts-ignore
          api.removeUserFromGroup(user.userID, threadID, (err: any) => {
            if (err) reject(err);
            else resolve();
          });
        });
        
        successCount++;
        Logger.info(`[CHECKLOC] Kicked ${user.name} (${user.userID}) - ${user.messageCount} messages`);
        
        // Delay giữa các lần kick để tránh rate limit
        await new Promise(resolve => setTimeout(resolve, 1000));
      } catch (error: any) {
        failCount++;
        failList.push(`${user.name} (${user.messageCount} tin nhắn)`);
        Logger.error(`[CHECKLOC] Failed to kick ${user.name}: ${error.message}`);
      }
    }

    // Gửi kết quả
    let resultMessage = `✅ Hoàn thành!\n\n`;
    resultMessage += `✅ Đã kick: ${successCount} người\n`;
    
    if (failCount > 0) {
      resultMessage += `❌ Không kick được: ${failCount} người\n`;
      if (failList.length > 0) {
        resultMessage += `\n📋 Danh sách lỗi:\n${failList.slice(0, 10).join('\n')}`;
        if (failList.length > 10) {
          resultMessage += `\n... và ${failList.length - 10} người khác`;
        }
      }
    }

    await api.sendMessage(resultMessage, threadID);

  } catch (err: any) {
    Logger.error(`❌ Lỗi checkloc.ts: ${err.message}`);
    await api.sendMessage("⚠️ Có lỗi xảy ra khi thực hiện lệnh checkloc.", event.threadID);
  }
}

checklocCommand.config = {
  name: 'checkloc',
  description: 'Kiểm tra và kick những người có số tin nhắn dưới ngưỡng trong tuần',
  usage: '!checkloc <số_tin_nhắn>',
  category: 'admin',
  permissionLevel: 1, // 1: chỉ admin, 2: admin + quản trị nhóm, 3: tất cả mọi người
  cooldown: 30
};

