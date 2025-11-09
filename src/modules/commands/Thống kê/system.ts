import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';

// Lazy load systeminformation
let systeminformation: any = null;
let pidusageFn: any = null;

async function loadSystemInfo() {
  if (!systeminformation) {
    try {
      systeminformation = await import('systeminformation');
    } catch (error) {
      throw new Error('systeminformation package not installed. Run: npm install systeminformation');
    }
  }
  return systeminformation;
}

function loadPidUsage() {
  if (!pidusageFn) {
    try {
      // pidusage is a CommonJS module, use require
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      pidusageFn = require('pidusage');
    } catch (error) {
      throw new Error('pidusage package not installed. Run: npm install pidusage');
    }
  }
  return pidusageFn;
}

function byte2mb(bytes: number): string {
  const units = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
  let l = 0;
  let n = parseInt(String(bytes), 10) || 0;
  while (n >= 1024 && ++l) {
    n = n / 1024;
  }
  return `${n.toFixed(n < 10 && l > 0 ? 1 : 0)}${units[l]}`;
}

export default async function systemCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { threadID } = event;
  const timeStart = Date.now();

  try {
    // Load required modules
    const si = await loadSystemInfo();
    const pidUsage = loadPidUsage();

    const {
      cpu,
      graphics,
      time,
      cpuTemperature,
      currentLoad,
      memLayout,
      diskLayout,
      mem,
      osInfo
    } = si;

    // Get process usage - pidusage is a function that takes pid and returns promise
    let pidusageData: any = null;
    try {
      pidusageData = await pidUsage(process.pid);
    } catch (error) {
      console.warn('Could not get pidusage data:', error);
      pidusageData = { cpu: 0, memory: 0 };
    }

    // Get system information
    const { manufacturer, brand, speedMax, physicalCores, cores } = await cpu();
    const gpu = await graphics();
    const { main: mainTemp } = await cpuTemperature();
    const { currentLoad: load } = await currentLoad();
    const { uptime } = await time();
    const diskInfo = await diskLayout();
    const memInfo = await memLayout();
    const { total: totalMem, available: availableMem } = await mem();
    const { platform: OSPlatform, build: OSBuild } = await osInfo();

    // Format uptime
    let hours = Math.floor(uptime / (60 * 60));
    let minutes = Math.floor((uptime % (60 * 60)) / 60);
    let seconds = Math.floor(uptime % 60);

    const hoursStr = hours < 10 ? `0${hours}` : String(hours);
    const minutesStr = minutes < 10 ? `0${minutes}` : String(minutes);
    const secondsStr = seconds < 10 ? `0${seconds}` : String(seconds);

    // Get GPU info
    const gpuName = gpu.controllers?.[0]?.model || 'N/A';
    const gpuVendor = gpu.controllers?.[0]?.vendor || 'N/A';
    const gpuVRAM = gpu.controllers?.[0]?.vram || 'N/A';

    // Format disk info
    const disk: string[] = [];
    let i = 1;
    for (const singleDisk of diskInfo) {
      disk.push(
        `==== 「 DISK ${i++} 」 ====\n` +
        `Name: ${singleDisk.name || 'N/A'}\n` +
        `Type: ${singleDisk.interfaceType || 'N/A'}\n` +
        `Size: ${byte2mb(singleDisk.size || 0)}\n` +
        `Temperature: ${singleDisk.temperature || 'N/A'}°C`
      );
    }

    // Build message
    let message = '==== 「 CPU 」 ====\n';
    message += `CPU Model: ${manufacturer || 'N/A'} ${brand || 'N/A'} ${speedMax || 'N/A'}GHz\n`;
    message += `Cores: ${physicalCores || 'N/A'}\n`;
    message += `Threads: ${cores || 'N/A'}\n`;
    message += `Temperature: ${mainTemp || 'N/A'}°C\n`;
    message += `Load: ${load ? load.toFixed(1) : 'N/A'}%\n`;
    message += `Node usage: ${pidusageData?.cpu ? pidusageData.cpu.toFixed(1) : 'N/A'}%\n`;
    
    message += '==== 「 GPU 」 ====\n';
    message += `GPU Model: ${gpuName}\n`;
    message += `Brand: ${gpuVendor}\n`;
    message += `Vram: ${gpuVRAM}\n`;
    
    message += '==== 「 MEMORY 」 ====\n';
    message += `Size: ${memInfo?.[0]?.size ? byte2mb(memInfo[0].size) : 'N/A'}\n`;
    message += `Type: ${memInfo?.[0]?.type || 'N/A'}\n`;
    message += `Total: ${byte2mb(totalMem || 0)}\n`;
    message += `Available: ${byte2mb(availableMem || 0)}\n`;
    message += `Node usage: ${pidusageData?.memory ? byte2mb(pidusageData.memory) : 'N/A'}\n`;
    
    if (disk.length > 0) {
      message += disk.join('\n') + '\n';
    }
    
    message += '==== 「 OS 」 ====\n';
    message += `Platform: ${OSPlatform || 'N/A'}\n`;
    message += `Build: ${OSBuild || 'N/A'}\n`;
    message += `Uptime: ${hoursStr}:${minutesStr}:${secondsStr}\n`;
    message += `Ping: ${Date.now() - timeStart}ms`;

    await api.sendMessage(message, threadID);
  } catch (error: any) {
    console.error('System command error:', error);
    
    let errorMessage = '❌ Đã có lỗi xảy ra khi lấy thông tin hệ thống!\n\n';
    
    if (error.message?.includes('not installed')) {
      errorMessage += `💡 ${error.message}\n`;
      errorMessage += '📦 Cần cài đặt: npm install systeminformation pidusage';
    } else {
      errorMessage += `📝 Chi tiết: ${error.message || 'Unknown error'}`;
    }
    
    await api.sendMessage(errorMessage, threadID);
  }
}

systemCommand.config = {
  name: 'system',
  description: 'Xem thông tin phần cứng mà bot đang sử dụng',
  usage: '!system',
  category: 'thống kê',
  permissionLevel: 3, // Tất cả mọi người
  cooldown: 5
};

