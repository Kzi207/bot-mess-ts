import { API } from '../../utils/fca';
import { Logger } from '../../utils';
import { DatabaseManager } from '../database';
import { handleCommandEvent } from './handleCommand';
import { handleSu } from './handlesu';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { createReadStream } from 'fs';
import * as afkModule from '../../modules/commands/Tiện ích/afk';
import { checkAutoBan } from './autoBan';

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

export class EventHandler {
  constructor(
    private api: API,
    private db: DatabaseManager
  ) { }

  async handle(event: any): Promise<void> {
    try {
      // Log tất cả events để debug (chỉ log reaction-related events)
      if (event.type && (
        event.type.includes('reaction') ||
        event.type.includes('Reaction') ||
        event.reaction ||
        event.messageID && (event.emoji || event.reactionType)
      )) {
        Logger.info(`[EVENT-DEBUG] Event received: type=${event.type}, keys=${Object.keys(event).join(', ')}`);
      }

      switch (event.type) {
        case 'message':
          await this.handleMessage(event);
          break;

        case 'message_reply':
          await this.handleReply(event);
          break;

        case 'message_unsend':
          await this.handleUnsend(event);
          break;

        case 'message_reaction':
        case 'reaction':
        case 'Reaction':
          await this.handleReaction(event);
          break;

        case 'event':
          await this.handleEvent(event);
          break;

        case 'presence':
          await this.handlePresence(event);
          break;

        case 'typ':
          await this.handleTyping(event);
          break;

        case 'read_receipt':
          await this.handleReadReceipt(event);
          break;

        default:
          // Fallback: Kiểm tra nếu event có reaction thì xử lý
          if (event.reaction || event.emoji || event.reactionType ||
            (event.type && event.type.toLowerCase().includes('reaction'))) {
            Logger.info(`[EVENT] Fallback: Detected reaction in event type "${event.type}", handling...`);
            await this.handleReaction(event);
          } else {
            Logger.debug(`Unhandled event type: ${event.type}`);
          }
      }
    } catch (error) {
      Logger.error(`Error handling event: ${error}`);
    }
  }

  private async handleMessage(event: any): Promise<void> {
    // Xử lý chống cướp box nếu là log message (kiểm tra trước khi skip)
    // Commented out - chongcuopbox.ts doesn't exist
    /*
    if (event.logMessageType === "log:unsubscribe") {
      try {
        // Try to import chongcuopbox if it exists
        const chongcuopboxPath = path.join(process.cwd(), 'src/modules/commands/Nhóm/chongcuopbox.ts');
        if (fs.existsSync(chongcuopboxPath)) {
          const { handleChongCuopBox } = await import('../../modules/commands/Nhóm/chongcuopbox');
          if (handleChongCuopBox) {
            await handleChongCuopBox(event, this.api);
            return; // Không xử lý tiếp như message bình thường
          }
        }
      } catch (error) {
        Logger.debug(`Chong cuop box error: ${error}`);
      }
    }
    */

    // Xử lý auto set name khi có người tham gia nhóm
    if (event.logMessageType === "log:subscribe") {
      try {
        const { handleAutoSetName } = await import('../../modules/event/autosetname');
        await handleAutoSetName(this.api, event);
      } catch (error) {
        Logger.debug(`Auto set name error: ${error}`);
      }

      // Xử lý welcome event - gửi ảnh chào mừng
      try {
        const { handleWelcome } = await import('../../modules/event/welcome');
        await handleWelcome(this.api, event);
      } catch (error) {
        Logger.debug(`Welcome event error: ${error}`);
      }
    }

    // Skip bot's own messages
    if (event.senderID === this.api.getCurrentUserID()) {
      return;
    }

    // Đếm tin nhắn cho message stats (chỉ đếm tin nhắn thông thường, không phải log message)
    if (!event.logMessageType && event.threadID && event.senderID) {
      try {
        // Đếm cho checkloc (theo tuần)
        this.db.incrementMessageCount(event.senderID, event.threadID);

        // Đếm cho tuongtac (tổng số tin nhắn)
        const senderName = event.senderName || '';
        this.db.incrementInteractionCount(event.senderID, event.threadID, senderName);
      } catch (error) {
        Logger.debug(`Message count increment error: ${error}`);
      }
    }

    // Check auto ban (spam and curse detection)
    try {
      const wasBanned = await checkAutoBan(this.api, this.db, event);
      if (wasBanned) {
        return; // User was banned, skip further processing
      }
    } catch (error) {
      Logger.debug(`Auto ban check error: ${error}`);
    }

    // Handle AFK events (check if user is back from AFK)
    try {
      if (afkModule.handleEvent) {
        await afkModule.handleEvent(this.api, event, async (userID: string) => {
          const userInfo = await this.api.getUserInfo(userID);
          return { name: ((userInfo as any)?.[userID]?.name) || 'Unknown' };
        });
      }
    } catch (error) {
      Logger.debug(`AFK event handling error: ${error}`);
    }

    // Auto-download sẽ được xử lý sau khi check prefix

    // Handle thuebot key activation (message starting with 'kzi_')
    if (event.body && event.body.trim().startsWith('kzi_')) {
      try {
        const { handleThuebotEvent } = await import('../../modules/commands/Admin/thuebot');
        await handleThuebotEvent(this.api, event);
      } catch (error) {
        Logger.debug(`Thuebot event handling error: ${error}`);
      }
    }

    // Handle su/mi keywords and auto-routing
    const handled = await handleSu(this.api, this.db, event);
    if (handled) {
      return; // handleSu đã xử lý tin nhắn
    }

    // Check if message looks like a command but doesn't have prefix
    // This should be checked BEFORE handleCommandEvent to avoid confusion
    const body = event.body?.trim() || '';
    const configPath = path.join(process.cwd(), 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    const threadController = new (await import('../controllers/threads')).ThreadController(this.db);
    const thread = await threadController.getThread(event.threadID);
    const prefix = thread?.settings.prefix || config.prefix;

    // Check if message doesn't start with prefix but looks like a command
    if (body && !body.startsWith(prefix)) {
      // Check if it's a single word that looks like a command name
      const isSingleWord = !body.includes(' ') && body.length >= 2 && body.length <= 20;
      const looksLikeCommand = /^[a-zA-Z0-9]+$/.test(body);

      // Check if this word matches any command name
      if (isSingleWord && looksLikeCommand) {
        const { ThreadController } = await import('../controllers/threads');
        const cmdChecker = new ThreadController(this.db);
        const commandsDir = path.join(process.cwd(), 'src/modules/commands');

        try {
          const commandCategories = fs.readdirSync(commandsDir);
          let commandExists = false;

          for (const category of commandCategories) {
            const categoryPath = path.join(commandsDir, category);
            const stat = fs.statSync(categoryPath);

            if (stat.isDirectory()) {
              const commandFiles = fs.readdirSync(categoryPath);

              for (const file of commandFiles) {
                if (file.endsWith('.ts') || file.endsWith('.js')) {
                  try {
                    const fullPath = path.join(categoryPath, file);
                    // eslint-disable-next-line @typescript-eslint/no-require-imports
                    const commandModule = require(fullPath);
                    const command = commandModule.default;

                    if (command && typeof command === 'function') {
                      const cmdConfig = command.config as { name?: string };
                      if (cmdConfig?.name && cmdConfig.name.toLowerCase() === body.toLowerCase()) {
                        commandExists = true;
                        break;
                      }
                    }
                  } catch (error) {
                    // Ignore
                  }
                }
              }

              if (commandExists) break;
            }
          }

          // If command exists but prefix is missing, show prefix
          if (commandExists) {
            try {
              await this.api.sendMessage(
                `💡 Bạn quên prefix!\n📝 Prefix của bot là: "${prefix}"\n📋 Sử dụng: ${prefix}${body}\n\n💡 Hoặc dùng ${prefix}prefix để xem prefix`,
                event.threadID
              );
              return; // Don't process as command
            } catch (e) {
              // Ignore
            }
          }
        } catch (error) {
          // Ignore errors
        }
      }
    }

    // Check for auto-download (trước khi xử lý command)
    // Nếu tin nhắn có link Facebook/TikTok/YouTube/Instagram, tự động tải
    if (event.body && !event.body.startsWith(prefix)) {
      try {
        const { handleAutoDownload } = await import('../../modules/commands/Tiện ích/autodown');
        const handled = await handleAutoDownload(this.api, event);
        if (handled) {
          return; // Đã xử lý auto-download, không cần xử lý command
        }
      } catch (error) {
        Logger.debug(`Auto-download error: ${error}`);
      }
    }

    // Handle command
    await handleCommandEvent(this.api, this.db, event);
  }

  private extractMediaUrl(text: string): string | null {
    if (!text) return null;

    const patterns = [
      // TikTok
      /(?:https?:\/\/)?(?:www\.)?(?:vm|vt)\.tiktok\.com\/[^\s]+/gi,
      /(?:https?:\/\/)?(?:www\.)?tiktok\.com\/@[\w.-]+\/video\/[\d]+[^\s]*/gi,
      /(?:https?:\/\/)?(?:www\.)?tiktok\.com\/t\/[^\s]+/gi,
      // YouTube
      /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?v=|embed\/|v\/)|youtu\.be\/)([\w-]{11})[^\s]*/gi,
      // Facebook
      /(?:https?:\/\/)?(?:www\.|m\.)?facebook\.com\/(?:watch|v|photo\.php\?v=\d+|share\/(?:r|v|p)\/[\w]+)[^\s]*/gi,
      /(?:https?:\/\/)?(?:www\.|m\.)?facebook\.com\/reel\/[^\s]+/gi,
      /(?:https?:\/\/)?(?:www\.|m\.)?fb\.watch\/[^\s]+/gi,
      // Instagram
      /(?:https?:\/\/)?(?:www\.)?instagram\.com\/(?:p|reel|tv)\/[\w-]+\/[^\s]*/gi,
      /(?:https?:\/\/)?(?:www\.)?instagr\.am\/(?:p|reel|tv)\/[\w-]+\/[^\s]*/gi,
      // Pinterest
      /(?:https?:\/\/)?(?:www\.)?pinterest\.(?:com|fr|de|co\.uk)\/pin\/[\w-]+\/[^\s]*/gi,
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match && match[0]) {
        return match[0].trim();
      }
    }

    return null;
  }

  private async downloadAndSendMedia(event: any, url: string): Promise<void> {
    const { threadID } = event;

    try {
      Logger.info(`Auto-detected media link: ${url}`);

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

      // Check file size
      const stats = fs.statSync(filePath);
      const fileSizeInMB = (stats.size / (1024 * 1024)).toFixed(2);

      if (stats.size > 25 * 1024 * 1024) {
        fs.unlinkSync(filePath);
        await this.api.sendMessage(
          '❌ File quá lớn (>25MB)! Vui lòng tải video ngắn hơn.',
          threadID
        );
        return;
      }

      // Format media info
      let infoText = '';
      if (isVideo) {
        infoText = `🎬 ${title}\n`;
        if (selectedMedia.quality) {
          infoText += `📺 Quality: ${selectedMedia.quality}\n`;
        }
        if (duration) {
          const minutes = Math.floor(duration / 60);
          const seconds = duration % 60;
          infoText += `⏱️ ${minutes}:${String(seconds).padStart(2, '0')}\n`;
        }
        infoText += `📦 ${fileSizeInMB} MB`;
        if (selectedMedia.formattedSize) {
          infoText += ` (${selectedMedia.formattedSize})`;
        }
        infoText += `\n🔗 ${fullUrl}`;
      } else {
        infoText = `🎵 ${title}\n`;
        infoText += `📦 ${fileSizeInMB} MB`;
        if (selectedMedia.formattedSize) {
          infoText += ` (${selectedMedia.formattedSize})`;
        }
        infoText += `\n🔗 ${fullUrl}`;
      }

      // Send media
      await this.api.sendMessage(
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
      if (error.message?.includes('API Error') || error.response) {
        errorMessage += error.response?.data?.message || error.response?.data?.msg || error.message?.replace('API Error: ', '') || 'Unknown error';
      } else if (error.message?.includes('timeout')) {
        errorMessage += 'Quá thời gian chờ. Vui lòng thử lại.';
      } else {
        errorMessage += error.message || 'Unknown error';
      }

      try {
        await this.api.sendMessage(errorMessage, threadID);
      } catch (sendError) {
        Logger.error(`Failed to send error message: ${sendError}`);
      }
    }
  }

  private async handleReply(event: any): Promise<void> {
    // Import dynamically to avoid circular dependency
    const handleReply = (await import('./handleReply')).handleReply;
    await handleReply(this.api, this.db, event);
  }

  private async handleUnsend(event: any): Promise<void> {
    Logger.debug(`Unsend event in thread ${event.threadID}`);
  }

  private async handleReaction(event: any): Promise<void> {
    // Log để đảm bảo event được nhận
    Logger.info(`[EVENT] ===== REACTION EVENT RECEIVED =====`);
    Logger.info(`[EVENT] Event type: ${event.type}`);
    Logger.info(`[EVENT] Event keys: ${Object.keys(event).join(', ')}`);
    Logger.info(`[EVENT] Full event: ${JSON.stringify(event, null, 2)}`);

    // Gọi function handleReaction từ file riêng
    try {
      const { handleReaction } = await import('./handleReaction');
      await handleReaction(this.api, event);
    } catch (error: any) {
      Logger.error(`[EVENT] Error calling handleReaction: ${error.message}`);
      Logger.error(`[EVENT] Stack: ${error.stack}`);
    }
  }

  private async handleEvent(event: any): Promise<void> {
    Logger.debug(`General event in thread ${event.threadID}`);

    // Xử lý chống cướp box cho event_log
    // Commented out - chongcuopbox.ts doesn't exist
    /*
    if (event.type === "event_log" || event.logMessageType === "log:unsubscribe") {
      try {
        const { handleChongCuopBox } = await import('../../modules/commands/Nhóm/chongcuopbox');
        await handleChongCuopBox(event, this.api);
      } catch (error) {
        Logger.debug(`Chong cuop box error: ${error}`);
      }
    }
    */
  }

  private async handlePresence(event: any): Promise<void> {
    // User presence updates
    Logger.debug(`Presence event: ${event.statuses}`);
  }

  private async handleTyping(event: any): Promise<void> {
    // Typing indicators
    Logger.debug(`Typing event in thread ${event.threadID}`);
  }

  private async handleReadReceipt(event: any): Promise<void> {
    // Read receipts
    Logger.debug(`Read receipt in thread ${event.threadID}`);
  }
}

