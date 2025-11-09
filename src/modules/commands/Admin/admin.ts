import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import { Config } from '../../../types';

export default async function adminCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  // Add admin functionality here
  await api.sendMessage('FB:fb.com/kzi207', event.threadID);
}

adminCommand.config = {
  name: 'admin',
  description: 'Admin panel',
  usage: '!admin',
  category: 'admin',
  adminOnly: true
};
