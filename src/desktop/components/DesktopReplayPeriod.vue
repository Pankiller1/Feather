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

const props = defineProps<{ edition: EchoEdition; catalog: ReturnType<typeof useReplayCatalog>; cover: string; sample: boolean }>();
defineEmits<{ close: [] }>();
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
const ranked = computed(() => props.edition.ranking.map(stat => ({ stat, song: props.sample ? undefined : props.catalog.resolve(stat) })));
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
  <div class="ending">
    <img v-if="!expanded" :src="cover" alt="" />
    <h3>{{ label }}</h3>
    <p>{{ summaryText }}</p>
    <template v-if="!sample">
      <button v-if="ranked.length" class="play" type="button" :disabled="!playable.length" @click="player.playQueue(playable,0,'sequence')">
        <Icon :icon="iconPlay" />{{ t('desktop.hero.playAll') }} · {{ playable.length }}
      </button>
      <div class="actions">
        <button v-if="ranked.length" type="button" :disabled="saving || !playable.length" @click="saveMix"><Icon :icon="iconPlaylistAdd" />{{ tr('存为歌单','存為播放列表','Save playlist') }}</button>
        <button type="button" :disabled="saving" @click="savePoster"><Icon :icon="iconPhoto" />{{ tr('导出海报','匯出海報','Export poster') }}</button>
      </div>
      <button v-if="ranked.length" class="text" type="button" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ expanded ? tr('收起曲目','收起曲目','Hide tracks') : tr('本期曲目','本期曲目','Tracks') }} · {{ ranked.length }}
      </button>
      <small v-if="missing">{{ missing }} {{ tr('首缺少音源，播放和保存时跳过','首缺少音源，播放和儲存時略過','unavailable and skipped') }}</small>
      <div v-if="expanded" class="ranking dt-scroll">
        <button v-for="({ stat, song }, index) in ranked.slice(0,visibleRows)" :key="stat.key" type="button" @click="catalog.play(stat)">
          <span>{{ index+1 }}</span><strong>{{ stat.title }}<small>{{ stat.artist }}</small></strong>
          <span>{{ song ? stat.count + '×' : tr('查找','尋找','Find') }}</span>
        </button>
        <button v-if="visibleRows < ranked.length" type="button" @click="visibleRows+=50">{{ tr('显示更多','顯示更多','Show more') }}</button>
      </div>
    </template>
    <p v-else>{{ tr('示例卡片仅供预览','範例卡片僅供預覽','Sample edition · Preview only') }}</p>
    <button class="text" type="button" @click="$emit('close')">{{ tr('收好卡片','收好卡片','Close edition') }}</button>
  </div>
</template>

<style scoped>
.ending { display:flex; flex-direction:column; gap:3cqw; align-items:center; justify-content:center; text-align:center; height:100%; }
img { height:48cqw; min-height:20cqw; box-shadow:0 2cqw 5cqw #16122833; border-radius:2cqw; transform:rotate(-6deg); margin-bottom:3cqw; }
h3 { font-size:7cqw; letter-spacing:-.04em; margin:0; }
p { font-size:3.9cqw; margin:0; }
.actions { display:flex; gap:2cqw; width:100%; }
.ending button { border:none; border-radius:10cqw; background:color-mix(in srgb,var(--echo-accent) 10%, transparent); color:var(--echo-accent); font-size:3.7cqw; font-weight:600; display:flex; justify-content:center; align-items:center; gap:1.2cqw; cursor:pointer; padding:3cqw 1cqw; width:100%; }
.ending button:disabled { opacity:.5; cursor:default; }
.ending button:hover:not(:disabled) { filter:brightness(.84); }
.ending .play { background:var(--echo-accent); color:white; margin-top:2cqw; font-size:4.2cqw; }
.ending .text { background:none; padding:1cqw; }
.ending svg { width:4.7cqw; height:4.7cqw; }
.ending > small { flex:none; max-width:100%; white-space:normal; }
.ranking { flex:1; min-height:0; width:100%; overflow-y:auto; overscroll-behavior:contain; }
.ranking button { border-radius:0; background:none; text-align:left; gap:3cqw; border-bottom:1px solid #0002; }
.ranking strong { flex:1; }
small,.ranking strong { display:block; font-size:3.6cqw; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
small { font-weight:400; opacity:.8; }
</style>
