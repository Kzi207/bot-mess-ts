import { API } from '../utils/fca';
import { Logger } from '../utils';
import { DatabaseManager } from './database';
import { EventHandler } from './handle/handleEvent';

export function setupListeners(api: API, db: DatabaseManager): void {
  const eventHandler = new EventHandler(api, db);

  api.listenMqtt((err: Error | null, event: any) => {
    if (err) {
      Logger.error(`MQTT Error: ${err.message}`);
      return;
    }

    // Handle event
    eventHandler.handle(event);
  });

  Logger.success('Event listeners initialized');
}

