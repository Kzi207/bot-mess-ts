import { API } from '../../utils/fca';
import { EventData } from '../../types';
import fs from 'fs';
import path from 'path';

// Format time function (fallback if moment-timezone not available)
function formatTime(): string {
  try {
    // Try to use moment-timezone if available
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const moment = require('moment-timezone');
    return moment().tz('Asia/Ho_Chi_Minh').format('HH:mm:ss | DD/MM/YYYY');
  } catch {
    // Fallback to native Date
    const now = new Date();
    const vnTime = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
    const hours = String(vnTime.getHours()).padStart(2, '0');
    const minutes = String(vnTime.getMinutes()).padStart(2, '0');
    const seconds = String(vnTime.getSeconds()).padStart(2, '0');
    const day = String(vnTime.getDate()).padStart(2, '0');
    const month = String(vnTime.getMonth() + 1).padStart(2, '0');
    const year = vnTime.getFullYear();
    return `${hours}:${minutes}:${seconds} | ${day}/${month}/${year}`;
  }
}

interface AutoSetNameData {
  threadID: string;
  nameUser: string[];
}

const dataDir = path.join(process.cwd(), 'data');
const dataPath = path.join(dataDir, 'autosetname.json');

// Ensure data directory exists
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Initialize data file if it doesn't exist
if (!fs.existsSync(dataPath)) {
  fs.writeFileSync(dataPath, JSON.stringify([], null, 2), 'utf-8');
}

function readData(): AutoSetNameData[] {
  try {
    if (!fs.existsSync(dataPath)) return [];
    const raw = fs.readFileSync(dataPath, 'utf-8');
    return raw && raw.trim() ? JSON.parse(raw) : [];
  } catch (error) {
    return [];
  }
}

function writeData(data: AutoSetNameData[]): void {
  try {
    fs.writeFileSync(dataPath, JSON.stringify(data, null, 2), 'utf-8');
  } catch (error) {
    console.error('Error writing autosetname data:', error);
  }
}

function getThreadData(threadID: string): AutoSetNameData {
  const data = readData();
  let threadData = data.find(item => item.threadID === threadID);
  
  if (!threadData) {
    threadData = { threadID, nameUser: [] };
    data.push(threadData);
    writeData(data);
  }
  
  return threadData;
}

function updateThreadData(threadID: string, nameUser: string[]): void {
  const data = readData();
  const index = data.findIndex(item => item.threadID === threadID);
  
  if (index !== -1) {
    data[index].nameUser = nameUser;
  } else {
    data.push({ threadID, nameUser });
  }
  
  writeData(data);
}

/**
 * Handle log:subscribe event - auto set nickname for new members
 */
export async function handleAutoSetName(
  api: API,
  event: EventData
): Promise<void> {
  try {
    const { threadID, logMessageData } = event;
    
    if (!logMessageData || !logMessageData.addedParticipants) {
      return;
    }

    const memJoin = logMessageData.addedParticipants;
    const threadData = getThreadData(threadID);

    // If no name template is set, skip
    if (!threadData.nameUser || threadData.nameUser.length === 0) {
      return;
    }

    const setName = threadData.nameUser[0];

    for (const participant of memJoin) {
      const idUser = participant.userFbId || participant.id;
      const fullName = participant.fullName || participant.name || '';

      if (!idUser) continue;

      try {
        // Wait a bit between nickname changes to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 1000));

        // Format the nickname with placeholders
        const formattedName = setName
          .replace(/{name}/g, fullName)
          .replace(/{time}/g, formatTime());

        await api.changeNickname(formattedName, threadID, idUser);
        
        console.log(`✅ Đã đổi biệt danh cho ${fullName} (${idUser}) trong nhóm ${threadID}`);
      } catch (error: any) {
        console.error(`❌ Lỗi khi đổi biệt danh cho ${idUser}:`, error.message);
      }
    }
  } catch (error: any) {
    console.error('Error in handleAutoSetName:', error);
  }
}

/**
 * Command to manage auto set name settings
 */
export default async function autosetnameCommand(
  api: API,
  event: EventData,
  ctx: any
): Promise<void> {
  const { threadID, senderID } = event;
  const { args, db } = ctx;

  // Load config to check admin
  const configPath = path.join(process.cwd(), 'config.json');
  const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));

  // Check admin permission
  if (!config.admin.includes(senderID)) {
    return api.sendMessage('❌ Bạn không có quyền sử dụng lệnh này.', threadID);
  }

  const threadData = getThreadData(threadID);

  if (!args[1]) {
    // Show current settings
    if (threadData.nameUser.length === 0) {
      return api.sendMessage(
        '📋 Auto Set Name chưa được bật cho nhóm này.\n\n' +
        '💡 Cách sử dụng:\n' +
        `  • ${config.prefix}autosetname set <template>\n` +
        `    Ví dụ: ${config.prefix}autosetname set {name} || {time}\n` +
        `  • ${config.prefix}autosetname off - Tắt auto set name\n` +
        `  • ${config.prefix}autosetname status - Xem trạng thái\n\n` +
        '📝 Placeholders:\n' +
        '  • {name} - Tên người dùng\n' +
        '  • {time} - Thời gian tham gia (HH:mm:ss | DD/MM/YYYY)',
        threadID
      );
    }

    return api.sendMessage(
      `📋 Auto Set Name đang bật cho nhóm này.\n` +
      `📝 Template: ${threadData.nameUser[0]}\n\n` +
      `💡 Sử dụng ${config.prefix}autosetname off để tắt.`,
      threadID
    );
  }

  const action = args[1].toLowerCase();

  if (action === 'set') {
    const template = args.slice(2).join(' ');
    
    if (!template) {
      return api.sendMessage(
        `❌ Vui lòng nhập template!\n` +
        `📝 Ví dụ: ${config.prefix}autosetname set {name} || {time}`,
        threadID
      );
    }

    updateThreadData(threadID, [template]);
    
    return api.sendMessage(
      `✅ Đã bật Auto Set Name cho nhóm này!\n` +
      `📝 Template: ${template}\n\n` +
      `📋 Thành viên mới sẽ được đặt biệt danh theo template này.`,
      threadID
    );
  }

  if (action === 'off' || action === 'stop') {
    updateThreadData(threadID, []);
    
    return api.sendMessage(
      '✅ Đã tắt Auto Set Name cho nhóm này.',
      threadID
    );
  }

  if (action === 'status') {
    if (threadData.nameUser.length === 0) {
      return api.sendMessage('❌ Auto Set Name đang tắt cho nhóm này.', threadID);
    }

    return api.sendMessage(
      `📋 Auto Set Name: ✅ Đang bật\n` +
      `📝 Template: ${threadData.nameUser[0]}`,
      threadID
    );
  }

  return api.sendMessage(
    `❌ Lệnh không hợp lệ!\n\n` +
    `💡 Cách sử dụng:\n` +
    `  • ${config.prefix}autosetname set <template>\n` +
    `  • ${config.prefix}autosetname off\n` +
    `  • ${config.prefix}autosetname status`,
    threadID
  );
}

autosetnameCommand.config = {
  name: 'autosetname',
  description: 'Tự động set biệt danh cho thành viên mới tham gia nhóm',
  usage: '!autosetname [set <template>|off|status]',
  category: 'admin',
  permissionLevel: 1, // Chỉ admin
  cooldown: 5
};

