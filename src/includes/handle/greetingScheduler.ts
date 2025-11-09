import { API } from '../../utils/fca';
import { getGreetingConfigs, updateGreetingLastSent, getGreetingMessage } from '../../modules/commands/auto/loichuc';
import { Logger } from '../../utils';
import { trackBotMessage } from './messageTracker';

let greetingInterval: NodeJS.Timeout | null = null;
let apiInstance: API | null = null;

/**
 * Get current time in Vietnam timezone (UTC+7)
 */
function getVNTime(): Date {
  const now = new Date();
  const utc = now.getTime() + (now.getTimezoneOffset() * 60 * 1000);
  const vnTime = new Date(utc + (7 * 60 * 60 * 1000)); // UTC+7
  return vnTime;
}

/**
 * Parse time string (HH:mm) to minutes since midnight
 */
function timeToMinutes(timeStr: string): number {
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
}

/**
 * Get current time in minutes since midnight (VN time)
 */
function getCurrentMinutes(): number {
  const vnTime = getVNTime();
  return vnTime.getHours() * 60 + vnTime.getMinutes();
}

/**
 * Check if current time matches scheduled time (within 1 minute tolerance)
 */
function shouldSendGreeting(scheduledTime: string, lastSent?: number): boolean {
  const currentMinutes = getCurrentMinutes();
  const scheduledMinutes = timeToMinutes(scheduledTime);
  const tolerance = 1; // 1 minute tolerance
  
  // Check if current time is within tolerance of scheduled time
  const timeDiff = Math.abs(currentMinutes - scheduledMinutes);
  if (timeDiff > tolerance) return false;
  
  // Check if we already sent today
  if (lastSent) {
    const lastSentDate = new Date(lastSent);
    const lastSentVN = new Date(lastSentDate.getTime() + (7 * 60 * 60 * 1000)); // Convert to VN time
    const vnTime = getVNTime();
    
    // Check if last sent was today (in VN timezone)
    if (
      lastSentVN.getUTCFullYear() === vnTime.getUTCFullYear() &&
      lastSentVN.getUTCMonth() === vnTime.getUTCMonth() &&
      lastSentVN.getUTCDate() === vnTime.getUTCDate()
    ) {
      return false; // Already sent today
    }
  }
  
  return true;
}

/**
 * Check and send greetings
 */
async function checkAndSendGreetings(): Promise<void> {
  if (!apiInstance) {
    return;
  }
  
  try {
    const configs = getGreetingConfigs();
    const now = Date.now();
    
    for (const threadID in configs) {
      const config = configs[threadID];
      
      if (!config.enabled) continue;
      
      // Check morning greeting
      if (config.morningEnabled && config.morningTime) {
          if (shouldSendGreeting(config.morningTime, config.lastSent?.morning)) {
            const message = getGreetingMessage(threadID, 'morning');
            if (message) {
              try {
                const result = await apiInstance.sendMessage(message, threadID);
                const messageID = (result as any)?.messageID || (result as any)?.id;
                if (messageID) {
                  trackBotMessage(threadID, messageID);
                }
                updateGreetingLastSent(threadID, 'morning');
                Logger.info(`Sent morning greeting to thread ${threadID}`);
                await new Promise(resolve => setTimeout(resolve, 1000)); // Delay between messages
              } catch (error: any) {
                Logger.error(`Error sending morning greeting to ${threadID}: ${error.message}`);
              }
            }
          }
      }
      
      // Check afternoon greeting
      if (config.afternoonEnabled && config.afternoonTime) {
          if (shouldSendGreeting(config.afternoonTime, config.lastSent?.afternoon)) {
            const message = getGreetingMessage(threadID, 'afternoon');
            if (message) {
              try {
                const result = await apiInstance.sendMessage(message, threadID);
                const messageID = (result as any)?.messageID || (result as any)?.id;
                if (messageID) {
                  trackBotMessage(threadID, messageID);
                }
                updateGreetingLastSent(threadID, 'afternoon');
                Logger.info(`Sent afternoon greeting to thread ${threadID}`);
                await new Promise(resolve => setTimeout(resolve, 1000)); // Delay between messages
              } catch (error: any) {
                Logger.error(`Error sending afternoon greeting to ${threadID}: ${error.message}`);
              }
            }
          }
      }
      
      // Check evening greeting
      if (config.eveningEnabled && config.eveningTime) {
          if (shouldSendGreeting(config.eveningTime, config.lastSent?.evening)) {
            const message = getGreetingMessage(threadID, 'evening');
            if (message) {
              try {
                const result = await apiInstance.sendMessage(message, threadID);
                const messageID = (result as any)?.messageID || (result as any)?.id;
                if (messageID) {
                  trackBotMessage(threadID, messageID);
                }
                updateGreetingLastSent(threadID, 'evening');
                Logger.info(`Sent evening greeting to thread ${threadID}`);
                await new Promise(resolve => setTimeout(resolve, 1000)); // Delay between messages
              } catch (error: any) {
                Logger.error(`Error sending evening greeting to ${threadID}: ${error.message}`);
              }
            }
          }
      }
    }
  } catch (error) {
    Logger.error(`Error in greeting scheduler: ${error}`);
  }
}

/**
 * Start the greeting scheduler
 */
export function startGreetingScheduler(api: API): void {
  if (greetingInterval) {
    Logger.warn('Greeting scheduler is already running');
    return;
  }
  
  apiInstance = api;
  
  // Check every minute
  greetingInterval = setInterval(async () => {
    await checkAndSendGreetings();
  }, 60 * 1000);
  
  Logger.success('Greeting scheduler started (checking every 1 minute)');
  
  // Run immediately to check for greetings that should be sent now
  checkAndSendGreetings();
}

/**
 * Stop the greeting scheduler
 */
export function stopGreetingScheduler(): void {
  if (greetingInterval) {
    clearInterval(greetingInterval);
    greetingInterval = null;
    apiInstance = null;
    Logger.info('Greeting scheduler stopped');
  }
}

