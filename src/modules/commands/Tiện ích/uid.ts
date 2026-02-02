import { API } from "../../../utils/fca";
import { EventData, CommandContext } from "../../../types";

export default async function uidCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { senderID, mentions, messageReply, threadID } = event;
    const { args } = ctx;

    let targetID: string;
    let targetName: string;
    let method: string = '';

    if (mentions && Object.keys(mentions).length > 0) {
      // Nếu tag người khác (tag thật từ Messenger)
      targetID = Object.keys(mentions)[0];
      targetName = Object.values(mentions)[0] as string;
      method = 'tag';
    } else if (messageReply) {
      // Nếu reply tin nhắn
      targetID = messageReply.senderID;
      targetName = messageReply.senderName || "Người được reply";
      method = 'reply';
    } else if (args.length > 1 && /^\d+$/.test(args[1])) {
      // Nếu nhập UID trực tiếp
      targetID = args[1];
      method = 'input';

      // Lấy tên từ API
      try {
        const userInfo = await api.getUserInfo(targetID);
        targetName = (userInfo as any)[targetID]?.name || targetID;
      } catch (e) {
        targetName = targetID;
      }
    } else {
      // Nếu không tag/reply/nhập UID thì lấy chính người dùng
      targetID = senderID;

      // Lấy tên người dùng
      try {
        const userInfo = await api.getUserInfo(senderID);
        targetName = (userInfo as any)[senderID]?.name || "Bạn";
      } catch (e) {
        targetName = "Bạn";
      }
      method = 'self';
    }

    const profileLink = `https://facebook.com/${targetID}`;

    const message = `┌─────────────────────────┐
│   👤 THÔNG TIN USER     │
├─────────────────────────┤
│ 📝 Tên: ${targetName}
│ 🆔 UID: ${targetID}
│ 🔗 Link: ${profileLink}
└─────────────────────────┘`;

    await api.sendMessage(message, threadID);

  } catch (err) {
    console.error("❌ Lỗi uid.ts:", err);
    await api.sendMessage("⚠️ Không thể lấy UID người dùng.", event.threadID);
  }
}

uidCommand.config = {
  name: "uid",
  aliases: ["id", "userid"],
  description: "Lấy UID của bản thân, người được tag, reply hoặc nhập UID",
  usage: "uid [@user/reply/UID]",
  category: "tiện ích",
  permissionLevel: 0
};

