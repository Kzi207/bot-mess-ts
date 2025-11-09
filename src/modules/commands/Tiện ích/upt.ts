import os from "os";
import { performance } from "perf_hooks";
import { execSync } from "child_process";
import { API } from "../../../utils/fca";
import { EventData, CommandContext, Config } from "../../../types";
import fs from "fs";
import path from "path";
import { ThreadController } from "../../../includes/controllers/threads";

// 🧮 Định dạng dung lượng (RAM/Disk)
function formatBytes(bytes: number): string {
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  if (bytes === 0) return "0 B";
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return (bytes / Math.pow(1024, i)).toFixed(2) + " " + sizes[i];
}

// 💽 Lấy thông tin ổ đĩa
function getDiskUsage(): { total: number; used: number; free: number } {
  try {
    if (os.platform() === "win32") {
      const output = execSync("wmic logicaldisk get size,freespace,caption")
        .toString()
        .trim()
        .split("\n")[1]
        .trim()
        .split(/\s+/);
      const free = parseInt(output[1]);
      const total = parseInt(output[2]);
      return { total, used: total - free, free };
    } else {
      const output = execSync("df -k / | tail -1").toString().split(/\s+/);
      const total = parseInt(output[1]) * 1024;
      const used = parseInt(output[2]) * 1024;
      const free = parseInt(output[3]) * 1024;
      return { total, used, free };
    }
  } catch {
    return { total: 0, used: 0, free: 0 };
  }
}

export default async function uptCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const start = performance.now();
    const ping = (performance.now() - start).toFixed(2);

    // Uptime
    const uptime = process.uptime();
    const hours = Math.floor(uptime / 3600);
    const minutes = Math.floor((uptime % 3600) / 60);
    const seconds = Math.floor(uptime % 60);

    // Giờ Việt Nam
    const now = new Date();
    const vnTime = now.toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour12: false,
    });

    const startTime = new Date(now.getTime() - uptime * 1000).toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour12: false,
    });

    // OS + CPU
    const platform = os.platform();
    const release = os.release();
    const osName =
      platform === "win32"
        ? "Windows"
        : platform === "linux"
        ? "Linux"
        : platform === "darwin"
        ? "macOS"
        : platform;
    const cpus = os.cpus();
    const cpuModel = cpus[0].model;
    const cpuCores = cpus.length;
    const cpuSpeed = cpus[0].speed;

    // RAM
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const usedPercent = ((usedMem / totalMem) * 100).toFixed(2);

    // Disk
    const disk = getDiskUsage();
    const diskUsedPercent = disk.total
      ? ((disk.used / disk.total) * 100).toFixed(2)
      : "N/A";

    // 🧩 Thông tin bot
    // Lấy config
    const configPath = path.join(process.cwd(), 'config.json');
    const config: Config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    const botName = config.botName || "Khánh Mi";
    
    // Lấy prefix từ thread settings hoặc config
    const threadController = new ThreadController(ctx.db);
    const thread = await threadController.getThread(event.threadID);
    const prefix = thread?.settings.prefix || config.prefix || "!";

    // 📨 Tin nhắn
    const msg =
`🤖 𝗕𝗢𝗧 𝗦𝗧𝗔𝗧𝗨𝗦
━━━━━━━━━━━━━━━
💬 Tên bot: ${botName}
📍 Prefix hiện tại: ${prefix}

🕒 Uptime: ${hours}h ${minutes}m ${seconds}s
🧭 Giờ hệ thống: ${vnTime}
🚀 Khởi động: ${startTime}
📶 Ping: ${ping}ms

💻 OS: ${osName} ${release}
⚙️ CPU: ${cpuModel}
🔢 Core: ${cpuCores} | Speed: ${cpuSpeed} MHz

🧠 RAM: ${formatBytes(usedMem)} / ${formatBytes(totalMem)} (${usedPercent}%)
💾 Ổ đĩa: ${formatBytes(disk.used)} / ${formatBytes(disk.total)} (${diskUsedPercent}%)
━━━━━━━━━━━━━━━`;

    await api.sendMessage(msg, event.threadID);
  } catch (err) {
    console.error("⚠️ Lỗi upt.ts:", err);
    await api.sendMessage("❌ Không thể lấy thông tin hệ thống.", event.threadID);
  }
}

uptCommand.config = {
  name: "upt",
  description: "Xem trạng thái hệ thống (bot name, prefix, ping, uptime, CPU, RAM, Disk...)",
  usage: "!upt",
  category: "system",
};
