import { API } from '../../utils/fca';
import { EventData } from '../../types';
import { createCanvas, loadImage, registerFont } from 'canvas';
import axios from 'axios';
import fs from 'fs';
import path from 'path';

/**
 * Download image from URL
 */
async function downloadImage(url: string): Promise<Buffer | null> {
    try {
        const response = await axios({
            method: 'GET',
            url: url,
            responseType: 'arraybuffer',
            timeout: 10000
        });
        return Buffer.from(response.data);
    } catch (error) {
        console.error('Error downloading image:', error);
        return null;
    }
}

/**
 * Create circular clip for avatar
 */
function drawCircularImage(ctx: any, image: any, x: number, y: number, radius: number) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + radius, y + radius, radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(image, x, y, radius * 2, radius * 2);
    ctx.restore();
}

/**
 * Create welcome image with canvas
 */
async function createWelcomeImage(
    userName: string,
    avatarUrl: string,
    memberCount: number
): Promise<string | null> {
    try {
        // Create canvas
        const width = 800;
        const height = 400;
        const canvas = createCanvas(width, height);
        const ctx = canvas.getContext('2d');

        // Draw gradient background
        const gradient = ctx.createLinearGradient(0, 0, width, height);
        gradient.addColorStop(0, '#667eea');
        gradient.addColorStop(1, '#764ba2');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);

        // Add decorative circles
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.beginPath();
        ctx.arc(100, 100, 80, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(700, 300, 100, 0, Math.PI * 2);
        ctx.fill();

        // Download and draw avatar
        const avatarBuffer = await downloadImage(avatarUrl);
        if (avatarBuffer) {
            try {
                const avatar = await loadImage(avatarBuffer);

                // Draw white circle border
                const avatarX = width / 2 - 80;
                const avatarY = 60;
                const avatarRadius = 75;

                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(avatarX + avatarRadius, avatarY + avatarRadius, avatarRadius + 5, 0, Math.PI * 2);
                ctx.fill();

                // Draw circular avatar
                drawCircularImage(ctx, avatar, avatarX, avatarY, avatarRadius);
            } catch (error) {
                console.error('Error loading avatar:', error);
            }
        }

        // Draw "CHÀO MỪNG" text
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 48px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('CHÀO MỪNG', width / 2, 240);

        // Draw user name
        ctx.font = 'bold 36px Arial';
        ctx.fillText(userName, width / 2, 290);

        // Draw member count
        ctx.font = '24px Arial';
        ctx.fillText(`🎉 Thành viên thứ ${memberCount} 🎉`, width / 2, 330);

        // Draw welcome message
        ctx.font = '20px Arial';
        ctx.fillText('Chúc bạn có những trải nghiệm vui vẻ!', width / 2, 365);

        // Save to temp file
        const tempDir = path.join(process.cwd(), 'temp');
        if (!fs.existsSync(tempDir)) {
            fs.mkdirSync(tempDir, { recursive: true });
        }

        const fileName = `welcome_${Date.now()}.png`;
        const filePath = path.join(tempDir, fileName);

        const buffer = canvas.toBuffer('image/png');
        fs.writeFileSync(filePath, buffer);

        return filePath;
    } catch (error) {
        console.error('Error creating welcome image:', error);
        return null;
    }
}

/**
 * Get thread info to count members
 */
async function getThreadInfo(api: API, threadID: string): Promise<number> {
    return new Promise((resolve) => {
        api.getThreadInfo(threadID, (err: any, info: any) => {
            if (err || !info) {
                resolve(0);
            } else {
                resolve(info.participantIDs?.length || 0);
            }
        });
    });
}

/**
 * Handle welcome event for new members
 */
export async function handleWelcome(
    api: API,
    event: EventData
): Promise<void> {
    try {
        const { threadID, logMessageData } = event;

        // Check if this is a new member event
        if (!logMessageData || !logMessageData.addedParticipants) {
            return;
        }

        const newMembers = logMessageData.addedParticipants;

        // Get current member count
        const memberCount = await getThreadInfo(api, threadID);

        // Process each new member
        for (const member of newMembers) {
            const userId = member.userFbId || member.id;
            const userName = member.fullName || member.name || 'Thành viên mới';

            if (!userId) continue;

            try {
                // Get user avatar URL
                const avatarUrl = `https://graph.facebook.com/${userId}/picture?width=512&height=512&access_token=6628568379%7Cc1e620fa708a1d5696fb991c1bde5662`;

                // Create welcome image
                const imagePath = await createWelcomeImage(userName, avatarUrl, memberCount);

                if (imagePath) {
                    // Send welcome message with image
                    const message = {
                        body: `🎊 Chào mừng ${userName} đã tham gia nhóm!\n\n` +
                            `👥 Hiện tại nhóm có ${memberCount} thành viên\n` +
                            `💬 Hãy giới thiệu bản thân nhé!`,
                        attachment: fs.createReadStream(imagePath)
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

                    // Clean up image file
                    setTimeout(() => {
                        if (fs.existsSync(imagePath)) {
                            fs.unlinkSync(imagePath);
                        }
                    }, 5000);

                    console.log(`✅ Sent welcome message for ${userName} (${userId})`);
                } else {
                    // Fallback: send text-only welcome
                    await api.sendMessage(
                        `🎊 Chào mừng ${userName} đã tham gia nhóm!\n\n` +
                        `👥 Hiện tại nhóm có ${memberCount} thành viên\n` +
                        `💬 Hãy giới thiệu bản thân nhé!`,
                        threadID
                    );
                }

                // Wait a bit between welcomes if multiple members join
                if (newMembers.length > 1) {
                    await new Promise(resolve => setTimeout(resolve, 2000));
                }
            } catch (error: any) {
                console.error(`Error welcoming user ${userId}:`, error.message);
            }
        }
    } catch (error: any) {
        console.error('Error in handleWelcome:', error);
    }
}
