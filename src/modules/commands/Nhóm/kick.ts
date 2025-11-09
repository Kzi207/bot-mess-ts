import { API } from "../../../utils/fca";
import { EventData, CommandContext } from "../../../types";
import * as fs from "fs";
import * as path from "path";

export default async function kickCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { threadID, messageID, senderID, mentions, messageReply, args } = event;

  try {
    // 🔹 Đọc config.json
    const configPath = path.join(__dirname, "../../../../config.json");
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));

    // 🔹 Lấy danh sách admin từ config.json
    const botAdmins: string[] = config.admin || [];

    // 🔹 Kiểm tra xem người gửi có nằm trong danh sách admin bot không
    if (!botAdmins.includes(senderID)) {
      return api.sendMessage("🚫 Bạn không có quyền dùng lệnh này (chỉ admin bot).", threadID, messageID);
    }

    // 🔹 Lấy thông tin nhóm
    const threadInfo = await api.getThreadInfo(threadID);

    let targetIDs: string[] = [];

    // 1️⃣ Nếu có tag
    if (mentions && Object.keys(mentions).length > 0) {
      targetIDs = Object.keys(mentions);
    }
    // 2️⃣ Nếu reply
    else if (messageReply) {
      targetIDs = [messageReply.senderID];
    }
    // 3️⃣ Nếu gõ tên gần đúng
    else if (args.length > 0) {
      const nameSearch = args.join(" ").toLowerCase();
      const member = threadInfo.userInfo.find((u: any) =>
        u.name.toLowerCase().includes(nameSearch)
      );

      if (member) targetIDs = [member.id];
      else return api.sendMessage("❌ Không tìm thấy thành viên cần kick.", threadID, messageID);
    } else {
      return api.sendMessage("❗ Cách dùng: kick @tag / reply / tên gần đúng", threadID, messageID);
    }

    const botID = api.getCurrentUserID();
    for (const id of targetIDs) {
      if (id === botID) {
        api.sendMessage("😒 Bot không thể tự kick chính mình.", threadID);
        continue;
      }

      try {
        await api.removeUserFromGroup(id, threadID);
        const user = threadInfo.userInfo.find((u: any) => u.id === id);
        api.sendMessage(`✅ Đã đá ${user?.name || "thành viên"} khỏi nhóm vì dám bố láo với admin.`, threadID);
      } catch (err) {
        api.sendMessage(`⚠️ Lỗi khi kick ID ${id}: ${err}`, threadID);
      }
    }
  } catch (err) {
    console.error(err);
    api.sendMessage("❌ Có lỗi xảy ra khi xử lý lệnh kick.", threadID, messageID);
  }
}

kickCommand.config = {
  name: 'kick',
  description: 'Kick thành viên khỏi nhóm',
  usage: '!kick @tag / reply / tên gần đúng bot',
  category: 'nhóm',
  permissionLevel: 1, // Chỉ admin
  cooldown: 0
};

