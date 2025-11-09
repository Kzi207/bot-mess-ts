import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import { callGeminiAPI, getGeminiApiKey } from '../../../includes/gemini';
import { Logger } from '../../../utils';

/**
 * Command su - Gọi API với prompt từ người dùng
 */
export default async function suCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { threadID } = event;
  const { args } = ctx;

  // Lấy prompt từ args (bỏ "su" ở đầu)
  const prompt = args.slice(1).join(' ').trim();

  try {
    const apiKey = getGeminiApiKey();
    
    if (!apiKey || apiKey.trim() === '') {
      await api.sendMessage(
        '❌ Gemini API key chưa được cấu hình!\n' +
          '📝 Vui lòng thêm "geminiApiKey" vào file config.json',
        threadID
      );
      return;
    }

    // Nếu không có prompt, tự giới thiệu bản thân hoặc hỏi người dùng cần gì
    if (!prompt) {
      const introPrompt = 'Hãy tự giới thiệu bản thân như một trợ lý AI thân thiện và hỏi người dùng: "Bạn cần mình giúp gì không?" Một cách ngắn gọn, thân thiện bằng tiếng Việt.';
      const result = await callGeminiAPI(introPrompt, apiKey);
      await api.sendMessage(result, threadID);
      return;
    }

    // Gọi Gemini API với prompt
    const result = await callGeminiAPI(prompt, apiKey);

    await api.sendMessage(result, threadID);
  } catch (error: any) {
    Logger.error(`Su command error: ${error.message}`);
    await api.sendMessage(
      `❌ Lỗi khi xử lý prompt: ${error.message || 'Unknown error'}\n\n💡 Đảm bảo Gemini API key đã được cấu hình đúng trong config.json`,
      threadID
    );
  }
}

suCommand.config = {
  name: 'su',
  description: 'Gọi API với prompt',
  usage: '!su <prompt>',
  category: 'utility',
};

