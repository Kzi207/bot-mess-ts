import { API } from '../../utils/fca';
import { Logger } from '../../utils';

export async function handleUnsend(api: API, event: any): Promise<void> {
  try {
    const { threadID, messageID } = event;

    Logger.debug(`Message unsent in thread ${threadID}: ${messageID}`);
    
    // Add custom unsend handling logic here
  } catch (error) {
    Logger.error(`Error handling unsend: ${error}`);
  }
}

