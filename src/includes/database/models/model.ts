export interface User {
  id: string;
  name: string;
  money: number;
  exp: number;
  level: number;
  lastDaily?: number;
  lastWork?: number;
  createdAt: number;
  updatedAt: number;
}

export interface Thread {
  id: string;
  name: string;
  settings: ThreadSettings;
  members: string[];
  createdAt: number;
  updatedAt: number;
}

export interface ThreadSettings {
  welcome: boolean;
  goodbye: boolean;
  autoReply: boolean;
  prefix: string;
  bannedUsers: string[];
  mutedUsers: string[];
  adminOnly?: boolean; // Chế độ chỉ admin và quản trị viên nhóm mới dùng được lệnh
}

export interface Currency {
  name: string;
  symbol: string;
  exchangeRate: number;
}

