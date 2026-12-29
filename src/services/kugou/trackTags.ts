import { canUseKugou, getScopeRevision } from '@/services/providers/context';
import type { Song } from '@/types/music';
import { callKugouRoute } from './kugouEngine';

export interface TrackTags {
  genres: string[];
  language?: string;
  year?: number;
  moods: string[];
  scenes: string[];
}

const BATCH = 20;
const TTL = 5 * 60_000;
const cache = new Map<number, { tags: TrackTags; expires: number }>();
let cacheRevision = -1;

function positiveId(value: unknown) {
  const n = typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : value;
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : 0;
}

function catalogId(song: Song) {
  if ((song.platform && song.platform !== 'kugou') || song.sourcePluginId || song.isCloudTrack ||
      song.sourceTag === '音乐云盘' || song.localFilePath || song.localFileName ||
      /^(file|content|blob):/i.test(song.resolvedUrl || '') ||
      /^local[:_]/i.test(song.id) || /^local[:_]/i.test(song.hash)) return 0;
  return positiveId(song.mixSongId);
}

// The service can omit intermediate nodes (e.g. 粤语流行 points to 华语流行).
// Only traverse known links. An orphan from a different taxonomy isn't a genre.
const knownParents = new Map([[882, 3], [883, 3], [1541, 882], [987, 882], [988, 882], [1773, 5]]);
const roots = new Set([3, 4, 5, 7]);
const ignored = /^(?:未[细細]分|未分[类類]|未知|[质質]量|其[他它]|暂[无無]|暫無)|^(?:活动|活動|场景|場景|情绪|情緒|曲风|曲風|语种|語種|unknown|n\/a|null|-)$/i;

function label(value: unknown) {
  if (typeof value !== 'string') return;
  const name = value.trim();
  if (name && name.length <= 60 && !ignored.test(name) && !/[\r\n]/.test(name)) return name;
}

interface Tag { id?: unknown; pid?: unknown; name?: unknown; is_publish?: unknown }
interface Row { base?: { album_audio_id?: unknown; language?: unknown; publish_date?: unknown }; tags?: Tag[] }

function parse(row: Row): TrackTags | undefined {
  const tags: TrackTags = { genres: [], moods: [], scenes: [] };
  const year = Number(/^(\d{4})(?:[-/.]|$)/.exec(String(row.base?.publish_date ?? ''))?.[1]);
  if (year >= 1800 && year <= new Date().getFullYear()) tags.year = year;
  const language = label(row.base?.language);
  if (language) tags.language = language;
  const nodes = Array.isArray(row.tags) ? row.tags.filter(t => t && positiveId(t.id)) : [];
  const parents = new Map(knownParents);
  for (const node of nodes) {
    const parent = positiveId(node.pid);
    if (parent) parents.set(positiveId(node.id), parent);
  }
  const labels = [];
  for (const node of nodes) {
    const name = label(node.name);
    if (!name || (node.is_publish != null && positiveId(node.is_publish) !== 1)) continue;
    let parent = positiveId(node.id);
    let depth = 0;
    while (parent && !roots.has(parent) && depth < 10) {
      parent = parents.get(parent) || 0;
      depth++;
    }
    if (depth && roots.has(parent)) labels.push({ name, parent, depth });
  }
  for (const { name, parent } of labels.sort((a, b) => a.depth - b.depth)) {
    if (parent === 7) tags.language ??= name;
    else {
      const list = parent === 3 ? tags.genres : parent === 4 ? tags.moods : tags.scenes;
      if (!list.includes(name)) list.push(name);
    }
  }
  if (tags.language || tags.year || tags.genres.length || tags.moods.length || tags.scenes.length) return tags;
}

/** Progress counts distinct eligible catalog IDs, including cache hits. */
export async function getTrackTags(
  songs: readonly Song[], check: () => void, progress?: (done: number, total: number) => void,
): Promise<Map<Song, TrackTags>> {
  const result = new Map<Song, TrackTags>();
  check();
  if (!canUseKugou()) return result;
  const revision = getScopeRevision();
  function checkCurrent() {
    check();
    if (revision !== getScopeRevision() || !canUseKugou()) throw new Error('cancelled');
  }
  if (cacheRevision !== revision) {
    cache.clear();
    cacheRevision = revision;
  }
  const byId = new Map<number, Song[]>();
  for (const song of songs) {
    const id = catalogId(song);
    if (!id) continue;
    const group = byId.get(id);
    if (group) group.push(song);
    else byId.set(id, [song]);
  }
  const pending: number[] = [];
  for (const [id, tracks] of byId) {
    const hit = cache.get(id);
    if (hit && hit.expires > Date.now()) {
      for (const track of tracks) result.set(track, hit.tags);
    } else pending.push(id);
  }
  let done = byId.size - pending.length;
  let failures = 0;
  if (byId.size) progress?.(done, byId.size);
  for (let start = 0; start < pending.length; start += BATCH) {
    checkCurrent();
    const batch = pending.slice(start, start + BATCH);
    const response = await callKugouRoute('/krm/audio', {
      album_audio_id: batch.join(','), fields: 'base,tags',
    }, { skipAuth: true, skipVerification: true }).catch(() => null);
    checkCurrent();
    const data = response?.body?.data;
    if (response?.status === 200 && Array.isArray(data)) {
      failures = 0;
      const wanted = new Set(batch);
      for (const row of data as Row[]) {
        const id = positiveId(row?.base?.album_audio_id);
        if (!wanted.has(id)) continue;
        const tags = parse(row);
        if (!tags) continue;
        wanted.delete(id);
        for (const song of byId.get(id)!) result.set(song, tags);
        cache.set(id, { tags, expires: Date.now() + TTL });
        if (cache.size > 4096) cache.delete(cache.keys().next().value!);
      }
    } else if (++failures >= 2) {
      // Don't wait through hundreds of timeouts for a large library when the service is down.
      break;
    }
    done += batch.length;
    progress?.(done, byId.size);
  }
  checkCurrent();
  return result;
}
