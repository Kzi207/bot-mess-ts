import { API } from '../../utils/fca';
import { Logger } from '../../utils';
import { checkAndSendXSMB } from '../../modules/commands/Nhóm/autoxs';

let xsInterval: NodeJS.Timeout | null = null;
let apiInstance: API | null = null;

/**
 * Get current time in Vietnam timezone (UTC+7)
 */
function getVNTime(): { hour: number; minute: number; second: number } {
  try {
    // Try to use moment-timezone if available
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const moment = require('moment-timezone');
    const timeVN = moment().tz('Asia/Ho_Chi_Minh');
    return {
      hour: timeVN.hour(),
      minute: timeVN.minute(),
      second: timeVN.second()
    };
  } catch {
    // Fallback to native Date
    const now = new Date();
    const vnTime = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
    return {
      hour: vnTime.getHours(),
      minute: vnTime.getMinutes(),
      second: vnTime.getSeconds()
    };
  }
}

/**
 * Start the XS scheduler
 */
export function startXSScheduler(api: API): void {
  if (xsInterval) {
    Logger.warn('XS scheduler is already running');
    return;
  }
  
  apiInstance = api;
  
  // Check every second (for precise timing at 18:32:00)
  xsInterval = setInterval(async () => {
    if (apiInstance) {
      await checkAndSendXSMB(apiInstance);
    }
  }, 1000);
  
  Logger.success('XS scheduler started (checking every 1 second)');
}

/**
 * Stop the XS scheduler
 */
export function stopXSScheduler(): void {
  if (xsInterval) {
    clearInterval(xsInterval);
    xsInterval = null;
    apiInstance = null;
    Logger.info('XS scheduler stopped');
  }
}

