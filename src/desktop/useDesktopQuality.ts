import { computed } from 'vue';
import { useI18n } from '@/i18n';
import { canUseKugou } from '@/services/providers/context';
import { isLocalTrackSong, usePlayerStore } from '@/stores/player';
import type { AudioQuality } from '@/types/music';
import { useDesktopText } from './desktopText';

// NetEase may return a different level for each track. Keep the selected
// preference independent of the stream label and the measured decoder spec.
export function useDesktopQuality() {
  const player = usePlayerStore();
  const { t } = useI18n();
  const tr = useDesktopText();
  const neteaseTrack = computed(() => player.currentSong?.platform === 'netease' && !isLocalTrackSong(player.currentSong));
  const showQuality = computed(() => canUseKugou() || !player.currentSong || neteaseTrack.value);
  const preferenceLabel = computed(() => tr('网易云优先音质', '網易雲優先音質', 'Preferred NetEase quality'));
  const qualityOptions = computed<Array<{ id: AudioQuality; label: string }>>(() => [
    { id: 'high', label: t('settings.qualityHigh') },
    { id: 'flac', label: t('settings.qualityFlac') },
    { id: '320', label: canUseKugou() ? t('settings.quality320') : tr('极高', '極高', 'Extra high') },
    { id: '128', label: t('settings.quality128') },
  ]);
  const displayedQuality = computed(() => canUseKugou() && player.currentSong && player.activeStreamQuality
    ? player.activeStreamQuality : player.preferredQuality);
  function isQualityAvailable(q: AudioQuality) {
    const levels = player.availableQualities;
    return !player.currentSong || !levels?.length || levels.includes(q);
  }
  const neteaseBadge = computed(() => {
    if (!neteaseTrack.value) return '';
    const spec = player.activeAudioSpec;
    const codec = spec?.codec.toUpperCase();
    if (spec && codec) {
      if (spec.sampleRate >= 48000 && spec.bitDepth >= 24) return 'Hi-Res';
      if (['ALAC', 'FLAC', 'WAV'].includes(codec)) return codec;
      if (spec.bitrateKbps > 0) return Math.round(spec.bitrateKbps) + 'k';
    }
    if (!player.activeStreamQuality) return codec || '';
    // NetEase also serves a 192 kbps level, separate from the four preferences.
    const actual = player.sourceTag?.match(/\b(\d+k|FLAC|ALAC|WAV|Hi-Res)\b/i)?.[1];
    return actual || codec || qualityOptions.value.find(q => q.id === player.activeStreamQuality)?.label || '';
  });
  return { showQuality, neteaseTrack, neteaseBadge, preferenceLabel, qualityOptions, displayedQuality, isQualityAvailable };
}
