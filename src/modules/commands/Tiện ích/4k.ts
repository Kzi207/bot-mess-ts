import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';
import FormData from 'form-data';
import fs from 'fs';
import path from 'path';
import { createReadStream, unlinkSync } from 'fs';
import { Logger } from '../../../utils';

/**
 * Upscale image using imggen.ai API
 */
async function lamNetAnh(fileStream: any): Promise<Buffer> {
  try {
    // Upload image
    const form = new FormData();
    form.append('image', '{}');
    form.append('image', fileStream, {
      filename: 'image.jpg',
      contentType: 'image/jpeg',
    });

    const postUploadResponse = await axios.post('https://api.imggen.ai/guest-upload', form, {
      headers: {
        ...form.getHeaders(),
        'Accept': '*/*',
        'Accept-Encoding': 'gzip, deflate, br',
        'Accept-Language': 'vi-VN,vi;q=0.9,fr-FR;q=0.8,fr;q=0.7,en-US;q=0.6,en;q=0.5',
        'Origin': 'https://imggen.ai',
        'Referer': 'https://imggen.ai/',
        'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
      },
    });

    let uploadedImageData = postUploadResponse.data.image;
    uploadedImageData.url = `https://api.imggen.ai${uploadedImageData.url}`;

    // Upscale image
    const postUpscaleResponse = await axios.post(
      'https://api.imggen.ai/guest-upscale-image',
      { image: uploadedImageData },
      {
        headers: {
          'Accept': 'application/json, text/plain, */*',
          'Content-Type': 'application/json',
          'Origin': 'https://imggen.ai',
          'Referer': 'https://imggen.ai/',
          'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
        },
      }
    );

    if (postUpscaleResponse.data.message !== 'Image upscaled successfully') {
      throw new Error('Upscale không thành công');
    }

    const upscaledImageUrl = `https://api.imggen.ai${postUpscaleResponse.data.upscaled_image}`;

    // Download upscaled image
    const { data: imgBuffer } = await axios.get(upscaledImageUrl, { responseType: 'arraybuffer' });
    return Buffer.from(imgBuffer);
  } catch (error: any) {
    Logger.error(`Error upscaling image: ${error.message}`);
    throw new Error('Không thể làm nét ảnh. Vui lòng thử lại sau.');
  }
}

export default async function upscaleCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { threadID, senderID, messageID } = event;

  try {
    // Find image attachment
    let imgFile: any = null;

    if (event.messageReply?.attachments) {
      imgFile = event.messageReply.attachments.find((attachment: any) => attachment.type === 'photo');
    } else if (event.attachments) {
      imgFile = event.attachments.find((attachment: any) => attachment.type === 'photo');
    }

    if (!imgFile) {
      await api.sendMessage(
        '❌ Bạn phải reply hoặc gửi ảnh kèm theo tin nhắn để làm nét!',
        threadID,
        messageID
      );
      return;
    }

    // Send processing message
    await api.sendMessage('⏳ Đang làm nét ảnh...', threadID);

    // Download the image
    const imageResponse = await axios.get(imgFile.url, { responseType: 'stream' });
    const imageStream = imageResponse.data;

    // Upscale the image
    const upscaledBuffer = await lamNetAnh(imageStream);

    // Save the upscaled image
    const tempDir = path.join(process.cwd(), 'temp');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }

    const outputPath = path.join(tempDir, `4k_${threadID}_${senderID}_${Date.now()}.png`);
    fs.writeFileSync(outputPath, upscaledBuffer);

    Logger.info(`Image upscaled successfully`);

    // Send the upscaled image
    await api.sendMessage(
      {
        body: '✅ Thành công!\n🖼️ Đây là ảnh đã được làm nét!',
        attachment: createReadStream(outputPath),
      },
      threadID,
      messageID
    );

    // Clean up temporary file
    setTimeout(() => {
      if (fs.existsSync(outputPath)) {
        unlinkSync(outputPath);
        Logger.debug(`Deleted temp file: ${outputPath}`);
      }
    }, 5000);
  } catch (error: any) {
    Logger.error(`Upscale command error: ${error.message}`);
    await api.sendMessage(
      `❌ Lỗi khi làm nét ảnh: ${error.message || 'Unknown error'}`,
      threadID,
      messageID
    );
  }
}

upscaleCommand.config = {
  name: '4k',
  description: 'Làm nét ảnh bằng AI',
  usage: '!4k (reply hoặc gửi ảnh kèm theo)',
  category: 'utility',
  cooldown: 5,
};

