import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';

// Store active tag sessions
interface TagSession {
  threadID: string;
  targetID: string[];
}

// Global storage for tag sessions (persists across command calls)
const tagSessions = new Map<string, TagSession>();

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getOrCreateSession(threadID: string): TagSession {
  if (!tagSessions.has(threadID)) {
    tagSessions.set(threadID, { threadID, targetID: [] });
  }
  return tagSessions.get(threadID)!;
}

export default async function taglientucCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  const { threadID, messageID, mentions = {} } = event;
  const { args } = ctx;

  function reply(body: string) {
    api.sendMessage(body, threadID, messageID);
  }

  const session = getOrCreateSession(threadID);

  // Handle stop command
  if (args[1] === 'stop') {
    if (args[2] === 'all') {
      session.targetID = [];
      return reply('✅ Đã tắt tag liên tục tất cả');
    } else {
      const mentionedIDs = Object.keys(mentions);
      
      if (mentionedIDs.length === 0) {
        return reply('❎ Hãy tag người bạn muốn dừng tag');
      }

      let msg = '';
      for (const id of mentionedIDs) {
        const userName = mentions[id]?.replace('@', '') || id;
        
        if (!session.targetID.includes(id)) {
          msg += `\n${userName} hiện tại không bị tag`;
        } else {
          const index = session.targetID.findIndex(item => item === id);
          if (index !== -1) {
            session.targetID.splice(index, 1);
          }
          msg += `\n✅ Đã tắt tag liên tục: ${userName}`;
        }
      }
      return reply(msg);
    }
  }

  // Handle start tag command
  const mentionedIDs = Object.keys(mentions);
  
  if (mentionedIDs.length === 0) {
    return reply('❎ Vui lòng tag người bạn muốn gọi hồn');
  }

  // Parse arguments: taglientuc @tag <số lần> <thời gian> [nội dung]
  // Example: taglientuc @tag 10 1 hello
  const solantagStr = args[args.length - 2];
  const timeStr = args[args.length - 1];

  if (!solantagStr || !timeStr) {
    return reply('❎ Thiếu tham số! Sử dụng: !taglientuc @tag <số lần tag> <thời gian giữa các lần tag> [nội dung]');
  }

  const solantag = parseInt(solantagStr, 10);
  const time = parseInt(timeStr, 10);

  if (isNaN(solantag)) {
    return reply('❎ Số lần tag phải là một con số');
  }

  if (isNaN(time)) {
    return reply('❎ Thời gian giữa mỗi lần tag phải là một con số');
  }

  if (solantag <= 0 || solantag > 100) {
    return reply('❎ Số lần tag phải từ 1 đến 100');
  }

  if (time <= 0 || time > 60) {
    return reply('❎ Thời gian giữa các lần tag phải từ 1 đến 60 giây');
  }

  const timeMs = time * 1000;
  const target = mentionedIDs[0];

  if (session.targetID.includes(target)) {
    return reply('❎ Người này đang được gọi hồn');
  }

  // Get user name
  let userName = mentions[target]?.replace('@', '') || target;
  try {
    const userInfo = await api.getUserInfo(target);
    // getUserInfo returns an object with userID as key
    const user = (userInfo as any)[target];
    if (user && user.name) {
      userName = user.name;
    }
  } catch (error) {
    // Use fallback name from mentions
  }

  session.targetID.push(target);

  // Get content (everything except last 2 args which are số lần and thời gian)
  const content = args.slice(1, args.length - 2).join(' ') || userName;

  reply(
    `✅ Đã thêm ${userName} vào danh sách tag liên tục\n` +
    `🔄 Số lần tag là: ${solantag}\n` +
    `⏰ Thời gian giữa các lần tag là ${time} giây`
  );

  // Start tagging in background
  (async () => {
    let i = 0;
    
    while (i < solantag) {
      await delay(timeMs);

      // Check if target is still in session
      const currentSession = tagSessions.get(threadID);
      if (!currentSession || !currentSession.targetID.includes(target)) {
        break;
      }

      try {
        await api.sendMessage({
          body: content,
          mentions: [{ id: target, tag: content }]
        }, threadID);
        i++;
      } catch (error) {
        console.error('Error sending tag message:', error);
        // Remove from session on error
        const index = session.targetID.findIndex(item => item === target);
        if (index !== -1) {
          session.targetID.splice(index, 1);
        }
        break;
      }
    }

    // Remove target from session when done
    const index = session.targetID.findIndex(item => item === target);
    if (index !== -1) {
      session.targetID.splice(index, 1);
    }
  })();
}

taglientucCommand.config = {
  name: 'taglientuc',
  description: 'Tag liên tục người bạn tag trong số lần chỉ định. Có thể gọi là gọi hồn người đó',
  usage: '!taglientuc @tag <số lần> <thời gian> [nội dung] hoặc !taglientuc stop @tag hoặc !taglientuc stop all',
  category: 'spam',
  permissionLevel: 2, // Admin hoặc quản trị viên nhóm (vì đây là lệnh spam)
  cooldown: 5
};

