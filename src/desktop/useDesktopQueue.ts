import { computed } from 'vue';
import { useI18n, type EffectiveLocale } from '@/i18n';
import { usePlayerStore } from '@/stores/player';

const labels = {
  'zh-CN': {
    count: (n: number) => `共 ${n} 首`, remaining: '剩余', current: '正在播放', pinned: '插播',
    next: '下一首', clear: '清空待播，播完当前歌曲后停止', stopped: '本曲后停', undo: '撤销',
    removed: '已移出队列', saveLabel: '存歌单', save: '将整个队列存为歌单', name: '歌单名称', cancel: '取消', submit: '保存',
    saved: '已保存到「智能歌单」', view: '查看', failed: '保存失败，请重试', none: '没有匹配的歌曲',
  },
  'zh-TW': {
    count: (n: number) => `共 ${n} 首`, remaining: '剩餘', current: '正在播放', pinned: '插播',
    next: '下一首', clear: '清空待播，播放完目前歌曲後停止', stopped: '本曲後停', undo: '復原',
    removed: '已移出佇列', saveLabel: '存歌單', save: '將整個佇列儲存為歌單', name: '歌單名稱', cancel: '取消', submit: '儲存',
    saved: '已儲存至「智慧型播放列表」', view: '檢視', failed: '儲存失敗，請重試', none: '找不到符合的歌曲',
  },
  en: {
    count: (n: number) => `${n} ${n === 1 ? 'track' : 'tracks'}`, remaining: 'Left', current: 'Playing', pinned: 'Added',
    next: 'Play next', clear: 'Clear queue and stop after this track', stopped: 'Stops after this track', undo: 'Undo',
    removed: 'Removed from queue', saveLabel: 'Save', save: 'Save entire queue as playlist', name: 'Playlist name', cancel: 'Cancel', submit: 'Save',
    saved: 'Saved to Smart Playlists', view: 'View', failed: 'Could not save. Please try again.', none: 'No matching songs',
  },
} satisfies Record<EffectiveLocale, object>;

export function useDesktopQueue() {
  const player = usePlayerStore();
  const { effectiveLocale } = useI18n();
  const text = computed(() => labels[effectiveLocale.value]);
  const position = computed(() => player.queueOrder.indexOf(player.currentIndex));
  const pinned = computed(() => new Set(player.pinnedQueueIndices));
  // Do not rescan the entire library on every playback clock tick.
  const pendingSeconds = computed(() => {
    if (player.playMode === 'repeat-one' || player.stopAfterCurrent) return 0;
    let seconds = 0;
    const order = player.queueOrder;
    const queue = player.queue;
    for (let i = position.value + 1; i < order.length; i++) {
      seconds += Math.max(0, queue[order[i]]?.duration || 0);
    }
    return seconds;
  });
  const summary = computed(() => {
    const count = text.value.count(player.queue.length);
    const duration = player.durationMs || (player.currentSong?.duration || 0) * 1000;
    const remaining = Math.max(0, duration - player.currentTimeMs) / 1000 + pendingSeconds.value;
    if (remaining <= 0) return count;
    const seconds = Math.ceil(remaining / player.playbackSpeed);
    const pad = (n: number) => String(n).padStart(2, '0');
    const hours = Math.floor(seconds / 3600);
    const clock = `${hours ? hours + ':' : ''}${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
    return `${count} · ${text.value.remaining} ${clock}`;
  });
  const miniQueue = computed(() => {
    const start = Math.max(0, position.value);
    const order = player.queueOrder;
    const visible = order.slice(start, start + 24);
    if (player.playMode === 'sequence' && visible.length < 24) {
      visible.push(...order.slice(0, Math.min(start, 24 - visible.length)));
    }
    return visible.map(index => ({ index, song: player.queue[index] }));
  });
  return { text, position, pinned, summary, miniQueue };
}
