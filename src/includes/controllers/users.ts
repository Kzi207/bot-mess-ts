import { DatabaseManager } from '../database';
import { User } from '../database/models';

export class UserController {
  constructor(private db: DatabaseManager) {}

  async getUser(userID: string): Promise<User> {
    let user = this.db.getUser(userID);
    
    if (!user) {
      // User doesn't exist, create it
      user = this.db.createUser(userID, userID);
    }

    return user;
  }

  async addMoney(userID: string, amount: number): Promise<User> {
    const user = await this.getUser(userID);
    this.db.updateUser(userID, { money: user.money + amount });
    return this.getUser(userID);
  }

  async addExp(userID: string, exp: number): Promise<User> {
    const user = await this.getUser(userID);
    const newExp = user.exp + exp;
    const newLevel = Math.floor(newExp / 1000) + 1;
    
    this.db.updateUser(userID, {
      exp: newExp,
      level: newLevel > user.level ? newLevel : user.level
    });
    
    return this.getUser(userID);
  }

  async setDailyCooldown(userID: string): Promise<void> {
    this.db.updateUser(userID, { lastDaily: Date.now() });
  }

  async setWorkCooldown(userID: string): Promise<void> {
    this.db.updateUser(userID, { lastWork: Date.now() });
  }

  canDaily(userID: string): boolean {
    const user = this.db.getUser(userID);
    if (!user || !user.lastDaily) return true;
    
    const cooldown = 24 * 60 * 60 * 1000; // 24 hours
    return Date.now() - user.lastDaily > cooldown;
  }

  canWork(userID: string): boolean {
    const user = this.db.getUser(userID);
    if (!user || !user.lastWork) return true;
    
    const cooldown = 60 * 60 * 1000; // 1 hour
    return Date.now() - user.lastWork > cooldown;
  }

  async getTopUsers(limit: number = 10): Promise<User[]> {
    const users = this.db.db.prepare('SELECT * FROM users ORDER BY money DESC, exp DESC LIMIT ?').all(limit) as any[];
    return users.map(row => ({
      id: row.id,
      name: row.name,
      money: row.money,
      exp: row.exp,
      level: row.level,
      lastDaily: row.lastDaily,
      lastWork: row.lastWork,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    }));
  }
}

