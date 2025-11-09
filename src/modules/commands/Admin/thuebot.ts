import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
// Sử dụng Date thay vì moment-timezone để tránh thêm dependency
import axios from 'axios';
import { createReadStream } from 'fs';

interface KeyData {
  key: string;
  used: boolean;
  duration: number;
}

interface ThuebotData {
  id: string;
  t_id: string;
  time_start: string;
  time_end: string;
}

interface PendingPayment {
  transactionId: string;
  userId: string;
  threadId: string;
  amount: number;
  package: string;
  duration: number; // số ngày
  content: string; // Nội dung chuyển khoản (kzi_xxxx)
  qrMessageID?: string; // MessageID của tin nhắn QR để thu hồi sau
  createdAt: number;
  status: 'pending' | 'completed' | 'expired';
}

interface SepayConfig {
  apiKey?: string;
  apiToken?: string;
  apiUrl?: string;
  accountNumber?: string;
  accountName?: string;
}

interface ThubotData {
  transactionId: string;
  userId: string;
  content: string;
  amount: number;
  package: string;
  createdAt: number;
  confirmedAt?: number;
}

interface ThuebotOrderData {
  transactionId: string;
  userId: string;
  package: string;
  packageName: string;
  amount: number;
  duration: number;
  threadId: string;
  createdAt: number;
  status: 'pending' | 'completed' | 'expired';
}

const dataDir = path.join(process.cwd(), 'data');
const keysDataPath = path.join(dataDir, 'keysData.json');
const thuebotDataPath = path.join(dataDir, 'thuebot.json');
const thubotJsonPath = path.join(dataDir, 'thubot.json'); // File lưu mã giao dịch và UID
const pendingPaymentsPath = path.join(dataDir, 'pendingPayments.json');
// File lưu thông tin đơn hàng (UID, gói, mã giao dịch) trong thư mục commands
const thuebotOrderDataPath = path.join(process.cwd(), 'src/modules/commands/Admin/data/thuebot.json');

// Đảm bảo thư mục data tồn tại
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

let form_mm_dd_yyyy = (input: string = '', split: string[] = input.split('/')): string => 
  `${split[1]}/${split[0]}/${split[2]}`;

function readJsonSafe<T>(p: string, defaultValue: T[] = [] as any): T[] {
  try {
    if (!fs.existsSync(p)) return defaultValue;
    const raw = fs.readFileSync(p, 'utf-8');
    return raw && raw.trim() ? JSON.parse(raw) : defaultValue;
  } catch (e) {
    return defaultValue;
  }
}

let keysData: KeyData[] = readJsonSafe<KeyData>(keysDataPath);
let data: ThuebotData[] = readJsonSafe<ThuebotData>(thuebotDataPath);
let pendingPayments: PendingPayment[] = readJsonSafe<PendingPayment>(pendingPaymentsPath);
let thubotData: ThubotData[] = readJsonSafe<ThubotData>(thubotJsonPath);
let thuebotOrderData: ThuebotOrderData[] = readJsonSafe<ThuebotOrderData>(thuebotOrderDataPath);

function saveKeysData(): void {
  fs.writeFileSync(keysDataPath, JSON.stringify(keysData, null, 4));
}

function saveThuebotData(): void {
  fs.writeFileSync(thuebotDataPath, JSON.stringify(data, null, 4));
}

function savePendingPayments(): void {
  fs.writeFileSync(pendingPaymentsPath, JSON.stringify(pendingPayments, null, 4));
}

function saveThubotData(): void {
  fs.writeFileSync(thubotJsonPath, JSON.stringify(thubotData, null, 4));
}

function saveThuebotOrderData(): void {
  // Đảm bảo thư mục tồn tại
  const orderDir = path.dirname(thuebotOrderDataPath);
  if (!fs.existsSync(orderDir)) {
    fs.mkdirSync(orderDir, { recursive: true });
  }
  fs.writeFileSync(thuebotOrderDataPath, JSON.stringify(thuebotOrderData, null, 4));
}

// Gói dịch vụ
const PACKAGES = {
  '7': { price: 6000, duration: 7, name: '7 ngày' },
  '1': { price: 25000, duration: 30, name: '1 tháng' },
  '3': { price: 65000, duration: 90, name: '3 tháng' }
};

// Lấy config Sepay
function getSepayConfig(): SepayConfig {
  try {
    const configPath = path.join(process.cwd(), 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    
    // Đọc api_token hoặc apiKey từ config (hỗ trợ cả hai format)
    const apiToken = config.sepay?.api_token || config.sepay?.apiToken || config.sepay?.apiKey || '';
    
    return {
      apiKey: apiToken,
      apiToken: apiToken,
      apiUrl: config.sepay?.apiUrl || 'https://my.sepay.vn/userapi',
      accountNumber: config.sepay?.accountNumber || '',
      accountName: config.sepay?.accountName || ''
    };
  } catch (e) {
    console.error('Error reading Sepay config:', e);
    return {};
  }
}

// Tạo QR code MB Bank qua Sepay
async function createSepayQR(amount: number, content: string): Promise<{ qrUrl?: string; qrCode?: string; error?: string }> {
  try {
    const sepayConfig = getSepayConfig();
    const apiToken = sepayConfig.apiToken || sepayConfig.apiKey;
    
    if (!apiToken || !sepayConfig.accountNumber) {
      return { error: 'Sepay API token hoặc số tài khoản chưa được cấu hình. Vui lòng liên hệ admin.' };
    }

    // Tạo QR code động qua Sepay API
    const response = await axios.post(
      `${sepayConfig.apiUrl}/api/qr/create`,
      {
        accountNumber: sepayConfig.accountNumber,
        accountName: sepayConfig.accountName,
        amount: amount,
        content: content,
        bank: 'MB'
      },
      {
        headers: {
          'Authorization': `Bearer ${apiToken}`,
          'Content-Type': 'application/json'
        },
        timeout: 10000
      }
    );

    if (response.data && response.data.data) {
      return {
        qrUrl: response.data.data.qrUrl || response.data.data.qr,
        qrCode: response.data.data.qrCode || response.data.data.qr
      };
    }

    return { error: 'Không thể tạo QR code. Vui lòng thử lại.' };
  } catch (error: any) {
    console.error('Sepay QR creation error:', error);
    // Fallback: tạo QR code bằng VietQR format nếu Sepay API không khả dụng
    try {
      const sepayConfig = getSepayConfig();
      const vietQR = `00020101021238570010A00000072701270006${sepayConfig.accountNumber}0208QRIBFTTA53037045406${amount}5802VN6210${content}6304`;
      
      // Tạo QR code image từ VietQR string
      const qrImageUrl = `https://api.vietqr.io/v2/generate?accountNo=${sepayConfig.accountNumber}&accountName=${encodeURIComponent(sepayConfig.accountName || '')}&amount=${amount}&addInfo=${encodeURIComponent(content)}&bankCode=MB`;
      
      return {
        qrUrl: qrImageUrl,
        qrCode: vietQR
      };
    } catch (fallbackError) {
      return { error: 'Lỗi khi tạo QR code: ' + (error?.message || 'Unknown error') };
    }
  }
}

// Lấy danh sách giao dịch từ Sepay API với filter
async function getSepayTransactions(filters?: {
  referenceNumber?: string;
  amountIn?: number;
  accountNumber?: string;
  limit?: number;
  sinceId?: number;
}): Promise<any[]> {
  try {
    const sepayConfig = getSepayConfig();
    
    // Lấy API token (ưu tiên apiToken, sau đó apiKey)
    const apiToken = sepayConfig.apiToken || sepayConfig.apiKey;
    
    if (!apiToken) {
      console.warn('Sepay: API token chưa được cấu hình');
      console.warn('Sepay Config:', JSON.stringify(sepayConfig, null, 2));
      return [];
    }

    // Sử dụng endpoint chính thức của Sepay API
    const apiUrl = 'https://my.sepay.vn/userapi/transactions/list';
    
    // Chuẩn bị params
    const params: any = {
      limit: filters?.limit || 100 // Mặc định lấy 100 giao dịch gần nhất
    };
    
    if (filters?.referenceNumber) {
      params.reference_number = filters.referenceNumber;
    }
    
    if (filters?.amountIn) {
      params.amount_in = filters.amountIn;
    }
    
    if (filters?.accountNumber || sepayConfig.accountNumber) {
      params.account_number = filters?.accountNumber || sepayConfig.accountNumber;
    }
    
    if (filters?.sinceId) {
      params.since_id = filters.sinceId;
    }

    // Log gọn
    console.log(`[SEPAY] Gọi API: ${apiUrl}`);

    // Gọi API với token
    const response = await axios.get(apiUrl, {
      params,
      headers: {
        'Authorization': `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      timeout: 15000
    });

    // Xử lý response từ Sepay API
    let transactions: any[] = [];
    
    // Log gọn
    console.log(`[SEPAY] Response: ${response.status}`);
    
    if (response.data) {
      // Format chuẩn của Sepay: response.data.data hoặc response.data
      if (response.data.data) {
        transactions = Array.isArray(response.data.data) ? response.data.data : [response.data.data];
      } 
      // Format khác: response.data là array trực tiếp
      else if (Array.isArray(response.data)) {
        transactions = response.data;
      }
      // Format với transactions key
      else if (response.data.transactions && Array.isArray(response.data.transactions)) {
        transactions = response.data.transactions;
      }
      // Format với result key
      else if (response.data.result && Array.isArray(response.data.result)) {
        transactions = response.data.result;
      }
      // Format với list key
      else if (response.data.list && Array.isArray(response.data.list)) {
        transactions = response.data.list;
      }
      // Log để debug nếu không tìm thấy format
      else {
        console.log('Sepay: Không nhận dạng được format response:', JSON.stringify(response.data, null, 2));
      }
    }

    // Log gọn - chỉ log khi có lỗi hoặc tìm thấy
    if (transactions.length > 0) {
      const firstTx = transactions[0];
      const txContent = (firstTx.transaction_content || firstTx.code || '').substring(0, 50);
      console.log(`[SEPAY] Lấy được ${transactions.length} giao dịch - Ví dụ: "${txContent}..."`);
    }
    
    return transactions;
  } catch (error: any) {
    const errorData = error?.response?.data || error?.message || 'Unknown error';
    console.error('❌ Sepay get transactions error:', errorData);
    
    // Log chi tiết hơn để debug
    if (error?.response?.status) {
      console.error(`  - HTTP Status: ${error.response.status}`);
    }
    if (error?.response?.headers) {
      console.error(`  - Response headers:`, error.response.headers);
    }
    if (error?.config) {
      console.error(`  - Request URL: ${error.config.url}`);
      console.error(`  - Request headers:`, error.config.headers);
    }
    
    return [];
  }
}

// Kiểm tra thanh toán qua Sepay theo nội dung chuyển khoản (sử dụng API token)
async function checkSepayPayment(content: string, amount: number): Promise<{ paid: boolean; transaction?: any; error?: string }> {
  try {
    const sepayConfig = getSepayConfig();
    
    // Lấy API token (ưu tiên apiToken, sau đó apiKey)
    const apiToken = sepayConfig.apiToken || sepayConfig.apiKey;
    
    if (!apiToken) {
      console.error('Sepay: API token chưa được cấu hình trong config.json');
      console.error('Sepay Config:', JSON.stringify(sepayConfig, null, 2));
      return { paid: false, error: 'API token Sepay chưa được cấu hình' };
    }
    
    // Log gọn
    console.log(`[SEPAY] Kiểm tra thanh toán: Content="${content}", Amount=${amount}`);
    
    // QUAN TRỌNG: Dùng trực tiếp content từ payment (đã được trim khi tạo)
    const normalizedContent = content.trim();
    
    // KIỂM TRA: Nội dung phải có format kzi_xxxx
    if (!normalizedContent.startsWith('kzi_')) {
      console.error(`[SEPAY] Lỗi: Nội dung không đúng format - "${normalizedContent}"`);
      return { paid: false, error: `Nội dung không đúng format: ${normalizedContent}` };
    }
    
    // ========================================
    // CHỐT LẠI: Chỉ check 1 giao dịch gần nhất từ API access
    // ========================================
    const transactions = await getSepayTransactions({
      referenceNumber: normalizedContent,
      amountIn: amount,
      limit: 1 // CHỈ LẤY 1 GIAO DỊCH GẦN NHẤT
    });

    // Nếu không tìm thấy với filter, lấy 1 giao dịch gần nhất không filter
    let allTransactions = transactions;
    if (transactions.length === 0) {
      console.log(`Sepay: Không tìm thấy với filter, đang lấy 1 giao dịch gần nhất...`);
      allTransactions = await getSepayTransactions({
        limit: 1 // CHỈ LẤY 1 GIAO DỊCH GẦN NHẤT
      });
    }

    if (allTransactions.length === 0) {
      console.log(`Sepay: Không tìm thấy giao dịch nào từ API (content: ${content}, amount: ${amount})`);
      return { paid: false, error: 'Không thể lấy danh sách giao dịch từ API' };
    }

    // Log gọn
    console.log(`[SEPAY] Đang kiểm tra ${allTransactions.length} giao dịch - Tìm: "${normalizedContent}", Amount: ${amount}`);
    
    // Tìm giao dịch khớp với nội dung và số tiền
    const matchedTransaction = allTransactions.find((tx: any) => {
      // QUAN TRỌNG: Sepay trả về transaction_content dạng chuỗi dài
      // Ví dụ: "MBVCB.11583066883.272509.kzi60a4.CT tu 1060428533..."
      // VẤN ĐỀ: Sepay có thể lưu "kzi60a4" (không có dấu _) trong khi ta tìm "kzi_60a4"
      // GIẢI PHÁP: So sánh cả 2 phiên bản (có và không có dấu _)
      
      // Lấy transaction_content (quan trọng nhất - Sepay lưu nội dung CK ở đây)
      const txTransactionContent = (tx.transaction_content || tx.transactionContent || '').toString().trim();
      
      // Lấy các trường khác để backup
      const txReferenceNumber = (tx.reference_number || tx.reference || tx.referenceNumber || '').toString().trim();
      const txContent = (tx.content || tx.description || tx.note || tx.message || tx.addInfo || '').toString().trim();
      
      // Ưu tiên transaction_content vì đây là nơi chứa nội dung CK thực tế
      const txContentToCheck = txTransactionContent || txContent || txReferenceNumber;
      
      // Tạo 2 phiên bản để so sánh: có và không có dấu gạch dưới
      // Ví dụ: "kzi_60a4" -> tìm cả "kzi_60a4" và "kzi60a4"
      const searchWithUnderscore = normalizedContent; // "kzi_60a4"
      const searchWithoutUnderscore = normalizedContent.replace(/_/g, ''); // "kzi60a4"
      
      // Lấy số tiền vào từ nhiều trường khác nhau
      const txAmount = parseFloat(
        tx.amount_in || 
        tx.amount || 
        tx.amountReceived || 
        tx.money || 
        tx.total || 
        tx.amountIn ||
        0
      );
      
      const txContentLower = txContentToCheck.toLowerCase();
      const searchWithUnderscoreLower = searchWithUnderscore.toLowerCase();
      const searchWithoutUnderscoreLower = searchWithoutUnderscore.toLowerCase();
      
      // Log gọn - chỉ log khi kiểm tra
      console.log(`[SEPAY] Kiểm tra: "${txTransactionContent.substring(0, 80)}..." | Tìm: "${searchWithUnderscore}" hoặc "${searchWithoutUnderscore}"`);
      
      // So sánh nhiều cách:
      // 1. Chứa nội dung với dấu gạch dưới (ví dụ: tìm "kzi_60a4" trong chuỗi)
      const containsWithUnderscore = txContentLower.includes(searchWithUnderscoreLower);
      
      // 2. Chứa nội dung không có dấu gạch dưới (ví dụ: tìm "kzi60a4" trong chuỗi)
      // QUAN TRỌNG: Sepay có thể lưu không có dấu _
      const containsWithoutUnderscore = txContentLower.includes(searchWithoutUnderscoreLower);
      
      // 3. Khớp chính xác (nếu Sepay trả về đúng format)
      const exactMatch = txContentLower === searchWithUnderscoreLower || txContentLower === searchWithoutUnderscoreLower;
      
      // 4. So sánh sau khi loại bỏ tất cả ký tự đặc biệt (chỉ giữ chữ và số)
      const normalizedTxContent = txContentLower.replace(/[^a-z0-9]/g, '');
      const normalizedSearchWithUnderscore = searchWithUnderscoreLower.replace(/[^a-z0-9]/g, '');
      const normalizedSearchWithoutUnderscore = searchWithoutUnderscoreLower.replace(/[^a-z0-9]/g, '');
      const normalizedMatch = normalizedTxContent.includes(normalizedSearchWithUnderscore) ||
                               normalizedTxContent.includes(normalizedSearchWithoutUnderscore) ||
                               normalizedSearchWithUnderscore.includes(normalizedTxContent) ||
                               normalizedSearchWithoutUnderscore.includes(normalizedTxContent);
      
      // Kết quả: Ưu tiên containsMatch (cả 2 phiên bản) vì Sepay trả về chuỗi dài
      const contentMatch = containsWithUnderscore || containsWithoutUnderscore || exactMatch || normalizedMatch;
      
      // So sánh số tiền: cho phép sai số 1000 VNĐ (để tránh lỗi làm tròn)
      const amountMatch = Math.abs(txAmount - amount) < 1000;
      
      // Log gọn - chỉ log khi khớp hoặc có lỗi
      if (contentMatch && amountMatch) {
        console.log(`[SEPAY] ✅ Tìm thấy giao dịch khớp! Content: "${txTransactionContent.substring(0, 50)}...", Amount: ${txAmount}`);
        return true;
      }
      
      // Log chi tiết nếu không khớp (để debug)
      if (!contentMatch) {
        console.log(`[SEPAY] Không khớp nội dung: "${txTransactionContent.substring(0, 50)}..." vs "${searchWithUnderscore}"`);
      }
      
      return false;
    });
    

    if (matchedTransaction) {
      // Kiểm tra trạng thái giao dịch
      const status = (matchedTransaction.status || matchedTransaction.state || '').toLowerCase();
      const isPaid = matchedTransaction.is_paid || matchedTransaction.isPaid || false;
      
      // Lấy số tiền vào để kiểm tra
      const txAmountIn = parseFloat(matchedTransaction.amount_in || matchedTransaction.amountIn || 0);
      
      // Kiểm tra nhiều trạng thái thành công
      const hasStatus = 
        status === 'paid' || 
        status === 'success' || 
        status === 'completed' || 
        status === 'done' || 
        status === 'successful';
      
      // QUAN TRỌNG: Nếu giao dịch có amount_in > 0 và nội dung khớp
      // Thì coi như đã thành công (vì đã có tiền vào tài khoản)
      const hasAmountIn = txAmountIn > 0;
      
      const isSuccess = 
        hasStatus ||
        matchedTransaction.success === true ||
        isPaid === true ||
        hasAmountIn; // Nếu có tiền vào thì coi như thành công

      if (isSuccess) {
        const txId = matchedTransaction.id || matchedTransaction.transaction_id || matchedTransaction.transactionId || 'N/A';
        console.log(`[SEPAY] ✅ Xác nhận thanh toán thành công! ID: ${txId}, Amount: ${txAmountIn}`);
        return { paid: true, transaction: matchedTransaction };
      } else {
        console.log(`[SEPAY] ⚠️ Giao dịch chưa thành công - Status: "${status || 'empty'}", Amount: ${txAmountIn}`);
        return { paid: false, error: `Giao dịch chưa được xác nhận (status: ${status || 'empty'}, amount_in: ${txAmountIn})` };
      }
    }

    // Log gọn
    console.log(`[SEPAY] ❌ Không tìm thấy giao dịch khớp - Tìm: "${normalizedContent}", Amount: ${amount}`);
    if (allTransactions.length > 0) {
      const firstTx = allTransactions[0];
      const txContent = (firstTx.transaction_content || firstTx.code || '').substring(0, 50);
      console.log(`[SEPAY] Giao dịch gần nhất: "${txContent}...", Amount: ${firstTx.amount_in || firstTx.amount}`);
    }
    
    return { paid: false, error: 'Không thể xác định được giao dịch' };
  } catch (error: any) {
    const errorData = error?.response?.data || error?.message || 'Unknown error';
    console.error('Sepay payment check error:', errorData);
    
    // Log chi tiết hơn
    if (error?.response?.status) {
      console.error(`  - HTTP Status: ${error.response.status}`);
    }
    if (error?.response?.headers) {
      console.error(`  - Response headers:`, error.response.headers);
    }
    
    return { paid: false, error: error?.message || 'Lỗi khi kiểm tra thanh toán' };
  }
}

// Polling để kiểm tra thanh toán
async function startPaymentPolling(api: API, payment: PendingPayment): Promise<void> {
  const maxAttempts = 60; // 60 lần * 10 giây = 10 phút
  let attempts = 0;
  
  const pollInterval = setInterval(async () => {
    attempts++;
    
    // Kiểm tra nếu payment đã hết hạn (quá 10 phút)
    if (Date.now() - payment.createdAt > 10 * 60 * 1000) {
      clearInterval(pollInterval);
      const index = pendingPayments.findIndex(p => p.transactionId === payment.transactionId);
      if (index !== -1) {
        pendingPayments[index].status = 'expired';
        savePendingPayments();
      }

      // Cập nhật trạng thái đơn hàng trong thuebot.json thành expired
      const orderIndex = thuebotOrderData.findIndex(o => o.transactionId === payment.transactionId);
      if (orderIndex !== -1) {
        thuebotOrderData[orderIndex].status = 'expired';
        saveThuebotOrderData();
        console.log(`⚠️ Đã cập nhật trạng thái đơn hàng ${payment.transactionId} thành expired (hết hạn 10 phút)`);
      }

      try {
        await api.sendMessage(
          `⏰ Đơn hàng của bạn đã hết hạn thanh toán.\n` +
          `💳 Mã đơn: ${payment.transactionId}\n` +
          `📦 Gói: ${payment.package}\n` +
          `💰 Số tiền: ${payment.amount.toLocaleString('vi-VN')} VNĐ`,
          payment.threadId
        );
      } catch (e) {
        console.error('Error sending expiration message:', e);
      }
      return;
    }

    // Kiểm tra thanh toán theo nội dung chuyển khoản bằng API token
    const checkResult = await checkSepayPayment(payment.content, payment.amount);
    
    if (checkResult.paid) {
      clearInterval(pollInterval);
      
      // Thu hồi tin nhắn QR và thông tin chuyển khoản trước
      if (payment.qrMessageID) {
        try {
          await (api as any).unsendMessage(payment.qrMessageID);
          console.log(`✅ Đã thu hồi tin nhắn chuyển khoản sau khi xác nhận: ${payment.qrMessageID}`);
        } catch (e) {
          console.error('Error unsending QR message:', e);
        }
      }
      
      // Cập nhật thubot.json với thời gian xác nhận
      const thubotIndex = thubotData.findIndex(t => t.transactionId === payment.transactionId);
      if (thubotIndex !== -1) {
        thubotData[thubotIndex].confirmedAt = Date.now();
        saveThubotData();
      }
      
      // Xử lý kích hoạt bot (sẽ gửi tin nhắn xác nhận trong processPaymentSuccess)
      await processPaymentSuccess(api, payment);
      return;
    }

    // Log lỗi nếu có (chỉ log mỗi 10 lần thử để tránh spam)
    if (checkResult.error && attempts % 10 === 0) {
      console.log(`Sepay polling (attempt ${attempts}/${maxAttempts}): ${checkResult.error}`);
    }

    // Nếu đã hết số lần thử
    if (attempts >= maxAttempts) {
      clearInterval(pollInterval);
      const index = pendingPayments.findIndex(p => p.transactionId === payment.transactionId);
      if (index !== -1 && pendingPayments[index].status === 'pending') {
        pendingPayments[index].status = 'expired';
        savePendingPayments();
      }

      // Cập nhật trạng thái đơn hàng trong thuebot.json thành expired
      const orderIndex = thuebotOrderData.findIndex(o => o.transactionId === payment.transactionId);
      if (orderIndex !== -1 && thuebotOrderData[orderIndex].status === 'pending') {
        thuebotOrderData[orderIndex].status = 'expired';
        saveThuebotOrderData();
        console.log(`⚠️ Đã cập nhật trạng thái đơn hàng ${payment.transactionId} thành expired (hết số lần thử)`);
      }
      
      // Gửi thông báo cho user về lỗi xác định giao dịch
      try {
        const errorMsg = checkResult.error || 'Không thể xác định được giao dịch';
        await api.sendMessage(
          `⏰ Đơn hàng của bạn đã hết hạn thanh toán.\n\n` +
          `💳 Mã đơn: ${payment.transactionId}\n` +
          `📦 Gói: ${payment.package}\n` +
          `💰 Số tiền: ${payment.amount.toLocaleString('vi-VN')} VNĐ\n` +
          `📝 Nội dung CK: ${payment.content}\n\n` +
          `⚠️ Lỗi: ${errorMsg}\n\n` +
          `💡 Nếu bạn đã thanh toán, vui lòng liên hệ admin với mã đơn trên để được hỗ trợ.`,
          payment.threadId
        );
      } catch (e) {
        console.error('Error sending expiration message:', e);
      }
    }
  }, 10 * 1000); // Kiểm tra mỗi 10 giây
}

// Xử lý thanh toán thành công
async function processPaymentSuccess(api: API, payment: PendingPayment): Promise<void> {
  try {
    // Đánh dấu payment đã hoàn thành
    const index = pendingPayments.findIndex(p => p.transactionId === payment.transactionId);
    if (index !== -1) {
      pendingPayments[index].status = 'completed';
      savePendingPayments();
    }

    // Cập nhật trạng thái đơn hàng trong thuebot.json thành completed
    const orderIndex = thuebotOrderData.findIndex(o => o.transactionId === payment.transactionId);
    if (orderIndex !== -1) {
      thuebotOrderData[orderIndex].status = 'completed';
      saveThuebotOrderData();
      console.log(`✅ Đã cập nhật trạng thái đơn hàng ${payment.transactionId} thành completed`);
    }

    // Kiểm tra xem nhóm đã thuê bot chưa
    const isThreadActive = data.some(rental => rental.t_id === payment.threadId);
    if (isThreadActive) {
      // Nếu đã thuê, cộng thêm thời gian
      const existingRental = data.find(rental => rental.t_id === payment.threadId);
      if (existingRental) {
        const currentEnd = new Date(form_mm_dd_yyyy(existingRental.time_end));
        const newEnd = new Date(currentEnd.getTime() + payment.duration * 24 * 60 * 60 * 1000);
        const time_end = `${String(newEnd.getUTCDate()).padStart(2, '0')}/${String(newEnd.getUTCMonth() + 1).padStart(2, '0')}/${newEnd.getUTCFullYear()}`;
        existingRental.time_end = time_end;
        saveThuebotData();
      }
    } else {
      // Nếu chưa thuê, tạo mới
      const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
      const time_start = `${String(now.getUTCDate()).padStart(2, '0')}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${now.getUTCFullYear()}`;
      const endDate = new Date(now.getTime() + payment.duration * 24 * 60 * 60 * 1000);
      const time_end = `${String(endDate.getUTCDate()).padStart(2, '0')}/${String(endDate.getUTCMonth() + 1).padStart(2, '0')}/${endDate.getUTCFullYear()}`;
      
      data.push({
        id: payment.userId,
        t_id: payment.threadId,
        time_start: time_start,
        time_end: time_end
      });
      saveThuebotData();
    }

    // Gửi thông báo thành công
    const configPath = path.join(process.cwd(), 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    const botID = api.getCurrentUserID();
    const botName = config.botName || 'Made by kzi';
    
    try {
      const existingRental = data.find(rental => rental.t_id === payment.threadId);
      if (existingRental) {
        await (api as any).changeNickname(
          `[ ${config.prefix || '.'} ] • ${botName} | HSD: ${existingRental.time_end}`,
          payment.threadId,
          botID
        );
      }
    } catch (e) {
      console.error('Error changing nickname:', e);
    }

    // Gộp 2 tin nhắn thành 1: Xác nhận thanh toán + Đã thuê bot thành công
    const existingRental = data.find(rental => rental.t_id === payment.threadId);
    const endDateText = existingRental ? `📅 Hết hạn: ${existingRental.time_end}` : `📅 Bắt đầu từ hôm nay`;
    
    await api.sendMessage(
      `✅ Đã xác nhận chuyển khoản thành công!\n\n` +
      `💳 Mã đơn: ${payment.transactionId}\n` +
      `📦 Gói: ${payment.package}\n` +
      `💰 Số tiền: ${payment.amount.toLocaleString('vi-VN')} VNĐ\n` +
      `📝 Nội dung CK: ${payment.content}\n` +
      `👤 UID: ${payment.userId}\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `🎉 Đã thuê bot thành công!\n\n` +
      `⏳ Thời hạn: ${payment.duration} ngày\n` +
      `${endDateText}\n\n` +
      `✅ Bot đã được kích hoạt và sẵn sàng sử dụng!`,
      payment.threadId
    );

    // Gửi thông báo cho admin
    try {
      const adminID = config.admin?.[0];
      if (adminID) {
        const userInfo = await api.getUserInfo(payment.userId);
        const threadInfo = await api.getThreadInfo(payment.threadId);
        const userName = (userInfo as any)[payment.userId]?.name || 'Unknown';
        const groupName = (threadInfo as any).name || (threadInfo as any).threadName || 'Unknown';
        
        const adminMessage = 
          `💰 Thanh toán thành công!\n` +
          `👤 Người thanh toán: ${userName} (ID: ${payment.userId})\n` +
          `🏘️ Nhóm: ${groupName} (ID: ${payment.threadId})\n` +
          `💳 Mã đơn: ${payment.transactionId}\n` +
          `📦 Gói: ${payment.package}\n` +
          `💰 Số tiền: ${payment.amount.toLocaleString('vi-VN')} VNĐ\n` +
          `⏳ Thời hạn: ${payment.duration} ngày`;
        
        await api.sendMessage(adminMessage, adminID);
      }
    } catch (e) {
      console.error('Error sending admin notification:', e);
    }
  } catch (error: any) {
    console.error('Error processing payment success:', error);
    try {
      await api.sendMessage('❌ Có lỗi xảy ra khi xử lý thanh toán. Vui lòng liên hệ admin.', payment.threadId);
    } catch (e) {
      console.error('Error sending error message:', e);
    }
  }
}

function createNewKey(durationInMonths: number): string {
  const randomPart = crypto.randomBytes(2).toString('hex');
  const newKey = `kzi_${randomPart}`;
  keysData.push({ key: newKey, used: false, duration: durationInMonths });
  saveKeysData();
  return newKey;
}

async function streamURL(url: string, mime: string = 'jpg'): Promise<any> {
  const dest = path.join(dataDir, `${Date.now()}.${mime}`);
  
  try {
    const response = await axios({
      url,
      responseType: 'stream',
      method: 'GET'
    });
    
    const writer = fs.createWriteStream(dest);
    response.data.pipe(writer);
    
    await new Promise<void>((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
    });
    
    // Xóa file sau 60 giây
    setTimeout(() => {
      if (fs.existsSync(dest)) {
        fs.unlinkSync(dest);
      }
    }, 60 * 1000);
    
    return createReadStream(dest);
  } catch (error) {
    throw error;
  }
}

export default async function thuebotCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { args } = ctx;
    
    // Load config
    const configPath = path.join(process.cwd(), 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    const prefix = config.prefix || '.';
    
    if (!args[1]) {
      const isAdmin = config.admin.includes(event.senderID);
      
      if (isAdmin) {
        // Admin thấy tất cả lệnh
        await api.sendMessage(
          `❌ Lệnh không hợp lệ.\n\n📋 Các lệnh:\n` +
          `- ${prefix}thuebot mua [7/1/3] - Mua gói thuê bot (7 = 6k/7 ngày, 1 = 25k/1 tháng, 3 = 65k/3 tháng)\n` +
          `- ${prefix}thuebot info - Xem thông tin nhóm hiện tại\n\n` +
          `🔐 Lệnh Admin:\n` +
          `- ${prefix}thuebot key [số ngày] - Tạo key\n` +
          `- ${prefix}thuebot check - Xem danh sách key\n` +
          `- ${prefix}thuebot list - Xem danh sách nhóm thuê bot\n` +
          `- ${prefix}thuebot del - Xóa data nhóm hiện tại\n` +
          `- ${prefix}thuebot clear - Xóa toàn bộ key\n` +
          `- ${prefix}thuebot loc - Lọc nhóm đã rời`,
          event.threadID
        );
      } else {
        // User thường chỉ thấy mua và info
        await api.sendMessage(
          `❌ Lệnh không hợp lệ.\n\n📋 Các lệnh:\n` +
          `- ${prefix}thuebot mua [7/1/3] - Mua gói thuê bot (7 = 6k/7 ngày, 1 = 25k/1 tháng, 3 = 65k/3 tháng)\n` +
          `- ${prefix}thuebot info - Xem thông tin nhóm hiện tại`,
          event.threadID
        );
      }
      return;
    }
    
    const action = args[1].toLowerCase();
    
    // Kiểm tra quyền admin cho các lệnh admin
    const adminCommands = ['clear', 'key', 'check', 'list', 'del', 'loc'];
    if (adminCommands.includes(action)) {
      if (!config.admin.includes(event.senderID)) {
        await api.sendMessage('❌ Bạn không có quyền sử dụng lệnh này.', event.threadID);
        return;
      }
    }
    
    switch (action) {
      case 'clear': {
        keysData = [];
        saveKeysData();
        await api.sendMessage('✅ Đã xóa toàn bộ dữ liệu key.', event.threadID);
        break;
      }
      
      case 'key': {
        const durationInDays = parseInt(args[2]);
        if (isNaN(durationInDays) || durationInDays <= 0) {
          await api.sendMessage('❌ Số ngày không hợp lệ. Vui lòng nhập một số nguyên dương.', event.threadID);
          return;
        }
        const newKey = createNewKey(durationInDays);
        await api.sendMessage(`✅ Key ${durationInDays} ngày: ${newKey}`, event.threadID);
        break;
      }
      
      case 'info': {
        // Lệnh info có thể dùng bởi mọi người
        const info = data.find($ => $.t_id === event.threadID);
        if (!info) {
          await api.sendMessage('❌ Nhóm này chưa thuê bot.', event.threadID);
          return;
        }
        
        try {
          const threadInfo = await api.getThreadInfo(info.t_id);
          const userInfo = await api.getUserInfo(info.id);
          const userName = (userInfo as any)[info.id]?.name || 'Unknown';
          const threadName = (threadInfo as any).name || (threadInfo as any).threadName || 'Unknown';
          
          const time_diff = new Date(form_mm_dd_yyyy(info.time_end)).getTime() - (Date.now() + 25200000);
          const days = Math.floor(time_diff / (1000 * 60 * 60 * 24));
          const hour = Math.floor((time_diff / (1000 * 60 * 60)) % 24);
          const remaining = `${days} ngày ${hour} giờ là hết hạn.`;
          
          const avatarUrl = `https://graph.facebook.com/${info.id}/picture?height=720&width=720&access_token=6628568379%7Cc1e620fa708a1d5696fb991c1bde5662`;
          const groupAvatar = (threadInfo as any).imageSrc;
          
          const attachments = [];
          try {
            attachments.push(await streamURL(avatarUrl));
            if (groupAvatar) {
              attachments.push(await streamURL(groupAvatar));
            }
          } catch (e) {
            console.error('Error loading avatars:', e);
          }
          
          await api.sendMessage({
            body: `[ Thông Tin Thuê Bot ]\n\n` +
              `👤 Tên người thuê: ${userName}\n` +
              `🌐 link Facebook: https://www.facebook.com/profile.php?id=${info.id}\n` +
              `🏘️ Nhóm: ${threadName}\n` +
              `⚡ ID Nhóm: ${info.t_id}\n` +
              `📆 Ngày Thuê: ${info.time_start}\n` +
              `⏳ Hết Hạn: ${info.time_end}\n` +
              `📌 Còn ${remaining}`,
            attachment: attachments.length > 0 ? attachments : undefined
          }, event.threadID);
        } catch (error: any) {
          await api.sendMessage(`❌ Lỗi khi lấy thông tin: ${error?.message || 'Unknown error'}`, event.threadID);
        }
        break;
      }
      
      case 'del': {
        const findData = data.find(item => item.t_id === event.threadID);
        if (!findData) {
          await api.sendMessage('❌ Box này hiện chưa thuê bot', event.threadID);
          return;
        }
        data = data.filter(item => item.t_id !== event.threadID);
        saveThuebotData();
        await api.sendMessage('✅ Đã xóa data box thành công', event.threadID);
        break;
      }
      
      case 'check': {
        let message = '[ KEY LIST ]\n';
        if (keysData.length === 0) {
          message += '📭 Chưa có key nào.';
        } else {
          keysData.forEach((key, index) => {
            message += `${index + 1}. Key: ${key.key}\n - Trạng thái: ${key.used ? 'Đã sử dụng' : 'Chưa sử dụng'}\n - Thời hạn: ${key.duration} ngày\n\n`;
          });
        }
        await api.sendMessage(message.trim(), event.threadID);
        break;
      }
      
      case 'loc': {
        const originalLength = data.length;
        try {
          const threadList = await api.getThreadList(100, null, ['INBOX']);
          const activeThreadIDs = new Set(threadList.map((thread: any) => thread.threadID));
          data = data.filter(rental => activeThreadIDs.has(rental.t_id));
          saveThuebotData();
          const removedCount = originalLength - data.length;
          await api.sendMessage(`✅ Đã lọc và xóa ${removedCount} nhóm mà bot đã rời khỏi danh sách thuê bot.`, event.threadID);
        } catch (error: any) {
          await api.sendMessage(`❌ Lỗi khi lọc: ${error?.message || 'Unknown error'}`, event.threadID);
        }
        break;
      }
      
      case 'list': {
        try {
          const itemsPerPage = 10;
          const totalPages = Math.ceil(data.length / itemsPerPage);
          const startIndex = (1 - 1) * itemsPerPage;
          const endIndex = startIndex + itemsPerPage;
          const pageData = data.slice(startIndex, endIndex);
          
          const listMessage = `[ Danh Sách Thuê Bot ${1}/${totalPages}]\n\n` +
            pageData.map(($, i) => {
              const userInfo = (global as any).data?.userName?.get?.($.id);
              const threadInfo = (global as any).data?.threadInfo?.get?.($.t_id);
              const threadName = threadInfo?.threadName || 'Unknown';
              const isExpired = new Date(form_mm_dd_yyyy($.time_end)).getTime() >= Date.now() + 25200000;
              return `${i + 1}. ${userInfo || 'Unknown'}\n📝 Tình trạng: ${isExpired ? 'Chưa Hết Hạn ✅' : 'Đã Hết Hạn ❎'}\n🌾 Nhóm: ${threadName}\nTừ: ${$.time_start}\nĐến: ${$.time_end}`;
            }).join('\n─────────────────\n') +
            '\n========================================\n' +
            '➣ Reply: del số thứ tự để xóa khỏi danh sách.\n' +
            '➣ Reply: out số thứ tự để thoát nhóm.\n' +
            '➣ Reply: page số thứ tự để xem các nhóm khác.\n' +
            '========================================';
          
          const sentMessage = await api.sendMessage(listMessage, event.threadID);
          const messageID = (sentMessage as any)?.messageID || (sentMessage as any)?.id || '';
          
          if (messageID) {
            replyHandlers.set(messageID, {
              event: event,
              data: data,
              num: endIndex,
              author: event.senderID
            });
          }
        } catch (e: any) {
          console.error('Error in list:', e);
          await api.sendMessage('❌ Lỗi khi hiển thị danh sách.', event.threadID);
        }
        break;
      }
      
      case 'info': {
        try {
          const threadId = event.threadID;
          
          // Tìm thông tin thuê bot của nhóm hiện tại
          const rentalInfo = data.find(rental => rental.t_id === threadId);
          
          if (!rentalInfo) {
            await api.sendMessage(
              `❌ Nhóm này chưa thuê bot.\n\n` +
              `💡 Sử dụng: ${prefix}thuebot mua [7/1/3] để thuê bot`,
              event.threadID
            );
            return;
          }
          
          // Tính số ngày còn lại
          const time_diff = new Date(form_mm_dd_yyyy(rentalInfo.time_end)).getTime() - (Date.now() + 25200000);
          const days = Math.floor(time_diff / (1000 * 60 * 60 * 24));
          const hours = Math.floor((time_diff / (1000 * 60 * 60)) % 24);
          const minutes = Math.floor((time_diff / (1000 * 60)) % 60);
          
          // Kiểm tra xem đã hết hạn chưa
          const isExpired = time_diff <= 0;
          
          // Lấy thông tin gói từ thuebotOrderData (gói gần nhất)
          const orderInfo = thuebotOrderData
            .filter(order => order.threadId === threadId && order.status === 'completed')
            .sort((a, b) => b.createdAt - a.createdAt)[0]; // Lấy gói mới nhất
          
          const packageName = orderInfo?.packageName || 'Không xác định';
          const duration = orderInfo?.duration || 'N/A';
          
          // Format thông báo
          let remainingText = '';
          if (isExpired) {
            remainingText = '❌ Đã hết hạn';
          } else {
            if (days > 0) {
              remainingText = `📌 Còn ${days} ngày`;
              if (hours > 0) {
                remainingText += ` ${hours} giờ`;
              }
              if (minutes > 0 && days === 0) {
                remainingText += ` ${minutes} phút`;
              }
            } else if (hours > 0) {
              remainingText = `📌 Còn ${hours} giờ`;
              if (minutes > 0) {
                remainingText += ` ${minutes} phút`;
              }
            } else if (minutes > 0) {
              remainingText = `📌 Còn ${minutes} phút`;
            } else {
              remainingText = '⚠️ Sắp hết hạn';
            }
          }
          
          const infoMessage = 
            `📋 THÔNG TIN GÓI THUÊ BOT\n\n` +
            `📦 Gói đang sử dụng: ${packageName}\n` +
            `⏳ Thời hạn gói: ${duration} ngày\n` +
            `📅 Ngày bắt đầu: ${rentalInfo.time_start}\n` +
            `📅 Ngày hết hạn: ${rentalInfo.time_end}\n` +
            `👤 Người thuê: ${rentalInfo.id}\n\n` +
            `${remainingText}`;
          
          await api.sendMessage(infoMessage, event.threadID);
        } catch (e: any) {
          console.error('Error in info:', e);
          await api.sendMessage('❌ Lỗi khi lấy thông tin gói.', event.threadID);
        }
        break;
      }
      
      case 'mua': {
        try {
          const packageType = args[2];
          if (!packageType || !PACKAGES[packageType as keyof typeof PACKAGES]) {
            await api.sendMessage(
              `❌ Gói không hợp lệ!\n\n` +
              `📦 Các gói hiện có:\n` +
              `7️⃣ Gói 7 ngày: 6.000 VNĐ (7 ngày)\n` +
              `1️⃣ Gói 1 tháng: 25.000 VNĐ (30 ngày)\n` +
              `3️⃣ Gói 3 tháng: 65.000 VNĐ (90 ngày)\n\n` +
              `💡 Cách dùng: ${prefix}thuebot mua [7/1/3]`,
              event.threadID
            );
            return;
          }

          const selectedPackage = PACKAGES[packageType as keyof typeof PACKAGES];
          const userId = event.senderID;
          const threadId = event.threadID;

          // Tạo transaction ID
          const transactionId = `THUEBOT_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
          
          // ========================================
          // CHỐT LẠI: Tạo nội dung chuyển khoản dạng kzi_xxxx
          // ĐÂY LÀ BIẾN DUY NHẤT - DÙNG CHUNG Ở MỌI NƠI
          // ========================================
          const randomPart = crypto.randomBytes(2).toString('hex');
          const content = `kzi_${randomPart}`.trim(); // BIẾN NÀY ĐƯỢC DÙNG Ở MỌI NƠI
          // ========================================
          
          // Log gọn: Chỉ log thông tin cần thiết
          console.log(`[THUEBOT] Tạo đơn: ${transactionId} | Content: ${content} | Amount: ${selectedPackage.price} | UID: ${userId}`);

          // Lấy thông tin tài khoản từ config
          const sepayConfig = getSepayConfig();
          
          if (!sepayConfig.accountNumber) {
            await api.sendMessage(
              `❌ Số tài khoản chưa được cấu hình. Vui lòng liên hệ admin.`,
              event.threadID
            );
            return;
          }

          // Tạo URL QR code Sepay (format đúng: acc, bank, amount, des)
          // Đảm bảo nội dung chuyển khoản (des) khớp CHÍNH XÁC với content
          // QUAN TRỌNG: Sử dụng cùng biến 'content' cho tất cả
          const qrUrl = `https://qr.sepay.vn/img?acc=${sepayConfig.accountNumber}&bank=MBBank&amount=${selectedPackage.price}&des=${encodeURIComponent(content)}`;

          // KIỂM TRA: Đảm bảo content trong QR URL khớp với content gốc
          const decodedQRContent = decodeURIComponent(encodeURIComponent(content));
          if (content !== decodedQRContent) {
            console.error(`[THUEBOT] LỖI: QR URL không khớp - Gốc: "${content}", Decoded: "${decodedQRContent}"`);
          }

          // ========================================
          // CHỐT LẠI: Lưu pending payment - DÙNG CÙNG BIẾN 'content'
          // ========================================
          const payment: PendingPayment = {
            transactionId,
            userId,
            threadId,
            amount: selectedPackage.price,
            package: selectedPackage.name,
            duration: selectedPackage.duration,
            content: content, // DÙNG CÙNG BIẾN content (không tạo mới)
            createdAt: Date.now(),
            status: 'pending'
          };
          
          // XÁC NHẬN: payment.content PHẢI BẰNG content
          if (payment.content !== content) {
            console.error(`[THUEBOT] LỖI: payment.content không khớp - "${content}" vs "${payment.content}"`);
            throw new Error('Nội dung không khớp trong payment');
          }

          pendingPayments.push(payment);
          savePendingPayments();

          // ========================================
          // CHỐT LẠI: Lưu thubot.json - DÙNG CÙNG BIẾN 'content'
          // ========================================
          const thubotEntry: ThubotData = {
            transactionId,
            userId,
            content: content, // DÙNG CÙNG BIẾN content (không tạo mới)
            amount: selectedPackage.price,
            package: selectedPackage.name,
            createdAt: Date.now()
          };
          
          // XÁC NHẬN: thubotEntry.content PHẢI BẰNG content và payment.content
          if (thubotEntry.content !== content || thubotEntry.content !== payment.content) {
            console.error(`[THUEBOT] LỖI: thubotEntry.content không khớp`);
            throw new Error('Nội dung không khớp trong thubotEntry');
          }
          
          thubotData.push(thubotEntry);
          saveThubotData();

          // Lưu thông tin đơn hàng vào thuebot.json (UID, gói, mã giao dịch)
          const orderData: ThuebotOrderData = {
            transactionId,
            userId,
            package: packageType,
            packageName: selectedPackage.name,
            amount: selectedPackage.price,
            duration: selectedPackage.duration,
            threadId,
            createdAt: Date.now(),
            status: 'pending'
          };
          thuebotOrderData.push(orderData);
          saveThuebotOrderData();

          // Gộp thông tin đơn hàng và QR code thành 1 tin nhắn
          const combinedMessage = 
            `📋 THÔNG TIN ĐƠN HÀNG\n\n` +
            `📦 Tên gói: ${selectedPackage.name}\n` +
            `💳 Mã đơn: ${transactionId}\n` +
            `📝 Nội dung chuyển khoản: ${content}\n` +
            `👤 UID người yêu cầu: ${userId}\n\n` +
            `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
            `💳 THANH TOÁN THUÊ BOT\n\n` +
            `💰 Số tiền: ${selectedPackage.price.toLocaleString('vi-VN')} VNĐ\n` +
            `⏳ Thời hạn: ${selectedPackage.duration} ngày\n` +
            `⚠️ LƯU Ý: Vui lòng chuyển khoản CHÍNH XÁC nội dung "${content}" (không thêm, không bớt ký tự)\n\n` +
            `📱 Vui lòng quét QR code bên dưới để thanh toán:\n\n` +
            `ℹ️ Thông tin tài khoản:\n` +
            `🏦 Số TK: ${sepayConfig.accountNumber}\n` +
            `👤 Tên TK: ${sepayConfig.accountName || 'N/A'}\n` +
            `🏦 Ngân hàng: MB Bank\n\n` +
            `⏰ Thời gian thanh toán: 10 phút\n` +
            `✅ Bot sẽ tự động xác nhận sau khi bạn thanh toán.`;     

          // Tải QR code image từ URL Sepay
          let qrAttachment = null;
          try {
            qrAttachment = await streamURL(qrUrl, 'png');
          } catch (e) {
            console.error('Error loading QR image:', e);
          }

          // Gửi 1 tin nhắn duy nhất: thông tin đơn hàng + QR code
          const sentMessage = await api.sendMessage({
            body: combinedMessage,
            attachment: qrAttachment ? [qrAttachment] : undefined
          }, event.threadID);

          // Lưu messageID của tin nhắn QR để thu hồi sau
          const qrMessageID = (sentMessage as any)?.messageID || (sentMessage as any)?.id || '';
          if (qrMessageID) {
            payment.qrMessageID = qrMessageID;
            const paymentIndex = pendingPayments.findIndex(p => p.transactionId === payment.transactionId);
            if (paymentIndex !== -1) {
              pendingPayments[paymentIndex].qrMessageID = qrMessageID;
              savePendingPayments();
            }
          }

          // Bắt đầu polling để kiểm tra thanh toán
          startPaymentPolling(api, payment);
          
          // Thu hồi tin nhắn QR sau 15 phút nếu chưa xác nhận
          setTimeout(async () => {
            const currentPayment = pendingPayments.find(p => p.transactionId === payment.transactionId);
            if (currentPayment && currentPayment.status === 'pending' && qrMessageID) {
              try {
                await (api as any).unsendMessage(qrMessageID);
                console.log(`Đã thu hồi tin nhắn QR sau 15 phút: ${qrMessageID}`);
              } catch (e) {
                console.error('Error unsending QR message:', e);
              }
            }
          }, 15 * 60 * 1000); // 15 phút

        } catch (error: any) {
          console.error('Error in mua command:', error);
          await api.sendMessage('❌ Có lỗi xảy ra khi tạo đơn hàng. Vui lòng thử lại sau.', event.threadID);
        }
        break;
      }
      
      default:
        await api.sendMessage(
          `❌ Lệnh không hợp lệ. Vui lòng sử dụng:\n` +
          `${prefix}thuebot key [số ngày] hoặc ${prefix}thuebot list để xem danh sách.`,
          event.threadID
        );
        break;
    }
  } catch (error: any) {
    console.error('Error in thuebot command:', error);
    await api.sendMessage('⚠️ Đã xảy ra lỗi khi xử lý lệnh.', event.threadID);
  }
}

thuebotCommand.config = {
  name: 'thuebot',
  description: 'Thuê bot - Quản lý key và nhóm thuê bot',
  usage: '!thuebot [mua/info/key/check/list/del/clear/loc]',
  category: 'admin',
  adminOnly: false, // Cho phép user thường dùng lệnh mua và info, quyền admin được check trong command
  cooldown: 5
};

// Export để xử lý event và reply
export async function handleThuebotEvent(api: API, event: EventData): Promise<void> {
  try {
    const threadID = event.threadID;
    const senderID = event.senderID;
    const configPath = path.join(process.cwd(), 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    const adminID = config.admin?.[0] || '61568252515454'; // ID của admin
    
    if (event.body && event.body.trim().startsWith('kzi_')) {
      const message = event.body.trim();
      const keyIndex = keysData.findIndex(key => key.key === message);
      const isThreadActive = data.some(rental => rental.t_id === threadID);
      
      if (keyIndex !== -1) {
        if (keysData[keyIndex].used) {
          await api.sendMessage('❎ Key này đã được sử dụng và không thể kích hoạt lại.', threadID);
        } else if (isThreadActive) {
          await api.sendMessage('❎ Nhóm này đã kích hoạt bot rồi và không thể sử dụng key khác để kích hoạt lại.', threadID);
        } else {
          keysData[keyIndex].used = true;
          const durationInDays = keysData[keyIndex].duration;
          // Format date theo múi giờ VN (UTC+7)
          const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
          const time_start = `${String(now.getUTCDate()).padStart(2, '0')}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${now.getUTCFullYear()}`;
          const endDate = new Date(now.getTime() + durationInDays * 24 * 60 * 60 * 1000);
          const time_end = `${String(endDate.getUTCDate()).padStart(2, '0')}/${String(endDate.getUTCMonth() + 1).padStart(2, '0')}/${endDate.getUTCFullYear()}`;
          
          data.push({
            id: senderID,
            t_id: threadID,
            time_start: time_start,
            time_end: time_end
          });
          
          saveThuebotData();
          saveKeysData();
          
          try {
            // Đổi nickname bot
            const botID = api.getCurrentUserID();
            const botName = config.botName || 'Made by kzi';
            await (api as any).changeNickname(
              `[ ${config.prefix || '.'} ] • ${botName} | HSD: ${time_end}`,
              threadID,
              botID
            );
          } catch (e) {
            console.error('Error changing nickname:', e);
          }
          
          await api.sendMessage(
            `✅ Bot đã được kích hoạt thành công bằng key: ${message}\n` +
            `📆 Ngày kích hoạt: ${time_start}\n` +
            `⏳ Hạn sử dụng: ${durationInDays} ngày, đến ${time_end}`,
            threadID
          );
          
          // Gửi thông báo cho admin
          try {
            const userInfo = await api.getUserInfo(senderID);
            const threadInfo = await api.getThreadInfo(threadID);
            const userName = (userInfo as any)[senderID]?.name || 'Unknown';
            const groupName = (threadInfo as any).name || (threadInfo as any).threadName || 'Unknown';
            
            const adminMessage = 
              `🔑 Key: ${message} đã được kích hoạt bởi ${userName} (ID: ${senderID}) trong nhóm ${groupName} (ID: ${threadID})\n` +
              `📆 Ngày kích hoạt: ${time_start}\n` +
              `⏳ Hạn sử dụng: ${durationInDays} ngày, đến ${time_end}`;
            
            await api.sendMessage(adminMessage, adminID);
          } catch (e) {
            console.error('Error sending admin notification:', e);
          }
        }
      }
    }
  } catch (error: any) {
    console.error('Error in handleThuebotEvent:', error);
  }
}

// Store reply handlers: messageID -> replyData
const replyHandlers = new Map<string, {
  event: EventData;
  data: ThuebotData[];
  num: number;
  author: string;
}>();

// Handle reply for thuebot list
export async function handleThuebotReply(api: API, event: EventData): Promise<boolean> {
  try {
    const { messageReply, body, senderID, threadID } = event;
    
    if (!messageReply) return false;
    
    const handler = replyHandlers.get(messageReply.messageID || messageReply.id || '');
    if (!handler || handler.author !== senderID) return false;
    
    const args = (body || '').trim().split(/\s+/);
    const action = args[0]?.toLowerCase();
    
    // Xử lý reply theo số thứ tự để xem thông tin
    if (args[0] && !isNaN(parseInt(args[0]))) {
      const index = parseInt(args[0]) - 1;
      const info = handler.data[index];
      
      if (!info) {
        await api.sendMessage('❌ STT không tồn tại!', threadID);
        return true;
      }
      
      try {
        const threadInfo = await api.getThreadInfo(info.t_id);
        const userInfo = await api.getUserInfo(info.id);
        const userName = (userInfo as any)[info.id]?.name || 'Unknown';
        const threadName = (threadInfo as any).name || (threadInfo as any).threadName || 'Unknown';
        
        const time_diff = new Date(form_mm_dd_yyyy(info.time_end)).getTime() - (Date.now() + 25200000);
        const days = Math.floor(time_diff / (1000 * 60 * 60 * 24));
        const hour = Math.floor((time_diff / (1000 * 60 * 60)) % 24);
        const remaining = `${days} ngày ${hour} giờ là hết hạn.`;
        
        const avatarUrl = `https://graph.facebook.com/${info.id}/picture?height=720&width=720&access_token=6628568379%7Cc1e620fa708a1d5696fb991c1bde5662`;
        const groupAvatar = (threadInfo as any).imageSrc;
        
        const attachments = [];
        try {
          attachments.push(await streamURL(avatarUrl));
          if (groupAvatar) {
            attachments.push(await streamURL(groupAvatar));
          }
        } catch (e) {
          console.error('Error loading avatars:', e);
        }
        
        await api.sendMessage({
          body: `[ Thông Tin Thuê Bot ]\n\n` +
            `👤 Tên người thuê: ${userName}\n` +
            `🌐 FB: https://www.facebook.com/profile.php?id=${info.id}\n` +
            `🏘️ Nhóm: ${threadName}\n` +
            `⚡ ID Nhóm: ${info.t_id}\n` +
            `📆 Ngày Thuê: ${info.time_start}\n` +
            `⏳ Hết Hạn: ${info.time_end}\n` +
            `📌 Còn ${remaining}`,
          attachment: attachments.length > 0 ? attachments : undefined
        }, threadID);
      } catch (error: any) {
        await api.sendMessage(`❌ Lỗi: ${error?.message || 'Unknown error'}`, threadID);
      }
      return true;
    }
    
    if (action === 'del') {
      const indexes = args.slice(1).map(n => parseInt(n) - 1).sort((a, b) => b - a);
      const invalidIndexes = indexes.filter(index => isNaN(index) || index < 0 || index >= handler.data.length);
      
      if (invalidIndexes.length > 0) {
        await api.sendMessage(`❌ Các STT không hợp lệ: ${invalidIndexes.map(i => i + 1).join(', ')}.`, threadID);
        return true;
      }
      
      indexes.forEach(index => {
        const item = handler.data[index];
        if (item) {
          data = data.filter(d => d.t_id !== item.t_id);
        }
      });
      
      saveThuebotData();
      await api.sendMessage(`✅ Đã xóa ${indexes.length} nhóm thành công.`, threadID);
      replyHandlers.delete(messageReply.messageID || messageReply.id || '');
      return true;
    }
    
    if (action === 'out') {
      const indexes = args.slice(1).map(n => parseInt(n) - 1);
      const botID = api.getCurrentUserID();
      
      for (const index of indexes) {
        const item = handler.data[index];
        if (item) {
          try {
            await (api as any).removeUserFromGroup(botID, item.t_id);
          } catch (e) {
            console.error(`Error leaving group ${item.t_id}:`, e);
          }
        }
      }
      
      await api.sendMessage('✅ Đã out nhóm theo yêu cầu', threadID);
      return true;
    }
    
    if (action === 'page') {
      const pageNumber = parseInt(args[1]);
      if (isNaN(pageNumber) || pageNumber < 1) {
        await api.sendMessage('❌ Số trang không hợp lệ', threadID);
        return true;
      }
      
      const itemsPerPage = handler.num;
      const totalPages = Math.ceil(handler.data.length / itemsPerPage);
      const startIndex = (pageNumber - 1) * itemsPerPage;
      const endIndex = startIndex + itemsPerPage;
      const pageData = handler.data.slice(startIndex, endIndex);
      
      const listMessage = `[ Danh Sách Thuê Bot ${pageNumber}/${totalPages}]\n\n` +
        pageData.map(($, i) => {
          const listItemNumber = startIndex + i + 1;
          const userInfo = (global as any).data?.userName?.get?.($.id);
          const threadInfo = (global as any).data?.threadInfo?.get?.($.t_id);
          const threadName = threadInfo?.threadName || 'Unknown';
          const isExpired = new Date(form_mm_dd_yyyy($.time_end)).getTime() >= Date.now() + 25200000;
          return `${listItemNumber}. ${userInfo || 'Unknown'}\n📝 Tình trạng: ${isExpired ? 'Chưa Hết Hạn ✅' : 'Đã Hết Hạn ❎'}\n🌾 Nhóm: ${threadName}\nTừ: ${$.time_start}\nĐến: ${$.time_end}`;
        }).join('\n\n') +
        '\n\n→ Reply (phản hồi) theo stt để xem chi tiết\n→ Reply del + stt để xóa khỏi danh sách\n→ Reply out + stt để thoát nhóm (cách nhau để chọn nhiều số)\n→ Reply page + stt để xem các nhóm khác\nVí dụ: page 2';
      
      const sentMessage = await api.sendMessage(listMessage, threadID);
      const newMessageID = (sentMessage as any)?.messageID || (sentMessage as any)?.id || '';
      
      if (newMessageID) {
        replyHandlers.set(newMessageID, {
          event: handler.event,
          data: handler.data,
          num: endIndex,
          author: senderID
        });
        replyHandlers.delete(messageReply.messageID || messageReply.id || '');
      }
      
      return true;
    }
    
    return false;
  } catch (error: any) {
    console.error('Error in handleThuebotReply:', error);
    return false;
  }
}

