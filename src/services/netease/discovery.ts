import type { PlaylistSummary, Song } from '@/types/music';
import { requestNetease } from './bridge';
import { cover, idOf, playlist, row, rows, song, text } from './catalog';
import { getMusicScope } from '@/services/providers/context';

function personal(operation: string, params: Record<string, string | boolean | number> = {}) {
  const scope = getMusicScope();
  if (scope.platform !== 'netease' || !scope.userId) throw new Error('NETEASE_AUTH');
  return requestNetease(operation, params);
}

function track(value: unknown) {
  const entry = row(value);
  const nested = row(entry.song ?? entry.songInfo ?? entry);
  const raw = { ...nested, name: text(nested.name) || text(entry.name) };
  if (!idOf(nested.id) || !raw.name) return;
  const item = song(raw);
  if (!item.coverUrl) item.coverUrl = cover(entry.picUrl);
  return item;
}

function songs(input: unknown) {
  if (!Array.isArray(input)) throw new Error('NETEASE_INVALID');
  return input.map(track).filter((item): item is Song => !!item);
}

export async function dailyPlaylists() {
  const { recommend } = await personal('dailyPlaylists');
  return rows(recommend).filter(item => idOf(item.id) && text(item.name)).map(playlist);
}

export type NeteaseChart = PlaylistSummary & {
  update: string;
  preview: { title: string; artist: string }[];
};

export async function getCharts(): Promise<NeteaseChart[]> {
  const { list } = await requestNetease('toplist');
  if (!Array.isArray(list)) throw new Error('NETEASE_INVALID');
  const seen = new Set<string>();
  return rows(list).flatMap(item => {
    const chart = playlist(item);
    if (!chart.id || !chart.name || seen.has(chart.id)) return [];
    seen.add(chart.id);
    const preview = rows(item.tracks).slice(0, 3)
      .map(track => ({ title: text(track.first), artist: text(track.second) }))
      .filter(track => track.title);
    return [{ ...chart, update: text(item.updateFrequency), preview }];
  });
}

// /top/song returns a flat data array, including album, artists and privilege.
export async function newSongs(area: 0 | 7 | 96 | 16 | 8) {
  return songs((await requestNetease('newSongs', { area })).data);
}

export async function stylePreferences() {
  const { tags } = await personal('stylePreference');
  return rows(tags).flatMap(item => {
    const name = text(item.tagName);
    const ratio = String(item.ratio ?? '').trim();
    return name ? [{ name, ratio: /^\d+(\.\d+)?%$/.test(ratio) ? ratio : '' }] : [];
  });
}

export async function categorySongs() {
  const { data } = await personal('categorySongs');
  const group = row(data);
  return songs(Array.isArray(data) ? data : group.dailySongs ?? group.songs ?? group.songList ?? group.list);
}

export interface DailyCategory {
  id: string;
  name: string;
  selected: boolean;
  tags: { id: string; name: string; selected: boolean }[];
}

// The config endpoint supplies scene and tag IDs. Never invent IDs from
// display names, and don't write back an empty or unrecognized configuration.
export async function dailyCategories(): Promise<DailyCategory[]> {
  const { data } = await personal('categoryConfigs');
  const root = row(data);
  // NetEase spells the scene list "categorys" and nests its tags under "tagVOList".
  const groups = Array.isArray(data) ? data : root.categorys ?? root.categories ?? root.categoryList ??
    root.categoryConfigs ?? root.configs ?? root.configList ?? root.list;
  const selected = row(root.selectedConfig ?? root.userConfig);
  const categories = rows(groups).flatMap(item => {
    const id = idOf(item.categoryId ?? item.id);
    const name = text(item.categoryName ?? item.name ?? item.title);
    const selectedIds = item.selectedTagIds ?? selected.tagIds ?? root.selectedTagIds;
    const ids = new Set(Array.isArray(selectedIds) ? selectedIds.map(idOf) : []);
    const tags = rows(item.tagVOList ?? item.tags ?? item.tagList ?? item.tagConfigs ?? root.tags).flatMap(tag => {
      const id = idOf(tag.tagId ?? tag.id);
      const name = text(tag.tagName ?? tag.name ?? tag.title);
      return id && name ? [{ id, name, selected: ids.has(id) || tag.selected === true || tag.checked === true }] : [];
    });
    const active = item.selected === true || item.checked === true || id === idOf(selected.categoryId ?? root.selectedCategoryId);
    return id && name && tags.length ? [{ id, name, selected: active, tags }] : [];
  });
  if (!categories.length) throw new Error('NETEASE_INVALID');
  return categories;
}

export async function saveCategory(category: DailyCategory, tags: string[]) {
  const available = new Set(category.tags.map(tag => tag.id));
  if (!idOf(category.id) || !tags.length || tags.length > 32 || new Set(tags).size !== tags.length ||
      tags.some(id => !idOf(id) || !available.has(id))) throw new Error('NETEASE_INVALID');
  const result = await personal('saveCategory', { category: category.id, tags: tags.join(',') });
  if (result.ok !== true) throw new Error('NETEASE_REJECTED');
}

export async function dislikeDaily(id: string) {
  if (!idOf(id)) throw new Error('NETEASE_INVALID');
  const response = await personal('dislikeDaily', { id });
  if (response.ok !== true) throw new Error('NETEASE_REJECTED');
  return track(response.replacement);
}

export async function listeningRecord(weekly: boolean) {
  const { records } = await personal('listeningRecord', { weekly });
  if (!Array.isArray(records)) throw new Error('NETEASE_INVALID');
  const songs: Song[] = [];
  const plays: Record<string, number> = {};
  for (const entry of rows(records)) {
    const item = track(entry);
    if (!item) continue;
    songs.push(item);
    const n = Number(entry.playCount);
    if (Number.isSafeInteger(n) && n > 0) plays[item.id] = n;
  }
  return { songs, plays };
}

function memoryDate(value: unknown) {
  const formatted = text(value);
  if (formatted && !/^\d+$/.test(formatted)) return formatted;
  const stamp = Number(value);
  const ms = stamp < 1e11 ? stamp * 1000 : stamp;
  return ms >= Date.UTC(2013, 0, 1) && ms <= Date.now() ? new Date(ms).toLocaleDateString() : '';
}

export async function firstListen(id: string) {
  if (!idOf(id)) throw new Error('NETEASE_INVALID');
  const result = await personal('firstListen', { id });
  const count = Number(result.count);
  const date = memoryDate(result.date) || memoryDate(result.timestamp);
  return { date, plays: Number.isSafeInteger(count) && count > 0 ? count : 0, likedOn: memoryDate(result.likedOn) };
}
