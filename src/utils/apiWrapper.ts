import { API } from './fca';
import { trackBotMessage } from '../includes/handle/messageTracker';

/**
 * Wrapper for API.sendMessage that automatically tracks bot messages
 */
export async function trackedSendMessage(
  api: API,
  message: any,
  threadID: string
): Promise<any> {
  try {
    const result = await api.sendMessage(message, threadID);
    
    // Extract messageID from result
    const messageID = (result as any)?.messageID || (result as any)?.id;
    
    if (messageID) {
      trackBotMessage(threadID, messageID);
    }
    
    return result;
  } catch (error) {
    throw error;
  }
}

/**
 * Create a wrapper API object with tracked sendMessage
 * Note: This is for future use if we want to completely wrap the API
 */
export function createTrackedAPI(api: API): API {
  const trackedAPI = Object.create(api);
  
  // Override sendMessage
  trackedAPI.sendMessage = async (message: any, threadID: string, callback?: any) => {
    const result = await api.sendMessage(message, threadID, callback);
    
    // Extract messageID
    const messageID = (result as any)?.messageID || (result as any)?.id;
    
    if (messageID) {
      trackBotMessage(threadID, messageID);
    }
    
    return result;
  };
  
  return trackedAPI;
}

