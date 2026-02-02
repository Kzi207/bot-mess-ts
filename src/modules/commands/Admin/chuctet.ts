import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';
import fs from 'fs';
import path from 'path';

// ⏱️ Thời gian delay giữa mỗi tin nhắn (milliseconds)
// 10000ms = 10 giây - Có thể thay đổi nếu cần
const DELAY_BETWEEN_MESSAGES = 5000;

// 📊 Cập nhật tiến độ sau mỗi X người
const PROGRESS_UPDATE_INTERVAL = 10;

/**
 * Download video from URL
 */
async function downloadVideo(url: string): Promise<string | null> {
    try {
        const response = await axios({
            method: 'GET',
            url: url,
            responseType: 'stream',
            timeout: 30000
        });

        const tempDir = path.join(process.cwd(), 'temp');
        if (!fs.existsSync(tempDir)) {
            fs.mkdirSync(tempDir, { recursive: true });
        }

        const fileName = `tet_video_${Date.now()}.mp4`;
        const filePath = path.join(tempDir, fileName);
        const writer = fs.createWriteStream(filePath);

        response.data.pipe(writer);

        return new Promise((resolve, reject) => {
            writer.on('finish', () => resolve(filePath));
            writer.on('error', reject);
        });
    } catch (error) {
        console.error('Error downloading video:', error);
        return null;
    }
}

/**
 * Get friend list
 */
async function getFriendList(api: API): Promise<string[]> {
    return new Promise((resolve, reject) => {
        api.getFriendsList((err: any, data: any) => {
            if (err) {
                reject(err);
            } else {
                // Extract friend IDs
                const friendIds = data.map((friend: any) => friend.userID);
                resolve(friendIds);
            }
        });
    });
}

/**
 * Sleep function
 */
function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Main chuctet command
 */
export default async function chuctetCommand(
    api: API,
    event: EventData,
    ctx: CommandContext
): Promise<void> {
    try {
        const { threadID, messageID, senderID } = event;
        const { args } = ctx;

        // Check if user provided video URL (args[1] because args[0] is command name)
        if (args.length < 2) {
            return api.sendMessage(
                `📖 HƯỚNG DẪN CHÚC TẾT TỰ ĐỘNG\n\n` +
                `Cách dùng: .chuctet <video_url> [lời_chúc]\n\n` +
                `Ví dụ:\n` +
                `• .chuctet https://example.com/tet.mp4\n` +
                `• .chuctet https://example.com/tet.mp4 Chúc năm mới vui vẻ!\n\n` +
                `⚠️ Lưu ý:\n` +
                `- Chỉ admin mới có thể sử dụng lệnh này\n` +
                `- Mỗi tin nhắn cách nhau 10 giây\n` +
                `- Video phải là link trực tiếp (.mp4)`,
                threadID,
                messageID
            );
        }

        const videoUrl = args[1];
        const customMessage = args.slice(2).join(' ');

        // Default Tet greeting message
        const defaultMessage = `🎊 CHÚC MỪNG NĂM MỚI 2026! 🎊\n\n` +
            `🧧 Chúc bạn năm mới an khang thịnh vượng, vạn sự như ý!\n` +
            `🌸 Sức khỏe dồi dào, tài lộc đầy nhà!\n` +
            `✨ Mọi điều ước đều thành hiện thực!\n\n` +
            `💝 Gửi bạn lời chúc Tết chân thành nhất!`;

        const message = customMessage || defaultMessage;

        // Send initial message
        await api.sendMessage(
            `🎊 BẮT ĐẦU GỬI LỜI CHÚC TẾT\n\n` +
            `⏳ Đang tải video và lấy danh sách bạn bè...`,
            threadID
        );

        // Download video
        const videoPath = await downloadVideo(videoUrl);
        if (!videoPath) {
            return api.sendMessage(
                `❌ Không thể tải video!\n\n` +
                `Vui lòng kiểm tra:\n` +
                `• URL có đúng không?\n` +
                `• Video có thể truy cập được không?\n` +
                `• Link phải là file .mp4 trực tiếp`,
                threadID,
                messageID
            );
        }

        // Get friend list
        let friendList: string[];
        try {
            friendList = await getFriendList(api);
        } catch (error: any) {
            // Clean up video file
            if (fs.existsSync(videoPath)) {
                fs.unlinkSync(videoPath);
            }
            return api.sendMessage(
                `❌ Không thể lấy danh sách bạn bè!\n\n` +
                `Lỗi: ${error.message}`,
                threadID,
                messageID
            );
        }

        const totalFriends = friendList.length;

        // Send start message
        await api.sendMessage(
            `🎊 BẮT ĐẦU GỬI LỜI CHÚC TẾT\n\n` +
            `📋 Tổng số bạn bè: ${totalFriends}\n` +
            `📹 Video: Đã tải xong\n` +
            `💌 Tin nhắn: ${message.substring(0, 50)}...\n\n` +
            `⏳ Đang gửi... (delay 10s/người)\n` +
            `📊 Tiến độ: 0/${totalFriends}`,
            threadID
        );

        let sent = 0;
        let failed = 0;

        // Send to each friend
        for (let i = 0; i < friendList.length; i++) {
            const friendId = friendList[i];

            try {
                // Create message with video attachment
                const msg = {
                    body: message,
                    attachment: fs.createReadStream(videoPath)
                };

                // Send message
                await new Promise<void>((resolve, reject) => {
                    api.sendMessage(msg, friendId, (err: any) => {
                        if (err) {
                            reject(err);
                        } else {
                            resolve();
                        }
                    });
                });

                sent++;

                // Update progress every X friends
                if ((i + 1) % PROGRESS_UPDATE_INTERVAL === 0 || i === friendList.length - 1) {
                    await api.sendMessage(
                        `📊 Tiến độ: ${sent}/${totalFriends}\n` +
                        `✅ Thành công: ${sent}\n` +
                        `❌ Thất bại: ${failed}`,
                        threadID
                    );
                }

                // Wait before next send (except for last one)
                if (i < friendList.length - 1) {
                    await sleep(DELAY_BETWEEN_MESSAGES);
                }
            } catch (error: any) {
                console.error(`Failed to send to ${friendId}:`, error.message);
                failed++;
            }
        }

        // Clean up video file
        if (fs.existsSync(videoPath)) {
            fs.unlinkSync(videoPath);
        }

        // Send completion message
        await api.sendMessage(
            `✅ HOÀN THÀNH!\n\n` +
            `📊 Kết quả:\n` +
            `✉️ Đã gửi: ${sent}/${totalFriends}\n` +
            `❌ Thất bại: ${failed}\n\n` +
            `🎊 Chúc mừng năm mới! 🎊`,
            threadID,
            messageID
        );

    } catch (error: any) {
        console.error('Error in chuctet command:', error);
        await api.sendMessage(
            `❌ Có lỗi xảy ra!\n\n` +
            `Lỗi: ${error.message}\n\n` +
            `Vui lòng thử lại sau.`,
            event.threadID,
            event.messageID
        );
    }
}

chuctetCommand.config = {
    name: 'chuctet',
    description: 'Gửi lời chúc Tết tự động đến tất cả bạn bè',
    usage: '.chuctet <video_url> [lời_chúc]',
    category: 'admin',
    permissionLevel: 1, // Admin only
    cooldown: 60
};
