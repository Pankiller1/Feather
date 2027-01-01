import { computed } from 'vue';
import { useNetworkStore } from '@/stores/network';
import { usePlayerStore } from '@/stores/player';

export function usePlaybackStatus() {
  const player = usePlayerStore();
  const network = useNetworkStore();
  const retry = computed(() => !!player.playbackStalledReason && !player.isResolving);
  const message = computed(() => {
    if (!network.isOnline && (retry.value || player.isResolving || player.isBuffering)) return '已离线，等待重连';
    if (retry.value) return player.playbackStalledReason === 'timeout' ? '加载超时，点按重试' : '播放中断，点按重试';
    if (player.isResolvingSlow || player.isBufferingSlow) return '网络较慢，正在缓冲…';
    return player.isResolving ? '正在加载…' : player.isBuffering ? '正在缓冲…' : '';
  });
  function play() {
    if (retry.value) void player.retryCurrentPlayback();
    else if (!player.isResolving) void player.togglePlay();
  }
  const label = computed(() => retry.value ? '重试播放' : player.isPlaying ? '暂停' : '播放');
  return { retry, message, play, label };
}
