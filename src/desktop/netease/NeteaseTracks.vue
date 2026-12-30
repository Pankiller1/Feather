<script setup lang="ts">
import { computed } from 'vue';
import { Icon } from '@iconify/vue';
import iconPlay from '@iconify/icons-tabler/player-play-filled';
import iconPause from '@iconify/icons-tabler/player-pause-filled';
import iconTrackNext from '@iconify/icons-tabler/player-track-next';
import iconPlaylistAdd from '@iconify/icons-tabler/playlist-add';
import iconCirclePlus from '@iconify/icons-tabler/circle-plus';
import iconCircleMinus from '@iconify/icons-tabler/circle-minus';
import iconHeart from '@iconify/icons-tabler/heart';
import iconHeartFilled from '@iconify/icons-tabler/heart-filled';
import iconLoader from '@iconify/icons-tabler/loader-2';
import type { PlaylistSummary, Song } from '@/types/music';
import { useI18n } from '@/i18n';
import { useNeteaseStore } from '@/stores/netease';
import { useNeteaseLibraryStore } from '@/stores/neteaseLibrary';
import { usePlayerStore } from '@/stores/player';
import { useSettingsStore } from '@/stores/settings';
import DesktopSmartImage from '../components/DesktopSmartImage.vue';
import { useDesktopStore } from '../desktopState';
import { useDesktopText } from '../desktopText';

const props = defineProps<{
  songs: Song[];
  offset: number;
  activeIndex: number;
  queued?: boolean;
  plays?: Record<string, number>;
  onDailyDislike?: (song: Song) => void;
  playlist?: PlaylistSummary;
}>();
const emit = defineEmits<{ play: [index: number]; enqueue: [index: number, next: boolean] }>();
const desktop = useDesktopStore();
const account = useNeteaseStore();
const library = useNeteaseLibraryStore();
const player = usePlayerStore();
const settings = useSettingsStore();
const { t } = useI18n();
const tr = useDesktopText();
const editable = computed(() => props.playlist && library.canManage(props.playlist));

function duration(seconds: number) {
  const s = Math.floor(seconds);
  if (!Number.isFinite(s) || s <= 0) return '–';
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

function playLabel(index: number) {
  if (props.songs[index].isGray) return tr('暂不可播放', '暫時無法播放', 'Unavailable');
  return props.activeIndex === index && player.isPlaying ? t('desktop.cmdk.pausePlayback') : t('common.play');
}

function likeLabel(song: Song) {
  return library.isLiked(song) ? t('desktop.dock.unlike') : t('desktop.dock.like');
}

function navigate(event: KeyboardEvent, direction: number) {
  const row = (event.target as HTMLElement).closest('tr');
  let target = row;
  do {
    target = (direction > 0 ? target?.nextElementSibling : target?.previousElementSibling) as HTMLTableRowElement | null;
    const button = target?.querySelector<HTMLButtonElement>('[data-netease-play]:enabled');
    if (button) return button.focus();
  } while (target);
}
</script>

<template>
  <table
    class="w-full table-fixed border-collapse select-none text-left text-[13px] text-[var(--text-secondary)]"
    :data-density="settings.desktopRowDensity"
    @keydown.space.stop
  >
    <thead class="text-[11.5px]">
      <tr>
        <th scope="col" class="w-11 text-center">#</th>
        <th scope="col">{{ t('desktop.table.colSong') }}</th>
        <th scope="col" class="artist w-[23%]">{{ t('desktop.table.colArtist') }}</th>
        <th scope="col" class="album w-[20%]">{{ t('desktop.table.colAlbum') }}</th>
        <th scope="col" class="actions-col" :class="{ editable }">
          <span class="sr-only">{{ tr('歌曲操作', '歌曲操作', 'Track actions') }}</span>
        </th>
        <th scope="col" class="duration w-14 text-right">{{ t('desktop.table.colDuration') }}</th>
      </tr>
    </thead>
    <tbody @keydown.up.exact.prevent.stop="navigate($event, -1)" @keydown.down.exact.prevent.stop="navigate($event, 1)">
      <tr
        v-for="(song, i) in songs" :key="song.id + ':' + i" data-netease-track
        class="track cursor-default transition-colors"
        :class="{ 'opacity-55': song.isGray }"
        :aria-current="activeIndex === i ? 'true' : undefined"
        @dblclick="!song.isGray && emit('play', i)"
        @contextmenu.stop.prevent="desktop.openContextMenu({ x: $event.clientX, y: $event.clientY, song, onDailyDislike })"
      >
        <td class="text-center text-[12px] tabular-nums">
          <button
            type="button" data-netease-play class="row-button play"
            :title="playLabel(i)" :aria-label="playLabel(i) + ' · ' + song.title"
            :disabled="song.isGray || (activeIndex === i && player.isResolving)"
            @click.stop="emit('play', i)" @dblclick.stop
          >
            <Icon v-if="activeIndex === i && player.isResolving" :icon="iconLoader" class="size-4 animate-spin" />
            <template v-else>
              <span v-if="activeIndex === i" class="position dt-eq-wave" :class="{ 'is-paused': !player.isPlaying }">
                <span /><span /><span />
              </span>
              <span v-else class="position">{{ offset + i + 1 }}</span>
              <Icon :icon="activeIndex === i && player.isPlaying ? iconPause : iconPlay" class="play-icon size-4" />
            </template>
          </button>
        </td>
        <td>
          <div class="flex items-center gap-2.5">
            <div class="art rounded-md shrink-0 overflow-hidden">
              <DesktopSmartImage :src="song.coverUrl" :size="96" />
            </div>
            <div class="min-w-0">
              <div class="flex gap-1.5 items-center">
                <span class="truncate font-medium" :class="activeIndex === i ? 'am-accent-text' : 'text-[var(--text-primary)]'" :title="song.title">{{ song.title }}</span>
                <span v-if="plays?.[song.id]" class="shrink-0 tabular-nums text-[11px] text-[var(--text-secondary)]">
                  {{ plays[song.id] }} {{ tr('次', '次', 'plays') }}
                </span>
                <span v-if="song.isVip" class="vip shrink-0 am-accent-text">VIP</span>
              </div>
              <div class="inline-artist truncate text-[12px]" :title="song.artist">{{ song.artist }}</div>
            </div>
          </div>
        </td>
        <td class="artist truncate" :title="song.artist">{{ song.artist }}</td>
        <td class="album truncate" :title="song.album">{{ song.album }}</td>
        <td @dblclick.stop>
          <div class="actions flex items-center">
            <button
              type="button" data-netease-like class="row-button heart" :disabled="library.busy"
              :aria-pressed="library.isLiked(song)" :title="likeLabel(song)" :aria-label="likeLabel(song) + ' · ' + song.title"
              @click.stop="account.loggedIn ? library.toggleLike(song) : account.openLogin()"
            ><Icon :icon="library.isLiked(song) ? iconHeartFilled : iconHeart" class="size-4" /></button>
            <button
              v-if="!song.isGray"
              type="button" data-netease-play-next class="row-button" :disabled="activeIndex === i"
              :title="t('desktop.context.playNext')" :aria-label="t('desktop.context.playNext') + ' · ' + song.title"
              @click.stop="emit('enqueue', i, true)"
            ><Icon :icon="iconTrackNext" class="size-4" /></button>
            <button
              v-if="!song.isGray && !queued"
              type="button" data-netease-enqueue class="row-button"
              :title="tr('加入播放队列', '加入播放佇列', 'Add to queue')"
              :aria-label="tr('加入播放队列', '加入播放佇列', 'Add to queue') + ' · ' + song.title"
              @click.stop="emit('enqueue', i, false)"
            ><Icon :icon="iconPlaylistAdd" class="size-4" /></button>
            <button
              type="button" data-netease-add-to-playlist class="row-button" :disabled="library.busy"
              :title="t('song.addToPlaylist')" :aria-label="t('song.addToPlaylist') + ' · ' + song.title"
              @click.stop="account.loggedIn ? library.openAdd(song) : account.openLogin()"
            ><Icon :icon="iconCirclePlus" class="size-4" /></button>
            <button
              v-if="playlist && editable"
              type="button" data-netease-remove-track class="row-button remove" :disabled="library.busy"
              :title="t('song.removeFromPlaylist')" :aria-label="t('song.removeFromPlaylist') + ' · ' + song.title"
              @click.stop="library.openRemove(playlist, song)"
            ><Icon :icon="iconCircleMinus" class="size-4" /></button>
          </div>
        </td>
        <td class="duration text-right text-[12px] tabular-nums">{{ duration(song.duration) }}</td>
      </tr>
    </tbody>
  </table>
</template>

<style scoped>
th, td { padding: 6px; border-bottom: 1px solid var(--hairline); }
th { font-weight: 500; }
.track:hover, .track:focus-within { background: var(--dt-hover-row); }
.track[aria-current] { background: var(--dt-selected-row); }
.row-button {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 50%;
  cursor: pointer;
  background: transparent;
  color: inherit;
}
.row-button:disabled { opacity: .5; cursor: default; }
.row-button:hover:enabled { background: var(--dt-selected-row); color: var(--accent); }
.play:hover:enabled { background: var(--accent); color: var(--accent-fg); }
.play-icon { display: none; }
.actions-col { width: 124px; }
.actions-col.editable { width: 152px; }
.actions .row-button { transition: opacity .12s; }
.actions .heart[aria-pressed="true"], .actions .heart:hover:enabled, .actions .remove:hover:enabled { color: #ff2d55; }
@media (hover: hover) {
  .track:not(:hover, :focus-within) .actions .row-button:not(.heart) { opacity: 0; }
}
.track:is(:hover, :focus-within) .play:enabled .position { display: none; }
.track:is(:hover, :focus-within) .play:enabled .play-icon { display: block; }
.vip { font-size: 9px; line-height: 12px; border: 1px solid currentColor; padding: 0 3px; border-radius: 4px; }
.art { width: 36px; height: 36px; }
table[data-density="compact"] .art { width: 26px; height: 26px; }
table[data-density="comfortable"] .art { width: 46px; height: 46px; }
.inline-artist { display: none; }
@media (hover: none) {
  .play:enabled .position { display: none; }
  .play:enabled .play-icon { display: block; }
}
@container dtstage (max-width: 680px) {
  .album { display: none; }
}
@container dtstage (max-width: 540px) {
  .artist { display: none; }
  .inline-artist { display: block; }
}
@container dtstage (max-width: 375px) {
  .art, .duration { display: none; }
  .actions-col { width: 108px; }
  .actions-col.editable { width: 132px; }
  .actions .row-button { width: 24px; }
}
</style>
