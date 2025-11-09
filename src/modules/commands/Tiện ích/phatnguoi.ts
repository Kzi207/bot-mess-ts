import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';

interface ViolationData {
  'Biển kiểm soát': string;
  'Màu biển': string;
  'Loại phương tiện': string;
  'Thời gian vi phạm': string;
  'Địa điểm vi phạm': string;
  'Hành vi vi phạm': string;
  'Trạng thái': string;
  'Đơn vị phát hiện vi phạm': string;
  'Nơi giải quyết vụ việc': string | string[];
}

interface DataInfo {
  total: number;
  chuaxuphat: number;
  daxuphat: number;
  latest: string;
}

interface ApiResponse {
  data: ViolationData[];
  data_info: DataInfo;
}

export default async function phatnguoiCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { threadID } = event;
  const { args } = ctx;

  if (!args[1]) {
    return api.sendMessage(
      'Vui lòng nhập biển số xe.\n' +
      '📝 Cách dùng: !phatnguoi <biển số>\n' +
      '📝 Ví dụ: !phatnguoi 51G69353',
      threadID
    );
  }

  const licensePlate = args[1];
  const apiUrl = `https://adidaphat.site/checkpn?phatnguoi=${encodeURIComponent(licensePlate)}`;

  try {
    const response = await axios.get<ApiResponse>(apiUrl, {
      timeout: 20000
    });

    const data = response.data?.data || [];
    const dataInfo = response.data?.data_info;

    if (data.length > 0) {
      let resultMessage = '╭───Thông Tin Vi Phạm Giao Thông───⭓\n\n';

      data.forEach((violation, index) => {
        resultMessage += `┌ 🚗 Vi Phạm ${index + 1}\n`;
        resultMessage += `├ Biển số: ${violation['Biển kiểm soát'] || 'N/A'}\n`;
        resultMessage += `├ Màu biển: ${violation['Màu biển'] || 'N/A'}\n`;
        resultMessage += `├ Loại phương tiện: ${violation['Loại phương tiện'] || 'N/A'}\n`;
        resultMessage += `├ Thời gian vi phạm: ${violation['Thời gian vi phạm'] || 'N/A'}\n`;
        resultMessage += `├ Địa điểm vi phạm: ${violation['Địa điểm vi phạm'] || 'N/A'}\n`;
        resultMessage += `├ Hành vi vi phạm: ${violation['Hành vi vi phạm'] || 'N/A'}\n`;
        resultMessage += `├ Trạng thái: ${violation['Trạng thái'] || 'N/A'}\n`;
        resultMessage += `├ Đơn vị phát hiện vi phạm: ${violation['Đơn vị phát hiện vi phạm'] || 'N/A'}\n`;
        
        const noiGiaiQuyet = violation['Nơi giải quyết vụ việc'];
        if (Array.isArray(noiGiaiQuyet)) {
          resultMessage += `└─ Nơi giải quyết vụ việc: ${noiGiaiQuyet.join('\n')}\n\n`;
        } else {
          resultMessage += `└─ Nơi giải quyết vụ việc: ${noiGiaiQuyet || 'N/A'}\n\n`;
        }
      });

      if (dataInfo) {
        resultMessage += '┌ 📊 Thống Kê\n';
        resultMessage += `├ Tổng số vi phạm: ${dataInfo.total || 0}\n`;
        resultMessage += `├ Chưa xử phạt: ${dataInfo.chuaxuphat || 0}\n`;
        resultMessage += `├ Đã xử phạt: ${dataInfo.daxuphat || 0}\n`;
        resultMessage += `└─ Time cập nhật: ${dataInfo.latest || 'N/A'}\n\n`;
      }

      resultMessage += '╰─────────────⭓';

      await api.sendMessage(resultMessage, threadID);
    } else {
      await api.sendMessage(
        '❌ Không tìm thấy thông tin vi phạm cho biển số này.\n' +
        '💡 Có thể biển số chưa có vi phạm hoặc không tồn tại trong hệ thống.',
        threadID
      );
    }
  } catch (error: any) {
    console.error('Phatnguoi command error:', error);
    
    let errorMessage = '❌ Có lỗi xảy ra khi lấy thông tin vi phạm.';
    
    if (error.response) {
      errorMessage += `\n📝 Mã lỗi: ${error.response.status}`;
    } else if (error.request) {
      errorMessage += '\n📝 Không thể kết nối đến API.';
    } else {
      errorMessage += `\n📝 ${error.message || 'Unknown error'}`;
    }
    
    errorMessage += '\n💡 Có thể biển số chưa có vi phạm hoặc API đang bảo trì.';
    
    await api.sendMessage(errorMessage, threadID);
  }
}

phatnguoiCommand.config = {
  name: 'phatnguoi',
  description: 'Lấy thông tin chi tiết về vi phạm giao thông qua biển số xe ô tô',
  usage: '!phatnguoi <biển số xe>',
  category: 'tiện ích',
  permissionLevel: 3, // Tất cả mọi người
  cooldown: 5
};

