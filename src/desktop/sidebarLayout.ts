import type { MusicPlatform } from '@/services/providers/context';

export const navSections = {
  discover: ['home', 'daily', 'fm', 'roam', 'rankings', 'new-songs'],
  library: ['library', 'mixes', 'local', 'cloud', 'recent', 'replay', 'record', 'echo-cards'],
};
export const defaultNavOrder = [...navSections.discover, ...navSections.library];
const neteaseNav = ['home', 'daily', 'roam', 'rankings', 'new-songs', 'library', 'mixes', 'local', 'record', 'echo-cards'];

export function sidebarItemAvailable(platform: MusicPlatform, id: string) {
  return id === 'playlists' || (platform === 'netease' ? neteaseNav.includes(id) : !['roam', 'record'].includes(id) && defaultNavOrder.includes(id));
}

export function sidebarItemLocked(id: string) {
  return id === 'home' || id === 'library';
}

export interface SidebarPreferences {
  order: string[];
  pinned: string[];
  hidden: string[];
}

export function sidebarPreferences(platform: MusicPlatform, input: Partial<SidebarPreferences> = {}): SidebarPreferences {
  const available = (id: string) => sidebarItemAvailable(platform, id);
  const hidden = Array.isArray(input.hidden) ? input.hidden.map(id => String(id).trim()) : [];
  return {
    order: orderedNav(input.order).filter(available),
    pinned: navIds(input.pinned).filter(available),
    hidden: [...new Set(hidden.filter(id => available(id) && !sidebarItemLocked(id)))],
  };
}

export function navIds(input: unknown): string[] {
  return Array.isArray(input) ? [...new Set(input.filter(id => defaultNavOrder.includes(id)))] : [];
}
export function orderedNav(input: unknown): string[] {
  return [...new Set([...navIds(input), ...defaultNavOrder])];
}
export function navGroups(order: string[], pinned: string[]) {
  const ids = orderedNav(order);
  return {
    pinned: ids.filter(id => pinned.includes(id)),
    discover: ids.filter(id => !pinned.includes(id) && navSections.discover.includes(id)),
    library: ids.filter(id => !pinned.includes(id) && navSections.library.includes(id)),
  };
}
export function swapNavItems(order: string[], first: string, second: string) {
  const ids = orderedNav(order);
  const a = ids.indexOf(first);
  const b = ids.indexOf(second);
  if (a >= 0 && b >= 0) [ids[a], ids[b]] = [ids[b], ids[a]];
  return ids;
}
