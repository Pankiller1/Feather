<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { Icon } from '@iconify/vue';
import iconClose from '@iconify/icons-tabler/x';
import iconStars from '@iconify/icons-tabler/sparkles';
import iconPlaylist from '@iconify/icons-tabler/playlist';
import { useI18n } from '@/i18n';
import { getMusicScope } from '@/services/providers/context';
import { isLocalTrackSong, usePlayerStore } from '@/stores/player';
import { listeningKey } from '@/utils/listeningHistory';
import { useDesktopText } from '../desktopText';
import { useDesktopMixesStore } from '../desktopMixesStore';
import { useMixPool } from '../useMixPool';
import { useIntelligence, type MusicSource } from './service';
import type { MusicTool } from './client';
import ListenPanel from './ListenPanel.vue';
import OrganizePanel from './OrganizePanel.vue';

const props = defineProps<{ start: { feature: MusicTool; prompt: string; source?: MusicSource } }>();
const tr = useDesktopText();
const { t } = useI18n();
const ai = useIntelligence();
const player = usePlayerStore();
const mixes = useDesktopMixesStore();
const { pool, library } = useMixPool();
const dialog = ref<HTMLDialogElement>();
const tab = ref(props.start.feature);
const tabs = computed(() => [
  { id: 'listen', icon: iconStars, label: tr('一句话听歌', '一句話聽歌', 'Describe a playlist') },
  { id: 'organizer', icon: iconPlaylist, label: tr('AI 歌单整理师', 'AI 歌單整理師', 'Playlist organizer') },
] as const);

// Include queued and saved tracks in discovery without changing the rules
// or play counts of existing smart playlists.
const candidates = computed(() => {
  const result = [...pool.value];
  const seen = new Set(result.map(c => listeningKey(c.song)));
  for (const songs of [props.start.source?.songs ?? [], player.queue,
    ...mixes.items.flatMap(m => m.kind === 'saved' ? [m.songs] : [])]) {
    for (const song of songs) {
      const key = listeningKey(song);
      if (!key || seen.has(key) || ((song.platform || 'kugou') !== getMusicScope().platform && !isLocalTrackSong(song))) continue;
      seen.add(key);
      result.push({ song, liked: player.isSongFavorite(song), plays: 0, last: 0, weekly: 0, night: 0, anniversary: false, lossless: false });
    }
  }
  return result;
});
onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => dialog.value?.close());
</script>

<template>
  <dialog ref="dialog" class="dt-music-assistant" :aria-label="tabs.find(item => item.id === tab)?.label"
    @keydown.stop @cancel.prevent="ai.closeAssistant">
    <header class="ma-top">
      <template v-for="item in tabs" :key="item.id">
        <button v-if="ai.settings[item.id]" :data-assistant-tab="item.id" :aria-pressed="tab === item.id"
          @click="tab = item.id"><Icon :icon="item.icon" width="18" />{{ item.label }}</button>
      </template>
      <button class="ma-close" :aria-label="t('common.close')" @click="ai.closeAssistant"><Icon :icon="iconClose" width="17" /></button>
    </header>
    <KeepAlive>
      <ListenPanel v-if="tab === 'listen'" :prompt="start.prompt" :pool="candidates" />
      <OrganizePanel v-else :source="start.source" :candidates="candidates" :pool="pool" :library="library" />
    </KeepAlive>
  </dialog>
</template>

<style>
.dt-music-assistant {
  margin:auto; padding:0; border-radius:var(--dt-radius-sheet); width:min(780px,calc(100vw - 52px));
  max-height:min(760px,calc(100vh - 60px)); background:var(--dt-canvas-solid);
  color:var(--text-primary); border:1px solid var(--dt-panel-border);
  box-shadow:0 24px 90px #0003,var(--dt-glass-specular); overflow:hidden; font:13px/1.5 var(--dt-font-sans);
}
.dt-music-assistant[open] { display:flex; flex-direction:column }
.dt-music-assistant::backdrop { background:#0a0c182f; backdrop-filter:blur(10px) saturate(110%) }
.dt-music-assistant .ma-top,.dt-music-assistant .ma-row { display:flex; align-items:center; flex-wrap:wrap; gap:9px }
.dt-music-assistant .ma-top { padding:14px 19px; border-bottom:1px solid var(--dt-hairline); gap:5px; flex:none }
.dt-music-assistant .ma-top button,.dt-music-assistant .ma-btn {
  display:inline-flex; align-items:center; justify-content:center; gap:6px; cursor:pointer; font-weight:550;
  padding:7px 13px; background:var(--bg-subtle); color:inherit; border-radius:10px; white-space:nowrap
}
.dt-music-assistant .ma-top button { font-size:14px; background:transparent; color:var(--text-secondary) }
.dt-music-assistant .ma-top .ma-close { margin-left:auto; border-radius:50%; padding:7px; background:var(--bg-subtle) }
.dt-music-assistant .ma-btn:hover,.dt-music-assistant .ma-top button:hover { background:var(--dt-hover-row) }
.dt-music-assistant .ma-top button[aria-pressed=true],.dt-music-assistant .ma-btn[aria-pressed=true] { background:var(--dt-selected-row); color:var(--accent) }
.dt-music-assistant .ma-btn.primary { background:var(--accent); color:var(--accent-fg); font-weight:600 }
.dt-music-assistant .ma-btn.primary:hover { filter:brightness(.94) }
.dt-music-assistant .ma-btn:disabled { cursor:default; opacity:.45 }
.dt-music-assistant .ma-panel { padding:20px 24px 22px; overscroll-behavior:contain; min-height:0 }
.dt-music-assistant .ma-field {
  padding:7px 10px; color:inherit; background:var(--bg-subtle); border:1px solid var(--dt-hairline);
  min-width:0; border-radius:10px; font:inherit; text-overflow:ellipsis; user-select:text
}
.dt-music-assistant .ma-field:focus-visible { outline:2px solid color-mix(in srgb,var(--accent) 65%,transparent); outline-offset:1px }
.dt-music-assistant input[type=checkbox] { accent-color:var(--accent); cursor:pointer; flex:none; width:15px; height:15px }
.dt-music-assistant select { cursor:pointer }
.dt-music-assistant .ma-label { display:flex; gap:7px; align-items:center; cursor:pointer }
.dt-music-assistant .ma-note { font-size:12px; color:var(--text-secondary); line-height:1.65; overflow-wrap:anywhere }
.dt-music-assistant .ma-space { flex:1; min-width:0 }
.dt-music-assistant .ma-status { margin-top:12px; color:var(--text-secondary); overflow-wrap:anywhere }
.dt-music-assistant .ma-status[role=alert] { color:#db525b }
</style>
