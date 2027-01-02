<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { Icon } from '@iconify/vue';
import left from '@iconify/icons-tabler/chevron-left';
import right from '@iconify/icons-tabler/chevron-right';
import play from '@iconify/icons-tabler/player-play-filled';
import photo from '@iconify/icons-tabler/photo-down';
import { grid } from './symbols';
import PhoneSheet from './PhoneSheet.vue';
import PhoneEchoDeck from './PhoneEchoDeck.vue';
import { phoneEchoShelf } from './echoCards';
import EchoReader from '@/desktop/echo/EchoReader.vue';
import { coverImage, theme } from '@/desktop/echo/art';
import { usePhoneEchoArchive } from '@/desktop/echo/archive';
import { sampleMonths } from '@/desktop/echo/sample';
import { useEchoText } from '@/desktop/echo/presentation';
import { monthActivity, type EchoEdition } from '@/desktop/echo/report';
import { useStatsStore, type SongPlayStat } from '@/stores/stats';
import { useMonthlyReplayStore } from '@/stores/monthlyReplay';
import { usePlayerStore } from '@/stores/player';
import { useUiStore } from '@/stores/ui';
import { resolveReplaySong } from '@/utils/replayPeriod';
import { renderReplayPoster } from '@/utils/replayPoster';
import { echoSystem } from '@/native/echoSystem';
import type { Song } from '@/types/music';

const props = defineProps<{ready:boolean; motion:boolean}>();
defineEmits<{close:[]}>();
const stats = useStatsStore();
const clock = useMonthlyReplayStore();
const archive = usePhoneEchoArchive();
const player = usePlayerStore();
const ui = useUiStore();
const { name, duration } = useEchoText();
const demo = ref(false);
const overview = ref(false);
const example = computed(sampleMonths);
const shelf = computed(() => phoneEchoShelf(stats, demo.value ? '2027-01' : clock.current,
  archive.sealed, demo.value ? example.value : undefined));
const cards = computed(() => shelf.value.cards);
const previews = computed(() => ['2026-12','2026-11','2026-10'].map(id => ({
  id, background:`url("${coverImage(id,monthActivity(id,example.value[id]))}")`,
})));
const selected = ref('');
const index = computed(() => Math.max(0,cards.value.findIndex(c => c.id === selected.value)));
const card = computed(() => cards.value[index.value]);
const deck = ref<InstanceType<typeof PhoneEchoDeck>>();
const reader = ref<InstanceType<typeof EchoReader>>();
const gallery = ref<HTMLElement>();
type Reading = {edition:EchoEdition; origin:HTMLElement; cover:string; start:number};
const opened = shallowRef<Reading>();
const parent = shallowRef<Reading>();
const saving = ref(false);
const emptyCatalog = new Map<string,Song>();
function resolve(stat:SongPlayStat) {
  return resolveReplaySong(stat, stats.listenedTracks, emptyCatalog);
}
const catalog = {
  resolve,
  play(stat:SongPlayStat) {
    const song = resolve(stat);
    if (!song) return ui.showToast('本机找不到这首歌的音源');
    void player.playSong(song);
  },
};
const playable = computed(() => opened.value?.edition.ranking.map(resolve).filter((song):song is Song => !!song) ?? []);
// WebView can leave stale tiles when a detailed SVG is scaled into the 3D
// reader. Rasterize just the selected, locally generated cover at print size.
function printCover(image: HTMLImageElement | null, original: string) {
  if (!image?.naturalWidth || image.getAttribute('src') !== original) return original;
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 1280;
  const ctx = canvas.getContext('2d');
  if (!ctx) return original;
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/png');
}
function open(id:string, nested=false) {
  const item = cards.value.find(c => c.id===id);
  const origin = gallery.value?.querySelector<HTMLElement>('.current .cover');
  if (!item || !origin) return;
  if (nested && opened.value) parent.value = { ...opened.value, start:opened.value.edition.pages.indexOf('months') };
  opened.value = { edition:shelf.value.open(id), origin, cover:printCover(origin.querySelector('img'),item.cover), start:0 };
}
function closeReader() {
  opened.value = parent.value;
  parent.value = undefined;
}
function back() {
  if (overview.value) overview.value = false;
  else if (opened.value) void reader.value?.close();
  else if (demo.value) demo.value = false;
  else return false;
  return true;
}
defineExpose({back, reading:computed(() => !!opened.value)});
watch(demo, () => { selected.value = ''; overview.value = false; });
watch(() => props.ready, ready => {
  if (!ready) {
    opened.value = parent.value = undefined;
    selected.value = '';
    demo.value = overview.value = false;
  }
});
function summary({seconds,plays,days}:EchoEdition['summary']) {
  return [seconds && duration(seconds), plays && plays+' 次播放',days && days+' 天'].filter(Boolean).join(' · ');
}
function replay() {
  void player.playQueue(playable.value,0,'sequence');
  ui.showToast('正在重听本期歌曲');
}
async function poster() {
  if (!opened.value || saving.value) return;
  saving.value = true;
  try {
    const {edition,cover} = opened.value;
    const art = new Image();
    art.src = cover;
    await art.decode();
    const data = renderReplayPoster(name(edition.id),summary(edition.summary),edition.ranking,edition.activity,{...theme(edition.id),art});
    if (!await echoSystem.saveImageToGallery(data,'Feather_Echo_'+edition.id+'_'+Date.now()+'.png')) throw Error();
    ui.showToast('回响海报已保存到相册');
  } catch { ui.showToast('未能保存海报，请重试'); }
  finally { saving.value = false; }
}
</script>

<template>
  <section class="echo-page">
    <div ref="gallery" class="gallery" :inert="!!opened || overview">
      <header>
        <button class="round-tool" aria-label="返回" @click="back() || $emit('close')"><Icon :icon="left"/></button>
        <h1>{{ demo ? '示例卡片' : '回响卡片' }}</h1>
        <button v-if="ready && card" class="round-tool" aria-label="全部卡片" @click="overview=true"><Icon :icon="grid"/></button>
      </header>
      <p v-if="!ready" class="empty">正在读取本机记录…</p>
      <div v-else-if="!card" class="empty">
        <div class="fan"><span v-for="item in previews" :key="item.id" :style="{ backgroundImage:item.background }"></span></div>
        <h2>从第一首歌开始</h2>
        <p>听歌后，这里会出现本机的月报和年度特刊。</p>
        <button class="pill" @click="demo=true">翻阅示例卡片</button>
      </div>
      <template v-else>
        <div class="wash" :style="{backgroundColor:theme(card.id).accent}"></div>
        <p v-if="demo">以下为虚构的听歌记录</p>
        <button v-else-if="archive.failed" @click="archive.retry()">卡片保存失败，轻点重试</button>
        <PhoneEchoDeck :key="cards[0].id + cards.length" ref="deck" :count="cards.length" :start="index"
          @select="selected=cards[$event].id" v-slot="{index:i, active}">
          <button class="cover" :tabindex="active ? 0 : -1" :aria-label="name(cards[i].id)"
            @click="active ? open(cards[i].id) : deck?.go(i)">
            <img :src="cards[i].cover" alt="" draggable="false"/>
          </button>
        </PhoneEchoDeck>
        <footer>
          <button class="round-tool" :disabled="!index" aria-label="上一张" @click="deck?.go(index-1)"><Icon :icon="left"/></button>
          <button class="caption" aria-live="polite" @click="open(card.id)">
            <h2>{{ name(card.id) }} <small v-if="card.preview">预览</small></h2>
            <p>{{ summary(card.summary) }}</p>
          </button>
          <button class="round-tool" :disabled="index===cards.length-1" aria-label="下一张" @click="deck?.go(index+1)"><Icon :icon="right"/></button>
        </footer>
        <div class="dots" aria-hidden="true"><i v-for="(item,i) in cards" :key="item.id" :class="{ on:i===index }"/></div>
      </template>
    </div>
    <PhoneSheet v-if="overview" class="picker" title="全部卡片" @close="overview=false">
      <section v-for="group in shelf.groups" :key="group.year" class="year">
        <h2>{{ group.year }}</h2>
        <div>
          <button v-for="item in cards.filter(c=>c.id.startsWith(group.year))" :key="item.id"
            :aria-current="item===card" @click="overview=false; deck?.go(cards.indexOf(item),true)">
            <img :src="item.cover" loading="lazy" alt=""/>{{ item.id.length===4?'年度特刊':Number(item.id.slice(-2))+' 月' }}
          </button>
        </div>
      </section>
    </PhoneSheet>
    <EchoReader v-if="opened" ref="reader" :key="opened.edition.id" v-bind="opened" phone :motion="motion"
      :sample="demo" :catalog="catalog" :nested="!!parent" @month="open($event,true)" @back="closeReader" @close="closeReader">
      <div class="actions">
        <button v-if="playable.length" @click="replay"><Icon :icon="play"/>重听 {{ playable.length }} 首</button>
        <button :disabled="saving" @click="poster"><Icon :icon="photo"/>保存海报</button>
      </div>
    </EchoReader>
  </section>
</template>

<style scoped>
.echo-page,.gallery,.wash { position:absolute; inset:0; }
.echo-page { z-index:3; background:var(--bg-canvas); isolation:isolate; user-select:none; }
.gallery { padding:var(--safe-top) 0 var(--safe-bottom); display:flex; flex-direction:column; text-align:center; }
.wash { z-index:-1; opacity:.19; mask-image:linear-gradient(transparent,#000 36%,#000 60%,transparent); transition:background-color .45s; }
header,footer { display:flex; align-items:center; justify-content:space-between; width:100%; max-width:530px; margin:0 auto; padding:8px var(--edge); flex:none; }
h1 { position:absolute; left:60px; right:60px; font-size:19px; font-weight:660; }
h2 { font-size:21px; font-weight:680; }
small { color:var(--ink); font-size:12px; vertical-align:middle; }
p { font-size:14px; color:var(--text-secondary); }
.caption p { margin-top:5px; font-size:clamp(12px,3.4vw,15px); }
.cover,.cover img { display:block; width:100%; height:100%; }
button:disabled { opacity:.35; }
.dots { display:flex; align-items:center; justify-content:center; height:56px; gap:5px; margin:0 auto; width:80%; }
.dots i { height:6px; width:6px; border-radius:8px; background:var(--text-tertiary); opacity:.52; }
.dots .on { background:var(--ink); width:17px; opacity:1; }
.empty { margin:auto; display:grid; justify-items:center; gap:12px; padding:12px; }
.fan { display:flex; margin:22px 0 36px; }
.fan span { aspect-ratio:9/16; background:no-repeat center/cover; width:min(27vw,142px,24vh); margin:0 -3vw; border-radius:9px; box-shadow:0 7px 19px #0003; }
.fan span:first-child { transform:translateY(13px) rotate(-14deg); }
.fan span:nth-child(2) { z-index:1; }
.fan span:last-child { transform:translateY(13px) rotate(14deg); }
.pill { padding:11px 23px; margin-top:12px; border-radius:30px; color:var(--accent-fg); background:var(--accent); }
.actions { position:absolute; bottom:var(--safe-bottom); height:60px; display:flex; gap:10px; align-items:center; }
.actions button { display:flex; align-items:center; gap:6px; border-radius:24px; background:#fff2; font-size:14px; padding:10px 15px; }
.actions button:first-child { color:#17161a; background:white; }
.picker { z-index:5; }
.year { padding:4px 3px 20px; }
.year>div { margin-top:12px; display:grid; grid-template-columns:repeat(3,1fr); gap:18px 14px; font-size:14px; }
.year img { width:100%; border-radius:9px; margin-bottom:7px; }
.year [aria-current=true] img { outline:2px solid var(--accent); outline-offset:2px; }
@media (max-height:560px) {
  .dots { height:14px; }
  header,footer { padding-block:0; }
  .fan { display:none; }
}
</style>
