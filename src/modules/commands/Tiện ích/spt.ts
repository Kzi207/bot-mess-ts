import { API } from '../../../utils/fca';
import { EventData, CommandContext } from '../../../types';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { createReadStream } from 'fs';
// Optional dependencies - will be loaded dynamically if available
let yts: any = null;
let youtubeDlExec: any = null;
let ffmpegPath: string | null = null;

try {
  yts = require('youtube-search-api');
} catch (e) {
  console.warn('youtube-search-api not installed, YouTube fallback disabled');
}

try {
  youtubeDlExec = require('youtube-dl-exec');
} catch (e) {
  console.warn('youtube-dl-exec not installed, YouTube download disabled');
}

try {
  ffmpegPath = require('@ffmpeg-installer/ffmpeg')?.path || require('ffmpeg-static') || null;
} catch (e) {
  console.warn('ffmpeg not found in node_modules, YouTube download may fail');
}

interface SpotifyConfig {
  clientId: string;
  clientSecret: string;
}

interface TokenData {
  token: string;
  timestamp: number;
}

interface SpotifyTrack {
  id: string;
  name: string;
  artists: Array<{ name: string }>;
  album?: {
    name: string;
    release_date?: string;
  };
  preview_url?: string;
}

interface DownloadData {
  success: boolean;
  link?: string;
  filePath?: string;
  metadata: {
    title: string;
    artists: string;
    album: string;
    releaseDate: string;
  };
  isPreview?: boolean;
  isYouTube?: boolean;
}

interface ReplyHandler {
  messageID: string;
  author: string;
  tracks: SpotifyTrack[];
}

// Endpoints cấu hình
const endpoints = {
  spotify: {
    token: 'https://accounts.spotify.com/api/token',
    search: 'https://api.spotify.com/v1/search',
    track: 'https://api.spotify.com/v1/tracks'
  }
};

const spotifyDir = path.join(process.cwd(), 'data', 'spotify');
const configPath = path.join(spotifyDir, 'spotify.json');
const tokenPath = path.join(spotifyDir, 'token.json');
const cacheDir = path.join(process.cwd(), 'data', 'cache', 'spt');

// Đảm bảo thư mục tồn tại
[spotifyDir, cacheDir].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

let spotifyConfig: SpotifyConfig;

try {
  if (fs.existsSync(configPath)) {
    spotifyConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } else {
    spotifyConfig = { clientId: '', clientSecret: '' };
    fs.writeFileSync(configPath, JSON.stringify(spotifyConfig, null, 2));
  }
} catch (error) {
  console.error('Lỗi khi đọc file cấu hình Spotify:', error);
  spotifyConfig = { clientId: '', clientSecret: '' };
}

// Store reply handlers
const replyHandlers = new Map<string, ReplyHandler>();

async function streamURL(url: string, ext: string = 'jpg'): Promise<any> {
  try {
    const response = await axios.get(url, {
      responseType: 'stream'
    });
    return response.data;
  } catch (e) {
    return null;
  }
}

function formatDate(dateString: string): string {
  const date = new Date(dateString);
  return `${date.getDate().toString().padStart(2, '0')}/${(date.getMonth() + 1).toString().padStart(2, '0')}/${date.getFullYear()}`;
}

async function getAccessToken(): Promise<string> {
  try {
    const authString = Buffer.from(`${spotifyConfig.clientId}:${spotifyConfig.clientSecret}`).toString('base64');
    const response = await axios.post(
      endpoints.spotify.token,
      'grant_type=client_credentials',
      {
        headers: {
          'Authorization': `Basic ${authString}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      }
    );
    return response.data.access_token;
  } catch (error: any) {
    console.error('Error getting access token:', error.message);
    throw error;
  }
}

async function refreshAccessToken(): Promise<string> {
  const token = await getAccessToken();
  fs.writeFileSync(tokenPath, JSON.stringify({ token, timestamp: Date.now() }, null, 2));
  return token;
}

async function getValidToken(): Promise<string> {
  if (!fs.existsSync(tokenPath)) {
    return await refreshAccessToken();
  }

  try {
    const tokenData: TokenData = JSON.parse(fs.readFileSync(tokenPath, 'utf8'));
    const tokenAge = (Date.now() - tokenData.timestamp) / 1000 / 60; // age in minutes

    if (tokenAge > 50) {
      return await refreshAccessToken();
    }

    return tokenData.token;
  } catch {
    return await refreshAccessToken();
  }
}

async function spotifySearch(keywords: string, limit: number = 5): Promise<SpotifyTrack[]> {
  try {
    const token = await getValidToken();
    const response = await axios.get(endpoints.spotify.search, {
      params: {
        q: keywords,
        type: 'track',
        limit: limit
      },
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    if (!response.data || !response.data.tracks || !response.data.tracks.items) {
      throw new Error('Invalid API response structure');
    }

    return response.data.tracks.items;
  } catch (error: any) {
    console.error('Error during Spotify search:', error.message);
    if (error.response && error.response.status === 401) {
      await refreshAccessToken();
      return spotifySearch(keywords, limit);
    }
    throw error;
  }
}

async function youtubeDownloadByQuery(query: string): Promise<{ filePath: string }> {
  if (!yts) {
    throw new Error('YouTube search not available - youtube-search-api not installed');
  }
  
  try {
    const res = await yts.GetListByKeyword(query, false, 6);
    const vids = (res.items || []).filter((v: any) => v.type === 'video');
    
    if (!vids.length) throw new Error('No YouTube results');
    
    const videoId = vids[0].id;
    const url = `https://www.youtube.com/watch?v=${videoId}`;
    const outputPath = path.join(cacheDir, `${videoId}.m4a`);
    
    // Sử dụng yt-dlp nếu có
    if (!youtubeDlExec || !ffmpegPath) {
      throw new Error('YouTube downloader not available - dependencies missing');
    }
    
    try {
      const { create } = youtubeDlExec;
      const ytDlpPath = path.join(process.cwd(), 'node_modules', 'youtube-dl-exec', 'bin', 
        process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
      
      if (!fs.existsSync(ytDlpPath)) {
        throw new Error('yt-dlp binary not found');
      }
      
      const ytDlp = create(ytDlpPath, {
        shell: false,
        ffmpegLocation: ffmpegPath
      });
      
      await ytDlp(url, {
        extractAudio: true,
        audioFormat: 'm4a',
        audioQuality: 0,
        output: outputPath,
        ffmpegLocation: ffmpegPath,
        forceIpv4: true
      } as any);
      
      if (!fs.existsSync(outputPath)) throw new Error('Download failed');
      
      const stats = fs.statSync(outputPath);
      if (stats.size > 25 * 1024 * 1024) {
        fs.unlinkSync(outputPath);
        throw new Error('YouTube audio exceeds 25MB');
      }
      
      return { filePath: outputPath };
    } catch (ytErr: any) {
      throw new Error(`YouTube downloader error: ${ytErr?.message || 'Unknown error'}`);
    }
  } catch (error: any) {
    console.error('YouTube download error:', error.message);
    throw error;
  }
}

async function getSpotifyTrackDownloadLink(trackId: string): Promise<DownloadData> {
  try {
    const response = await axios.get(`https://api.spotifydown.com/download/${trackId}`, {
      timeout: 8000,
      headers: {
        'Accept': '*/*',
        'Accept-Encoding': 'gzip, deflate, br',
        'Accept-Language': 'vi-VN,vi;q=0.9,fr-FR;q=0.8,fr;q=0.7,en-US;q=0.6,en;q=0.5',
        'Origin': 'https://spotifydown.com',
        'Referer': 'https://spotifydown.com/',
        'Sec-Ch-Ua': '"Not-A.Brand";v="99", "Chromium";v="124"',
        'Sec-Ch-Ua-Mobile': '?1',
        'Sec-Ch-Ua-Platform': '"Android"',
        'Sec-Fetch-Dest': 'empty',
        'Sec-Fetch-Mode': 'cors',
        'Sec-Fetch-Site': 'same-site',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
      }
    });

    if (response.data && response.data.success && response.data.link) {
      return response.data;
    }
    throw new Error('Failed to fetch track download link');
  } catch (error: any) {
    console.error('Error fetching Spotify track download link:', error?.code || error?.message || error);
    
    // Fallback: dùng preview_url của Spotify nếu có
    try {
      const token = await getValidToken();
      const trackResp = await axios.get(`${endpoints.spotify.track}/${trackId}`, {
        headers: { 'Authorization': `Bearer ${token}` },
        timeout: 8000
      });
      
      const track: SpotifyTrack = trackResp.data;
      
      if (track && track.preview_url) {
        return {
          success: true,
          link: track.preview_url,
          metadata: {
            title: track.name,
            artists: (track.artists || []).map(a => a.name).join(', '),
            album: track.album?.name || '',
            releaseDate: track.album?.release_date || ''
          },
          isPreview: true
        };
      }
      
      // Fallback cuối: tải từ YouTube theo title + artist
      try {
        const query = `${track.name} ${((track.artists || []).map(a => a.name).join(' '))}`.trim();
        const vid = await youtubeDownloadByQuery(query);
        if (vid && vid.filePath) {
          return {
            success: true,
            filePath: vid.filePath,
            metadata: {
              title: track.name,
              artists: (track.artists || []).map(a => a.name).join(', '),
              album: track.album?.name || '',
              releaseDate: track.album?.release_date || ''
            },
            isYouTube: true
          };
        }
      } catch (yerr: any) {
        console.error('YouTube fallback failed:', yerr?.message || yerr);
      }
      
      throw new Error('No preview available and external downloader failed');
    } catch (fbErr: any) {
      console.error('Fallback (preview_url) failed:', fbErr?.message || fbErr);
      throw error;
    }
  }
}

export default async function sptCommand(
  api: API,
  event: EventData,
  ctx: CommandContext
): Promise<void> {
  try {
    const { args } = ctx;
    
    if (args.length < 2) {
      await api.sendMessage('⚠️ Vui lòng nhập tên bài hát bạn muốn tìm kiếm.', event.threadID);
      return;
    }
    
    const searchQuery = args.slice(1).join(' ');
    
    try {
      const searchResults = await spotifySearch(searchQuery, 6);
      
      if (searchResults.length === 0) {
        await api.sendMessage('❌ Không tìm thấy bài hát nào phù hợp.', event.threadID);
        return;
      }
      
      let msg = '🎵 Đây là kết quả tìm kiếm cho bài hát của bạn:\n\n';
      searchResults.forEach((track, index) => {
        msg += `${index + 1}. ${track.name}\n🎙️ Ca sĩ: ${track.artists.map(a => a.name).join(', ')}\n-----------------\n`;
      });
      msg += '👉 Reply với số thứ tự để chọn bài hát bạn muốn nghe.';
      
      const sentMessage = await api.sendMessage(msg, event.threadID);
      const messageID = (sentMessage as any)?.messageID || (sentMessage as any)?.id || '';
      
      if (messageID) {
        replyHandlers.set(messageID, {
          messageID: messageID,
          author: event.senderID,
          tracks: searchResults
        });
      }
    } catch (error: any) {
      console.error('Spotify search error:', error);
      await api.sendMessage('❌ Đã xảy ra lỗi khi xử lý yêu cầu của bạn.', event.threadID);
    }
  } catch (error: any) {
    console.error('Error in spt command:', error);
    await api.sendMessage('⚠️ Đã xảy ra lỗi khi xử lý lệnh.', event.threadID);
  }
}

sptCommand.config = {
  name: 'spt',
  description: 'Tìm kiếm, hiển thị thông tin và phát nhạc từ Spotify',
  usage: '!spt [tên bài hát]',
  category: 'utility',
  cooldown: 5
};

// Handle reply for spt
export async function handleSptReply(api: API, event: EventData): Promise<boolean> {
  try {
    const { messageReply, body, senderID, threadID, messageID } = event;
    
    if (!messageReply) return false;
    
    const replyMessageID = messageReply.messageID || messageReply.id || '';
    const handler = replyHandlers.get(replyMessageID);
    
    if (!handler || handler.author !== senderID) return false;
    
    const choice = parseInt(body || '0');
    
    if (isNaN(choice) || choice < 1 || choice > handler.tracks.length) {
      await api.sendMessage('❌ Lựa chọn không hợp lệ. Vui lòng chọn một số từ danh sách.', threadID, messageID);
      return true;
    }
    
    const selectedTrack = handler.tracks[choice - 1];
    
    try {
      const downloadData = await getSpotifyTrackDownloadLink(selectedTrack.id);
      
      let audioStream = null;
      let filePathToSend: string | null = null;
      
      if (downloadData.filePath) {
        filePathToSend = downloadData.filePath;
      } else if (downloadData.link) {
        audioStream = await streamURL(downloadData.link, 'mp3');
      }
      
      if (filePathToSend || audioStream) {
        try {
          await api.unsendMessage(handler.messageID);
        } catch (e) {
          // Ignore unsend error
        }
        
        let msg = `🎵 ====[ MUSIC PLAY ]==== 🎵\n`;
        msg += `▱▱▱▱▱▱▱▱▱▱▱▱▱▱▱▱\n`;
        msg += `📌 Tên: ${downloadData.metadata.title}\n`;
        msg += `🎤 Nghệ sĩ: ${downloadData.metadata.artists}\n`;
        msg += `💽 Album: ${downloadData.metadata.album}\n`;
        msg += `📅 Ngày phát hành: ${formatDate(downloadData.metadata.releaseDate)}\n`;
        msg += `⇆ㅤㅤㅤ◁ㅤㅤ❚❚ㅤㅤ▷ㅤㅤㅤ↻\n`;
        msg += `▱▱▱▱▱▱▱▱▱▱▱▱▱▱▱▱`;
        
        if (filePathToSend) {
          await api.sendMessage(msg, threadID);
          await api.sendMessage(
            { attachment: [createReadStream(filePathToSend)] },
            threadID
          );
          
          // Xóa file sau 10 giây
          setTimeout(() => {
            try {
              if (fs.existsSync(filePathToSend!)) {
                fs.unlinkSync(filePathToSend!);
              }
            } catch {}
          }, 10000);
        } else {
          await api.sendMessage(
            {
              body: msg,
              attachment: audioStream ? [audioStream] : undefined
            },
            threadID
          );
        }
        
        replyHandlers.delete(replyMessageID);
        return true;
      } else {
        await api.sendMessage('❌ Có lỗi xảy ra khi tải bài hát. Vui lòng thử lại sau.', threadID, messageID);
        return true;
      }
    } catch (error: any) {
      console.error('Error downloading track:', error);
      await api.sendMessage('❌ Có lỗi xảy ra khi xử lý yêu cầu. Vui lòng thử lại sau.', threadID, messageID);
      return true;
    }
  } catch (error: any) {
    console.error('Error in handleSptReply:', error);
    return false;
  }
}

