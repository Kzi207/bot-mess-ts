export interface Config {
  prefix: string;
  admin: string[];
  appStatePath: string;
  defaultLanguage: string;
  database: {
    path: string;
  };
  advancedProtection: boolean;
  cookieRefresh: boolean;
  autoRotateSession: boolean;
  randomUserAgent: boolean;
  geminiApiKey?: string;
  botName?: string;
  fca?: string; // Tên FCA library (mặc định: "biar-fca")
  unsendReaction?: string; // Icon reaction để thu hồi tin nhắn (mặc định: "😡")
  permissions?: {
    [userID: string]: string[]; // Array of permissions for each user
  };
}

export interface CommandContext {
  db: any;
  args: string[];
}

export interface EventData {
  body?: string;
  threadID: string;
  messageID: string;
  senderID: string;
  type: string;
  attachments?: any[];
  mentions?: any;
  messageReply?: any;
  [key: string]: any;
}

