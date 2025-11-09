import { API } from '../../utils/fca';
import { Logger } from '../../utils';
import { DatabaseManager } from '../database';
import { replyHandlerRegistry } from './replyHandlerRegistry';

export async function handleReply(api: API, db: DatabaseManager, event: any): Promise<void> {
  try {
    const { threadID, messageReply } = event;

    // Handle reply events
    if (messageReply) {
      Logger.debug(`Reply received in thread ${threadID}`);
      
      // Process reply through all registered handlers
      const handled = await replyHandlerRegistry.processReply(api, event, db);
      
      if (handled) {
        return; // Reply handled by one of the handlers
      }
      
      // If no handler processed it, it's an unhandled reply
      Logger.debug(`Unhandled reply in thread ${threadID}`);
    }
  } catch (error) {
    Logger.error(`Error handling reply: ${error}`);
  }
}

