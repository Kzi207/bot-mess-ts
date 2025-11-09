import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import { hasPermission, PermissionLevel } from '../../../utils/permission';
import fs from 'fs';
import path from 'path';

interface AdminOnlyData {
  [threadID: string]: boolean; // threadID -> adminOnly status
}

const dataDir = path.join(process.cwd(), 'data');
const adminOnlyDataPath = path.join(dataDir, 'adminonly.json');

// Đảm bảo thư mục data tồn tại
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

function readAdminOnlyData(): AdminOnlyData {
  try {
    if (!fs.existsSync(adminOnlyDataPath)) return {};
    const raw = fs.readFileSync(adminOnlyDataPath, 'utf-8');
    return raw && raw.trim() ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function saveAdminOnlyData(data: AdminOnlyData): void {
  try {
    fs.writeFileSync(adminOnlyDataPath, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e) {
    console.error('Error saving adminOnly data:', e);
  }
}

export function isAdminOnlyMode(threadID: string): boolean {
  const data = readAdminOnlyData();
  return data[threadID] || false;
}

export default async function adminonlyCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { threadID, senderID } = event;
  const { args } = ctx;

  try {
    // Kiểm tra quyền - chỉ admin hoặc quản trị viên nhóm
    if (!(await hasPermission(senderID, PermissionLevel.ADMIN_AND_THREAD_ADMIN, threadID, api))) {
      await api.sendMessage(
        '❌ Bạn không có quyền sử dụng lệnh này.\n' +
        '📋 Yêu cầu: Admin hoặc quản trị viên nhóm.',
        threadID
      );
      return;
    }

    const action = args[1]?.toLowerCase();
    const data = readAdminOnlyData();

    if (action === 'on' || action === 'bật') {
      // Bật adminOnly mode
      data[threadID] = true;
      saveAdminOnlyData(data);

      await api.sendMessage(
        '✅ Đã bật chế độ Admin Only!',
        threadID
      );
    } else if (action === 'off' || action === 'tắt') {
      // Tắt adminOnly mode
      data[threadID] = false;
      saveAdminOnlyData(data);

      await api.sendMessage(
        '✅ Đã tắt chế độ Admin Only!\n\n' +
        '📋 Tất cả các lệnh hoạt động bình thường theo phân quyền đã cấu hình.',
        threadID
      );
    } else if (action === 'status' || action === 'trạng thái' || !action) {
      // Hiển thị trạng thái
      const isAdminOnly = data[threadID] || false;

      await api.sendMessage(
        `📊 Trạng thái Admin Only Mode:\n\n` +
        `${isAdminOnly ? '🟢 Đang bật' : '🔴 Đang tắt'}\n\n` +
        `💡 Sử dụng:\n` +
        `• ${args[0]} on - Bật chế độ\n` +
        `• ${args[0]} off - Tắt chế độ\n` +
        `• ${args[0]} status - Xem trạng thái`,
        threadID
      );
    } else {
      await api.sendMessage(
        '❌ Lệnh không hợp lệ!\n\n' +
        `💡 Sử dụng:\n` +
        `• ${args[0]} on - Bật chế độ Admin Only\n` +
        `• ${args[0]} off - Tắt chế độ Admin Only\n` +
        `• ${args[0]} status - Xem trạng thái`,
        threadID
      );
    }
  } catch (error: any) {
    console.error('Error in adminonly command:', error);
    await api.sendMessage(
      '❌ Đã xảy ra lỗi khi xử lý lệnh.',
      threadID
    );
  }
}

adminonlyCommand.config = {
  name: 'adminonly',
  description: 'Bật/tắt chế độ Admin Only - chỉ admin và quản trị viên nhóm mới dùng được lệnh',
  usage: '!adminonly [on/off/status]',
  category: 'admin',
  permissionLevel: 2 // Admin hoặc quản trị viên nhóm
};
