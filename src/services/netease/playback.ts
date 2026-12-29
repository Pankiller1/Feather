import type { AudioQuality, Song } from '@/types/music';
import type { ResolvedStream } from '@/services/playback/urlResolver';
import { requestNetease } from './bridge';

const levels: Record<AudioQuality, string> = {
  '128': 'standard', '320': 'exhigh', flac: 'lossless', high: 'hires',
};
const ranks: AudioQuality[] = ['128', '320', 'flac', 'high'];

const messages: Record<string, string> = {
  NETEASE_AUTH: '网易云登录已过期，请重新扫码登录',
  NETEASE_TRIAL: '网易云仅提供试听片段，当前账号无法完整播放这首歌',
  NETEASE_RESTRICTED: '网易云暂未向当前账号提供这首歌的播放权限',
  NETEASE_UNSUPPORTED: '当前播放器暂不支持此音频格式，请尝试其他音质',
  NETEASE_STALE: '音乐平台或账号已切换',
};

function actualQuality(level: unknown, format: string, bitrate: number): [AudioQuality, string] {
  if (level === 'hires') return ['high', 'Hi-Res'];
  if (level === 'lossless' || ['flac', 'wav', 'alac'].includes(format)) {
    return ['flac', '无损 ' + format.toUpperCase()];
  }
  // The service can also return its intermediate 192 kbps tier. Keep its
  // actual label, even though the player only offers four preference tiers.
  if (level === 'higher') return ['128', '较高 192k'];
  if (level === 'exhigh') return ['320', '极高 320k'];
  if (level === 'standard') return ['128', '标准 128k'];
  const kbps = Math.round(bitrate / 1000);
  return [kbps >= 300 ? '320' : '128', kbps > 0 ? kbps + 'k' : format.toUpperCase()];
}

export async function resolveNeteaseStream(song: Song, preferred: AudioQuality): Promise<ResolvedStream> {
  if (song.platform !== 'netease' || !/^[1-9]\d*$/.test(song.id)) throw new Error('网易云歌曲标识无效');
  let result: Record<string, unknown>;
  try {
    result = await requestNetease('stream', { id: song.id, level: levels[preferred] });
  } catch (error) {
    const code = error instanceof Error ? error.message : String(error);
    throw new Error(messages[code] || '网易云音频加载失败，请检查网络后重试');
  }
  if (result.id !== song.id || typeof result.url !== 'string' || !result.url.startsWith('https://')) {
    throw new Error(messages.NETEASE_RESTRICTED);
  }
  const [quality, label] = actualQuality(result.level, String(result.format || ''), Number(result.br));
  const belowPreference = ranks.indexOf(quality) < ranks.indexOf(preferred);
  // expi is in seconds. Do not keep a link of unknown lifetime for another play.
  const ttl = Math.max(0, (Number(result.expi) || 0) - 30);
  return {
    url: result.url, quality, sourceTag: '网易云 · ' + label,
    sourcePlatform: 'netease', externalId: song.id, isUnblocked: false,
    expiresAtMs: Date.now() + ttl * 1000,
    qualityCapReason: belowPreference ? '网易云返回的音质低于偏好，当前播放' + label : '',
  };
}
