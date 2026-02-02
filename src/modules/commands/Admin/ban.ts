import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import {
    addToBanList,
    removeFromBanList,
    getBannedUsersInThread,
    getBanInfo,
    isUserBanned
} from '../../../includes/handle/autoBan';
import fs from 'fs';
import path from 'path';

// Global state để lưu ban list context cho reply
const banListContext: Map<string, { threadID: string; users: any[]; timestamp: number }> = new Map();

/**
 * Lệnh quản lý ban - chỉ admin
 */
export default async function banCommand(
    api: API,
    event: EventData,
    ctx: CommandContext
): Promise<void> {
    try {
        const { threadID, messageID, senderID, mentions } = event;
        const { args } = ctx;

        // Kiểm tra quyền admin
        const configPath = path.join(process.cwd(), 'config.json');
        const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
        const isAdmin = config.admin && Array.isArray(config.admin) && config.admin.includes(senderID);

        // Parse subCommand - args[0] là 'ban', args[1] là subCommand thực sự
        const subCommand = args.length > 1 ? String(args[1]).trim().toLowerCase() : '';

        // Lệnh xem danh sách ban (mọi người đều xem được)
        if (subCommand === 'list' || subCommand === 'banlist' || subCommand === 'ls' || subCommand === '') {
            const bannedUsers = getBannedUsersInThread(threadID);

            if (bannedUsers.length === 0) {
                await api.sendMessage('📝 Không có ai bị ban trong nhóm này.', threadID, messageID);
                return;
            }

            let message = `🚫 DANH SÁCH BAN (${bannedUsers.length} người):\n\n`;
            bannedUsers.forEach((user, index) => {
                message += `${index + 1}. ${user.userName}\n`;
            });

            if (isAdmin) {
                message += `\n👑 Reply số thứ tự để unban (chỉ admin)`;
            } else {
                message += `\n💡 Dùng "!ban info [UID]" để xem chi tiết`;
            }

            const sentMsg = await api.sendMessage(message, threadID, messageID);

            // Lưu context cho reply (chỉ nếu là admin)
            if (isAdmin && sentMsg) {
                const msgID = typeof sentMsg === 'object' && 'messageID' in sentMsg ? sentMsg.messageID : sentMsg;
                banListContext.set(String(msgID), {
                    threadID,
                    users: bannedUsers,
                    timestamp: Date.now()
                });

                // Xóa context sau 5 phút
                setTimeout(() => {
                    banListContext.delete(String(msgID));
                }, 5 * 60 * 1000);
            }

            return;
        }

        // Lệnh xem thông tin ban của user (mọi người đều xem được)
        if (subCommand === 'info' || subCommand === 'check') {
            const mentionedUsers = Object.keys(mentions || {});
            let userID: string;

            // Lấy userID từ mentions hoặc args
            if (mentionedUsers.length > 0) {
                userID = mentionedUsers[0];
            } else if (args.length > 2) {
                userID = args[2];
                if (!/^\d+$/.test(userID)) {
                    await api.sendMessage('❌ Vui lòng tag người dùng hoặc nhập UID hợp lệ!\n💡 Cách 1: !ban info @user\n💡 Cách 2: !ban info [UID]', threadID, messageID);
                    return;
                }
            } else {
                await api.sendMessage('❌ Vui lòng tag người dùng hoặc nhập UID!\n💡 Cách 1: !ban info @user\n💡 Cách 2: !ban info [UID]', threadID, messageID);
                return;
            }

            const banInfo = getBanInfo(userID, threadID);

            if (!banInfo) {
                await api.sendMessage('✅ Người dùng này không bị ban.', threadID, messageID);
                return;
            }

            const date = new Date(banInfo.bannedAt).toLocaleString('vi-VN');
            const message = `🚫 THÔNG TIN BAN:\n\n` +
                `👤 Người dùng: ${banInfo.userName}\n` +
                `📌 Lý do: ${banInfo.reason}\n` +
                `⏰ Thời gian: ${date}\n` +
                `🤖 Bởi: ${banInfo.bannedBy === 'auto' ? 'Tự động' : 'Admin'}`;

            await api.sendMessage(message, threadID, messageID);
            return;
        }

        // Lệnh ban thủ công (chỉ admin)
        if (subCommand === 'add' || (Object.keys(mentions || {}).length > 0 || args.length > 1)) {
            if (!isAdmin) {
                await api.sendMessage('❌ Chỉ admin mới có thể sử dụng lệnh này!', threadID, messageID);
                return;
            }

            const mentionedUsers = Object.keys(mentions || {});
            let userID: string;
            let reasonStartIndex = 2; // Mặc định: args[0]='ban', args[1]=subCommand/UID, args[2+]=reason

            // Lấy userID từ mentions hoặc args
            if (mentionedUsers.length > 0) {
                userID = mentionedUsers[0];
                reasonStartIndex = 2; // args[2+] là lý do
            } else if (args.length > 1) {
                // Không có tag, kiểm tra args[1] hoặc args[2]
                const potentialUID = subCommand === 'add' ? (args.length > 2 ? args[2] : '') : args[1];
                if (potentialUID && /^\d+$/.test(potentialUID)) {
                    userID = potentialUID;
                    reasonStartIndex = subCommand === 'add' ? 3 : 2;
                } else {
                    await api.sendMessage('❌ Vui lòng tag người dùng hoặc nhập UID hợp lệ!\n💡 Cách 1: !ban @user [lý do]\n💡 Cách 2: !ban [UID] [lý do]\n💡 Cách 3: !ban add [UID] [lý do]', threadID, messageID);
                    return;
                }
            } else {
                await api.sendMessage('❌ Vui lòng tag người dùng hoặc nhập UID!\n💡 Cách 1: !ban @user [lý do]\n💡 Cách 2: !ban [UID] [lý do]', threadID, messageID);
                return;
            }

            // Kiểm tra đã bị ban chưa
            if (isUserBanned(userID, threadID)) {
                await api.sendMessage('⚠️ Người dùng này đã bị ban rồi!', threadID, messageID);
                return;
            }

            // Lấy tên người dùng
            let userName = userID;
            try {
                const userInfo = await api.getUserInfo(userID);
                userName = (userInfo as any)[userID]?.name || userID;
            } catch (e) {
                // Ignore
            }

            // Lấy lý do ban - sử dụng reasonStartIndex đã tính ở trên
            const reason = args.slice(reasonStartIndex).join(' ') || 'Không có lý do cụ thể';

            // Thêm vào danh sách ban
            addToBanList(userID, userName, threadID, reason, senderID);

            await api.sendMessage(
                `✅ Đã ban ${userName}!\n📝 Lý do: ${reason}`,
                threadID,
                messageID
            );
            return;
        }

        // Hướng dẫn sử dụng (mặc định)
        const helpMessage = `📖 HƯỚNG DẪN SỬ DỤNG LỆNH BAN:\n\n` +
            `👥 Mọi người:\n` +
            `• !ban list - Xem danh sách ban\n` +
            `• !ban info [UID] - Xem thông tin ban\n\n` +
            `👑 Admin:\n` +
            `• !ban @user [lý do] - Ban người dùng\n` +
            `• !ban [UID] [lý do] - Ban bằng UID\n` +
            `• Reply số vào danh sách ban để unban\n\n` +
            `💡 Hệ thống tự động ban khi:\n` +
            `• Chửi bot\n` +
            `• Chửi admin\n` +
            `• Spam`;

        await api.sendMessage(helpMessage, threadID, messageID);
    } catch (error) {
        console.error('ban command error:', error);
        try {
            await api.sendMessage('⚠️ Đã xảy ra lỗi khi xử lý lệnh ban.', event.threadID);
        } catch (e) {
            // ignore
        }
    }
}

/**
 * Handle reply để unban
 */
export async function handleBanReply(api: API, event: EventData): Promise<boolean> {
    try {
        const { messageReply, body, threadID, senderID } = event;

        if (!messageReply || !body) return false;

        // Kiểm tra quyền admin
        const configPath = path.join(process.cwd(), 'config.json');
        const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
        const isAdmin = config.admin && Array.isArray(config.admin) && config.admin.includes(senderID);

        if (!isAdmin) return false;

        // Kiểm tra xem có phải reply vào ban list không
        const context = banListContext.get(messageReply.messageID);
        if (!context || context.threadID !== threadID) return false;

        // Parse số thứ tự
        const num = parseInt(body.trim());
        if (isNaN(num) || num < 1 || num > context.users.length) {
            await api.sendMessage(`❌ Số không hợp lệ! Vui lòng nhập từ 1 đến ${context.users.length}`, threadID);
            return true;
        }

        // Lấy user từ danh sách
        const userToUnban = context.users[num - 1];
        const removed = removeFromBanList(userToUnban.userID, threadID);

        if (!removed) {
            await api.sendMessage('⚠️ Không thể unban người dùng này!', threadID);
            return true;
        }

        await api.sendMessage(
            `✅ Đã mở ban cho ${userToUnban.userName}!`,
            threadID
        );

        // Xóa context sau khi unban thành công
        banListContext.delete(messageReply.messageID);

        return true;
    } catch (error) {
        console.error('handleBanReply error:', error);
        return false;
    }
}

// Command metadata
(banCommand as any).config = {
    name: 'ban',
    description: 'Quản lý danh sách ban - auto ban khi chửi bot, chửi admin, spam',
    usage: 'ban [list/info/add] [@user/UID] [lý do]',
    category: 'admin',
    permissionLevel: 0, // Mọi người xem được list, chỉ admin mới ban/unban
    cooldown: 3
};
