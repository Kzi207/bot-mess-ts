import fs from 'fs';
import path from 'path';

/**
 * Lấy tên FCA library từ config
 */
export function getFCALibraryName(): string {
  try {
    const configPath = path.join(process.cwd(), 'config.json');
    const raw = fs.readFileSync(configPath, 'utf-8');
    const config = raw && raw.trim() ? JSON.parse(raw) : {};
    return config.fca || '@dongdev/fca-unofficial'; // Mặc định là @dongdev/fca-unofficial
  } catch (error) {
    console.error('Error reading FCA library name from config:', error);
    return '@dongdev/fca-unofficial'; // Fallback về @dongdev/fca-unofficial
  }
}

/**
 * Dynamic import FCA library
 */
export async function getFCALibrary() {
  const fcaName = getFCALibraryName();
  return await import(fcaName);
}

/**
 * Export API type từ FCA library
 * 
 * LƯU Ý: 
 * - Nếu sử dụng @dongdev/fca-unofficial, hãy đảm bảo đã cài đặt: npm install @dongdev/fca-unofficial
 * - Sau đó thay đổi dòng dưới thành: export type { API } from '@dongdev/fca-unofficial';
 * - Hiện tại đang sử dụng biar-fca làm type base (compatible với hầu hết FCA libraries)
 * 
 * Runtime sẽ tự động sử dụng library từ config.json, nhưng type cần được định nghĩa ở đây
 */
export type { API } from 'biar-fca';

// TODO: Nếu đã cài @dongdev/fca-unofficial và muốn sử dụng type từ đó:
// export type { API } from '@dongdev/fca-unofficial';

