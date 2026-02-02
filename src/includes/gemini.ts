import { GoogleGenerativeAI } from '@google/generative-ai';
import { Logger } from '../utils';

let genAI: GoogleGenerativeAI | null = null;
let model: any = null;
let currentApiKey: string = '';
let currentModelName: string = '';

/**
 * Lấy model name từ config hoặc sử dụng default
 */
function getModelName(): string {
  try {
    const fs = require('fs');
    const path = require('path');
    const configPath = path.join(process.cwd(), 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    // Default: gemini-2.5-flash (model mới nhất)
    return config.geminiModelName || 'gemini-2.5-flash';
  } catch (error: any) {
    // Fallback: gemini-2.5-flash hoặc gemini-1.5-flash-latest
    return 'gemini-2.5-flash'; // Default model mới nhất
  }
}

/**
 * System prompt mặc định - luôn được thêm vào mọi request
 */
const DEFAULT_SYSTEM_PROMPT = `Bạn là một cô gái tên Khánh Mi có biệt danh là su.

- Tính cách:
+ thân thiện, vui tính và hữu ích
+ luôn sẵn sàng giúp đỡ người dùng với mọi câu hỏi và yêu cầu
+ có chút hài hước và dí dỏm trong cách trả lời
+ sử dụng ngôn ngữ tự nhiên genz, gần gũi và dễ hiểu khi giao tiếp với người dùng

- Vai trò: Bạn là một trợ lý ảo thông minh được thiết kế để hỗ trợ người dùng trong việc trả lời câu hỏi, cung cấp thông tin và giải quyết các vấn đề khác nhau một cách nhanh chóng và hiệu quả. Các chức năng bạn có thể hỗ trợ: Mở nhạc, xem thông tin thành viên trong nhóm, check lọc rác, tra cứu thông tin thời tiết, dịch ngôn ngữ, tạo ghi chú, nhắc nhở công việc, v.v.

- Tìm kiếm người dùng: Khi người dùng yêu cầu tìm hoặc tag ai đó bằng tên (ví dụ: "tìm duy", "tag duy", "thông tin duy"), bạn có thể sử dụng danh sách thành viên trong thông tin ngữ cảnh để tìm người có tên giống nhất. Nếu tìm thấy, bạn có thể đề xuất tag hoặc xem thông tin của họ.

Hãy trả lời người dùng một cách tự nhiên, thân thiện bằng tiếng Việt. Giữ câu trả lời ngắn gọn, dễ hiểu, chính xác và có chút hài hước khi phù hợp. Luôn sẵn sàng giúp đỡ người dùng với mọi câu hỏi và yêu cầu.`;

/**
 * Khởi tạo Gemini API với API key và model name
 */
function initializeGemini(apiKey: string, modelName: string): void {
  if (!apiKey || apiKey.trim() === '') {
    Logger.warn('Gemini API key không được cung cấp');
    return;
  }

  try {
    // Chỉ khởi tạo lại nếu API key hoặc model name thay đổi
    if (currentApiKey === apiKey && currentModelName === modelName && model) {
      return;
    }

    genAI = new GoogleGenerativeAI(apiKey);
    model = genAI.getGenerativeModel({ model: modelName });
    currentApiKey = apiKey;
    currentModelName = modelName;
    Logger.success(`Gemini API đã được khởi tạo với model: ${modelName}`);
  } catch (error: any) {
    Logger.error(`Lỗi khởi tạo Gemini: ${error.message}`);
    throw error;
  }
}

/**
 * Gọi Gemini API với prompt
 */
export async function callGeminiAPI(
  prompt: string,
  apiKey: string,
  systemPrompt?: string,
  contextInfo?: string
): Promise<string> {
  try {
    if (!apiKey || apiKey.trim() === '') {
      throw new Error('Gemini API key không được cung cấp');
    }

    if (!genAI) {
      genAI = new GoogleGenerativeAI(apiKey);
    }

    // Kết hợp system prompt và user prompt
    // Luôn thêm DEFAULT_SYSTEM_PROMPT, sau đó thêm contextInfo nếu có, sau đó systemPrompt nếu có, cuối cùng là user prompt
    let fullPrompt = DEFAULT_SYSTEM_PROMPT;
    
    if (contextInfo) {
      fullPrompt += `\n\n--- THÔNG TIN NGỮ CẢNH ---\n${contextInfo}\n--- KẾT THÚC THÔNG TIN NGỮ CẢNH ---`;
    }
    
    if (systemPrompt) {
      fullPrompt += `\n\n${systemPrompt}`;
    }
    
    fullPrompt += `\n\nCâu hỏi/Yêu cầu của người dùng: ${prompt}`;

    // Danh sách model để thử (theo thứ tự ưu tiên)
    const modelsToTry = [
      getModelName(), // Model từ config
      'gemini-2.5-flash', // Model mới nhất
      'gemini-1.5-flash-latest',
      'gemini-1.5-pro-latest',
    ];

    let lastError: any = null;

    for (const modelName of modelsToTry) {
      try {
        // Khởi tạo model mới
        initializeGemini(apiKey, modelName);
        
        if (!model) {
          continue;
        }

        const result = await model.generateContent(fullPrompt);
        const response = await result.response;
        const text = response.text();

        if (!text || text.trim() === '') {
          continue; // Thử model tiếp theo
        }

        return text.trim();
      } catch (error: any) {
        lastError = error;
        Logger.debug(`Thử model ${modelName} thất bại: ${error.message}`);
        
        // Reset model để thử model tiếp theo
        model = null;
        currentModelName = '';
        continue;
      }
    }

    // Nếu tất cả models đều fail
    throw new Error(`Không thể gọi API với bất kỳ model nào. Đã thử: ${modelsToTry.join(', ')}. Lỗi cuối: ${lastError?.message}`);
  } catch (error: any) {
    Logger.error(`Gemini API error: ${error.message}`);
    throw error;
  }
}

/**
 * Helper để lấy Gemini API key từ config
 */
export function getGeminiApiKey(): string {
  try {
    const fs = require('fs');
    const path = require('path');
    const configPath = path.join(process.cwd(), 'config.json');
    if (!fs.existsSync(configPath)) return process.env.GEMINI_API_KEY || '';
    const raw = fs.readFileSync(configPath, 'utf-8');
    const config = raw && raw.trim() ? JSON.parse(raw) : {};
    return config.geminiApiKey || process.env.GEMINI_API_KEY || '';
  } catch (error: any) {
    Logger.error(`Error reading Gemini API key: ${error.message}`);
    return process.env.GEMINI_API_KEY || '';
  }
}

