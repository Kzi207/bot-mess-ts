import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';

export default async function pingCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const botID = api.getCurrentUserID();
    const threadInfo = await api.getThreadInfo(event.threadID);
    
    // Lọc ra các thành viên (loại bỏ bot và người gửi)
    const listUserID = threadInfo.participantIDs.filter(
      (ID: string) => ID !== botID && ID !== event.senderID
    );

    if (!listUserID || listUserID.length === 0) {
      return api.sendMessage("❌ Không tìm thấy thành viên nào trong nhóm.", event.threadID);
    }

    // Nội dung tin nhắn (mặc định hoặc do người dùng nhập)
    let body = ctx.args.length > 0 
      ? ctx.args.join(" ") 
      : "Bạn đã bị quản trị viên xoá khỏi nhóm.";
    
    const mentions: any[] = [];
    let index = 0;

    // Tạo tag ẩn cho từng thành viên bằng ký tự vô hình
    for (const idUser of listUserID) {
      // Thêm ký tự vô hình vào đầu body
      body = "‎" + body;
      mentions.push({ 
        id: idUser, 
        tag: "‎", 
        fromIndex: index - 1 
      });
      index -= 1;
    }

    return api.sendMessage(
      { 
        body, 
        mentions 
      }, 
      event.threadID, 
      event.messageID
    );
  } catch (err) {
    console.error("Lỗi ping:", err);
    api.sendMessage("⚠️ Có lỗi xảy ra khi tag mọi người.", event.threadID);
  }
}

pingCommand.config = {
  name: 'ping',
  description: 'Tag ẩn toàn bộ thành viên',
  usage: '!ping [Text]',
  category: 'utility',
  permissionLevel: 3, // Tất cả mọi người
  cooldown: 20
};
