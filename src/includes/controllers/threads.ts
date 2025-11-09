import { DatabaseManager } from '../database';
import { Thread } from '../database/models';

export class ThreadController {
  constructor(private db: DatabaseManager) {}

  async getThread(threadID: string): Promise<Thread | undefined> {
    return this.db.getThread(threadID);
  }

  async createThread(threadID: string, name: string, members: string[]): Promise<Thread> {
    return this.db.createThread(threadID, name, members);
  }

  async updateSettings(threadID: string, settings: Partial<Thread['settings']>): Promise<void> {
    const thread = await this.getThread(threadID);
    if (thread) {
      this.db.updateThread(threadID, {
        settings: { ...thread.settings, ...settings }
      });
    }
  }

  async addBannedUser(threadID: string, userID: string): Promise<void> {
    const thread = await this.getThread(threadID);
    if (thread && !thread.settings.bannedUsers.includes(userID)) {
      this.db.updateThread(threadID, {
        settings: {
          ...thread.settings,
          bannedUsers: [...thread.settings.bannedUsers, userID]
        }
      });
    }
  }

  async removeBannedUser(threadID: string, userID: string): Promise<void> {
    const thread = await this.getThread(threadID);
    if (thread) {
      this.db.updateThread(threadID, {
        settings: {
          ...thread.settings,
          bannedUsers: thread.settings.bannedUsers.filter(id => id !== userID)
        }
      });
    }
  }

  async isUserBanned(threadID: string, userID: string): Promise<boolean> {
    const thread = await this.getThread(threadID);
    return thread ? thread.settings.bannedUsers.includes(userID) : false;
  }

  async toggleWelcome(threadID: string): Promise<void> {
    const thread = await this.getThread(threadID);
    if (thread) {
      this.db.updateThread(threadID, {
        settings: {
          ...thread.settings,
          welcome: !thread.settings.welcome
        }
      });
    }
  }

  async toggleGoodbye(threadID: string): Promise<void> {
    const thread = await this.getThread(threadID);
    if (thread) {
      this.db.updateThread(threadID, {
        settings: {
          ...thread.settings,
          goodbye: !thread.settings.goodbye
        }
      });
    }
  }

  async setPrefix(threadID: string, prefix: string): Promise<void> {
    const thread = await this.getThread(threadID);
    if (thread) {
      this.db.updateThread(threadID, {
        settings: {
          ...thread.settings,
          prefix
        }
      });
    }
  }
}

