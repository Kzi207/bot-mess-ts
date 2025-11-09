import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import fs from 'fs';
import path from 'path';

const stickerList: string[] = [
  '8298114373607613','607944812984452','369239263222822','184571475493841','155887105126297','551710554864076','788171717923679','8298124896939894','1458999184131858','369239383222810','1598371140426188','1598410647088904','1649890685274233','1598405803756055','1598406790422623','1458993787465731','2041015329459274','1458994000799043','1458994024132374','2041011726126301','2041011836126290','041011389459668','2041021119458695','2041021119458695','1747085962269322','295920800855997','1747083702269548','369239263222822','184571475493841','155887105126297','551710554864076','788171717923679','1458999184131858','369239383222810','1598371140426188','1598410647088904','1330354587154466','1390600217908126','1390506597917488','785424208295600','629265523856431','1330354290487829','181834558976193','157616594731323','334220426780978','334196663450021','1598357893760846','1578941069102354','1330353857154539','1649890685274233','1598405803756055','1598406790422623','1458993787465731','2041015329459274','1458994000799043','1458994024132374','2041011726126301','2041011836126290','041011389459668','2041021119458695','1747085962269322','1747083702269548','483272161088794','1017524943189355','1138381244129430','1652591134767287'
];

interface ThreadSettings {
  [threadID: string]: 'on' | 'off';
}

const dataDir = path.join(process.cwd(), 'src', 'modules', 'commands', 'Admin', 'data');
const settingsPath = path.join(dataDir, 'atstk_threadSettings.json');

function readJsonSafe<T>(p: string, defaultValue: T): T {
  try {
    if (!fs.existsSync(p)) return defaultValue;
    const raw = fs.readFileSync(p, 'utf-8');
    return raw && raw.trim() ? JSON.parse(raw) : defaultValue;
  } catch (e) {
    return defaultValue;
  }
}

function saveJson(p: string, data: any): void {
  try {
    const dir = path.dirname(p);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(p, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e) {
    console.error('Error saving json:', e);
  }
}

let messageCount: Record<string, number> = {};

function getThreadSettings(): ThreadSettings {
  return readJsonSafe<ThreadSettings>(settingsPath, {});
}

function saveThreadSettings(settings: ThreadSettings): void {
  saveJson(settingsPath, settings);
}

function getRandomSticker(): string {
  const randomIndex = Math.floor(Math.random() * stickerList.length);
  return stickerList[randomIndex];
}

export async function handleEvent(api: API, event: EventData): Promise<void> {
  try {
    if (event.type !== 'message') return;
    const threadID = event.threadID;
    const settings = getThreadSettings();
    if (!settings[threadID] || settings[threadID] !== 'on') return;

    if (!messageCount[threadID]) messageCount[threadID] = 0;
    messageCount[threadID] += 1;

    if (messageCount[threadID] >= 10) {
      const stickerID = getRandomSticker();
      try {
        // prefer await style when available
        await api.sendMessage({ sticker: stickerID }, threadID);
      } catch (err) {
        // fallback to callback style
        try {
          // @ts-ignore
          api.sendMessage({ sticker: stickerID }, threadID, (error: any) => {
            if (error) console.error(error);
          });
        } catch (e) {
          console.error('Failed to send sticker:', e);
        }
      }
      messageCount[threadID] = 0;
    }
  } catch (error) {
    console.error('atstk handleEvent error:', error);
  }
}

export default async function atstkCommand(api: API, event: EventData, ctx: CommandContext): Promise<void> {
  try {
    const threadID = event.threadID;
    const { args } = ctx;
    const settings = getThreadSettings();

    if (args[0] === 'on') {
      settings[threadID] = 'on';
      saveThreadSettings(settings);
      await api.sendMessage('Đã bật tính năng gửi sticker ngẫu nhiên cho nhóm này.', threadID);
      return;
    }

    if (args[0] === 'off') {
      settings[threadID] = 'off';
      saveThreadSettings(settings);
      await api.sendMessage('Đã tắt tính năng gửi sticker ngẫu nhiên cho nhóm này.', threadID);
      return;
    }

    await api.sendMessage('Sử dụng lệnh: atstk on/off để bật hoặc tắt tính năng.', threadID);
  } catch (error) {
    console.error('atstk command error:', error);
    try {
      await api.sendMessage('⚠️ Đã xảy ra lỗi khi xử lý lệnh atstk.', event.threadID);
    } catch (e) {
      // ignore
    }
  }
}

(atstkCommand as any).config = {
  name: 'atstk',
  description: 'auto sticker',
  usage: 'atstk on/off',
  category: 'system',
  permissionLevel: 0,
  cooldown: 5,
};
