import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';
import { Logger } from '../../../utils';

interface LyricsResponse {
  status: boolean;
  data: {
    title: string;
    artist: string;
    lyrics: string;
  };
}

export default async function lyricCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { threadID } = event;
  const { args } = ctx;

  if (args.length < 2) {
    await api.sendMessage(
      '❌ Thiếu từ khóa!\n' +
      '📝 Cách dùng: !lyric <tên bài hát>\n' +
      '📝 Ví dụ: !lyric ghé qua',
      threadID
    );
    return;
  }

  const query = args.slice(1).join(' ');

  try {
    // 🔎 Tìm lời bài hát
    const apiUrl = `https://api-library-kohi.onrender.com/api/lyrics?query=${encodeURIComponent(query)}`;
    
    const response = await axios.get<LyricsResponse>(apiUrl);

    if (!response.data.status) {
      await api.sendMessage(`❌ Không tìm thấy lời bài hát cho "${query}"`, threadID);
      return;
    }

    const { title, artist, lyrics } = response.data.data;

    // Format lyrics để tránh tin nhắn quá dài
    const formattedLyrics = lyrics.replace(/\\n/g, '\n');

    // Facebook Messenger có giới hạn tin nhắn khoảng 2000 ký tự
    // Nếu quá dài, chia thành nhiều phần
    if (formattedLyrics.length <= 1800) {
      await api.sendMessage(
        `🎵 **${title}**\n👤 ${artist}\n\n${formattedLyrics}`,
        threadID
      );
    } else {
      // Chia lời bài hát thành các phần
      const lines = formattedLyrics.split('\n');
      let currentMessage = `🎵 **${title}**\n👤 ${artist}\n\n`;
      
      for (const line of lines) {
        if ((currentMessage + line + '\n').length > 1800) {
          await api.sendMessage(currentMessage, threadID);
          currentMessage = line + '\n';
        } else {
          currentMessage += line + '\n';
        }
      }
      
      // Gửi phần cuối cùng
      if (currentMessage.length > 0) {
        await api.sendMessage(currentMessage, threadID);
      }
    }

    Logger.info(`Lyrics fetched for: ${title} by ${artist}`);
  } catch (error: any) {
    Logger.error(`Lyrics error: ${error.message}`);
    await api.sendMessage(
      `❌ Lỗi khi tìm lời bài hát: ${error.message || 'Unknown error'}\n` +
      `💡 Thử tìm với từ khóa khác hoặc kiểm tra lại tên bài hát.`,
      threadID
    );
  }
}

lyricCommand.config = {
  name: 'lyric',
  description: 'Tìm lời bài hát',
  usage: '!lyric <tên bài hát>',
  category: 'utility',
};

