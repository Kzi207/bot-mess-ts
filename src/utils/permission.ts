import fs from 'fs';
import path from 'path';

/**
 * 3 mức quyền trong hệ thống
 */
export enum PermissionLevel {
  ADMIN_ONLY = 1,        // Chỉ admin (từ config.json)
  ADMIN_AND_THREAD_ADMIN = 2,  // Admin và quản trị viên nhóm
  EVERYONE = 3          // Tất cả mọi người
}

/**
 * Lấy danh sách admin từ config.json
 * Lấy từ field "admin" trong config.json
 */
function getAdminList(): string[] {
  try {
    const configPath = path.join(process.cwd(), 'config.json');
    const raw = fs.readFileSync(configPath, 'utf-8');
    const config = raw && raw.trim() ? JSON.parse(raw) : {};
    // Lấy từ field "admin" trong config.json
    return config.admin || [];
  } catch (error) {
    console.error('Error reading admin list from config.json:', error);
    return [];
  }
}

/**
 * Kiểm tra user có quyền sử dụng command không (theo 3 mức)
 * @param userID - ID của user cần kiểm tra
 * @param permissionLevel - Mức quyền (1: chỉ admin, 2: admin + quản trị nhóm, 3: tất cả)
 * @param threadID - ID của thread để check quyền quản trị viên nhóm
 * @param api - API instance để lấy thông tin nhóm
 * @returns true nếu user có quyền, false nếu không
 */
export async function hasPermission(
  userID: string,
  permissionLevel: PermissionLevel | number,
  threadID: string,
  api?: any
): Promise<boolean> {
  // Level 3: Tất cả mọi người đều có quyền
  if (permissionLevel === PermissionLevel.EVERYONE || permissionLevel === 3) {
    return true;
  }

  // Kiểm tra admin từ config.json (field "admin")
  const adminList = getAdminList(); // Lấy từ config.admin
  const isConfigAdmin = adminList.includes(userID);

  // Level 1: Chỉ admin
  if (permissionLevel === PermissionLevel.ADMIN_ONLY || permissionLevel === 1) {
    return isConfigAdmin;
  }

  // Level 2: Admin hoặc quản trị viên nhóm
  if (permissionLevel === PermissionLevel.ADMIN_AND_THREAD_ADMIN || permissionLevel === 2) {
    // Nếu là admin từ config thì có quyền
    if (isConfigAdmin) {
      return true;
    }

    // Kiểm tra quyền quản trị viên nhóm
    if (api && threadID) {
      try {
        const threadInfo = await api.getThreadInfo(threadID);
        const threadAdminIDs = (threadInfo.adminIDs || []).map((a: any) => a.id || a);
        return threadAdminIDs.includes(userID);
      } catch (error) {
        console.error('Error checking thread admin:', error);
        return false;
      }
    }
  }

  return false;
}

/**
 * Kiểm tra user có phải admin không (từ config)
 */
export function isAdmin(userID: string): boolean {
  const adminList = getAdminList();
  return adminList.includes(userID);
}

/**
 * Kiểm tra user có phải quản trị viên nhóm không
 */
export async function isThreadAdmin(userID: string, threadID: string, api: any): Promise<boolean> {
  try {
    const threadInfo = await api.getThreadInfo(threadID);
    const threadAdminIDs = (threadInfo.adminIDs || []).map((a: any) => a.id || a);
    return threadAdminIDs.includes(userID);
  } catch (error) {
    console.error('Error checking thread admin:', error);
    return false;
  }
}

