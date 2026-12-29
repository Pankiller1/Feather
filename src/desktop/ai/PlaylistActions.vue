<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Icon } from '@iconify/vue';
import iconPlay from '@iconify/icons-tabler/player-play-filled';
import iconSave from '@iconify/icons-tabler/playlist-add';
import { useI18n } from '@/i18n';
import { usePlayerStore } from '@/stores/player';
import { useUiStore } from '@/stores/ui';
import { getScopeRevision } from '@/services/providers/context';
import { useDesktopText } from '../desktopText';
import { useDesktopMixesStore } from '../desktopMixesStore';
import { useIntelligence } from './service';
import type { PlaylistGroup } from './organize';

const props = defineProps<{ groups: PlaylistGroup[]; disabled?: boolean }>();
const tr = useDesktopText();
const { t } = useI18n();
const router = useRouter();
const mixes = useDesktopMixesStore();
const player = usePlayerStore();
const ai = useIntelligence();
const ui = useUiStore();
const busy = ref(false);
const error = ref('');
const songs = computed(() => props.groups.flatMap(g => g.songs));
const playable = computed(() => songs.value.filter(song => !song.isGray && song.privilege !== 5));
const minutes = computed(() => Math.round(songs.value.reduce((sum,song) => sum + (song.duration || 0), 0) / 60));
let ticket = 0;
function invalidate() { ticket++; busy.value = false; }
onDeactivated(invalidate);
onBeforeUnmount(invalidate);

function play() {
  if (!playable.value.length || busy.value || props.disabled) return;
  void player.playQueue(playable.value, 0, 'sequence');
  ai.closeAssistant();
}
async function save() {
  if (busy.value || !songs.value.length || props.disabled) return;
  const id = ++ticket;
  const revision = getScopeRevision();
  const assistant = ai.assistant;
  busy.value = true;
  error.value = '';
  try {
    const ids = await mixes.savePlaylists(props.groups);
    if (revision !== getScopeRevision() || ai.assistant !== assistant || ticket !== id) return;
    ui.showToast(tr('已保存到智能歌单', '已儲存至智慧型播放列表', 'Saved to Smart Playlists'));
    ai.closeAssistant();
    void router.push({ name: 'desktop-mixes', query: ids.length === 1 ? { id: ids[0] } : {} });
  } catch {
    if (ticket === id) error.value = tr('保存失败，请重试', '儲存失敗，請重試', 'Could not save. Try again.');
  } finally {
    if (ticket === id) busy.value = false;
  }
}
</script>

<template>
  <footer class="ma-row preview-actions">
    <div class="ma-space">
      <b>{{ t('common.totalSongs', { count: songs.length }) }}<template v-if="minutes"> · {{ minutes }} {{ tr('分钟','分鐘','min') }}</template></b>
      <p class="ma-note" v-if="playable.length < songs.length">{{ tr('播放时跳过不可用曲目', '播放時跳過無法播放的曲目', 'Unavailable tracks will be skipped') }}</p>
      <p class="ma-note" v-else>{{ tr('另存到本机，原歌单不变', '另存至本機，原歌單不變', 'Saves new local playlists and keeps the original') }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
    </div>
    <button class="ma-btn" data-preview-play :disabled="disabled || busy || !playable.length" @click="play">
      <Icon :icon="iconPlay" width="14" />{{ tr('播放所选', '播放所選', 'Play selected') }}
    </button>
    <button class="ma-btn primary" data-preview-save :disabled="disabled || busy || !songs.length || groups.some(g => !g.name.trim())" @click="save">
      <Icon :icon="iconSave" width="17" />{{ busy ? '…' : tr('保存歌单', '儲存歌單', 'Save playlists') }}<template v-if="groups.length > 1"> · {{ groups.length }}</template>
    </button>
  </footer>
</template>

<style scoped>
.preview-actions { position:sticky; bottom:-22px; z-index:2; margin:14px -24px -22px; padding:14px 24px; background:var(--dt-canvas-solid); border-top:1px solid var(--dt-hairline) }
.preview-actions b { font-size:14px; font-weight:620 }
.preview-actions p { margin-top:2px }
.preview-actions [role=alert] { color:#db525b }
</style>
