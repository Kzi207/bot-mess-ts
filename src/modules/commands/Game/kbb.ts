import { API } from "../../../utils/fca";
import { EventData, CommandContext } from "../../../types";
import { Logger } from "../../../utils";

// Trạng thái game: threadID -> game info
export const kbbGames = new Map<string, {
  botMessageID: string;
  isPlaying: boolean;
}>();

// Các lựa chọn hợp lệ
const choices = ["kéo", "búa", "bao"];

// Xử lý reply người chơi
export async function handleKBBReply(api: API, event: EventData): Promise<boolean> {
  const { body, threadID, messageReply } = event;
  const game = kbbGames.get(threadID);
  if (!game || messageReply?.messageID !== game.botMessageID) return false;

  const playerChoice = (body || '').trim().toLowerCase();
  if (!choices.includes(playerChoice)) {
    await api.sendMessage(`❌ Chỉ được chọn: ${choices.join(", ")}`, threadID);
    return true;
  }

  // Bot chọn ngẫu nhiên
  const botChoice = choices[Math.floor(Math.random() * choices.length)];
  let result: string;

  if (playerChoice === botChoice) result = "🤝 Hòa nhau!";
  else if (
    (playerChoice === "kéo" && botChoice === "bao") ||
    (playerChoice === "búa" && botChoice === "kéo") ||
    (playerChoice === "bao" && botChoice === "búa")
  ) result = "🎉 Bạn thắng rồi!";
  else result = "😈 Tôi thắng nhé!";

  await api.sendMessage(
    `🪨✂️📄 Kết quả:\n` +
    `• Bạn chọn: ${playerChoice}\n` +
    `• Tôi chọn: ${botChoice}\n\n` +
    `${result}\n\n👉 Gõ "kéo", "búa" hoặc "bao" để chơi lại.`,
    threadID
  );

  // Cho phép người chơi tiếp tục bằng cách reply tin nhắn kết quả
  const newMsg = await api.sendMessage("Tiếp tục chơi nào! ✊✋✌️", threadID);
  if (newMsg) {
    game.botMessageID = newMsg.messageID || newMsg.id || game.botMessageID;
  }

  return true;
}

// Lệnh chính
export default async function kbbCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { threadID, body } = event;
  
  // Lấy lựa chọn từ argument (kéo/búa/bao)
  const args = (body || '').trim().split(/\s+/);
  let playerChoice: string | null = null;
  
  if (args.length > 1) {
    playerChoice = args[1].toLowerCase();
    if (!choices.includes(playerChoice)) {
      playerChoice = null; // Invalid choice, treat as no argument
    }
  }

  // Nếu có lựa chọn hợp lệ, chơi ngay
  if (playerChoice) {
    const botChoice = choices[Math.floor(Math.random() * choices.length)];
    let result: string;

    if (playerChoice === botChoice) result = "🤝 Hòa nhau!";
    else if (
      (playerChoice === "kéo" && botChoice === "bao") ||
      (playerChoice === "búa" && botChoice === "kéo") ||
      (playerChoice === "bao" && botChoice === "búa")
    ) result = "🎉 Bạn thắng rồi!";
    else result = "😈 Tôi thắng nhé!";

    await api.sendMessage(
      `🪨✂️📄 Kết quả:\n` +
      `• Bạn chọn: ${playerChoice}\n` +
      `• Tôi chọn: ${botChoice}\n\n` +
      `${result}`,
      threadID
    );
    return;
  }

  // Nếu không có lựa chọn, khởi động chế độ reply (code cũ)
  const game = kbbGames.get(threadID);
  if (game && game.isPlaying) {
    await api.sendMessage(
      `⚠️ Trò chơi đang diễn ra!\n👉 Reply tin nhắn của bot và gõ "kéo", "búa" hoặc "bao".`,
      threadID
    );
    return;
  }

  // Gửi hướng dẫn
  const botMsg = await api.sendMessage(
    `🎮 Trò chơi "Kéo - Búa - Bao" bắt đầu!\n\n` +
    `📌 Cách chơi:\n` +
    `• Gõ "kéo", "búa" hoặc "bao" để chọn.\n` +
    `• Tôi sẽ chọn ngẫu nhiên, ai thắng theo luật thì thắng 😎\n\n` +
    `👉 Reply tin nhắn này để bắt đầu.`,
    threadID
  );

  const botMessageID = botMsg?.messageID || botMsg?.id || "";
  kbbGames.set(threadID, {
    botMessageID,
    isPlaying: true
  });

  Logger.info(`New KBB game started in thread ${threadID}`);
}

// Cấu hình lệnh
kbbCommand.config = {
  name: "kbb",
  description: "Chơi kéo búa bao với bot",
  usage: "!kbb [kéo/búa/bao]",
  category: "game",
  permissionLevel: 3 // Tất cả mọi người
};
