import { API } from "../../../utils/fca";
import { EventData, CommandContext } from "../../../types";

export default async function uidCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { senderID, mentions, messageReply, threadID } = event;

    let targetID: string;
    let targetName: string;

    if (mentions && Object.keys(mentions).length > 0) {
      // Nếu tag người khác
      targetID = Object.keys(mentions)[0];
      targetName = Object.values(mentions)[0] as string;
    } else if (messageReply) {
      // Nếu reply tin nhắn
      targetID = messageReply.senderID;
      targetName = messageReply.senderName || "Người được reply";
    } else {
      // Nếu không tag/reply thì lấy chính người dùng
      targetID = senderID;
      targetName = "Chính bạn";
    }

    const profileLink = `https://facebook.com/${targetID}`;

    const message = `
${targetID}
`;

    await api.sendMessage(message, threadID);
    
  } catch (err) {
    console.error("❌ Lỗi uid.ts:", err);
    await api.sendMessage("⚠️ Không thể lấy UID người dùng.", event.threadID);
  }
}

uidCommand.config = {
  name: "uid",
  description: "Lấy UID của bản thân, người được tag hoặc người bị reply",
  usage: "uid [tag hoặc reply]",
  category: "info",
  permissionLevel: 3 // Tất cả mọi người
};
