import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { createReadStream } from 'fs';
import { Logger } from '../../../utils';
import { trackBotMessage } from '../../../includes/handle/messageTracker';

const VIDEO_API = 'https://adidaphat.site/video/videogai';
const THINH_API = 'https://adidaphat.site/text/thinh';

interface VideoApiResponse {
  url: string;
  count?: number;
}

interface ThinhApiResponse {
  data: string;
}

/**
 * Download video from URL
 */
async function downloadVideo(videoUrl: string, filePath: string): Promise<void> {
  const response = await axios({
    url: videoUrl,
    responseType: 'stream',
    method: 'GET',
    timeout: 60000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    }
  });
  
  const writer = fs.createWriteStream(filePath);
  response.data.pipe(writer);
  
  await new Promise<void>((resolve, reject) => {
    writer.on('finish', resolve);
    writer.on('error', reject);
  });
}

/**
 * Get video from API
 */
async function getVideoFromAPI(): Promise<string> {
  try {
    const response = await axios.get<VideoApiResponse>(VIDEO_API, {
      timeout: 30000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });
    
    if (!response.data || !response.data.url) {
      throw new Error('API không trả về video URL');
    }
    
    return response.data.url;
  } catch (error: any) {
    if (axios.isAxiosError(error)) {
      throw new Error(`Lỗi API: ${error.message}`);
    }
    throw error;
  }
}

/**
 * Get thính text from API
 */
async function getThinhFromAPI(): Promise<string> {
  try {
    const response = await axios.get<ThinhApiResponse>(THINH_API, {
      timeout: 30000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });
    
    if (!response.data || !response.data.data) {
      throw new Error('API không trả về text thính');
    }
    
    return response.data.data;
  } catch (error: any) {
    // Nếu lỗi, trả về text mặc định
    Logger.warn(`Error getting thinh: ${error.message}, using default text`);
    return '🎥 Video gái';
  }
}

export default async function vdgaiCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { threadID } = event;
  
  try {
     // Lấy video URL và text thính từ API song song
     let videoUrl: string;
     let thinhText: string;
     
     try {
       // Lấy cả video và thính cùng lúc
       const [videoResult, thinhResult] = await Promise.allSettled([
         getVideoFromAPI(),
         getThinhFromAPI()
       ]);
       
       // Xử lý kết quả video
       if (videoResult.status === 'fulfilled') {
         videoUrl = videoResult.value;
       } else {
         throw new Error(videoResult.reason?.message || 'Lỗi khi lấy video');
       }
       
       // Xử lý kết quả thính
       if (thinhResult.status === 'fulfilled') {
         thinhText = thinhResult.value;
       } else {
         thinhText = '🎥 Video gái'; // Fallback nếu lỗi
         Logger.warn(`Error getting thinh: ${thinhResult.reason?.message || 'Unknown error'}`);
       }
       
       Logger.info(`Got video URL from API: ${videoUrl}`);
       Logger.info(`Got thinh text: ${thinhText}`);
     } catch (error: any) {
       await api.sendMessage(
         `❌ Lỗi khi lấy video từ API: ${error.message}\nVui lòng thử lại sau.`,
         threadID
       );
       return;
     }
    
    // Tạo thư mục temp nếu chưa có
    const tempDir = path.join(process.cwd(), 'temp');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
    
    // Tải video về
    const fileName = `vdgai_${Date.now()}.mp4`;
    const filePath = path.join(tempDir, fileName);
    
     try {
       await downloadVideo(videoUrl, filePath);
     } catch (error: any) {
       await api.sendMessage(
         `❌ Lỗi khi tải video: ${error.message}\nVui lòng thử lại sau.`,
         threadID
       );
       return;
     }
    
    // Kiểm tra kích thước file (Facebook limit ~25MB)
    const stats = fs.statSync(filePath);
    const fileSizeInMB = (stats.size / (1024 * 1024)).toFixed(2);
    
     if (stats.size > 25 * 1024 * 1024) {
       fs.unlinkSync(filePath);
       await api.sendMessage(
         '❌ Video quá lớn (>25MB)! Không thể gửi.',
         threadID
       );
       return;
     }
     
     // Gửi video kèm text thính
     const result = await api.sendMessage(
       {
         attachment: [createReadStream(filePath)],
         body: `${thinhText}\n\n📦 ${fileSizeInMB} MB`
       },
       threadID
     );
    
    // Track message
    const messageID = (result as any)?.messageID || (result as any)?.id;
    if (messageID) {
      trackBotMessage(threadID, messageID);
    }
    
    // Xóa file sau 10 giây
    setTimeout(() => {
      if (fs.existsSync(filePath)) {
        try {
          fs.unlinkSync(filePath);
          Logger.debug(`Deleted temp file: ${filePath}`);
        } catch (e) {
          Logger.error(`Error deleting temp file: ${e}`);
        }
      }
    }, 10000);
    
  } catch (error: any) {
    Logger.error(`Vdgai error: ${error.message}`);
    await api.sendMessage(
      `❌ Đã xảy ra lỗi: ${error.message || 'Unknown error'}`,
      threadID
    );
  }
}

vdgaiCommand.config = {
  name: 'vdgai',
  description: 'Gửi video gái random từ API',
  usage: '!vdgai',
  category: 'utility',
  cooldown: 10
};

