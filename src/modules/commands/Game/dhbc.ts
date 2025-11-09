import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';
import { Logger } from '../../../utils';
import fs from 'fs';
import path from 'path';
import { createReadStream } from 'fs';
import { UserController } from '../../../includes/controllers';

// Config
const coinsup = 100; // Số coins được nhận khi đoán trúng
const coinsdown = 50; // Số coins bị mất khi yêu cầu gợi ý
const timeUnsend = 1; // Thời gian thu hồi tin nhắn sau khi trả lời đúng (giây)

interface GameData {
  tukhoa: string;
  suggestions: string;
  sokitu: string;
  link?: string;
  link1?: string;
  link2?: string;
}

interface ReplyData {
  type: 'choosee' | 'reply' | 'reply2';
  messageID: string;
  author: string;
  tukhoa?: string;
  suggestions?: string;
}

const activeReplies = new Map<string, ReplyData>(); // messageID -> reply data

// Cache directory
const cacheDir = path.join(__dirname, 'cache');
if (!fs.existsSync(cacheDir)) {
  fs.mkdirSync(cacheDir, { recursive: true });
}

function formatNumber(num: number): string {
  return num.toString().replace(/\B(?<!\.\d*)(?=(\d{3})+(?!\d))/g, ',');
}

async function downloadImage(imageUrl: string, filename: string): Promise<string> {
  try {
    const response = await axios.get(imageUrl, {
      responseType: 'arraybuffer',
      timeout: 30000
    });
    
    const filePath = path.join(cacheDir, filename);
    fs.writeFileSync(filePath, Buffer.from(response.data));
    
    return filePath;
  } catch (error: any) {
    Logger.error(`Error downloading image: ${error.message}`);
    throw error;
  }
}

async function getGameData(mode: '1' | '2'): Promise<GameData> {
  try {
    const apiUrl = mode === '1' 
      ? 'https://raw.githubusercontent.com/J-JRT/api1/mainV2/data2.json'
      : 'https://raw.githubusercontent.com/J-JRT/api1/mainV2/data.json';
    
    const response = await axios.get(apiUrl, { timeout: 20000 });
    const data = response.data?.doanhinh || [];
    
    if (data.length === 0) {
      throw new Error('Không có dữ liệu game');
    }
    
    const randomIndex = Math.floor(Math.random() * data.length);
    return data[randomIndex];
  } catch (error: any) {
    Logger.error(`Error getting game data: ${error.message}`);
    throw new Error(`Không thể lấy dữ liệu game: ${error.message}`);
  }
}

/**
 * Handle reply for DHBC game
 */
export async function handleDhbcReply(
  api: API,
  event: EventData,
  db?: any
): Promise<boolean> {
  try {
    const { threadID, body, messageID, senderID, messageReply } = event;
    
    if (!messageReply) {
      return false;
    }
    
    const replyMessageID = messageReply.messageID || messageReply.id;
    const replyData = activeReplies.get(replyMessageID);
    
    if (!replyData) {
      return false; // Not a DHBC reply
    }
    
    // Check if user is the author or anyone can reply
    const userAnswer = (body || '').trim().toLowerCase();
    
    if (!userAnswer) {
      return false;
    }
    
    const userController = new UserController(db);
    
    switch (replyData.type) {
      case 'choosee': {
        const choice = userAnswer;
        
        if (choice === '1') {
          // Mode 1: One image
          try {
            await api.unsendMessage(replyMessageID);
            
            const gameData = await getGameData('1');
            const imagePath = await downloadImage(gameData.link!, 'dhbc1_' + Date.now() + '.png');
            
            const msg = {
              body: `Vui lòng reply tin nhắn này để trả lời\nGợi ý: ${gameData.sokitu}\n\nReply: Gợi ý - để xem gợi ý 2 (-${formatNumber(coinsdown)}$)`,
              attachment: createReadStream(imagePath)
            };
            
            const sentMsg = await api.sendMessage(msg, threadID);
            const newMessageID = sentMsg?.messageID || sentMsg?.id || '';
            
            activeReplies.set(newMessageID, {
              type: 'reply2',
              messageID: newMessageID,
              author: senderID,
              tukhoa: gameData.tukhoa,
              suggestions: gameData.suggestions
            });
            
            return true;
          } catch (error: any) {
            Logger.error(`Error in choosee mode 1: ${error.message}`);
            await api.sendMessage(`❌ Lỗi: ${error.message}`, threadID);
            return true;
          }
        }
        
        if (choice === '2') {
          // Mode 2: Two images
          try {
            await api.unsendMessage(replyMessageID);
            
            const gameData = await getGameData('2');
            const image1Path = await downloadImage(gameData.link1!, 'dhbc2_1_' + Date.now() + '.png');
            const image2Path = await downloadImage(gameData.link2!, 'dhbc2_2_' + Date.now() + '.png');
            
            const msg = {
              body: `Vui lòng reply tin nhắn này để trả lời\nGợi ý: ${gameData.sokitu}\n\nReply: Gợi ý - để xem gợi ý 2 (-${formatNumber(coinsdown)}$)`,
              attachment: [
                createReadStream(image1Path),
                createReadStream(image2Path)
              ]
            };
            
            const sentMsg = await api.sendMessage(msg, threadID);
            const newMessageID = sentMsg?.messageID || sentMsg?.id || '';
            
            activeReplies.set(newMessageID, {
              type: 'reply',
              messageID: newMessageID,
              author: senderID,
              tukhoa: gameData.tukhoa,
              suggestions: gameData.suggestions
            });
            
            return true;
          } catch (error: any) {
            Logger.error(`Error in choosee mode 2: ${error.message}`);
            await api.sendMessage(`❌ Lỗi: ${error.message}`, threadID);
            return true;
          }
        }
        
        // Invalid choice
        if (!isNaN(Number(choice))) {
          const num = parseInt(choice);
          if (num < 1 || num > 2) {
            await api.sendMessage('Lựa chọn không nằm trong danh sách.', threadID, messageID);
            return true;
          }
        }
        
        return false;
      }
      
      case 'reply':
      case 'reply2': {
        const tukhoa = replyData.tukhoa || '';
        const suggestions = replyData.suggestions || '';
        
        if (userAnswer === 'gợi ý') {
          // User wants hint
          const user = await userController.getUser(senderID);
          
          if (coinsdown > user.money) {
            await api.sendMessage(
              `Số dư không đủ ${formatNumber(coinsdown)}$ để xem gợi ý`,
              threadID,
              messageID
            );
            return true;
          }
          
          const userAfterTransaction = await userController.getUser(senderID);
          // Decrease money by subtracting
          await userController.addMoney(senderID, -coinsdown);
          await api.sendMessage(
            `Gợi ý cho bạn là:\n${suggestions} -${formatNumber(coinsdown)}$`,
            threadID,
            messageID
          );
          return true;
    }
    
    // Check answer
        if (userAnswer === tukhoa.toLowerCase()) {
          // Correct answer
          await userController.addMoney(senderID, coinsup);
          
          const user = await userController.getUser(senderID);
          const userName = user.name;
          
          // Unsend message after delay
          setTimeout(async () => {
            try {
              await api.unsendMessage(replyMessageID);
            } catch (error) {
              // Ignore
            }
          }, timeUnsend * 1000);
          
      await api.sendMessage(
            `${userName} đã trả lời chính xác!\nĐáp án: ${tukhoa} +${formatNumber(coinsup)}$`,
            threadID,
            messageID
          );
          
          activeReplies.delete(replyMessageID);
          return true;
    } else {
          // Wrong answer
          await api.sendMessage('Sai rồi', threadID, messageID);
          return true;
        }
      }
      
      default:
        return false;
    }
  } catch (error: any) {
    Logger.error(`Error in handleDhbcReply: ${error.message}`);
    return false;
  }
}

export default async function dhbcCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { threadID, messageID } = event;
    const { args } = ctx;
    
    if (!args[1]) {
      // Show mode selection
      const msg = await api.sendMessage(
        `Vui lòng thêm chế độ chơi\n\n1: Một ảnh\n2: Hai ảnh\n\nVui lòng reply tin nhắn này để chọn chế độ`,
        threadID
      );
      
      const replyMessageID = msg?.messageID || msg?.id || '';
      if (replyMessageID) {
        activeReplies.set(replyMessageID, {
          type: 'choosee',
          messageID: replyMessageID,
          author: event.senderID
        });
      }
      return;
    }
    
    const mode = args[1] as '1' | '2';
    
    if (mode === '1') {
      // Mode 1: One image
      try {
        const gameData = await getGameData('1');
        const imagePath = await downloadImage(gameData.link!, 'dhbc1_' + Date.now() + '.png');
        
        const msg = {
          body: `Vui lòng reply tin nhắn này để trả lời\nGợi ý: ${gameData.sokitu}\n\nReply: Gợi ý - để xem gợi ý 2 (-${formatNumber(coinsdown)}$)`,
          attachment: createReadStream(imagePath)
        };
        
        const sentMsg = await api.sendMessage(msg, threadID);
        const newMessageID = sentMsg?.messageID || sentMsg?.id || '';
        
        if (newMessageID) {
          activeReplies.set(newMessageID, {
            type: 'reply2',
            messageID: newMessageID,
            author: event.senderID,
            tukhoa: gameData.tukhoa,
            suggestions: gameData.suggestions
          });
        }
      } catch (error: any) {
        Logger.error(`Error in dhbc mode 1: ${error.message}`);
        await api.sendMessage(`❌ Lỗi: ${error.message}`, threadID);
      }
      return;
    }
    
    if (mode === '2') {
      // Mode 2: Two images
      try {
        const gameData = await getGameData('2');
        const image1Path = await downloadImage(gameData.link1!, 'dhbc2_1_' + Date.now() + '.png');
        const image2Path = await downloadImage(gameData.link2!, 'dhbc2_2_' + Date.now() + '.png');
        
        const msg = {
          body: `Vui lòng reply tin nhắn này để trả lời\nGợi ý: ${gameData.sokitu}\n\nReply: Gợi ý - để xem gợi ý 2 (-${formatNumber(coinsdown)}$)`,
          attachment: [
            createReadStream(image1Path),
            createReadStream(image2Path)
          ]
        };
        
        const sentMsg = await api.sendMessage(msg, threadID);
        const newMessageID = sentMsg?.messageID || sentMsg?.id || '';
        
        if (newMessageID) {
          activeReplies.set(newMessageID, {
            type: 'reply',
            messageID: newMessageID,
            author: event.senderID,
            tukhoa: gameData.tukhoa,
            suggestions: gameData.suggestions
          });
        }
      } catch (error: any) {
        Logger.error(`Error in dhbc mode 2: ${error.message}`);
        await api.sendMessage(`❌ Lỗi: ${error.message}`, threadID);
      }
      return;
    }
    
    await api.sendMessage(
      '❌ Chế độ không hợp lệ!\n💡 Sử dụng: !dhbc 1 hoặc !dhbc 2',
      threadID
    );
  } catch (error: any) {
    Logger.error(`Error in dhbc command: ${error.message}`);
    await api.sendMessage(
      `❌ Có lỗi xảy ra: ${error.message || 'Unknown error'}`,
      event.threadID
    );
  }
}

dhbcCommand.config = {
  name: 'dhbc',
  description: 'Đuổi hình bắt chữ trên chính messenger của bạn',
  usage: '!dhbc [1/2]',
  category: 'game',
  permissionLevel: 3, // Tất cả mọi người
  cooldown: 10
};
