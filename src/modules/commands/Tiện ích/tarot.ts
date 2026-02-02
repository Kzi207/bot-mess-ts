import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import { GoogleGenerativeAI } from '@google/generative-ai';
import fs from 'fs';
import path from 'path';

// Tarot Card Interface
interface TarotCard {
    name: string;
    nameEn: string;
    upright: string;
    reversed: string;
    category: 'major' | 'minor';
    suit?: 'wands' | 'cups' | 'swords' | 'pentacles';
}

// 22 Major Arcana Cards
const majorArcana: TarotCard[] = [
    { name: 'Kẻ Ngốc', nameEn: 'The Fool', upright: 'Khởi đầu mới, tự do, vô tư', reversed: 'Liều lĩnh, thiếu chuẩn bị', category: 'major' },
    { name: 'Nhà Ảo Thuật', nameEn: 'The Magician', upright: 'Sức mạnh, kỹ năng, hành động', reversed: 'Thao túng, lừa dối', category: 'major' },
    { name: 'Nữ Tư Tế', nameEn: 'The High Priestess', upright: 'Trực giác, bí ẩn, tiềm thức', reversed: 'Bí mật, thiếu trực giác', category: 'major' },
    { name: 'Nữ Hoàng', nameEn: 'The Empress', upright: 'Sinh sản, nuôi dưỡng, dồi dào', reversed: 'Phụ thuộc, nghèo nàn', category: 'major' },
    { name: 'Nam Hoàng', nameEn: 'The Emperor', upright: 'Quyền lực, cấu trúc, kiểm soát', reversed: 'Độc đoán, cứng nhắc', category: 'major' },
    { name: 'Giáo Hoàng', nameEn: 'The Hierophant', upright: 'Truyền thống, tâm linh, đạo đức', reversed: 'Nổi loạn, phi truyền thống', category: 'major' },
    { name: 'Người Yêu', nameEn: 'The Lovers', upright: 'Tình yêu, hòa hợp, lựa chọn', reversed: 'Mất cân bằng, bất hòa', category: 'major' },
    { name: 'Cỗ Xe', nameEn: 'The Chariot', upright: 'Ý chí, quyết tâm, chiến thắng', reversed: 'Mất kiểm soát, thất bại', category: 'major' },
    { name: 'Sức Mạnh', nameEn: 'Strength', upright: 'Can đảm, kiên nhẫn, lòng từ bi', reversed: 'Yếu đuối, tự ti', category: 'major' },
    { name: 'Ẩn Sĩ', nameEn: 'The Hermit', upright: 'Tìm kiếm nội tâm, cô đơn, trí tuệ', reversed: 'Cô lập, cô đơn quá mức', category: 'major' },
    { name: 'Bánh Xe Vận Mệnh', nameEn: 'Wheel of Fortune', upright: 'Thay đổi, vận may, chu kỳ', reversed: 'Vận rủi, kháng cự thay đổi', category: 'major' },
    { name: 'Công Lý', nameEn: 'Justice', upright: 'Công bằng, chân lý, luật pháp', reversed: 'Bất công, thiếu trách nhiệm', category: 'major' },
    { name: 'Người Treo Ngược', nameEn: 'The Hanged Man', upright: 'Hy sinh, buông bỏ, góc nhìn mới', reversed: 'Trì hoãn, kháng cự', category: 'major' },
    { name: 'Cái Chết', nameEn: 'Death', upright: 'Kết thúc, chuyển đổi, tái sinh', reversed: 'Kháng cự thay đổi, trì trệ', category: 'major' },
    { name: 'Tiết Độ', nameEn: 'Temperance', upright: 'Cân bằng, điều độ, hòa hợp', reversed: 'Mất cân bằng, thái quá', category: 'major' },
    { name: 'Ác Quỷ', nameEn: 'The Devil', upright: 'Ràng buộc, nghiện ngập, vật chất', reversed: 'Giải thoát, tự do', category: 'major' },
    { name: 'Tháp', nameEn: 'The Tower', upright: 'Thay đổi đột ngột, hỗn loạn, mặc khải', reversed: 'Tránh thảm họa, sợ hãi', category: 'major' },
    { name: 'Ngôi Sao', nameEn: 'The Star', upright: 'Hy vọng, niềm tin, đổi mới', reversed: 'Tuyệt vọng, thiếu niềm tin', category: 'major' },
    { name: 'Mặt Trăng', nameEn: 'The Moon', upright: 'Ảo tưởng, sợ hãi, tiềm thức', reversed: 'Giải phóng sợ hãi, rõ ràng', category: 'major' },
    { name: 'Mặt Trời', nameEn: 'The Sun', upright: 'Thành công, vui vẻ, tích cực', reversed: 'Bi quan, thất bại tạm thời', category: 'major' },
    { name: 'Phán Xét', nameEn: 'Judgement', upright: 'Phán xét, tái sinh, tha thứ', reversed: 'Tự nghi ngờ, thiếu nhận thức', category: 'major' },
    { name: 'Thế Giới', nameEn: 'The World', upright: 'Hoàn thành, thành tựu, hòa nhập', reversed: 'Thiếu hoàn thành, trì hoãn', category: 'major' }
];

// Sample Minor Arcana (56 cards - simplified version with key cards)
const minorArcana: TarotCard[] = [
    // Wands (Gậy) - 14 cards
    { name: 'Át Gậy', nameEn: 'Ace of Wands', upright: 'Cảm hứng, cơ hội mới, tiềm năng', reversed: 'Thiếu năng lượng, trì hoãn', category: 'minor', suit: 'wands' },
    { name: 'Hai Gậy', nameEn: 'Two of Wands', upright: 'Kế hoạch, quyết định, tiến bộ', reversed: 'Sợ hãi, thiếu kế hoạch', category: 'minor', suit: 'wands' },
    { name: 'Ba Gậy', nameEn: 'Three of Wands', upright: 'Mở rộng, tầm nhìn xa, tiến triển', reversed: 'Trở ngại, thiếu tầm nhìn', category: 'minor', suit: 'wands' },
    { name: 'Bốn Gậy', nameEn: 'Four of Wands', upright: 'Ăn mừng, hòa hợp, nhà cửa', reversed: 'Bất ổn, thiếu hỗ trợ', category: 'minor', suit: 'wands' },
    { name: 'Năm Gậy', nameEn: 'Five of Wands', upright: 'Xung đột, cạnh tranh, căng thẳng', reversed: 'Tránh xung đột, hòa giải', category: 'minor', suit: 'wands' },
    { name: 'Sáu Gậy', nameEn: 'Six of Wands', upright: 'Chiến thắng, công nhận, thành công', reversed: 'Thất bại, thiếu công nhận', category: 'minor', suit: 'wands' },
    { name: 'Bảy Gậy', nameEn: 'Seven of Wands', upright: 'Thách thức, bảo vệ, kiên trì', reversed: 'Áp lực, từ bỏ', category: 'minor', suit: 'wands' },
    { name: 'Tám Gậy', nameEn: 'Eight of Wands', upright: 'Tốc độ, hành động, chuyển động', reversed: 'Chậm trễ, thất vọng', category: 'minor', suit: 'wands' },
    { name: 'Chín Gậy', nameEn: 'Nine of Wands', upright: 'Kiên cường, bền bỉ, ranh giới', reversed: 'Kiệt sức, hoang mang', category: 'minor', suit: 'wands' },
    { name: 'Mười Gậy', nameEn: 'Ten of Wands', upright: 'Gánh nặng, trách nhiệm, căng thẳng', reversed: 'Giải phóng gánh nặng, ủy thác', category: 'minor', suit: 'wands' },
    { name: 'Hiệp Sĩ Gậy', nameEn: 'Page of Wands', upright: 'Nhiệt huyết, khám phá, tự do', reversed: 'Thiếu định hướng, bốc đồng', category: 'minor', suit: 'wands' },
    { name: 'Kỵ Sĩ Gậy', nameEn: 'Knight of Wands', upright: 'Hành động, phiêu lưu, năng lượng', reversed: 'Bốc đồng, liều lĩnh', category: 'minor', suit: 'wands' },
    { name: 'Nữ Hoàng Gậy', nameEn: 'Queen of Wands', upright: 'Tự tin, quyến rũ, quyết đoán', reversed: 'Ghen tuông, bất an', category: 'minor', suit: 'wands' },
    { name: 'Vua Gậy', nameEn: 'King of Wands', upright: 'Lãnh đạo, tầm nhìn, doanh nhân', reversed: 'Độc đoán, bốc đồng', category: 'minor', suit: 'wands' },

    // Cups (Chén) - 14 cards
    { name: 'Át Chén', nameEn: 'Ace of Cups', upright: 'Tình yêu mới, cảm xúc, trực giác', reversed: 'Cảm xúc bị chặn, trống rỗng', category: 'minor', suit: 'cups' },
    { name: 'Hai Chén', nameEn: 'Two of Cups', upright: 'Quan hệ, kết nối, hợp tác', reversed: 'Mất cân bằng, chia tay', category: 'minor', suit: 'cups' },
    { name: 'Ba Chén', nameEn: 'Three of Cups', upright: 'Ăn mừng, tình bạn, cộng đồng', reversed: 'Cô lập, dư thừa', category: 'minor', suit: 'cups' },
    { name: 'Bốn Chén', nameEn: 'Four of Cups', upright: 'Trầm tư, chán nản, đánh giá lại', reversed: 'Động lực mới, nhận thức', category: 'minor', suit: 'cups' },
    { name: 'Năm Chén', nameEn: 'Five of Cups', upright: 'Mất mát, hối tiếc, thất vọng', reversed: 'Chấp nhận, tiến lên', category: 'minor', suit: 'cups' },
    { name: 'Sáu Chén', nameEn: 'Six of Cups', upright: 'Hoài niệm, tuổi thơ, hồi ức', reversed: 'Sống trong quá khứ, thiếu tưởng tượng', category: 'minor', suit: 'cups' },
    { name: 'Bảy Chén', nameEn: 'Seven of Cups', upright: 'Lựa chọn, ảo tưởng, mơ mộng', reversed: 'Rõ ràng, quyết định', category: 'minor', suit: 'cups' },
    { name: 'Tám Chén', nameEn: 'Eight of Cups', upright: 'Rời bỏ, tìm kiếm, thay đổi', reversed: 'Sợ thay đổi, trì hoãn', category: 'minor', suit: 'cups' },
    { name: 'Chín Chén', nameEn: 'Nine of Cups', upright: 'Thỏa mãn, hạnh phúc, ước nguyện', reversed: 'Tham lam, không hài lòng', category: 'minor', suit: 'cups' },
    { name: 'Mười Chén', nameEn: 'Ten of Cups', upright: 'Hạnh phúc gia đình, hòa hợp, tình yêu', reversed: 'Mất hòa hợp, giá trị gia đình', category: 'minor', suit: 'cups' },
    { name: 'Hiệp Sĩ Chén', nameEn: 'Page of Cups', upright: 'Sáng tạo, trực giác, tin tức tốt', reversed: 'Cảm xúc bất ổn, thiếu sáng tạo', category: 'minor', suit: 'cups' },
    { name: 'Kỵ Sĩ Chén', nameEn: 'Knight of Cups', upright: 'Lãng mạn, quyến rũ, tưởng tượng', reversed: 'Không thực tế, thất vọng', category: 'minor', suit: 'cups' },
    { name: 'Nữ Hoàng Chén', nameEn: 'Queen of Cups', upright: 'Từ bi, trực giác, nuôi dưỡng', reversed: 'Cảm xúc bất ổn, phụ thuộc', category: 'minor', suit: 'cups' },
    { name: 'Vua Chén', nameEn: 'King of Cups', upright: 'Cân bằng cảm xúc, từ bi, kiểm soát', reversed: 'Thao túng cảm xúc, bất ổn', category: 'minor', suit: 'cups' },

    // Swords (Kiếm) - 14 cards
    { name: 'Át Kiếm', nameEn: 'Ace of Swords', upright: 'Rõ ràng, chân lý, đột phá', reversed: 'Nhầm lẫn, hỗn loạn', category: 'minor', suit: 'swords' },
    { name: 'Hai Kiếm', nameEn: 'Two of Swords', upright: 'Bế tắc, quyết định khó, cân bằng', reversed: 'Nhầm lẫn, thông tin quá tải', category: 'minor', suit: 'swords' },
    { name: 'Ba Kiếm', nameEn: 'Three of Swords', upright: 'Đau khổ, mất mát, buồn bã', reversed: 'Hồi phục, tha thứ', category: 'minor', suit: 'swords' },
    { name: 'Bốn Kiếm', nameEn: 'Four of Swords', upright: 'Nghỉ ngơi, hồi phục, trầm tư', reversed: 'Kiệt sức, căng thẳng', category: 'minor', suit: 'swords' },
    { name: 'Năm Kiếm', nameEn: 'Five of Swords', upright: 'Xung đột, thất bại, tranh cãi', reversed: 'Hòa giải, tha thứ', category: 'minor', suit: 'swords' },
    { name: 'Sáu Kiếm', nameEn: 'Six of Swords', upright: 'Chuyển đổi, di chuyển, phục hồi', reversed: 'Kháng cự thay đổi, trì hoãn', category: 'minor', suit: 'swords' },
    { name: 'Bảy Kiếm', nameEn: 'Seven of Swords', upright: 'Lừa dối, chiến lược, tránh né', reversed: 'Bị phát hiện, lương tâm', category: 'minor', suit: 'swords' },
    { name: 'Tám Kiếm', nameEn: 'Eight of Swords', upright: 'Bị giam cầm, hạn chế, nạn nhân', reversed: 'Tự do, giải phóng', category: 'minor', suit: 'swords' },
    { name: 'Chín Kiếm', nameEn: 'Nine of Swords', upright: 'Lo lắng, sợ hãi, ác mộng', reversed: 'Hy vọng, phục hồi', category: 'minor', suit: 'swords' },
    { name: 'Mười Kiếm', nameEn: 'Ten of Swords', upright: 'Kết thúc đau đớn, phản bội, mất mát', reversed: 'Phục hồi, tái sinh', category: 'minor', suit: 'swords' },
    { name: 'Hiệp Sĩ Kiếm', nameEn: 'Page of Swords', upright: 'Tò mò, cảnh giác, tin tức', reversed: 'Tin đồn, gián điệp', category: 'minor', suit: 'swords' },
    { name: 'Kỵ Sĩ Kiếm', nameEn: 'Knight of Swords', upright: 'Hành động, bốc đồng, quyết đoán', reversed: 'Liều lĩnh, thiếu kế hoạch', category: 'minor', suit: 'swords' },
    { name: 'Nữ Hoàng Kiếm', nameEn: 'Queen of Swords', upright: 'Độc lập, rõ ràng, trực tiếp', reversed: 'Lạnh lùng, cay độc', category: 'minor', suit: 'swords' },
    { name: 'Vua Kiếm', nameEn: 'King of Swords', upright: 'Trí tuệ, chân lý, quyền lực', reversed: 'Thao túng, độc đoán', category: 'minor', suit: 'swords' },

    // Pentacles (Xu) - 14 cards
    { name: 'Át Xu', nameEn: 'Ace of Pentacles', upright: 'Cơ hội mới, thịnh vượng, biểu hiện', reversed: 'Mất cơ hội, tham lam', category: 'minor', suit: 'pentacles' },
    { name: 'Hai Xu', nameEn: 'Two of Pentacles', upright: 'Cân bằng, ưu tiên, thích nghi', reversed: 'Mất cân bằng, quá tải', category: 'minor', suit: 'pentacles' },
    { name: 'Ba Xu', nameEn: 'Three of Pentacles', upright: 'Làm việc nhóm, hợp tác, học hỏi', reversed: 'Thiếu làm việc nhóm, bất hòa', category: 'minor', suit: 'pentacles' },
    { name: 'Bốn Xu', nameEn: 'Four of Pentacles', upright: 'Kiểm soát, an toàn, tiết kiệm', reversed: 'Tham lam, bủn xỉn', category: 'minor', suit: 'pentacles' },
    { name: 'Năm Xu', nameEn: 'Five of Pentacles', upright: 'Khó khăn tài chính, nghèo khó, cô lập', reversed: 'Phục hồi tài chính, cải thiện', category: 'minor', suit: 'pentacles' },
    { name: 'Sáu Xu', nameEn: 'Six of Pentacles', upright: 'Hào phóng, từ thiện, chia sẻ', reversed: 'Ích kỷ, nợ nần', category: 'minor', suit: 'pentacles' },
    { name: 'Bảy Xu', nameEn: 'Seven of Pentacles', upright: 'Đầu tư, kiên nhẫn, đánh giá', reversed: 'Thiếu kiên nhẫn, thất vọng', category: 'minor', suit: 'pentacles' },
    { name: 'Tám Xu', nameEn: 'Eight of Pentacles', upright: 'Kỹ năng, chuyên môn, chăm chỉ', reversed: 'Thiếu tập trung, hoàn hảo', category: 'minor', suit: 'pentacles' },
    { name: 'Chín Xu', nameEn: 'Nine of Pentacles', upright: 'Độc lập, thịnh vượng, tự tin', reversed: 'Phụ thuộc, thiếu kỷ luật', category: 'minor', suit: 'pentacles' },
    { name: 'Mười Xu', nameEn: 'Ten of Pentacles', upright: 'Di sản, gia đình, ổn định', reversed: 'Mất ổn định, vấn đề gia đình', category: 'minor', suit: 'pentacles' },
    { name: 'Hiệp Sĩ Xu', nameEn: 'Page of Pentacles', upright: 'Cơ hội, học hỏi, biểu hiện', reversed: 'Thiếu tiến bộ, trì hoãn', category: 'minor', suit: 'pentacles' },
    { name: 'Kỵ Sĩ Xu', nameEn: 'Knight of Pentacles', upright: 'Chăm chỉ, trách nhiệm, đáng tin', reversed: 'Lười biếng, cứng nhắc', category: 'minor', suit: 'pentacles' },
    { name: 'Nữ Hoàng Xu', nameEn: 'Queen of Pentacles', upright: 'Nuôi dưỡng, thực tế, an toàn', reversed: 'Vật chất, ghen tuông', category: 'minor', suit: 'pentacles' },
    { name: 'Vua Xu', nameEn: 'King of Pentacles', upright: 'Thịnh vượng, an toàn, lãnh đạo', reversed: 'Tham lam, vật chất', category: 'minor', suit: 'pentacles' }
];

// All 78 Tarot Cards
const allTarotCards: TarotCard[] = [...majorArcana, ...minorArcana];

/**
 * Get Gemini API Key from config
 */
function getGeminiApiKey(): string {
    try {
        const configPath = path.join(process.cwd(), 'config.json');
        if (fs.existsSync(configPath)) {
            const raw = fs.readFileSync(configPath, 'utf-8');
            if (raw && raw.trim()) {
                const config = JSON.parse(raw);
                return config.geminiApiKey || '';
            }
        }
    } catch (error) {
        console.error('Error reading Gemini API key:', error);
    }
    return '';
}

/**
 * Parse birthdate from DD/MM/YYYY format
 */
function parseBirthdate(dateStr: string): Date | null {
    // Trim whitespace
    dateStr = dateStr.trim();

    const parts = dateStr.split('/');
    console.log('[TAROT DEBUG] Input:', JSON.stringify(dateStr), 'Parts:', parts);
    if (parts.length !== 3) {
        console.log('[TAROT DEBUG] Wrong number of parts:', parts.length);
        return null;
    }

    const day = parseInt(parts[0].trim(), 10);
    const month = parseInt(parts[1].trim(), 10);
    const year = parseInt(parts[2].trim(), 10);

    console.log('[TAROT DEBUG] Parsed:', { day, month, year });
    if (isNaN(day) || isNaN(month) || isNaN(year)) {
        console.log('[TAROT DEBUG] NaN detected');
        return null;
    }
    if (day < 1 || day > 31 || month < 1 || month > 12 || year < 1900 || year > 2100) {
        console.log('[TAROT DEBUG] Out of range:', { day, month, year });
        return null;
    }

    const date = new Date(year, month - 1, day);
    console.log('[TAROT DEBUG] Date created:', date);
    console.log('[TAROT DEBUG] Date values:', {
        getDate: date.getDate(),
        getMonth: date.getMonth(),
        getFullYear: date.getFullYear(),
        expected: { day, month: month - 1, year }
    });

    if (date.getDate() !== day || date.getMonth() !== month - 1 || date.getFullYear() !== year) {
        console.log('[TAROT DEBUG] Validation FAILED');
        return null;
    }

    console.log('[TAROT DEBUG] Validation SUCCESS');
    return date;
}

/**
 * Generate seed from birthdate and current date for reproducible randomness
 */
function generateSeed(birthdate: Date): number {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`;
    const birthdateStr = `${birthdate.getFullYear()}-${birthdate.getMonth()}-${birthdate.getDate()}`;

    let hash = 0;
    const str = birthdateStr + todayStr;
    for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
    }
    return Math.abs(hash);
}

/**
 * Seeded random number generator
 */
class SeededRandom {
    private seed: number;

    constructor(seed: number) {
        this.seed = seed;
    }

    next(): number {
        this.seed = (this.seed * 9301 + 49297) % 233280;
        return this.seed / 233280;
    }

    nextInt(max: number): number {
        return Math.floor(this.next() * max);
    }
}

/**
 * Draw 3 tarot cards based on birthdate
 */
function drawCards(birthdate: Date): Array<{ card: TarotCard; reversed: boolean; position: string }> {
    const seed = generateSeed(birthdate);
    const rng = new SeededRandom(seed);

    const positions = ['Quá khứ', 'Hiện tại', 'Tương lai'];
    const drawnCards: Array<{ card: TarotCard; reversed: boolean; position: string }> = [];
    const usedIndices = new Set<number>();

    for (let i = 0; i < 3; i++) {
        let cardIndex: number;
        do {
            cardIndex = rng.nextInt(allTarotCards.length);
        } while (usedIndices.has(cardIndex));

        usedIndices.add(cardIndex);
        const card = allTarotCards[cardIndex];
        const reversed = rng.next() > 0.5;

        drawnCards.push({
            card,
            reversed,
            position: positions[i]
        });
    }

    return drawnCards;
}

/**
 * Get AI interpretation from Gemini
 */
async function getAIInterpretation(
    birthdate: Date,
    question: string,
    cards: Array<{ card: TarotCard; reversed: boolean; position: string }>
): Promise<string> {
    const apiKey = getGeminiApiKey();

    if (!apiKey || apiKey.trim() === '') {
        // Fallback to basic interpretation without AI
        return generateBasicInterpretation(cards);
    }

    try {
        const genAI = new GoogleGenerativeAI(apiKey);
        const model = genAI.getGenerativeModel({
            model: 'gemini-2.0-flash-exp',
            systemInstruction: {
                parts: [{
                    text: `Bạn là một chuyên gia xem bài Tarot với nhiều năm kinh nghiệm. Bạn có khả năng giải thích ý nghĩa sâu sắc của các lá bài Tarot và đưa ra lời khuyên thiết thực cho người hỏi.

Phong cách của bạn:
- Thân thiện, ấm áp và đầy cảm thông
- Giải thích rõ ràng, dễ hiểu
- Kết nối các lá bài với câu hỏi cụ thể
- Đưa ra lời khuyên thực tế và có ích
- Sử dụng ngôn ngữ tiếng Việt tự nhiên

Khi giải bài Tarot:
1. Giải thích ý nghĩa của từng lá bài trong ngữ cảnh vị trí (Quá khứ/Hiện tại/Tương lai)
2. Kết nối các lá bài với nhau để tạo thành một câu chuyện liền mạch
3. Liên hệ trực tiếp với câu hỏi của người hỏi
4. Đưa ra lời khuyên cụ thể và có thể thực hiện được`
                }],
                role: 'model'
            },
            generationConfig: {
                temperature: 0.8,
                topK: 40,
                topP: 0.95,
                maxOutputTokens: 2048,
            }
        });

        const cardsInfo = cards.map(({ card, reversed, position }) => {
            const meaning = reversed ? card.reversed : card.upright;
            const orientation = reversed ? 'Ngược' : 'Xuôi';
            return `${position}: ${card.name} (${card.nameEn}) - ${orientation}\nÝ nghĩa: ${meaning}`;
        }).join('\n\n');

        const birthdateStr = `${birthdate.getDate()}/${birthdate.getMonth() + 1}/${birthdate.getFullYear()}`;

        const prompt = `Người hỏi sinh ngày ${birthdateStr} muốn xem bài Tarot về: "${question}"

Các lá bài đã rút:
${cardsInfo}

Hãy giải thích ý nghĩa của bộ bài này theo cấu trúc sau:

🌅 QUÁ KHỨ:
[Giải thích lá bài quá khứ trong ngữ cảnh câu hỏi - 3-4 câu. Phân tích những gì đã xảy ra, nguyên nhân dẫn đến tình trạng hiện tại]

⭐ HIỆN TẠI:
[Giải thích lá bài hiện tại trong ngữ cảnh câu hỏi - 3-4 câu. Mô tả rõ tình trạng hiện tại, những thách thức và cơ hội đang có]

🌟 TƯƠNG LAI:
[Giải thích lá bài tương lai trong ngữ cảnh câu hỏi - 3-4 câu. Dự báo xu hướng phát triển, những gì có thể xảy ra nếu tiếp tục theo hướng hiện tại]

💫 TỔNG QUAN & LỜI KHUYÊN:
[Kết nối 3 lá bài thành một câu chuyện hoàn chỉnh - 2-3 câu]

🎯 LỜI KHUYÊN CỤ THỂ:
[Đưa ra 3-5 lời khuyên cụ thể, chi tiết và có thể thực hiện được ngay. Mỗi lời khuyên nên:
- Bắt đầu bằng dấu • hoặc số thứ tự
- Rõ ràng, cụ thể (không chung chung)
- Có thể áp dụng ngay vào cuộc sống
- Liên quan trực tiếp đến câu hỏi "${question}"
Ví dụ: "• Hãy dành 15 phút mỗi ngày để..." thay vì "Hãy chú ý hơn..."]`;

        const result = await model.generateContent(prompt);
        const response = await result.response;
        return response.text();

    } catch (error: any) {
        console.error('Error calling Gemini API:', error);
        return generateBasicInterpretation(cards);
    }
}

/**
 * Generate basic interpretation without AI (fallback)
 */
function generateBasicInterpretation(
    cards: Array<{ card: TarotCard; reversed: boolean; position: string }>
): string {
    let interpretation = '';

    cards.forEach(({ card, reversed, position }) => {
        const meaning = reversed ? card.reversed : card.upright;
        const orientation = reversed ? 'Ngược' : 'Xuôi';

        let emoji = '🌅';
        if (position === 'Hiện tại') emoji = '⭐';
        if (position === 'Tương lai') emoji = '🌟';

        interpretation += `${emoji} ${position.toUpperCase()}: ${card.name} (${orientation})\n`;

        // Add detailed explanation based on position
        if (position === 'Quá khứ') {
            interpretation += `Lá bài này cho thấy ${meaning.toLowerCase()}. Đây là nền tảng của tình huống hiện tại, những gì đã xảy ra đã định hình cách bạn nhìn nhận vấn đề. Hãy nhận thức được ảnh hưởng của quá khứ để có thể tiến về phía trước một cách sáng suốt hơn.\n\n`;
        } else if (position === 'Hiện tại') {
            interpretation += `Hiện tại, bạn đang trải qua giai đoạn ${meaning.toLowerCase()}. Đây là thời điểm quan trọng để bạn nhận ra những cơ hội và thách thức đang hiện hữu. Hãy tập trung vào những gì đang diễn ra xung quanh bạn và đưa ra quyết định phù hợp.\n\n`;
        } else if (position === 'Tương lai') {
            interpretation += `Tương lai có xu hướng hướng tới ${meaning.toLowerCase()}. Đây là dự báo dựa trên con đường hiện tại của bạn. Hãy nhớ rằng tương lai không cố định - những hành động và quyết định của bạn ngày hôm nay sẽ định hình ngày mai.\n\n`;
        }
    });

    interpretation += `💫 TỔNG QUAN & LỜI KHUYÊN:\n`;
    interpretation += `Bộ bài cho thấy một hành trình từ ${cards[0].card.name} (quá khứ) qua ${cards[1].card.name} (hiện tại) đến ${cards[2].card.name} (tương lai). `;
    interpretation += `Hãy học hỏi từ những gì đã qua, tận dụng cơ hội hiện tại và chuẩn bị cho những thay đổi sắp tới. `;
    interpretation += `Mỗi lá bài đều mang một thông điệp quan trọng - hãy suy ngẫm kỹ về ý nghĩa của chúng trong bối cảnh câu hỏi của bạn.\n\n`;

    interpretation += `🎯 LỜI KHUYÊN CỤ THỂ:\n`;
    interpretation += `• Dành thời gian suy ngẫm về những gì các lá bài đang nói với bạn\n`;
    interpretation += `• Tin tưởng vào trực giác của bản thân khi đưa ra quyết định\n`;
    interpretation += `• Hành động dựa trên sự hiểu biết mà bạn đã nhận được\n`;
    interpretation += `• Nhớ rằng bạn có quyền kiểm soát vận mệnh của chính mình`;

    return interpretation;
}

/**
 * Main tarot command
 */
export default async function tarotCommand(
    api: API,
    event: EventData,
    ctx: CommandContext
): Promise<void> {
    try {
        const { threadID, messageID } = event;
        const { args } = ctx;

        // args[0] is the command name, args[1] is birthdate, args[2+] is question
        // Check arguments (need at least 3: command, birthdate, question)
        if (args.length < 3) {
            return api.sendMessage(
                `📖 HƯỚNG DẪN XEM BÀI TAROT\n\n` +
                `Cách dùng: .tarot <ngày/tháng/năm> <câu hỏi>\n\n` +
                `Ví dụ:\n` +
                `• .tarot 15/05/1995 tình yêu\n` +
                `• .tarot 20/12/2000 công việc\n` +
                `• .tarot 01/01/1990 tài chính\n\n` +
                `💡 Lưu ý: Ngày sinh phải theo định dạng DD/MM/YYYY`,
                threadID,
                messageID
            );
        }

        // Parse birthdate (args[1] because args[0] is command name)
        const birthdateStr = args[1];
        const birthdate = parseBirthdate(birthdateStr);

        if (!birthdate) {
            return api.sendMessage(
                `❌ Ngày sinh không hợp lệ!\n\n` +
                `Vui lòng nhập theo định dạng: DD/MM/YYYY\n` +
                `Ví dụ: 15/05/1995`,
                threadID,
                messageID
            );
        }

        // Get question (starts from args[2])
        const question = args.slice(2).join(' ');

        // Draw cards (no loading message to avoid spam)
        const cards = drawCards(birthdate);

        // Get AI interpretation
        const interpretation = await getAIInterpretation(birthdate, question, cards);

        // Format response
        const birthdateFormatted = `${birthdate.getDate()}/${birthdate.getMonth() + 1}/${birthdate.getFullYear()}`;

        let response = `🔮 XEM BÀI TAROT 🔮\n\n`;
        response += `📅 Ngày sinh: ${birthdateFormatted}\n`;
        response += `❓ Câu hỏi: ${question}\n\n`;
        response += `━━━━━━━━━━━━━━━━━━━━\n\n`;
        response += `🃏 BÀI TAROT CỦA BẠN:\n\n`;

        // Add card names
        cards.forEach(({ card, reversed, position }) => {
            const orientation = reversed ? 'Ngược' : 'Xuôi';
            let emoji = '🌅';
            if (position === 'Hiện tại') emoji = '⭐';
            if (position === 'Tương lai') emoji = '🌟';

            response += `${emoji} ${position.toUpperCase()}: ${card.name} (${orientation})\n`;
        });

        response += `\n━━━━━━━━━━━━━━━━━━━━\n\n`;
        response += interpretation;

        // Send final response
        await api.sendMessage(response, threadID, messageID);

    } catch (error: any) {
        console.error('Error in tarot command:', error);
        await api.sendMessage(
            `❌ Có lỗi xảy ra khi xem bài Tarot!\n\n` +
            `Lỗi: ${error.message}\n\n` +
            `Vui lòng thử lại sau.`,
            event.threadID,
            event.messageID
        );
    }
}

tarotCommand.config = {
    name: 'tarot',
    description: 'Xem bài Tarot dựa vào ngày sinh và câu hỏi',
    usage: '!tarot <DD/MM/YYYY> <câu hỏi>',
    category: 'utility',
    permissionLevel: 3, // Tất cả mọi người
    cooldown: 30
};
