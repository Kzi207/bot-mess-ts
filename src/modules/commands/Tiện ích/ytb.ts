import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { createReadStream } from 'fs';
import { Logger } from '../../../utils';

const ALLDL_API = 'https://adidaphat.site/dowall?url=';

interface MediaItem {
  url: string;
  quality: string;
  extension: string;
  size?: number;
  formattedSize?: string;
  videoAvailable: boolean;
  audioAvailable: boolean;
  chunked?: boolean;
  cached?: boolean;
  requiresRendering?: boolean;
}

interface AllDLApiResponse {
  url?: string;
  title?: string;
  thumbnail?: string;
  duration?: string;
  source?: string | null;
  medias?: MediaItem[];
  sid?: string | null;
  status?: string;
  message?: string;
}

// Lazy load yt-search for searching
let ytSearch: any;
function getYtSearch() {
  if (!ytSearch) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      ytSearch = require('yt-search');
    } catch (error: any) {
      Logger.error(`Failed to load yt-search: ${error.message}`);
      throw error;
    }
  }
  return ytSearch;
}

interface YouTubeVideo {
  videoId: string;
  title: string;
  url: string;
  duration: { seconds: number };
  author: { name: string };
  thumbnail?: string;
}

// Store search results: threadID -> { videos, botMessageID }
export const ytbSearches = new Map<string, {
  videos: YouTubeVideo[];
  botMessageID: string;
}>();

// Helper function to format duration
function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  
  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${minutes}:${secs.toString().padStart(2, '0')}`;
}

// Helper function to download MP3 using API
async function downloadAndConvertToMP3(
  api: API,
  video: YouTubeVideo,
  threadID: string
): Promise<void> {
  try {
    const videoUrl = `https://www.youtube.com/watch?v=${video.videoId}`;
    
    // Gọi API để lấy thông tin media
    const apiUrl = `${ALLDL_API}${encodeURIComponent(videoUrl)}`;
    Logger.info(`[YTB] Calling API: ${apiUrl}`);

    const response = await axios.get(apiUrl, {
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      timeout: 30000,
    });

    const result: AllDLApiResponse = response.data;
    Logger.info(`[YTB] API response status: ${result.status}, medias count: ${result.medias?.length || 0}`);

    if (!result.medias || result.medias.length === 0) {
      Logger.warn(`[YTB] No medias found in API response`);
      await api.sendMessage(
        `❌ Không tìm thấy audio để tải.\n📎 ${videoUrl}\n\n💡 API trả về: ${result.message || result.status || 'No data'}`,
        threadID
      );
      return;
    }

    // Tìm audio-only media (chỉ lấy audio, không lấy video)
    let selectedMedia: MediaItem | null = null;
    
    Logger.debug(`[YTB] Available medias: ${JSON.stringify(result.medias.map(m => ({
      extension: m.extension,
      audioAvailable: m.audioAvailable,
      videoAvailable: m.videoAvailable,
      quality: m.quality,
      size: m.formattedSize
    })))}`);
    
    // Chỉ lấy audio-only (audioAvailable: true, videoAvailable: false)
    // Ưu tiên: mp3 > opus > m4a > các format audio khác
    const audioOnlyMedias = result.medias.filter(
      m => m.audioAvailable && !m.videoAvailable
    );
    
    if (audioOnlyMedias.length === 0) {
      Logger.warn(`[YTB] No audio-only media found. Available: ${result.medias.length} medias`);
      await api.sendMessage(
        `❌ Không tìm thấy audio-only để tải.\n📎 ${videoUrl}\n\n💡 Tìm thấy ${result.medias.length} media nhưng không có audio-only.`,
        threadID
      );
      return;
    }
    
    // Ưu tiên: mp3 > opus > m4a > các format khác
    selectedMedia = audioOnlyMedias.find(m => m.extension === 'mp3') || null;
    
    if (!selectedMedia) {
      selectedMedia = audioOnlyMedias.find(m => m.extension === 'opus') || null;
    }
    
    if (!selectedMedia) {
      selectedMedia = audioOnlyMedias.find(m => m.extension === 'm4a') || null;
    }
    
    if (!selectedMedia) {
      // Lấy audio đầu tiên nếu không có mp3/opus/m4a
      selectedMedia = audioOnlyMedias[0];
    }

    if (!selectedMedia || !selectedMedia.url) {
      Logger.warn(`[YTB] No suitable audio media found`);
      await api.sendMessage(
        `❌ Không tìm thấy link audio để tải.\n📎 ${videoUrl}`,
        threadID
      );
      return;
    }

    Logger.info(`[YTB] Selected audio: ${selectedMedia.extension}, quality: ${selectedMedia.quality}, size: ${selectedMedia.formattedSize}`);

    const audioUrl = selectedMedia.url;
    
    // Nếu đã là MP3, tải trực tiếp
    // Nếu không phải MP3 (opus, m4a, etc.), gọi lại API adidaphat để convert sang MP3
    let mediaUrl = audioUrl;
    let extension = selectedMedia.extension || 'mp3';
    
    if (selectedMedia.extension !== 'mp3') {
      // Gọi lại API adidaphat với URL audio để lấy MP3
      Logger.info(`[YTB] Audio is ${selectedMedia.extension}, calling API to get MP3...`);
      const convertApiUrl = `${ALLDL_API}${encodeURIComponent(audioUrl)}`;
      
      try {
        const convertResponse = await axios.get(convertApiUrl, {
          headers: {
            'Accept': 'application/json',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          },
          timeout: 30000,
        });
        
        const convertResult: AllDLApiResponse = convertResponse.data;
        
        if (convertResult.medias && convertResult.medias.length > 0) {
          // Tìm MP3 trong kết quả
          const mp3Media = convertResult.medias.find(
            m => m.extension === 'mp3' && m.audioAvailable && !m.videoAvailable
          ) || convertResult.medias.find(m => m.extension === 'mp3');
          
          if (mp3Media && mp3Media.url) {
            mediaUrl = mp3Media.url;
            extension = 'mp3';
            Logger.info(`[YTB] Found MP3 from conversion API`);
          } else {
            Logger.warn(`[YTB] No MP3 found in conversion, using original audio`);
          }
        }
      } catch (convertError: any) {
        Logger.warn(`[YTB] Failed to convert to MP3: ${convertError.message}, using original audio`);
      }
    }

    // 📁 Tạo thư mục temp
    const tempDir = path.join(process.cwd(), 'temp');
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

    // Lưu file với extension (ưu tiên MP3)
    const tempFileName = `ytb_${video.videoId}_${Date.now()}.${extension}`;
    const tempFilePath = path.join(tempDir, tempFileName);

    // ⬇️ Tải file audio
    Logger.info(`[YTB] Downloading audio (${extension}) from: ${mediaUrl.substring(0, 100)}...`);
    const mediaResponse = await axios({
      method: 'GET',
      url: mediaUrl,
      responseType: 'stream',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': videoUrl,
      },
      timeout: 120000, // Tăng timeout lên 2 phút
    });

    const writer = fs.createWriteStream(tempFilePath);
    mediaResponse.data.pipe(writer);

    await new Promise<void>((resolve, reject) => {
      writer.on('finish', () => {
        Logger.info(`[YTB] File downloaded successfully: ${tempFilePath}`);
        resolve();
      });
      writer.on('error', (err) => {
        Logger.error(`[YTB] Write error: ${err.message}`);
        reject(err);
      });
    });

    // Sử dụng file đã tải
    const finalFilePath = tempFilePath;

    // Kiểm tra file size
    const stats = fs.statSync(finalFilePath);
    const fileSizeInMB = (stats.size / (1024 * 1024)).toFixed(2);
    Logger.info(`[YTB] File size: ${fileSizeInMB} MB`);

    if (stats.size > 25 * 1024 * 1024) {
      fs.unlinkSync(finalFilePath);
      await api.sendMessage(
        '❌ File quá lớn (>25MB)! Vui lòng thử video ngắn hơn.',
        threadID
      );
      return;
    }

    // 📤 Gửi file MP3 vào nhóm
    Logger.info(`[YTB] Sending file to thread: ${threadID}`);
    try {
      await api.sendMessage(
        {
          attachment: [createReadStream(finalFilePath)],
          body: `🎵 ${video.title}\n👤 ${video.author.name}\n🔗 ${videoUrl}\n⏱️ ${formatDuration(video.duration.seconds)}`,
        },
        threadID
      );
      Logger.info(`[YTB] File sent successfully`);
    } catch (sendError: any) {
      Logger.error(`[YTB] Error sending file: ${sendError.message}`);
      throw sendError;
    }

    // 🧹 Xóa file tạm sau 10 giây
    setTimeout(() => {
      if (fs.existsSync(finalFilePath)) {
        try {
          fs.unlinkSync(finalFilePath);
        } catch (e) {
          // Ignore
        }
      }
    }, 10000);

  } catch (error: any) {
    Logger.error(`YouTube download error: ${error.message}`);
    if (error.stack) {
      Logger.error(`Stack: ${error.stack}`);
    }
    
    let errorMessage = '❌ Lỗi khi tải nhạc: ';
    if (error.response) {
      errorMessage += error.response.data?.message || error.response.data?.msg || error.message;
    } else if (error.message.includes('timeout')) {
      errorMessage += 'Quá thời gian chờ. Vui lòng thử lại.';
    } else {
      errorMessage += error.message || 'Unknown error';
    }
    
    await api.sendMessage(
      `${errorMessage}\n📎 https://www.youtube.com/watch?v=${video.videoId}`,
      threadID
    ).catch(() => {});
  }
}

// Reply handler for ytb command
export async function handleYtbReply(api: API, event: EventData): Promise<boolean> {
  const { body, threadID, messageReply } = event;
  
  const searchState = ytbSearches.get(threadID);
  if (!searchState || messageReply?.messageID !== searchState.botMessageID) {
    return false; // Not a ytb search reply
  }

  const selectedNumber = parseInt(body || '0');
  
  if (isNaN(selectedNumber) || selectedNumber < 1 || selectedNumber > 5) {
    await api.sendMessage(
      '❌ Vui lòng reply số từ 1 đến 5 để chọn video!',
      threadID
    );
    return true;
  }

  const video = searchState.videos[selectedNumber - 1];
  if (!video) {
    await api.sendMessage('❌ Không tìm thấy video với số này!', threadID);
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
  }

  // Clear search state
  ytbSearches.delete(threadID);

  // Gửi thông báo đang xử lý
  await api.sendMessage('⏳ Đang tải audio...', threadID).catch(() => {});

  // Download and send the selected video as MP3
  try {
    Logger.info(`[YTB] Starting download for video: ${video.videoId} - ${video.title}`);
    await downloadAndConvertToMP3(api, video, threadID);
    Logger.info(`[YTB] Successfully downloaded and sent video: ${video.videoId}`);
  } catch (error: any) {
    Logger.error(`[YTB] Error in downloadAndConvertToMP3: ${error.message}`);
    if (error.stack) {
      Logger.error(`[YTB] Stack: ${error.stack}`);
    }
    await api.sendMessage(
      `❌ Lỗi khi tải video: ${error.message || 'Unknown error'}\n📎 https://www.youtube.com/watch?v=${video.videoId}`,
      threadID
    ).catch(() => {});
  }
  
  return true;
}

export default async function ytbCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { threadID } = event;
  const { args } = ctx;

  if (args.length < 2) {
    await api.sendMessage(
      '❌ Thiếu từ khóa!\n' +
        '📝 Cách dùng: !ytb <tên bài hát>\n' +
        '📝 Ví dụ: !ytb ghé qua',
      threadID
    );
    return;
  }

  const query = args.slice(1).join(' ');

  try {
    // 🔎 Tìm kiếm video trên YouTube
    const searchResults = await getYtSearch()(query);
    const videos = (searchResults.videos || []).slice(0, 5) as YouTubeVideo[];

    if (videos.length === 0) {
      await api.sendMessage(
        `❌ Không tìm thấy video nào với từ khóa "${query}"`,
        threadID
      );
      return;
    }

    // 📋 Tạo danh sách video
    let listMessage = `🔍 Tìm thấy ${videos.length} video cho "${query}":\n\n`;
    
    videos.forEach((video, index) => {
      const duration = formatDuration(video.duration.seconds);
      listMessage += `${index + 1}. 🎵 ${video.title}\n`;
      listMessage += `   👤 ${video.author.name} | ⏱️ ${duration}\n\n`;
    });

    listMessage += '👉 Reply tin nhắn này với số (1-5) để tải MP3 bạn muốn!';

    // Gửi danh sách
    const botMessage = await api.sendMessage(listMessage, threadID);
    const botMessageID = botMessage?.messageID || botMessage?.id || '';

    // Lưu state để xử lý reply
    ytbSearches.set(threadID, {
      videos,
      botMessageID
    });

    // Auto clear sau 5 phút
    setTimeout(() => {
      ytbSearches.delete(threadID);
    }, 5 * 60 * 1000);

  } catch (error: any) {
    Logger.error(`YouTube search error: ${error.message}`);
    await api.sendMessage(
      `❌ Lỗi khi tìm kiếm: ${error.message || 'Unknown error'}`,
      threadID
    );
  }
}

ytbCommand.config = {
  name: 'ytb',
  description: 'Tìm và tải MP3 từ YouTube',
  usage: '!ytb <tên bài hát>',
  category: 'utility',
  permissionLevel: 3 // Tất cả mọi người
};

