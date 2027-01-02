<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconBell from '@iconify/icons-tabler/bell';
import iconBellOff from '@iconify/icons-tabler/bell-off';
import iconBook from '@iconify/icons-tabler/book-2';
import iconBack from '@iconify/icons-tabler/arrow-back-up';
import iconRefresh from '@iconify/icons-tabler/refresh';
import { useMonthlyReplayStore } from '@/stores/monthlyReplay';
import { useStatsStore } from '@/stores/stats';
import { useReplayCatalog } from '../useReplayCatalog';
import { useEchoArchive } from '../echo/archive';
import { buildEdition, captureMonth, shelfGroups, monthActivity, type EchoMonths, type EchoEdition } from '../echo/report';
import { coverImage } from '../echo/art';
import { sampleMonths } from '../echo/sample';
import { useEchoText, pad } from '../echo/presentation';
import DesktopReplayPeriod from '../components/DesktopReplayPeriod.vue';
import EchoReader from '../echo/EchoReader.vue';

const archive = useEchoArchive();
const clock = useMonthlyReplayStore();
const stats = useStatsStore();
const catalog = useReplayCatalog();
const { tr, t, name, duration, effectiveLocale } = useEchoText();
const sample = ref(false);
const wall = ref<HTMLElement>();
watch(sample, () => wall.value?.scrollTo({ top:0, behavior:'instant' }), { flush:'post' });
const example = computed(sampleMonths);
const current = computed(() => sample.value ? '2027-01' : clock.current);
const live = shallowRef<EchoMonths>({});
const collection = computed(() => sample.value ? example.value : archive.ready ? { ...archive.sealed, ...live.value } : {});
const opened = shallowRef<{ edition: EchoEdition; origin: HTMLElement; start: number; cover: string }>();
const parent = shallowRef<typeof opened.value>();
const buttons = new Map<string,HTMLButtonElement>();
function refreshPreview() {
  const key = clock.current;
  const bucket = stats.monthly[key];
  live.value = archive.ready && bucket && (bucket.plays || bucket.seconds) ?
    { [key]:captureMonth(key,bucket,stats.replayTracks,stats.songs) } : {};
}
watch([() => archive.ready, () => clock.current, () => stats.songs, () => !!stats.monthly[clock.current]],refreshPreview,{immediate:true});
watch(() => archive.ready, ready => {
  if (!ready) { opened.value = parent.value = undefined; sample.value = false; }
});
function subtitle(keys: string[], annual: boolean) {
  const records = keys.map(k=>collection.value[k]);
  const seconds = records.reduce((sum,m)=>sum+m.seconds,0);
  const plays = records.reduce((sum,m)=>sum+m.plays,0);
  const { repeat, days, hours } = records[0];
  const month = Number(keys[0].slice(-2));
  if (!annual) {
    if (repeat && month%3===0) return tr('有首歌连续听了 ','有首歌連續聽了 ','One song played ') + repeat.count + tr(' 遍',' 遍',' times in a row');
    if (month%3===2 && hours.some(h=>h.seconds)) {
      const peak = hours.findIndex(h=>h.seconds===Math.max(...hours.map(x=>x.seconds)));
      return tr('常听时段','常聽時段','Peak hour') + ' · ' + pad(peak) + ':00';
    }
    if (Object.keys(days).length) return Object.keys(days).length + tr(' 天有音乐相伴',' 天有音樂相伴',' listening days');
  }
  return [seconds ? duration(seconds) : '',plays ? t('monthly.playsCount',{count:plays}) : ''].filter(Boolean).join(' · ');
}
const groups = computed(() => shelfGroups(collection.value,current.value).map(group => ({
  year:group.year,
  cards:group.ids.map(id => {
    const annual = id.length===4;
    const keys = annual ? group.ids.slice(1) : [id];
    const activity = annual ? Array.from({length:12},(_,i)=>{
      const m = collection.value[id+'-'+pad(i+1)];
      return m?.seconds || m?.plays || 0;
    }) : monthActivity(id,collection.value[id]);
    return {
      id, cover:coverImage(id,activity), preview:current.value.startsWith(id), note:subtitle(keys,annual),
      label:annual ? tr('年度特刊','年度特刊','Annual') : new Date(+group.year,+id.slice(-2)-1,1).toLocaleDateString(effectiveLocale.value,{month:'long'}),
    };
  }),
})));
const previewCovers = computed(()=>['2026-10','2026-11','2026-12'].map(k=>coverImage(k,monthActivity(k,example.value[k]))));

function open(id: string, nested = false) {
  if (!sample.value && current.value.startsWith(id)) refreshPreview();
  const origin = buttons.get(id)?.querySelector<HTMLElement>('.art');
  const cover = groups.value.flatMap(g=>g.cards).find(c=>c.id===id)?.cover;
  if (!origin || !cover) return;
  if (nested && opened.value) parent.value = { ...opened.value, start:opened.value.edition.pages.indexOf('months') };
  if (!sample.value && id.length===7) clock.acknowledge(id);
  opened.value = { edition:buildEdition(id,collection.value,current.value,sample.value ? {} : stats.replayTracks),origin,cover,start:0 };
}
function back() {
  opened.value = parent.value;
  parent.value = undefined;
}
function close() {
  const button = opened.value && buttons.get(opened.value.edition.id);
  opened.value = parent.value = undefined;
  button?.focus({ preventScroll:true });
  button?.scrollIntoView({block:'nearest'});
}
watch([()=>clock.requestedMonth,()=>archive.ready,()=>archive.sealed], async ([id,ready])=>{
  if (!ready || !id || !archive.sealed[id]) return;
  sample.value = false;
  await nextTick();
  if (clock.requestedMonth!==id) return;
  buttons.get(id)?.scrollIntoView({block:'center'});
  open(id);
  clock.requestedMonth = '';
},{immediate:true,flush:'post'});
</script>

<template>
  <div ref="wall" class="dt-scroll h-full px-8 pt-6 pb-28 dt-stage-pad select-none echo-wall" data-echo-cards>
    <div class="dt-stage-container">
      <header class="dt-page-header">
        <h1 class="dt-apple-title">{{ tr('回响卡片','回響卡片','Echo Cards') }}</h1>
        <div class="tools">
          <button v-if="sample || groups.length" type="button" class="dt-ghost-btn" @click="sample=!sample">
            <Icon :icon="sample?iconBack:iconBook" />
            {{ sample ? tr('返回我的卡片','返回我的卡片','My cards') : tr('查看示例','查看範例','View samples') }}
          </button>
          <button v-if="!sample" type="button" role="switch" :aria-checked="clock.enabled" :disabled="!clock.ready"
            class="dt-ghost-btn" :title="t('monthly.schedule')" @click="clock.setEnabled(!clock.enabled)">
            <Icon :icon="clock.enabled?iconBell:iconBellOff" :class="{'enabled':clock.enabled}" />
            {{ t('monthly.remind') }} · {{ clock.enabled ? tr('开','開','On') : tr('关','關','Off') }}
          </button>
        </div>
      </header>
      <p v-if="sample" class="notice">{{ tr('示例卡片 · 以下是虚构的听歌记录','範例卡片 · 以下是虛構的聽歌紀錄','Sample cards · Fictional listening history') }}</p>
      <p v-else-if="archive.failed" class="notice" role="alert">{{ tr('卡片未能保存到本机','卡片無法儲存到本機','Could not save cards on this device') }}
        <button type="button" class="dt-ghost-btn" @click="archive.retry()">{{ tr('重试','重試','Retry') }}</button>
      </p>
      <div v-if="!sample && archive.ready && !groups.length" class="empty">
        <div class="fan"><img v-for="cover in previewCovers" :key="cover" alt="" :src="cover" /></div>
        <h2 class="dt-apple-section-title">{{ tr('从第一首歌开始','從第一首歌開始','Start with a song') }}</h2>
        <p>{{ tr('听歌后，这里会出现你的月度卡片和年度特刊。','聽歌後，這裡會出現你的月度卡片和年度特刊。','Your monthly and annual cards will appear here as you listen.') }}</p>
        <button type="button" @click="sample=true">{{ tr('翻阅示例卡片','翻閱範例卡片','Explore sample cards') }}</button>
      </div>
      <section v-for="group in groups" :key="group.year">
        <h2 class="dt-apple-section-title">{{ group.year }}</h2>
        <div class="shelf">
          <article v-for="card in group.cards" :key="card.id">
            <button class="issue" type="button" :ref="el=>{ if(el) buttons.set(card.id,el as HTMLButtonElement); else buttons.delete(card.id) }"
              :aria-label="name(card.id)" @click="open(card.id)">
              <span class="art" :style="{visibility:opened?.edition.id===card.id?'hidden':'visible'}">
                <img :src="card.cover" alt="" loading="lazy" draggable="false" />
              </span>
              <strong>{{ card.label }} <small v-if="card.preview">{{ tr('预览','預覽','Preview') }}</small></strong>
              <span class="note">{{ card.note }}</span>
            </button>
            <button v-if="!sample && archive.updates.includes(card.id)" type="button" class="update" @click="archive.update(card.id)">
              <Icon :icon="iconRefresh" /> {{ tr('用新记录更新','用新紀錄更新','Update from sync') }}
            </button>
          </article>
        </div>
      </section>
      <p v-if="groups.length && !sample" class="notice">
        {{ tr('当前月和年度可随时预览，结束后自动保存在本机。听满 30 秒或半首计为一次播放。','當月和當年可隨時預覽，結束後自動儲存在本機。聽滿 30 秒或半首計為一次播放。','Preview this month and year anytime. Completed editions are kept on this device. Plays count after 30 seconds or half a track.') }}
      </p>
    </div>
    <EchoReader v-if="opened" :key="opened.edition.id" v-bind="opened" :sample="sample" :catalog="catalog" :nested="!!parent"
      @month="open($event,true)" @back="back" @close="close">
      <DesktopReplayPeriod :edition="opened.edition" :catalog="catalog" :cover="opened.cover" />
    </EchoReader>
  </div>
</template>

<style scoped>
.echo-wall { overflow-y:auto; overflow-anchor:none; color:var(--text-primary); }
.dt-stage-container { max-width:1200px; }
.dt-page-header { align-items:center; }
.tools,.tools button,.update { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.tools svg { font-size:17px; }
.enabled,.update { color:var(--accent); }
.notice { font-size:12px; color:var(--text-secondary); margin:20px 0; line-height:1.6; }
section { margin:24px 0 36px; }
.shelf { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:29px 24px; margin-top:18px; }
article { min-width:0; }
.issue,.update { font:inherit; text-align:left; border:0; background:transparent; padding:0; cursor:pointer; }
.issue { color:inherit; display:block; width:100%; }
.art { display:block; width:100%; position:relative; aspect-ratio:9/16; border-radius:14px; overflow:hidden; box-shadow:0 8px 18px -7px #10102038,0 1px 3px #0002; }
.art img { width:100%; height:100%; display:block; }
.art::after { position:absolute; content:""; inset:0; border-radius:inherit; box-shadow:inset 0 0 0 1px #1414230d,inset 0 1px #fff3; }
strong { display:flex; align-items:center; gap:7px; flex-wrap:wrap; margin:13px 0 4px; font-size:16px; font-weight:600; line-height:1.3; }
small { color:var(--accent); font-size:11px; font-weight:500; }
.note,.empty p { color:var(--text-secondary); font-size:13px; line-height:1.5; }
.update { font-size:12px; margin-top:6px; }
.empty { display:grid; justify-items:center; text-align:center; padding:clamp(25px,10cqw,120px) 10px; }
.fan { display:flex; padding:15px 0 37px; }
.fan img { width:min(24cqw,122px); margin:0 -3cqw; border-radius:9px; box-shadow:0 6px 18px #0003; }
.fan img:first-child { transform:translateY(12px) rotate(-14deg); }
.fan img:nth-child(2) { z-index:1; }
.fan img:last-child { transform:translateY(12px) rotate(14deg); }
.empty p { margin:10px 0 20px; }
.empty button { border:0; background:var(--accent); color:var(--accent-fg); border-radius:40px; font-size:13px; padding:9px 19px; cursor:pointer; }
@media (prefers-reduced-motion:no-preference) {
  .art { transition:transform .3s ease, box-shadow .3s ease; }
  .issue:hover .art { transform:perspective(980px) translateY(-4px) rotateY(-4deg); box-shadow:0 14px 28px -7px #10102042; }
}
@container dtstage (max-width:820px) { .shelf { grid-template-columns:repeat(3,minmax(0,1fr)); gap:24px 18px; } }
@container dtstage (max-width:580px) { .shelf { grid-template-columns:repeat(2,minmax(0,1fr)); gap:20px 14px; } }
</style>
