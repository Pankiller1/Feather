import { computed } from 'vue';
import { useI18n } from '@/i18n';
import { getMusicScope } from '@/services/providers/context';
import { useDesktopText } from './desktopText';
import { sidebarItemAvailable, sidebarItemLocked } from './sidebarLayout';

export function useDesktopNavItems() {
  const { t } = useI18n();
  const tr = useDesktopText();
  return computed(() => {
    const { platform } = getMusicScope();
    const items = [
      { id: 'home', label: t('desktop.nav.home') },
      { id: 'daily', label: platform === 'netease' ? t('library.daily') : t('desktop.nav.daily') },
      { id: 'roam', label: t('desktop.nav.roam') },
      { id: 'fm', label: t('desktop.nav.fm') },
      { id: 'rankings', label: t('desktop.nav.rankings') },
      { id: 'new-songs', label: t('desktop.nav.newSongs') },
      { id: 'library', label: t('desktop.nav.library') },
      { id: 'mixes', label: tr('智能歌单', '智慧型播放列表', 'Smart Playlists') },
      { id: 'local', label: t('desktop.nav.local') },
      { id: 'cloud', label: t('desktop.nav.cloud') },
      { id: 'recent', label: t('desktop.nav.recent') },
      { id: 'record', label: tr('听歌档案', '聽歌檔案', 'Listening history') },
      { id: 'replay', label: t('desktop.nav.replay') },
      { id: 'echo-cards', label: tr('回响卡片', '回響卡片', 'Echo Cards') },
    ] as const;
    return items.filter(item => sidebarItemAvailable(platform, item.id))
      .map(item => ({ ...item, locked: sidebarItemLocked(item.id) }));
  });
}
