import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { createReadStream, unlinkSync } from 'fs';
import { Logger } from '../../../utils';

const SUPPORTED_LANGUAGES = ['ru', 'en', 'ko', 'ja'];

export default async function sayCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { threadID, senderID } = event;
  const { args } = ctx;

  try {
    // Get content from reply or args (skip first arg which is command name)
    const content = event.messageReply?.body || args.slice(1).join(' ');

    if (!content) {
      await api.sendMessage(
        '❌ Vui lòng nhập nội dung cần chuyển đổi!\n' +
        '📝 Cách dùng: !say [ru/en/ko/ja] <tin nhắn>\n' +
        '📝 Ví dụ: !say Hello world hoặc !say en Hello world',
        threadID
      );
      return;
    }

    // Check if language is specified at the start
    const firstWord = content.split(' ')[0];
    const isLanguageSpecified = SUPPORTED_LANGUAGES.includes(firstWord);
    const languageToSay = isLanguageSpecified ? firstWord : 'vi';
    
    // Get the actual message (remove language prefix if exists)
    const msg = isLanguageSpecified 
      ? content.split(' ').slice(1).join(' ') || content 
      : content;

    if (!msg.trim()) {
      await api.sendMessage('❌ Không có nội dung để chuyển đổi!', threadID);
      return;
    }

    // Ensure cache directory exists
    const cacheDir = path.join(process.cwd(), 'temp');
    if (!fs.existsSync(cacheDir)) {
      fs.mkdirSync(cacheDir, { recursive: true });
    }

    const filePath = path.join(cacheDir, `say_${threadID}_${senderID}_${Date.now()}.mp3`);

    // Download TTS audio from Google Translate
    const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(msg)}&tl=${languageToSay}&client=tw-ob`;

    Logger.info(`Downloading TTS for: ${msg} (lang: ${languageToSay})`);

    const response = await axios({
      method: 'GET',
      url: ttsUrl,
      responseType: 'stream',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
      },
    });

    const writer = fs.createWriteStream(filePath);
    response.data.pipe(writer);

    await new Promise<void>((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
    });

    // Send audio file
    await api.sendMessage(
      {
        attachment: createReadStream(filePath),
        body: `🔊 Audio: ${msg}`,
      },
      threadID
    );

    // Clean up temporary file
    setTimeout(() => {
      if (fs.existsSync(filePath)) {
        unlinkSync(filePath);
        Logger.info(`Cleaned up: ${filePath}`);
      }
    }, 5000);

  } catch (error: any) {
    Logger.error(`Say command error: ${error.message}`);
    await api.sendMessage(
      `❌ Lỗi khi tạo audio: ${error.message || 'Unknown error'}`,
      threadID
    );
  }
}

sayCommand.config = {
  name: 'say',
  description: 'Chuyển văn bản thành giọng nói qua Google Translate TTS',
  usage: '!say [ru/en/ko/ja] <tin nhắn>',
  category: 'utility',
  permissionLevel: 3, // Tất cả mọi người
  cooldown: 5,
};

