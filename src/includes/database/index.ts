
import Database from 'better-sqlite3';
import { User, Thread, Currency } from './models';


export class DatabaseManager {
  public db: Database.Database;

  constructor(dbPath: string = './database.db') {
    this.db = new Database(dbPath);
    console.log('Database initialized');
    this.init();
  }

  private init(): void {
    // Create tables
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        money INTEGER DEFAULT 0,
        exp INTEGER DEFAULT 0,
        level INTEGER DEFAULT 1,
        lastDaily INTEGER,
        lastWork INTEGER,
        createdAt INTEGER DEFAULT (unixepoch()),
        updatedAt INTEGER DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS threads (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        settings TEXT NOT NULL,
        members TEXT NOT NULL,
        createdAt INTEGER DEFAULT (unixepoch()),
        updatedAt INTEGER DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS currencies (
        name TEXT PRIMARY KEY,
        symbol TEXT NOT NULL,
        exchangeRate REAL NOT NULL
      );

      CREATE TABLE IF NOT EXISTS message_stats (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        userID TEXT NOT NULL,
        threadID TEXT NOT NULL,
        weekStart INTEGER NOT NULL,
        messageCount INTEGER DEFAULT 0,
        createdAt INTEGER DEFAULT (unixepoch()),
        updatedAt INTEGER DEFAULT (unixepoch()),
        UNIQUE(userID, threadID, weekStart)
      );

      CREATE TABLE IF NOT EXISTS user_interactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        userID TEXT NOT NULL,
        threadID TEXT NOT NULL,
        messageCount INTEGER DEFAULT 0,
        level INTEGER DEFAULT 1,
        createdAt INTEGER DEFAULT (unixepoch()),
        updatedAt INTEGER DEFAULT (unixepoch()),
        UNIQUE(userID, threadID)
      );

      CREATE INDEX IF NOT EXISTS idx_users_money ON users(money);
      CREATE INDEX IF NOT EXISTS idx_users_exp ON users(exp);
      CREATE INDEX IF NOT EXISTS idx_users_level ON users(level);
      CREATE INDEX IF NOT EXISTS idx_message_stats_user_thread_week ON message_stats(userID, threadID, weekStart);
      CREATE INDEX IF NOT EXISTS idx_user_interactions_user_thread ON user_interactions(userID, threadID);
    `);
  }

  // User methods
  getUser(id: string): User | undefined {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    return row ? this.deserializeUser(row as any) : undefined;
  }

  createUser(id: string, name: string): User {
    const user: User = {
      id,
      name,
      money: 0,
      exp: 0,
      level: 1,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    this.db.prepare(`
      INSERT OR REPLACE INTO users (id, name, money, exp, level, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      user.id,
      user.name,
      user.money,
      user.exp,
      user.level,
      user.createdAt,
      user.updatedAt
    );

    return user;
  }

  updateUser(id: string, updates: Partial<User>): void {
    const setClauses: string[] = [];
    const values: any[] = [];

    Object.entries(updates).forEach(([key, value]) => {
      if (key !== 'id' && value !== undefined) {
        setClauses.push(`${key} = ?`);
        values.push(value);
      }
    });

    if (setClauses.length > 0) {
      setClauses.push('updatedAt = ?');
      values.push(Date.now());
      values.push(id);

      this.db.prepare(`
        UPDATE users SET ${setClauses.join(', ')} WHERE id = ?
      `).run(...values);
    }
  }

  // Thread methods
  getThread(id: string): Thread | undefined {
    const row = this.db.prepare('SELECT * FROM threads WHERE id = ?').get(id);
    return row ? this.deserializeThread(row as any) : undefined;
  }

  createThread(id: string, name: string, members: string[]): Thread {
    const thread: Thread = {
      id,
      name,
      settings: {
        welcome: true,
        goodbye: true,
        autoReply: false,
        prefix: '!',
        bannedUsers: [],
        mutedUsers: []
      },
      members,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    this.db.prepare(`
      INSERT OR REPLACE INTO threads (id, name, settings, members, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      thread.id,
      thread.name,
      JSON.stringify(thread.settings),
      JSON.stringify(thread.members),
      thread.createdAt,
      thread.updatedAt
    );

    return thread;
  }

  updateThread(id: string, updates: Partial<Thread>): void {
    const setClauses: string[] = [];
    const values: any[] = [];

    Object.entries(updates).forEach(([key, value]) => {
      if (key !== 'id' && value !== undefined) {
        setClauses.push(`${key} = ?`);
        values.push(key === 'settings' || key === 'members' ? JSON.stringify(value) : value);
      }
    });

    if (setClauses.length > 0) {
      setClauses.push('updatedAt = ?');
      values.push(Date.now());
      values.push(id);

      this.db.prepare(`
        UPDATE threads SET ${setClauses.join(', ')} WHERE id = ?
      `).run(...values);
    }
  }

  // Currency methods
  getCurrencies(): Currency[] {
    const rows = this.db.prepare('SELECT * FROM currencies').all() as any[];
    return rows.map(row => ({
      name: row.name,
      symbol: row.symbol,
      exchangeRate: row.exchangeRate
    }));
  }

  createCurrency(currency: Currency): void {
    this.db.prepare(`
      INSERT OR REPLACE INTO currencies (name, symbol, exchangeRate)
      VALUES (?, ?, ?)
    `).run(currency.name, currency.symbol, currency.exchangeRate);
  }

  // Message stats methods
  incrementMessageCount(userID: string, threadID: string): void {
    // Tính tuần hiện tại (bắt đầu từ thứ 2)
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0 = Chủ nhật, 1 = Thứ 2, ...
    const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1; // Số ngày để về thứ 2
    const monday = new Date(now);
    monday.setDate(now.getDate() - daysToMonday);
    monday.setHours(0, 0, 0, 0);
    const weekStart = Math.floor(monday.getTime() / 1000); // Unix timestamp

    // Tăng message count
    const existing = this.db.prepare(`
      SELECT messageCount FROM message_stats 
      WHERE userID = ? AND threadID = ? AND weekStart = ?
    `).get(userID, threadID, weekStart) as { messageCount: number } | undefined;

    if (existing) {
      this.db.prepare(`
        UPDATE message_stats 
        SET messageCount = messageCount + 1, updatedAt = ?
        WHERE userID = ? AND threadID = ? AND weekStart = ?
      `).run(Date.now(), userID, threadID, weekStart);
    } else {
      this.db.prepare(`
        INSERT INTO message_stats (userID, threadID, weekStart, messageCount, createdAt, updatedAt)
        VALUES (?, ?, ?, 1, ?, ?)
      `).run(userID, threadID, weekStart, Date.now(), Date.now());
    }
  }

  getMessageCount(userID: string, threadID: string): number {
    // Tính tuần hiện tại
    const now = new Date();
    const dayOfWeek = now.getDay();
    const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const monday = new Date(now);
    monday.setDate(now.getDate() - daysToMonday);
    monday.setHours(0, 0, 0, 0);
    const weekStart = Math.floor(monday.getTime() / 1000);

    const row = this.db.prepare(`
      SELECT messageCount FROM message_stats 
      WHERE userID = ? AND threadID = ? AND weekStart = ?
    `).get(userID, threadID, weekStart) as { messageCount: number } | undefined;

    return row?.messageCount || 0;
  }

  getUsersBelowThreshold(threadID: string, threshold: number): Array<{ userID: string; messageCount: number }> {
    // Tính tuần hiện tại
    const now = new Date();
    const dayOfWeek = now.getDay();
    const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const monday = new Date(now);
    monday.setDate(now.getDate() - daysToMonday);
    monday.setHours(0, 0, 0, 0);
    const weekStart = Math.floor(monday.getTime() / 1000);

    // Lấy tất cả người có messageCount < threshold (bao gồm cả = 0 nếu threshold > 0)
    const rows = this.db.prepare(`
      SELECT userID, messageCount FROM message_stats 
      WHERE threadID = ? AND weekStart = ? AND messageCount < ?
    `).all(threadID, weekStart, threshold) as Array<{ userID: string; messageCount: number }>;

    return rows;
  }

  // User interactions methods (tổng số tin nhắn, không theo tuần)
  incrementInteractionCount(userID: string, threadID: string, userName?: string): void {
    // Tính level từ số tin nhắn (công thức: level = floor(sqrt(messageCount / 50)) + 1)
    // Ví dụ: 0 tin = level 1, 50 tin = level 2, 200 tin = level 3, 450 tin = level 4, ...
    const calculateLevel = (messageCount: number): number => {
      return Math.max(1, Math.floor(Math.sqrt(messageCount / 50)) + 1);
    };

    // Kiểm tra xem đã có record chưa
    const existing = this.db.prepare(`
      SELECT messageCount FROM user_interactions 
      WHERE userID = ? AND threadID = ?
    `).get(userID, threadID) as { messageCount: number } | undefined;

    const newMessageCount = existing ? existing.messageCount + 1 : 1;
    const newLevel = calculateLevel(newMessageCount);

    if (existing) {
      // Cập nhật
      this.db.prepare(`
        UPDATE user_interactions 
        SET messageCount = ?, level = ?, updatedAt = ?
        WHERE userID = ? AND threadID = ?
      `).run(newMessageCount, newLevel, Date.now(), userID, threadID);
    } else {
      // Tạo mới
      this.db.prepare(`
        INSERT INTO user_interactions (userID, threadID, messageCount, level, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(userID, threadID, newMessageCount, newLevel, Date.now(), Date.now());
    }

    // Cập nhật tên user trong bảng users nếu có
    if (userName) {
      const user = this.getUser(userID);
      if (!user) {
        this.createUser(userID, userName);
      } else if (user.name !== userName) {
        this.updateUser(userID, { name: userName });
      }
    }
  }

  getUserInteraction(userID: string, threadID: string): { messageCount: number; level: number } | null {
    const row = this.db.prepare(`
      SELECT messageCount, level FROM user_interactions 
      WHERE userID = ? AND threadID = ?
    `).get(userID, threadID) as { messageCount: number; level: number } | undefined;

    if (row) {
      return { messageCount: row.messageCount, level: row.level };
    }

    // Nếu chưa có, trả về giá trị mặc định
    return { messageCount: 0, level: 1 };
  }

  getAllUserInteractions(threadID: string): Array<{ userID: string; messageCount: number; level: number }> {
    const rows = this.db.prepare(`
      SELECT userID, messageCount, level FROM user_interactions 
      WHERE threadID = ?
      ORDER BY messageCount DESC
    `).all(threadID) as Array<{ userID: string; messageCount: number; level: number }>;

    return rows;
  }

  private deserializeUser(row: any): User {
    return {
      id: row.id,
      name: row.name,
      money: row.money,
      exp: row.exp,
      level: row.level,
      lastDaily: row.lastDaily,
      lastWork: row.lastWork,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    };
  }

  private deserializeThread(row: any): Thread {
    // Parse settings with fallback
    let settings;
    try {
      settings = row.settings && row.settings.trim()
        ? JSON.parse(row.settings)
        : {
          welcome: true,
          goodbye: true,
          autoReply: false,
          prefix: '!',
          bannedUsers: [],
          mutedUsers: []
        };
    } catch (e) {
      settings = {
        welcome: true,
        goodbye: true,
        autoReply: false,
        prefix: '!',
        bannedUsers: [],
        mutedUsers: []
      };
    }

    // Parse members with fallback
    let members;
    try {
      members = row.members && row.members.trim()
        ? JSON.parse(row.members)
        : [];
    } catch (e) {
      members = [];
    }

    return {
      id: row.id,
      name: row.name,
      settings,
      members,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    };
  }

  close(): void {
    this.db.close();
  }
}

