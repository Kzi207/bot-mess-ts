import { API } from '../../utils/fca';
import { getAutoMsgSchedules, updateScheduleLastSent } from '../../modules/commands/Admin/automsg';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { createReadStream } from 'fs';
import { Logger } from '../../utils';
import { trackBotMessage } from './messageTracker';

let schedulerInterval: NodeJS.Timeout | null = null;
let apiInstance: API | null = null;

/**
 * Download video from URL and return file path
 */
async function downloadVideo(videoUrl: string): Promise<string> {
  const tempDir = path.join(process.cwd(), 'temp');
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }
  
  const fileName = `automsg_${Date.now()}.mp4`;
  const filePath = path.join(tempDir, fileName);
  
  try {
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
    
    return filePath;
  } catch (error) {
    Logger.error(`Error downloading video: ${error}`);
    throw error;
  }
}

/**
 * Send scheduled message with optional video
 */
async function sendScheduledMessage(schedule: AutoMessage): Promise<void> {
  if (!apiInstance) {
    Logger.error('API instance not initialized');
    return;
  }
  
  try {
    let attachment: any[] | undefined = undefined;
    
    // Download video if URL is provided
    if (schedule.videoUrl) {
      try {
        Logger.info(`Downloading video for schedule ${schedule.id}: ${schedule.videoUrl}`);
        const videoPath = await downloadVideo(schedule.videoUrl);
        attachment = [createReadStream(videoPath)];
        
        // Delete video after 5 minutes
        setTimeout(() => {
          if (fs.existsSync(videoPath)) {
            fs.unlinkSync(videoPath);
          }
        }, 5 * 60 * 1000);
      } catch (error: any) {
        Logger.error(`Failed to download video: ${error.message}`);
        // Continue without video if download fails
      }
    }
    
    // Send message
    const result = await apiInstance.sendMessage(
      {
        body: schedule.message,
        attachment: attachment
      },
      schedule.threadID
    );
    
    // Track message
    const messageID = (result as any)?.messageID || (result as any)?.id;
    if (messageID) {
      trackBotMessage(schedule.threadID, messageID);
    }
    
    // Update last sent time
    updateScheduleLastSent(schedule.id);
    
    Logger.info(`Sent scheduled message ${schedule.id} to thread ${schedule.threadID}`);
  } catch (error: any) {
    Logger.error(`Error sending scheduled message ${schedule.id}: ${error.message}`);
  }
}

/**
 * Check and send scheduled messages
 */
async function checkAndSendSchedules(): Promise<void> {
  try {
    const schedules = getAutoMsgSchedules();
    const now = Date.now();
    
    for (const schedule of schedules) {
      // Skip if not active
      if (!schedule.active) continue;
      
      // Check if it's time to send
      const timeSinceLastSent = schedule.lastSent ? now - schedule.lastSent : Infinity;
      const shouldSend = !schedule.lastSent || timeSinceLastSent >= schedule.interval;
      
      if (shouldSend) {
        await sendScheduledMessage(schedule);
        // Add small delay between messages
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
  } catch (error) {
    Logger.error(`Error in scheduler: ${error}`);
  }
}

/**
 * Start the auto message scheduler
 */
export function startAutoMessageScheduler(api: API): void {
  if (schedulerInterval) {
    Logger.warn('Auto message scheduler is already running');
    return;
  }
  
  apiInstance = api;
  
  // Check every minute
  schedulerInterval = setInterval(async () => {
    await checkAndSendSchedules();
  }, 60 * 1000);
  
  Logger.success('Auto message scheduler started (checking every 1 minute)');
  
  // Run immediately to check for schedules that should be sent now
  checkAndSendSchedules();
}

/**
 * Stop the auto message scheduler
 */
export function stopAutoMessageScheduler(): void {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
    apiInstance = null;
    Logger.info('Auto message scheduler stopped');
  }
}

