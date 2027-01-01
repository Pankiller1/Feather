<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Icon } from '@iconify/vue';
import iconPlay from '@iconify/icons-tabler/player-play-filled';
import iconPlaylistAdd from '@iconify/icons-tabler/playlist-add';
import iconPhoto from '@iconify/icons-tabler/photo';
import { echoSystem } from '@/native/echoSystem';
import { isDesktopRuntime } from '@/platform/runtime';
import { tauriSystemBridge } from '@/platform/tauriBridges';
import { usePlayerStore } from '@/stores/player';
import { useUiStore } from '@/stores/ui';
import { renderReplayPoster } from '@/utils/replayPoster';
import type { Song } from '@/types/music';
import { useDesktopMixesStore } from '../desktopMixesStore';
import type { useReplayCatalog } from '../useReplayCatalog';
import type { EchoEdition } from '../echo/report';
import { useEchoText } from '../echo/presentation';
import { theme } from '../echo/art';

const props = defineProps<{ edition: EchoEdition; catalog: ReturnType<typeof useReplayCatalog>; cover: string }>();

const router = useRouter();
const player = usePlayerStore();
const ui = useUiStore();
const mixes = useDesktopMixesStore();
const { t, tr, duration, name } = useEchoText();
const saving = ref(false);
const expanded = ref(false);
const visibleRows = ref(50);
const label = computed(() => name(props.edition.id));
const summaryText = computed(() => {
  const { seconds, plays, days } = props.edition.summary;
  return [duration(seconds), t('monthly.playsCount', { count: plays }), days + tr(' 天',' 天',' days')].join(' · ');
});
const ranked = computed(() => props.edition.ranking.map(stat => ({ stat, song: props.catalog.resolve(stat) })));
const playable = computed(() => ranked.value.map(item => item.song).filter((s): s is Song => Boolean(s)));
const missing = computed(() => ranked.value.length - playable.value.length);

async function saveMix() {
  if (saving.value || !playable.value.length) return;
  saving.value = true;
  try {
    const id = await mixes.savePlaylist(label.value + ' · ' + tr('回响卡片','回響卡片','Echo Cards'), playable.value);
    ui.showToast(tr('已保存至智能歌单', '已儲存到智慧型播放列表', 'Saved to mixes'), 4500, {
      actionLabel: tr('查看', '檢視', 'View'),
      onAction: () => void router.push({ path: '/desktop/mixes', query: { id } }),
    });
  } catch {
    ui.showToast(tr('未能保存歌单', '無法儲存播放列表', 'Could not save playlist'));
  } finally { saving.value = false; }
}

async function savePoster() {
  if (saving.value) return;
  saving.value = true;
  try {
    const { id, activity, ranking } = props.edition;
    const art = new Image();
    art.src = props.cover;
    await art.decode();
    const data = renderReplayPoster(label.value, summaryText.value, ranking, activity, { ...theme(id), art });
    const filename = 'Feather_Echo_' + id + '_' + Date.now() + '.png';
    const { saved, path } = isDesktopRuntime()
      ? await tauriSystemBridge.saveImageToPictures(data, filename)
      : { saved: await echoSystem.saveImageToGallery(data, filename), path: '' };
    if (!saved) throw new Error('Image not saved');
    ui.showToast(tr('已导出回响海报', '已匯出回響海報', 'Poster exported'), 4500, path ? {
      actionLabel: tr('在访达中显示', '在 Finder 中顯示', 'Show in Finder'),
      onAction: () => void tauriSystemBridge.revealInFolder(path),
    } : undefined);
  } catch {
    ui.showToast(tr('未能保存海报', '無法儲存海報', 'Could not save poster'));
  } finally { saving.value = false; }
}
</script>

<template>
  <div class="actions">
    <button v-if="ranked.length" class="play" type="button" :disabled="!playable.length" @click="player.playQueue(playable,0,'sequence')">
      <Icon :icon="iconPlay"/>{{ t('desktop.hero.playAll') }} · {{ playable.length }}
    </button>
    <button v-if="ranked.length" type="button" :disabled="saving || !playable.length" @click="saveMix">
      <Icon :icon="iconPlaylistAdd"/>{{ tr('存为歌单','存為播放列表','Save playlist') }}
    </button>
    <button type="button" :disabled="saving" @click="savePoster">
      <Icon :icon="iconPhoto"/>{{ tr('导出海报','匯出海報','Export poster') }}
    </button>
    <button v-if="ranked.length" type="button" :aria-expanded="expanded" @click="expanded=!expanded">
      {{ expanded ? tr('收起曲目','收起曲目','Hide tracks') : tr('本期曲目','本期曲目','Tracks') }} · {{ ranked.length }}
    </button>
    <div v-if="expanded" class="details">
      <strong>{{ label }}</strong>
      <p>{{ summaryText }}</p>
      <small v-if="missing">{{ missing }} {{ tr('首缺少音源，播放和保存时跳过','首缺少音源，播放和儲存時略過','unavailable and skipped') }}</small>
      <div class="ranking dt-scroll">
        <button v-for="({stat,song},i) in ranked.slice(0,visibleRows)" :key="stat.key" type="button" @click="catalog.play(stat)">
          <span>{{ i+1 }}</span><strong>{{ stat.title }}<small>{{ stat.artist }}</small></strong>
          <span>{{ song ? stat.count+'×' : tr('查找','尋找','Find') }}</span>
        </button>
        <button v-if="visibleRows<ranked.length" type="button" @click="visibleRows+=50">{{ tr('显示更多','顯示更多','Show more') }}</button>
      </div>
    </div>
  </div>
</template>
<style scoped>
.actions { position:absolute; bottom:0; height:max(52px,7vh); display:flex; align-items:center; gap:7px; z-index:5; }
.actions button { display:flex; gap:5px; align-items:center; justify-content:center; font:500 13px/1.4 -apple-system,sans-serif; color:white; background:#17171ed9; border:1px solid #ffffff33; border-radius:30px; cursor:pointer; padding:7px 14px; }
.actions .play { color:#141416; background:#fff; }
.actions button:disabled { opacity:.53; cursor:default; }
.actions button:hover:enabled { filter:brightness(1.24); }
.actions svg { font-size:16px; }
.details { background:var(--echo-paper); color:#21212a; position:absolute; bottom:100%; left:50%; transform:translateX(-50%); display:flex; flex-direction:column; padding:22px; gap:6px; width:min(420px,94vw); max-height:69vh; border-radius:14px; box-shadow:0 15px 58px #0006; }
.details p { margin:0; font-size:14px; }
.ranking { overflow-y:auto; overscroll-behavior:contain; }
.ranking button { background:none; color:inherit; border:0; border-bottom:1px solid #0002; width:100%; border-radius:0; gap:14px; text-align:left; padding:10px 0; }
.ranking strong { flex:1; }
.ranking button:hover { background:#0001; }
small,.ranking strong { display:block; font-size:13px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
small { opacity:.8; font-weight:400; }
.details>small { white-space:normal; flex:none; }
@media (max-width:560px) { .actions button { padding:6px; font-size:11px; } .actions svg { display:none; } }
</style>
