import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { createReadStream } from 'fs';
import { Logger } from '../../../utils';

const SOUNDCLOUD_CLIENT_ID = 'xwYTVSni6n4FghaI0c4uJ8T9c4pyJ3rh';

interface SoundCloudTrack {
  id: number;
  title: string;
  permalink_url: string;
  duration: number;
  artwork_url?: string;
  user: { username: string };
  media?: {
    transcodings: Array<{
      url: string;
      format: { mime_type: string; protocol: string };
    }>;
  };
}

// Store search results: threadID -> { tracks, botMessageID }
export const sclSearches = new Map<string, {
  tracks: SoundCloudTrack[];
  botMessageID: string;
}>();

// Helper function to download and send track
async function downloadAndSendTrack(
  api: API,
  track: SoundCloudTrack,
  threadID: string
): Promise<void> {
  try {
    // 🎧 Lấy URL stream thực tế
    const transcoding = track.media?.transcodings?.find(
      (t) => t.format?.mime_type === 'audio/mpeg' && t.format?.protocol === 'progressive'
    );

    if (!transcoding) {
      await api.sendMessage(
        `❌ Không thể lấy link stream cho bài hát này.\n📎 ${track.permalink_url}`,
        threadID
      );
      return;
    }

    const streamInfo = await axios.get(`${transcoding.url}?client_id=${SOUNDCLOUD_CLIENT_ID}`);
    const streamUrl = streamInfo.data.url;

    if (!streamUrl) {
      await api.sendMessage(
        `❌ Không thể lấy link stream thực tế.\n📎 ${track.permalink_url}`,
        threadID
      );
      return;
    }

    // 📁 Tạo thư mục temp
    const tempDir = path.join(process.cwd(), 'temp');
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

    const fileName = `scl_${track.id}_${Date.now()}.mp3`;
    const filePath = path.join(tempDir, fileName);

    // ⬇️ Tải file MP3
    const mp3Response = await axios({
      method: 'GET',
      url: streamUrl,
      responseType: 'stream',
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });

    const writer = fs.createWriteStream(filePath);
    mp3Response.data.pipe(writer);

    await new Promise<void>((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
    });

    // 📤 Gửi file vào nhóm
    await api.sendMessage(
      {
        attachment: [createReadStream(filePath)],
        body: `🎶 ${track.title}\n👤 ${track.user.username}\n🔗 ${track.permalink_url}`,
      },
      threadID
    );

    // 🧹 Xóa file tạm
    setTimeout(() => {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }, 10000);
  } catch (error: any) {
    Logger.error(`SoundCloud download error: ${error.message}`);
    await api.sendMessage(`❌ Lỗi khi tải nhạc: ${error.message || 'Unknown error'}`, threadID);
  }
}

// Reply handler for scl command
export async function handleSclReply(api: API, event: EventData): Promise<boolean> {
  const { body, threadID, messageReply } = event;
  
  const searchState = sclSearches.get(threadID);
  if (!searchState || messageReply?.messageID !== searchState.botMessageID) {
    return false; // Not an scl search reply
  }

  const selectedNumber = parseInt(body || '0');
  
  if (isNaN(selectedNumber) || selectedNumber < 1 || selectedNumber > 5) {
    await api.sendMessage(
      '❌ Vui lòng reply số từ 1 đến 5 để chọn bài hát!',
      threadID
    );
    return true;
  }

  const track = searchState.tracks[selectedNumber - 1];
  if (!track) {
    await api.sendMessage('❌ Không tìm thấy bài hát với số này!', threadID);
    return true;
  }

  // Thu hồi tin nhắn danh sách
  try {
    if (api.unsendMessage) {
      await api.unsendMessage(searchState.botMessageID);
    } else if (api.deleteMessage) {
      await api.deleteMessage(searchState.botMessageID);
    }
  } catch (error: any) {
    Logger.debug(`Could not unsend message: ${error.message}`);
    // Continue even if unsend fails
  }

  // Clear search state
  sclSearches.delete(threadID);

  // Download and send the selected track
  await downloadAndSendTrack(api, track, threadID);
  
  return true;
}

export default async function sclCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { threadID } = event;
  const { args } = ctx;

  if (args.length < 2) {
    await api.sendMessage(
      '❌ Thiếu từ khóa!\n' +
        '📝 Cách dùng: !scl <tên bài hát>\n' +
        '📝 Ví dụ: !scl ghé qua',
      threadID
    );
    return;
  }

  const query = args.slice(1).join(' ');

  try {
    // 🔎 Tìm 5 bài hát
    const searchUrl = `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(
      query
    )}&client_id=${SOUNDCLOUD_CLIENT_ID}&limit=5`;

    const searchResponse = await axios.get(searchUrl);
    const tracks: SoundCloudTrack[] = searchResponse.data.collection || [];

    if (tracks.length === 0) {
      await api.sendMessage(`❌ Không tìm thấy bài hát nào với từ khóa "${query}"`, threadID);
      return;
    }

    // Format duration helper
    const formatDuration = (ms: number): string => {
      const seconds = Math.floor(ms / 1000);
      const minutes = Math.floor(seconds / 60);
      const secs = seconds % 60;
      return `${minutes}:${secs.toString().padStart(2, '0')}`;
    };

    // 📋 Tạo danh sách bài hát
    let listMessage = `🔍 Tìm thấy ${tracks.length} bài hát cho "${query}":\n\n`;
    
    tracks.forEach((track, index) => {
      const duration = formatDuration(track.duration);
      listMessage += `${index + 1}. 🎵 ${track.title}\n`;
      listMessage += `   👤 ${track.user.username} | ⏱️ ${duration}\n\n`;
    });

    listMessage += '👉 Reply tin nhắn này với số (1-5) để tải bài hát bạn muốn!';

    // Gửi danh sách
    const botMessage = await api.sendMessage(listMessage, threadID);
    const botMessageID = botMessage?.messageID || botMessage?.id || '';

    // Lưu state để xử lý reply
    sclSearches.set(threadID, {
      tracks,
      botMessageID
    });

    // Auto clear sau 5 phút
    setTimeout(() => {
      sclSearches.delete(threadID);
    }, 5 * 60 * 1000);

  } catch (error: any) {
    Logger.error(`SoundCloud error: ${error.message}`);
    await api.sendMessage(`❌ Lỗi khi tìm nhạc: ${error.message || 'Unknown error'}`, threadID);
  }
}

sclCommand.config = {
  name: 'scl',
  description: 'Tìm và tải nhạc từ SoundCloud',
  usage: '!scl <tên bài hát>',
  category: 'utility',
  permissionLevel: 3 // Tất cả mọi người
};
