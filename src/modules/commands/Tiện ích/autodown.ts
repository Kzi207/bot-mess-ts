import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { createReadStream } from 'fs';
import { Logger } from '../../../utils';

const ALLDL_API = 'https://apidl.ducyuz.com/api/media?url=';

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

/**
 * Extract URL from text (supports multiple platforms)
 */
export function extractMediaUrl(text: string): string | null {
  if (!text) return null;

  const patterns = [
    // Facebook
    /(?:https?:\/\/)?(?:www\.|m\.)?facebook\.com\/[^\s]+/gi,
    /(?:https?:\/\/)?(?:www\.|m\.)?fb\.watch\/[^\s]+/gi,
    // TikTok
    /(?:https?:\/\/)?(?:www\.)?(?:vm|vt)\.tiktok\.com\/[^\s]+/gi,
    /(?:https?:\/\/)?(?:www\.)?tiktok\.com\/@[\w.-]+\/video\/[\d]+[^\s]*/gi,
    /(?:https?:\/\/)?(?:www\.)?tiktok\.com\/t\/[^\s]+/gi,
    // YouTube
    /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?v=|embed\/|v\/)|youtu\.be\/)[\w-]+[^\s]*/gi,
    // Instagram
    /(?:https?:\/\/)?(?:www\.)?instagram\.com\/(?:p|reel|tv)\/[\w-]+[^\s]*/gi,
    /(?:https?:\/\/)?(?:www\.)?instagr\.am\/(?:p|reel|tv)\/[\w-]+[^\s]*/gi,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[0]) {
      const url = match[0].trim();
      // Kiểm tra xem có phải link media platform không
      if (url.includes('facebook.com') || url.includes('fb.watch') ||
          url.includes('tiktok') || url.includes('youtube') || url.includes('youtu.be') ||
          url.includes('instagram') || url.includes('instagr.am')) {
        return url;
      }
    }
  }

  return null;
}

/**
 * Download media using alldl API
 */
async function downloadMedia(url: string): Promise<{ filePath: string; mediaInfo: any; isVideo: boolean }> {
  try {
    // Ensure URL has protocol
    let fullUrl = url;
    if (!fullUrl.startsWith('http://') && !fullUrl.startsWith('https://')) {
      fullUrl = 'https://' + fullUrl;
    }

    // Call alldl API
    const apiUrl = `${ALLDL_API}${encodeURIComponent(fullUrl)}`;
    Logger.info(`Calling API: ${apiUrl}`);

    const response = await axios.get(apiUrl, {
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      timeout: 30000,
    });

    const result: AllDLApiResponse = response.data;

    if (!result.medias || result.medias.length === 0) {
      throw new Error('Không tìm thấy media để tải');
    }

    // Parse duration string (e.g., "01:56:40" or "1:30") to seconds
    const parseDuration = (durationStr?: string): number | undefined => {
      if (!durationStr) return undefined;
      const parts = durationStr.split(':').map(Number);
      if (parts.length === 3) {
        // HH:MM:SS
        return parts[0] * 3600 + parts[1] * 60 + parts[2];
      } else if (parts.length === 2) {
        // MM:SS
        return parts[0] * 60 + parts[1];
      }
      return undefined;
    };

    // Priority: HD video > SD video > Audio only
    let selectedMedia: MediaItem | null = null;
    
    // Try to find HD video first
    selectedMedia = result.medias.find(m => m.quality === 'HD' && m.videoAvailable) || null;
    
    // If no HD, try SD video
    if (!selectedMedia) {
      selectedMedia = result.medias.find(m => m.quality === 'SD' && m.videoAvailable) || null;
    }
    
    // If no video, try any video
    if (!selectedMedia) {
      selectedMedia = result.medias.find(m => m.videoAvailable) || null;
    }
    
    // If still no video, try audio
    if (!selectedMedia) {
      selectedMedia = result.medias.find(m => m.audioAvailable && !m.videoAvailable) || null;
    }
    
    // Last resort: take first available
    if (!selectedMedia) {
      selectedMedia = result.medias[0];
    }

    if (!selectedMedia || !selectedMedia.url) {
      throw new Error('Không tìm thấy link tải video/audio');
    }

    const mediaUrl = selectedMedia.url;
    const isVideo = selectedMedia.videoAvailable || selectedMedia.extension === 'mp4';
    const title = result.title || 'Media';
    const thumbnail = result.thumbnail;
    const duration = parseDuration(result.duration);

    // Create temp directory
    const tempDir = path.join(process.cwd(), 'temp');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }

    const extension = selectedMedia.extension || (isVideo ? 'mp4' : 'mp3');
    const fileName = `media_${Date.now()}.${extension}`;
    const filePath = path.join(tempDir, fileName);

    // Download media
    const mediaResponse = await axios({
      method: 'GET',
      url: mediaUrl,
      responseType: 'stream',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': fullUrl,
      },
      timeout: 60000,
    });

    const writer = fs.createWriteStream(filePath);
    mediaResponse.data.pipe(writer);

    await new Promise<void>((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
    });

    return {
      filePath,
      mediaInfo: {
        title,
        thumbnail,
        isVideo,
        duration,
        quality: selectedMedia.quality,
        size: selectedMedia.size,
        formattedSize: selectedMedia.formattedSize,
      },
      isVideo,
    };
  } catch (error: any) {
    if (error.response) {
      throw new Error(`API Error: ${error.response.data?.message || error.response.data?.msg || error.message}`);
    }
    throw error;
  }
}

/**
 * Auto download handler - tự động tải khi phát hiện link
 */
export async function handleAutoDownload(api: API, event: EventData): Promise<boolean> {
  const { threadID, body } = event;

  try {
    // Chỉ xử lý tin nhắn thông thường (không phải command)
    if (!body) return false;

    // Phát hiện link trong tin nhắn
    const mediaUrl = extractMediaUrl(body);
    if (!mediaUrl) return false;

    Logger.info(`Auto-download detected: ${mediaUrl}`);

    // Tự động tải và gửi
    const { filePath, mediaInfo, isVideo } = await downloadMedia(mediaUrl);

    // Check file size (Facebook limit ~25MB)
    const stats = fs.statSync(filePath);
    const fileSizeInMB = (stats.size / (1024 * 1024)).toFixed(2);

    if (stats.size > 25 * 1024 * 1024) {
      fs.unlinkSync(filePath);
      await api.sendMessage(
        '❌ File quá lớn (>25MB)! Vui lòng tải video ngắn hơn.',
        threadID
      );
      return true;
    }

    // Format media info
    let infoText = '';
    if (isVideo) {
      infoText = `🎬 ${mediaInfo.title || 'Media'}\n`;
      if (mediaInfo.duration) {
        const minutes = Math.floor(mediaInfo.duration / 60);
        const seconds = mediaInfo.duration % 60;
        infoText += `⏱️ ${minutes}:${String(seconds).padStart(2, '0')}\n`;
      }
      infoText += `📦 ${fileSizeInMB} MB`;
      if (mediaInfo.formattedSize) {
        infoText += ` (${mediaInfo.formattedSize})`;
      }
    } else {
      infoText = `🎵 ${mediaInfo.title || 'Media'}\n`;
      infoText += `📦 ${fileSizeInMB} MB`;
      if (mediaInfo.formattedSize) {
        infoText += ` (${mediaInfo.formattedSize})`;
      }
    }

    // Send media
    await api.sendMessage(
      {
        attachment: [createReadStream(filePath)],
        body: infoText,
      },
      threadID
    );

    // Clean up temp file after 10 seconds
    setTimeout(() => {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        Logger.debug(`Deleted temp file: ${filePath}`);
      }
    }, 10000);

    return true; // Đã xử lý
  } catch (error: any) {
    Logger.error(`Auto-download error: ${error.message}`);
    // Không gửi thông báo lỗi khi auto-download để tránh spam
    return false;
  }
}

export default async function autodownCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { threadID } = event;
  const { args } = ctx;

  try {
    let mediaUrl: string | null = null;

    // Check if user provided URL in command
    if (args.length >= 2) {
      const input = args.slice(1).join(' ');
      mediaUrl = extractMediaUrl(input);
    }

    // Check if message is a reply to a message with media link
    if (!mediaUrl && event.messageReply?.body) {
      mediaUrl = extractMediaUrl(event.messageReply.body);
    }

    // Check current message body for media link
    if (!mediaUrl && event.body) {
      mediaUrl = extractMediaUrl(event.body);
    }

    if (!mediaUrl) {
      await api.sendMessage(
        '❌ Không tìm thấy link video/audio!\n' +
          '📝 Cách dùng:\n' +
          '   • !autodown <URL>\n' +
          '   • !autodown (reply vào tin nhắn có link)\n' +
          '   • Hoặc chỉ cần gửi link Facebook/TikTok/YouTube/Instagram\n' +
          '📝 Hỗ trợ:\n' +
          '   • TikTok, YouTube, Facebook, Instagram',
        threadID
      );
      return;
    }

    Logger.info(`Media download requested: ${mediaUrl}`);

    // Download and send media
    const { filePath, mediaInfo, isVideo } = await downloadMedia(mediaUrl);

    // Check file size (Facebook limit ~25MB)
    const stats = fs.statSync(filePath);
    const fileSizeInMB = (stats.size / (1024 * 1024)).toFixed(2);

    if (stats.size > 25 * 1024 * 1024) {
      fs.unlinkSync(filePath);
      await api.sendMessage(
        '❌ File quá lớn (>25MB)! Vui lòng tải video ngắn hơn.',
        threadID
      );
      return;
    }

    // Format media info
    let infoText = '';
    if (isVideo) {
      infoText = `🎬 Tiêu đề: ${mediaInfo.title}\n`;
      if (mediaInfo.duration) {
        const minutes = Math.floor(mediaInfo.duration / 60);
        const seconds = mediaInfo.duration % 60;
        infoText += `⏱️ ${minutes}:${String(seconds).padStart(2, '0')}\n`;
      }
      infoText += `📦 ${fileSizeInMB} MB`;
      if (mediaInfo.formattedSize) {
        infoText += ` (${mediaInfo.formattedSize})`;
      }
    } else {
      infoText = `🎵 ${mediaInfo.title}\n`;
      infoText += `📦 ${fileSizeInMB} MB`;
      if (mediaInfo.formattedSize) {
        infoText += ` (${mediaInfo.formattedSize})`;
      }
    }

    // Send media
    await api.sendMessage(
      {
        attachment: [createReadStream(filePath)],
        body: infoText,
      },
      threadID
    );

    // Clean up temp file after 10 seconds
    setTimeout(() => {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        Logger.debug(`Deleted temp file: ${filePath}`);
      }
    }, 10000);
  } catch (error: any) {
    Logger.error(`Media download error: ${error.message}`);

    let errorMessage = '❌ Lỗi khi tải media: ';
    if (error.message.includes('API Error')) {
      errorMessage += error.message.replace('API Error: ', '');
    } else if (error.message.includes('timeout')) {
      errorMessage += 'Quá thời gian chờ. Vui lòng thử lại.';
    } else if (error.message.includes('ENOTFOUND') || error.message.includes('ECONNREFUSED')) {
      errorMessage += 'Không thể kết nối đến server. Vui lòng thử lại sau.';
    } else {
      errorMessage += error.message || 'Unknown error';
    }

    await api.sendMessage(errorMessage, threadID);
  }
}

autodownCommand.config = {
  name: 'autodown',
  description: 'Tải video/audio từ TikTok, YouTube, Facebook, Instagram, Pinterest',
  usage: '!autodown <URL> hoặc !autodown (reply vào tin nhắn có link)',
  category: 'utility',
};

