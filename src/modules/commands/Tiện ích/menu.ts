import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import { commandRegistry } from '../../../includes/handle/commandRegistry';
import fs from 'fs';
import path from 'path';

// Category mapping với emoji và mô tả
const categoryInfo: Record<string, { emoji: string; name: string; desc: string }> = {
    'admin': { emoji: '👑', name: 'ADMIN', desc: 'Quản lý bot & nhóm' },
    'coin': { emoji: '💰', name: 'COIN', desc: 'Kiếm & quản lý coin' },
    'economy': { emoji: '💰', name: 'COIN', desc: 'Kiếm & quản lý coin' },
    'game': { emoji: '🎮', name: 'GAME', desc: 'Trò chơi giải trí' },
    'nhóm': { emoji: '👥', name: 'NHÓM', desc: 'Quản lý thành viên' },
    'spam': { emoji: '💬', name: 'SPAM', desc: 'Spam & tag liên tục' },
    'thống kê': { emoji: '📊', name: 'THỐNG KÊ', desc: 'Xem thống kê nhóm' },
    'tiện ích': { emoji: '🛠️', name: 'TIỆN ÍCH', desc: 'Công cụ hữu ích' },
    'utility': { emoji: '🛠️', name: 'TIỆN ÍCH', desc: 'Công cụ hữu ích' },
    'tìm kiếm': { emoji: '🔍', name: 'TÌM KIẾM', desc: 'Tìm kiếm thông tin' },
    'ảnh': { emoji: '🖼️', name: 'ẢNH', desc: 'Tạo & chỉnh sửa ảnh' },
    'media': { emoji: '🎬', name: 'MEDIA', desc: 'Tải video & nhạc' },
    'auto': { emoji: '🤖', name: 'AUTO', desc: 'Tự động hóa' },
    'other': { emoji: '📦', name: 'KHÁC', desc: 'Lệnh khác' },
};

export default async function menuCommand(
    api: API,
    event: EventData,
    ctx: CommandContext
): Promise<void> {
    try {
        const { args } = ctx;
        const { threadID } = event;

        // Load config để lấy prefix
        const configPath = path.join(process.cwd(), 'config.json');
        const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
        const prefix = config.prefix || '!';

        // Ensure registry is initialized
        await commandRegistry.initialize(
            path.join(process.cwd(), 'src/modules/commands')
        );

        // Nếu có args[1], hiển thị lệnh theo category
        if (args.length > 1) {
            const categoryQuery = args[1].toLowerCase();
            const allCategories = commandRegistry.getAllCategories();

            // Tìm category khớp
            const matchedCategory = allCategories.find(cat =>
                cat.toLowerCase() === categoryQuery ||
                categoryInfo[cat.toLowerCase()]?.name.toLowerCase() === categoryQuery
            );

            if (matchedCategory) {
                const commands = commandRegistry.getCommandsByCategory(matchedCategory);
                const catInfo = categoryInfo[matchedCategory.toLowerCase()] || categoryInfo['other'];

                let message = '╔═══════════════════════════════════╗\n';
                message += `║  ${catInfo.emoji} ${catInfo.name.padEnd(30)} ║\n`;
                message += '╠═══════════════════════════════════╣\n';
                message += `║  ${catInfo.desc.padEnd(30)} ║\n`;
                message += '╠═══════════════════════════════════╣\n\n';

                // Sắp xếp lệnh theo alphabet
                const sortedCommands = commands.sort((a, b) => a.name.localeCompare(b.name));

                sortedCommands.forEach((cmdConfig, index) => {
                    message += `${(index + 1).toString().padStart(2, '0')}. ${prefix}${cmdConfig.name}\n`;
                    if (cmdConfig.description) {
                        message += `    └─ ${cmdConfig.description}\n`;
                    }
                    message += '\n';
                });

                message += `╚═══════════════════════════════════╝\n`;
                message += `💡 Gõ ${prefix}help <lệnh> để xem chi tiết`;

                await api.sendMessage(message, threadID);
                return;
            } else {
                await api.sendMessage(
                    `❌ Không tìm thấy danh mục "${categoryQuery}"!\n💡 Gõ ${prefix}menu để xem tất cả danh mục.`,
                    threadID
                );
                return;
            }
        }

        // Hiển thị menu chính với tất cả categories
        const allCategories = commandRegistry.getAllCategories();
        const commandsByCategory = new Map<string, number>();

        // Đếm số lệnh trong mỗi category
        for (const category of allCategories) {
            const commands = commandRegistry.getCommandsByCategory(category);
            const catInfo = categoryInfo[category.toLowerCase()] || categoryInfo['other'];
            const displayName = catInfo.name;

            const currentCount = commandsByCategory.get(displayName) || 0;
            commandsByCategory.set(displayName, currentCount + commands.length);
        }

        // Tạo menu
        let message = '╔═══════════════════════════════════╗\n';
        message += '║      🤖 MENU BOT COMMANDS 🤖      ║\n';
        message += '╠═══════════════════════════════════╣\n';
        message += `║  Tổng số lệnh: ${commandRegistry.getAllCommands().size.toString().padStart(3)} lệnh${' '.repeat(17)}║\n`;
        message += '╚═══════════════════════════════════╝\n\n';

        // Sắp xếp categories
        const sortedCategories = Array.from(new Set(
            allCategories.map(c => {
                const catInfo = categoryInfo[c.toLowerCase()] || categoryInfo['other'];
                return catInfo.name;
            })
        )).sort();

        // Hiển thị từng category
        sortedCategories.forEach((catName) => {
            const count = commandsByCategory.get(catName) || 0;
            const catData = Object.values(categoryInfo).find(c => c.name === catName) || categoryInfo['other'];

            message += `${catData.emoji} ${catName} (${count} lệnh)\n`;
            message += `   ${catData.desc}\n`;
            message += `   → ${prefix}menu ${catName.toLowerCase()}\n\n`;
        });

        message += '─'.repeat(35) + '\n';
        message += `💡 Gõ ${prefix}menu <danh mục> để xem chi tiết\n`;
        message += `📖 Gõ ${prefix}help <lệnh> để xem hướng dẫn\n`;
        message += '─'.repeat(35) + '\n';
        message += '🏢 Bot by Khánh Duy';

        await api.sendMessage(message, threadID);
    } catch (error) {
        console.error('Menu command error:', error);
        await api.sendMessage('⚠️ Đã xảy ra lỗi khi hiển thị menu. Vui lòng thử lại sau.', event.threadID);
    }
}

menuCommand.config = {
    name: 'menu',
    aliases: ['m', 'commands'],
    description: 'Xem menu lệnh bot theo danh mục',
    usage: 'menu [danh mục]',
    category: 'tiện ích',
    permissionLevel: 0,
    cooldown: 3
};

