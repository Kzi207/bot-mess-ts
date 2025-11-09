import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import fs from 'fs';
import path from 'path';

interface AntiSpamSettings {
  spamCount: number;
  spamTime: number; // milliseconds
  status: boolean;
}

interface UserSpamEntry {
  count: number;
  start: number;
}

const dataDir = path.join(process.cwd(), 'src', 'modules', 'commands', 'Admin', 'data');
const dataPath = path.join(dataDir, 'antispam.json');

function readJsonSafe<T extends Record<string, any>>(p: string, defaultValue: T = {} as T): T {
  try {
    if (!fs.existsSync(p)) return defaultValue;
    const raw = fs.readFileSync(p, 'utf-8');
    return raw && raw.trim() ? JSON.parse(raw) : defaultValue;
  } catch (e) {
    return defaultValue;
  }
}

// In-memory stores
let antiSpamStatus: Record<string, AntiSpamSettings> = {};
const usersSpam: Map<string, UserSpamEntry> = new Map();

function saveData(): void {
  try {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(dataPath, JSON.stringify(antiSpamStatus, null, 2), 'utf-8');
  } catch (error) {
    console.error('Error saving antispam data:', error);
  }
}

function loadData(): void {
  antiSpamStatus = readJsonSafe<Record<string, AntiSpamSettings>>(dataPath, {});
}

// Ensure data loaded at module init
loadData();

// Event handler that enforces antispam per-thread
export async function handleEvent(api: API, event: EventData): Promise<void> {
  try {
    const { threadID, senderID, type } = event;

    const settings = antiSpamStatus[threadID];
    if (!settings || !settings.status) return;

    if (type !== 'message' && type !== 'message_reply' && type !== 'message_sticker') return;

    let entry = usersSpam.get(senderID);
    if (!entry) {
      entry = { count: 0, start: Date.now() };
      usersSpam.set(senderID, entry);
    }

    entry.count++;

    if (Date.now() - entry.start > settings.spamTime) {
      entry.count = 1;
      entry.start = Date.now();
    }

    if (entry.count > settings.spamCount) {
      try {
        // Check bot admin
        const botID = api.getCurrentUserID();
        const threadInfo = await new Promise<any>((resolve, reject) => {
          api.getThreadInfo(threadID, (err: any, info: any) => (err ? reject(err) : resolve(info)));
        });

        if (!threadInfo.adminIDs?.some((a: any) => a.id === botID)) {
          await api.sendMessage('❌ Bot cần quyền Quản Trị Viên để kick thành viên spam.', threadID);
          return;
        }

  const userInfo = await api.getUserInfo(senderID);
  const userName = ((userInfo as any)?.[senderID]?.name) || 'Người dùng Facebook';

        await new Promise<void>((resolve, reject) => {
          // @ts-ignore callback style
          api.removeUserFromGroup(senderID, threadID, (err: any) => {
            if (err) reject(err);
            else resolve();
          });
        });

        await api.sendMessage(
          {
            body: `✅ Thành viên [ ${userName} ] đã bị kick do vượt quá ${settings.spamCount} tin nhắn trong ${Math.floor(settings.spamTime / 1000)} giây.`,
            mentions: [{ tag: `[${userName}]`, id: senderID }],
          },
          threadID
        );
      } catch (err) {
        console.error('Error kicking spammer:', err);
        try {
          await api.sendMessage('❌ Có lỗi khi kick thành viên spam. Hãy cấp quyền Quản Trị Viên cho bot', threadID);
        } catch (e) {
          // ignore
        }
      } finally {
        usersSpam.delete(senderID);
      }
    }
  } catch (error) {
    console.error('antispam handleEvent error:', error);
  }
}

// Main command (run)
export default async function antispamCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { threadID } = event;
    const { args } = ctx;

    // Check bot admin
    const botID = api.getCurrentUserID();
    const threadInfo: any = await new Promise((resolve, reject) => {
      api.getThreadInfo(threadID, (err: any, info: any) => (err ? reject(err) : resolve(info)));
    });

    if (!threadInfo.adminIDs?.some((a: any) => a.id === botID)) {
      await api.sendMessage('Bot cần quyền Quản Trị Viên để sử dụng tính năng này.', threadID);
      return;
    }

    const cmd = (args[0] || '').toLowerCase();

    switch (cmd) {
      case 'set': {
        const spamCount = parseInt(args[1], 10);
        const spamTimeInSeconds = parseInt(args[2], 10);

        if (!spamCount || !spamTimeInSeconds) {
          await api.sendMessage('Vui lòng cung cấp Tin Nhắn và Thời Gian hợp lệ', threadID);
          return;
        }

        antiSpamStatus[threadID] = {
          spamCount,
          spamTime: spamTimeInSeconds * 1000,
          status: false,
        };

        saveData();
        await api.sendMessage(
          `✅ Đã cài đặt chống spam:\n- Số tin nhắn: ${spamCount}\n- Thời gian: ${spamTimeInSeconds} giây\nDùng 'antispam on' để bật chế độ chống spam.`,
          threadID
        );
        break;
      }

      case 'on': {
        if (!antiSpamStatus[threadID]) {
          await api.sendMessage("❌ Vui lòng cài đặt thông số dùng 'antispam set <tin_nhắn> <giây>'", threadID);
          return;
        }

        antiSpamStatus[threadID].status = true;
        saveData();
        await api.sendMessage('🔒 Đã bật chế độ chống spam.', threadID);
        break;
      }

      case 'off': {
        if (antiSpamStatus[threadID]) {
          antiSpamStatus[threadID].status = false;
          saveData();
          await api.sendMessage('🔓 Đã tắt chế độ chống spam.', threadID);
        } else {
          await api.sendMessage('❌ Chế độ chống spam chưa được thiết lập!!!', threadID);
        }
        break;
      }

      default: {
        await api.sendMessage(
          `📖 Hướng dẫn sử dụng:\n- Bật: antispam on\n- Tắt: antispam off\n- Cài đặt: antispam set <tin_nhắn> <giây> (ví dụ: antispam set 5 10)`,
          threadID
        );
      }
    }
  } catch (error) {
    console.error('antispam command error:', error);
    try {
      await api.sendMessage('⚠️ Đã xảy ra lỗi khi xử lý lệnh antispam.', event.threadID);
    } catch (e) {
      // ignore
    }
  }
}

// Command metadata
(antispamCommand as any).config = {
  name: 'antispam',
  description: 'Tự động kick người dùng khi spam trong nhóm',
  usage: 'antispam',
  category: 'admin',
  permissionLevel: 1,
  cooldown: 5
};
