import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';
import fs from 'fs';
import path from 'path';

// Lazy load cheerio
let cheerio: any = null;
async function loadCheerio() {
  if (!cheerio) {
    try {
      cheerio = await import('cheerio');
    } catch (error) {
      throw new Error('cheerio package not installed. Run: npm install cheerio');
    }
  }
  return cheerio;
}

// Format time function
function formatVNTime(): { hour: number; minute: number; second: number } {
  try {
    // Try to use moment-timezone if available
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const moment = require('moment-timezone');
    const timeVN = moment().tz('Asia/Ho_Chi_Minh');
    return {
      hour: timeVN.hour(),
      minute: timeVN.minute(),
      second: timeVN.second()
    };
  } catch {
    // Fallback to native Date
    const now = new Date();
    const vnTime = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
    return {
      hour: vnTime.getHours(),
      minute: vnTime.getMinutes(),
      second: vnTime.getSeconds()
    };
  }
}

const dataDir = path.join(process.cwd(), 'data');
const dataPath = path.join(dataDir, 'auto_xổ_số.json');

// Ensure data directory exists
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Initialize data file if it doesn't exist
if (!fs.existsSync(dataPath)) {
  fs.writeFileSync(dataPath, JSON.stringify([], null, 2), 'utf-8');
}

function readEnabledThreads(): string[] {
  try {
    const data = fs.readFileSync(dataPath, 'utf-8');
    return JSON.parse(data) || [];
  } catch (error) {
    return [];
  }
}

function writeEnabledThreads(threads: string[]): void {
  try {
    fs.writeFileSync(dataPath, JSON.stringify(threads, null, 2), 'utf-8');
  } catch (error) {
    console.error('Error writing autoxs data:', error);
  }
}

function isEnabled(threadID: string): boolean {
  const threads = readEnabledThreads();
  return threads.includes(threadID);
}

function toggle(threadID: string): boolean {
  const threads = readEnabledThreads();
  const index = threads.indexOf(threadID);
  
  if (index !== -1) {
    threads.splice(index, 1);
    writeEnabledThreads(threads);
    return false; // Disabled
  } else {
    threads.push(threadID);
    writeEnabledThreads(threads);
    return true; // Enabled
  }
}

interface XSMNResult {
  name: string;
  results: Array<{
    giải: string;
    kết_quả: string[];
  }>;
}

interface XSMBData {
  [date: string]: {
    'Mã ĐB': string[];
    'ĐB': string[];
    'G.1': string[];
    'G.2': string[];
    'G.3': string[];
    'G.4': string[];
    'G.5': string[];
    'G.6': string[];
    'G.7': string[];
  };
}

async function xsmn(): Promise<XSMNResult[]> {
  try {
    const cheerio = await loadCheerio();
    const url = 'https://xsmn.mobi/';
    const response = await axios.get(url, { timeout: 20000 });
    const $ = cheerio.load(response.data);
    const _con = $('#load_kq_mn_0');
    
    const Names: string[] = [];
    const data: Array<{ giải: string; provinces: string[] }> = [];
    
    const headerRow = _con.find('table.extendable tbody tr.gr-yellow');
    headerRow.find('th').each((_: any, th: any) => {
      const provinceName = $(th).text().trim();
      if (provinceName && provinceName !== '') {
        Names.push(provinceName);
      }
    });
    
    _con.find('table.extendable tbody tr').each((_: any, row: any) => {
      const giải = $(row).find('td:first').text().trim();
      const provinces: string[] = [];
      
      if (giải) {
        $(row).find('td').each((_: any, td: any) => {
          const result = $(td).text().trim();
          if (result && result !== giải) {
            provinces.push(result);
          }
        });
        
        if (provinces.length > 0) {
          data.push({ giải, provinces });
        }
      }
    });
    
    const chunkMap: { [key: string]: number } = {
      'ĐB': 6, 'G1': 5, 'G2': 5, 'G3': 5, 'G4': 5,
      'G5': 4, 'G6': 4, 'G7': 3, 'G8': 2
    };
    
    const _kq = Names.map((i) => {
      const _data = data.map((item) => {
        const kqua = item.provinces[Names.indexOf(i)];
        const _split: string[] = [];
        const chunkSize = chunkMap[item.giải];
        
        if (chunkSize) {
          if (item.giải === 'G3') {
            _split.push(kqua.slice(0, chunkSize));
            _split.push(kqua.slice(chunkSize, chunkSize * 2));
          } else if (item.giải === 'G6') {
            _split.push(kqua.slice(0, chunkSize));
            _split.push(kqua.slice(chunkSize, chunkSize * 2));
            _split.push(kqua.slice(chunkSize * 2, chunkSize * 3));
          } else if (item.giải === 'G4') {
            for (let i = 0; i < 7; i++) {
              _split.push(kqua.slice(i * chunkSize, (i + 1) * chunkSize));
            }
          } else {
            _split.push(kqua.slice(0, chunkSize));
          }
        }
        
        return { giải: item.giải, kết_quả: _split };
      });
      
      return { name: i, results: _data };
    });
    
    return _kq;
  } catch (error: any) {
    console.error('Error fetching XSMN:', error);
    throw new Error(`Không thể lấy dữ liệu xổ số miền Nam: ${error.message}`);
  }
}

async function xsmb(): Promise<{ data: XSMBData }> {
  try {
    const cheerio = await loadCheerio();
    const url = 'https://xsmn.mobi/xsmb-xo-so-mien-bac.html';
    const response = await axios.get(url, { timeout: 20000 });
    const $ = cheerio.load(response.data);
    
    const dateText = $('div.title-bor a[title^="XSMB ngày"]').attr('title');
    let date = dateText ? dateText.replace('XSMB ngày ', '').trim() : 'Không tìm thấy ngày';
    
    const luyNgay = (dateString: string): string => {
      const date = new Date(dateString.split('-').reverse().join('-'));
      date.setDate(date.getDate() - 1); // Lùi 1 ngày
      const dd = String(date.getDate()).padStart(2, '0');
      const mm = String(date.getMonth() + 1).padStart(2, '0');
      const yyyy = date.getFullYear();
      return `${dd}-${mm}-${yyyy}`;
    };
    
    const data: XSMBData = {};
    const rows = $('table.kqmb tbody tr');
    let results: Array<{ giai: string; num: string[] }> = [];
    
    rows.each((_: any, element: any) => {
      const giai = $(element).find('td.txt-giai').text().trim();
      const num = $(element).find('td.v-giai span').map((i: number, el: any) => 
        $(el).text().trim()
      ).get();
      
      if (giai && num.length > 0) {
        results.push({ giai, num });
      }
      
      if (giai === 'G.7') {
        data[date] = results.reduce((acc: any, { giai, num }) => {
          if (!acc[giai]) acc[giai] = [];
          acc[giai] = [...acc[giai], ...num];
          return acc;
        }, {});
        
        date = luyNgay(date);
        results = [];
      }
    });
    
    if (results.length > 0) {
      data[date] = results.reduce((acc: any, { giai, num }) => {
        if (!acc[giai]) acc[giai] = [];
        acc[giai] = [...acc[giai], ...num];
        return acc;
      }, {});
    }
    
    return { data };
  } catch (error: any) {
    console.error('Error fetching XSMB:', error);
    return { data: {} };
  }
}

// Store message IDs that need reaction handling
const reactionMessages = new Map<string, string>(); // messageID -> threadID

/**
 * Handle reaction for XS results
 */
export async function handleAutoxsReaction(
  api: API,
  event: EventData
): Promise<boolean> {
  try {
    const { threadID, messageID } = event;
    
    // Check if this message is tracked for reaction
    if (!reactionMessages.has(messageID)) {
      return false; // Not an autoxs message
    }
    
    // Get XSMN data
    const data = await xsmn();
    
    const message = data.map(province => {
      const labels: { [key: string]: string } = {
        'ĐB': 'Giải Đặc Biệt',
        'G1': 'Giải Nhất',
        'G2': 'Giải Nhì',
        'G3': 'Giải Ba',
        'G4': 'Giải 4',
        'G5': 'Giải 5',
        'G6': 'Giải 6',
        'G7': 'Giải 7',
        'G8': 'Giải 8'
      };
      
      const resultLines = Object.entries(labels).map(([key, label]) => {
        const result = province.results.find(res => res.giải === key);
        return result ? `${label}: ${result.kết_quả.join(', ')}` : '';
      }).filter(line => line !== '').join('\n');
      
      return `Kết quả xổ số tỉnh ${province.name}:\n${resultLines}\n`;
    }).join('\n');
    
    await api.sendMessage(message, threadID);
    
    // Remove from tracking after handling
    reactionMessages.delete(messageID);
    
    return true;
  } catch (error: any) {
    console.error('Error in handleAutoxsReaction:', error);
    return false;
  }
}

// Track last sent time to avoid duplicate sends
let lastSentDate: string | null = null;

/**
 * Scheduler function - should be called from a scheduler
 */
export async function checkAndSendXSMB(api: API): Promise<void> {
  try {
    const time = formatVNTime();
    
    // Check if it's 18:32:00
    if (time.hour === 18 && time.minute === 32 && time.second === 0) {
      const { data } = await xsmb();
      const date = Object.keys(data)[0];
      
      if (!date || !data[date]) {
        return;
      }
      
      // Check if we already sent for this date
      if (lastSentDate === date) {
        return; // Already sent today
      }
      
      const _fd = data[date];
      const enabledThreads = readEnabledThreads();
      
      if (enabledThreads.length === 0) {
        return; // No threads enabled
      }
      
      const message = 
        `Kết quả xổ số Miền Bắc ngày: ${date}\n\n` +
        `Mã ĐB: ${_fd['Mã ĐB']?.[0]?.split('-').map((item: string) => item.trim()).join(' - ') || 'N/A'}\n` +
        `Giải ĐB: ${_fd['ĐB']?.join(', ') || 'N/A'}\n` +
        `Giải Nhất: ${_fd['G.1']?.join(', ') || 'N/A'}\n` +
        `Giải Nhì: ${_fd['G.2']?.join(', ') || 'N/A'}\n` +
        `Giải Ba: ${_fd['G.3']?.join(', ') || 'N/A'}\n` +
        `Giải 4: ${_fd['G.4']?.join(', ') || 'N/A'}\n` +
        `Giải 5: ${_fd['G.5']?.join(', ') || 'N/A'}\n` +
        `Giải 6: ${_fd['G.6']?.join(', ') || 'N/A'}\n` +
        `Giải 7: ${_fd['G.7']?.join(', ') || 'N/A'}\n\n` +
        `Thả cảm xúc vào tin nhắn này để xem xổ số miền nam\n`;
      
      for (const threadID of enabledThreads) {
        try {
          const result = await api.sendMessage(message, threadID);
          const messageID = (result as any)?.messageID || (result as any)?.id;
          
          if (messageID) {
            reactionMessages.set(messageID, threadID);
          }
          
          // Delay between messages
          await new Promise(resolve => setTimeout(resolve, 1000));
        } catch (error) {
          console.error(`Error sending XSMB to ${threadID}:`, error);
        }
      }
      
      // Mark as sent
      lastSentDate = date;
      
      // Reset after 24 hours (at midnight)
      setTimeout(() => {
        lastSentDate = null;
      }, 24 * 60 * 60 * 1000);
    }
  } catch (error: any) {
    console.error('Error in checkAndSendXSMB:', error);
  }
}

export default async function autoxsCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { threadID } = event;
    
    // Load config to check admin
    const configPath = path.join(process.cwd(), 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    
    // Check admin permission
    if (!config.admin.includes(event.senderID)) {
      return api.sendMessage('❌ Bạn không có quyền sử dụng lệnh này.', threadID);
    }
    
    const wasEnabled = isEnabled(threadID);
    const nowEnabled = toggle(threadID);
    
    const action = nowEnabled ? 'bật' : 'tắt';
    
    await api.sendMessage(
      `✅ Đã ${action} tự động gửi kết quả xổ số cho nhóm này.`,
      threadID
    );
  } catch (error: any) {
    console.error('Error in autoxs command:', error);
    await api.sendMessage(
      `❌ Đã có lỗi xảy ra: ${error.message || 'Unknown error'}`,
      event.threadID
    );
  }
}

autoxsCommand.config = {
  name: 'autoxs',
  description: 'Bật/tắt tự động gửi kết quả xổ số',
  usage: '!autoxs',
  category: 'nhóm',
  permissionLevel: 1, // Chỉ admin
  cooldown: 5
};

