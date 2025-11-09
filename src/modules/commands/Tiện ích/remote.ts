import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';
import FormData from 'form-data';
import fs from 'fs';
import path from 'path';
import { createReadStream, unlinkSync } from 'fs';
import { Logger } from '../../../utils';

const REMOVEBG_API_KEYS = [
  't4Jf1ju4zEpiWbKWXxoSANn4','CTWSe4CZ5AjNQgR8nvXKMZBd','PtwV35qUq557yQ7ZNX1vUXED','wGXThT64dV6qz3C6AhHuKAHV','82odzR95h1nRp97Qy7bSRV5M','4F1jQ7ZkPbkQ6wEQryokqTmo','4F1jQ7ZkPbkQ6wEQryokqTmo','sBssYDZ8qZZ4NraJhq7ySySR','NuZtiQ53S2F5CnaiYy4faMek','f8fujcR1G43C1RmaT4ZSXpwW'
];

export default async function remoteCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { threadID, senderID, messageID } = event;
  
  try {
    // Accept either a replied image or a direct URL passed as args
    let imageUrl: string | null = null;
    if (event.messageReply && event.messageReply.attachments && event.messageReply.attachments.length > 0 && event.messageReply.attachments[0].type === 'photo') {
      imageUrl = event.messageReply.attachments[0].url;
    } else if (ctx.args && ctx.args.length > 0) {
      imageUrl = ctx.args.join(' ');
    }

    if (!imageUrl) {
      await api.sendMessage('❌ Bạn phải reply một ảnh hoặc cung cấp URL ảnh!', threadID, messageID);
      return;
    }

    // Ensure temp directory exists
    const tempDir = path.join(process.cwd(), 'temp');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }

    const inputPath = path.join(tempDir, `remote_${threadID}_${senderID}_${Date.now()}.png`);
    const outputPath = path.join(tempDir, `remote_output_${threadID}_${senderID}_${Date.now()}.png`);

    Logger.info(`Downloading image for background removal: ${imageUrl}`);

    // Download the image
    const response = await axios({
      method: 'GET',
      url: imageUrl,
      responseType: 'stream',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });

    const writer = fs.createWriteStream(inputPath);
    response.data.pipe(writer);

    await new Promise<void>((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
    });

    Logger.info(`Image downloaded. Processing with remove.bg...`);

    const formData = new FormData();
    formData.append('size', 'auto');
    formData.append('image_file', createReadStream(inputPath), {
      filename: path.basename(inputPath),
      contentType: 'image/png',
    });

    // Random API key selection
    const apiKey = REMOVEBG_API_KEYS[Math.floor(Math.random() * REMOVEBG_API_KEYS.length)];

    Logger.info(`Using API key: ${apiKey.substring(0, 8)}...`);

    // Call remove.bg API
    const removeBgResponse = await axios({
      method: 'POST',
      url: 'https://api.remove.bg/v1.0/removebg',
      data: formData,
      responseType: 'arraybuffer',
      headers: {
        ...formData.getHeaders(),
        'X-Api-Key': apiKey,
      },
    });

    if (removeBgResponse.status !== 200) {
      throw new Error(`API returned status ${removeBgResponse.status}`);
    }

    // Save the processed image
    fs.writeFileSync(outputPath, removeBgResponse.data);

    Logger.info(`Background removed successfully`);

    // Send the processed image
    await api.sendMessage(
      {
        attachment: createReadStream(outputPath),
        body: '✅ Đã tách nền thành công!',
      },
      threadID,
      messageID
    );

    // Clean up temporary files
    setTimeout(() => {
      if (fs.existsSync(inputPath)) {
        unlinkSync(inputPath);
        Logger.debug(`Deleted input: ${inputPath}`);
      }
      if (fs.existsSync(outputPath)) {
        unlinkSync(outputPath);
        Logger.debug(`Deleted output: ${outputPath}`);
      }
    }, 5000);

  } catch (error: any) {
    Logger.error(`Background removal error: ${error.message}`);
    
    let errorMessage = '❌ Có lỗi xảy ra khi xử lý ảnh!';
    
    if (error.message.includes('API')) {
      errorMessage += '\n⚠️ API key có thể đã hết hạn hoặc không hợp lệ.';
    } else if (error.response?.status === 402) {
      errorMessage = '❌ API key đã hết quota!';
    } else if (error.message.includes('timeout')) {
      errorMessage += '\n⏱️ Quá thời gian chờ. Vui lòng thử lại.';
    }
    
    await api.sendMessage(errorMessage, threadID, messageID);
  }
}

remoteCommand.config = {
  name: 'remote',
  description: 'Tách nền ảnh tự động bằng AI',
  usage: '!remote (reply vào ảnh cần tách nền)',
  category: 'utility',
  permissionLevel: 3, // Tất cả mọi người
  cooldown: 2,
};

