import { API } from '../../utils/fca';
import { Logger } from '../../utils';

export async function handleNotification(api: API, event: any): Promise<void> {
  try {
    const { threadID, type, body } = event;

    Logger.debug(`Notification in thread ${threadID}: ${type}`);
    
    // Handle notifications (mentions, pokes, etc.)
    switch (type) {
      case 'poke':
        // Handle poke
        break;
      case 'mention':
        // Handle mention
        break;
      default:
        break;
    }
  } catch (error) {
    Logger.error(`Error handling notification: ${error}`);
  }
}

