import { onScopeDispose, ref, watch } from 'vue';
import type { usePlayerStore } from '@/stores/player';

type Player = Pick<ReturnType<typeof usePlayerStore>,
  'currentSong' | 'karaoke' | 'setKaraokeMix' | 'exitKaraoke' | 'prepareNextKaraoke' |
  'isPlaying' | 'durationMs' | 'currentTimeMs' | 'upcomingNextSong'>;

// The switch belongs to the listening session, independent of the sheet and the
// full player. Only an explicit opt-in may resolve stems or change the stream.
export function useContinuousKaraoke(player: Player) {
  const enabled = ref(false);
  const vocal = ref(30);
  const backing = ref(100);
  function apply(voice = vocal.value, music = backing.value) {
    vocal.value = voice;
    backing.value = music;
    if (enabled.value && player.karaoke.available && player.karaoke.status !== 'unavailable') {
      void player.setKaraokeMix(voice, music);
    }
  }
  function retry() {
    if (enabled.value && player.karaoke.available) void player.setKaraokeMix(vocal.value, backing.value);
  }
  function setEnabled(on: boolean) {
    if (enabled.value === on) return;
    enabled.value = on;
    if (!on) {
      player.prepareNextKaraoke(null);
      void player.exitKaraoke();
    }
  }

  watch(() => [enabled.value, player.currentSong, player.karaoke.available, player.karaoke.status] as const,
    ([on, song, available, status]) => {
      if (!song) setEnabled(false);
      else if (on && available && status === 'off') apply();
    }, { immediate: true, flush: 'post' });

  watch(() => {
    if (!enabled.value || !player.isPlaying) return;
    const remaining = player.durationMs - player.currentTimeMs;
    if (remaining <= 0 || remaining > 25_000) return;
    const next = player.upcomingNextSong;
    return next !== player.currentSong ? next : null;
  }, next => {
    if (next) player.prepareNextKaraoke(next);
  }, { immediate: true });
  onScopeDispose(() => setEnabled(false));

  return { enabled, vocal, backing, apply, retry, setEnabled };
}
