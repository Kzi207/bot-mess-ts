import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';
import fs from 'fs';
import path from 'path';

const MUSIC_API = 'https://apidl.ducyuz.com/api/vdnhac';

/**
 * Download video from URL
 */
async function downloadVideo(url: string): Promise<string | null> {
    try {
        const response = await axios({
            method: 'GET',
            url: url,
            responseType: 'stream',
            timeout: 60000
        });

        const tempDir = path.join(process.cwd(), 'temp');
        if (!fs.existsSync(tempDir)) {
            fs.mkdirSync(tempDir, { recursive: true });
        }

        const fileName = `music_${Date.now()}.mp4`;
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
 * Main vdnhac command
 */
export default async function vdnhacCommand(
    api: API,
    event: EventData,
    ctx: CommandContext
): Promise<void> {
    try {
        const { threadID, messageID } = event;

        // Call API to get random music video (no loading message to avoid spam)
        const response = await axios.get(MUSIC_API, {
            timeout: 30000
        });

        if (!response.data || !response.data.url) {
            return api.sendMessage(
                '❌ Không thể lấy video nhạc!\n\n' +
                'Vui lòng thử lại sau.',
                threadID,
                messageID
            );
        }

        const videoUrl = response.data.url;
        const title = response.data.title || 'Music Video';
        const author = response.data.author || 'Unknown';

        // Download video
        const videoPath = await downloadVideo(videoUrl);

        if (!videoPath) {
            return api.sendMessage(
                '❌ Không thể tải video!\n\n' +
                'Vui lòng thử lại sau.',
                threadID,
                messageID
            );
        }

        // Check file size
        const stats = fs.statSync(videoPath);
        const fileSizeInMB = (stats.size / (1024 * 1024)).toFixed(2);

        if (stats.size > 25 * 1024 * 1024) {
            fs.unlinkSync(videoPath);
            return api.sendMessage(
                '❌ Video quá lớn (>25MB)!\n\n' +
                'Vui lòng thử lại để lấy video khác.',
                threadID,
                messageID
            );
        }

        // Send video
        const message = {
            body: `🎵 ${title}\n` +
                `👤 Author: ${author}\n` +
                `📦 Size: ${fileSizeInMB} MB\n\n` +
                `✨ Video nhạc ngẫu nhiên cho bạn!`,
            attachment: fs.createReadStream(videoPath)
        };

        await new Promise<void>((resolve, reject) => {
            api.sendMessage(message, threadID, (err: any) => {
                if (err) {
                    reject(err);
                } else {
                    resolve();
                }
            });
        });

        // Clean up video file after 10 seconds
        setTimeout(() => {
            if (fs.existsSync(videoPath)) {
                fs.unlinkSync(videoPath);
            }
        }, 10000);

    } catch (error: any) {
        console.error('Error in vdnhac command:', error);
        await api.sendMessage(
            `❌ Có lỗi xảy ra!\n\n` +
            `Lỗi: ${error.message}\n\n` +
            `Vui lòng thử lại sau.`,
            event.threadID,
            event.messageID
        );
    }
}

vdnhacCommand.config = {
    name: 'vdnhac',
    description: 'Lấy video nhạc ngẫu nhiên',
    usage: '.vdnhac',
    category: 'media',
    permissionLevel: 3, // Everyone
    cooldown: 10
};
