<script setup lang="ts">
import { computed, ref } from 'vue';
import type { EchoEdition } from './report';
import { useEchoText } from './presentation';

const props = defineProps<{ calendar:NonNullable<EchoEdition['calendar']>; id:string; month:number }>();
const { tr, name, t, duration } = useEchoText();
const weekdays = computed(()=>tr('一 二 三 四 五 六 日','一 二 三 四 五 六 日','Mo Tu We Th Fr Sa Su').split(' '));
const selected = ref<number>();
const current = computed(()=>props.calendar.days.find(d=>d.day===selected.value) ?? props.calendar.peak);
const peakSeconds = computed(()=>props.calendar.peak?.seconds || 1);
type Day = NonNullable<typeof current.value>;
function description(day:Day) {
  const label = [day.seconds?duration(day.seconds):'',day.plays?t('monthly.playsCount',{count:day.plays}):''].filter(Boolean).join(' · ');
  return label || tr('暂无记录','暫無記錄','No record');
}
// Each stamp is a silhouette from its issue. The date stays legible over any fill.
const stamps = [
  'M20 1a19 19 0 1 1-.1 0Z',
  'M20 4C29-5 42 9 36 17C47 29 30 42 21 36C9 46-5 30 4 21C-5 10 10-4 20 4Z',
  'M20 0L40 17L20 40L0 17Z',
  'M20 0Q38 17 37 24A17 16 0 0 1 3 24Q2 17 20 0',
  'M20 5Q28-7 32 9Q48 10 36 22Q45 35 28 34Q20 47 12 34Q-5 35 4 22Q-8 10 8 9Q12-7 20 5',
  'M39 6Q37 37 16 37Q2 36 2 22Q1 4 39 6Z',
  'M3 4H37V31L21 40L3 31Z',
  'M40 0L34 23Q32 40 16 39A16 16 0 0 1 12 8Z',
  'M4 12Q20-8 36 12L38 26Q20 47 2 26Z',
  'M3 3Q44 0 36 35Q2 44 3 3Z',
  'M0 21Q20-16 40 21V35H0Z',
  'M20 0L26 11L40 20L27 28L20 40L13 28L0 20L12 12Z',
];
</script>
<template>
  <section class="dates">
    <div class="intro">
      <p class="kicker">{{ name(id) }}　/　{{ tr('听歌日历','聽歌日曆','Calendar') }}</p>
      <div class="total"><strong class="numeral">{{ calendar.count || '—' }}</strong>
        <span>{{ tr('天有音乐相伴','天有音樂相伴','listening days') }}</span>
      </div>
    </div>
    <div class="grid-days" :class="{short:calendar.days.length+calendar.offset<=35}" :aria-label="name(id)">
      <b v-for="w in weekdays" :key="w">{{ w }}</b>
      <button v-for="d in calendar.days" :key="d.date" type="button" :data-date="d.date"
        :class="{heard:d.heard,peak:d===calendar.peak}" :aria-pressed="d===current"
        :aria-label="d.date+' · '+description(d)" :title="description(d)"
        :style="{gridColumnStart:d.day===1?calendar.offset+1:undefined,'--delay':(150+17*d.day)+'ms'}"
        @click="selected=selected===d.day?undefined:d.day">
        <svg v-if="d.heard" viewBox="0 0 40 40" aria-hidden="true">
          <path :d="stamps[month-1]" fill="currentColor" :opacity=".5+.5*Math.sqrt(d.seconds/peakSeconds)"/>
        </svg>
        <span>{{ d.day }}</span>
      </button>
    </div>
    <div class="detail" aria-live="polite">
      <template v-if="current">
        <b>{{ current.day }}{{ tr(' 日',' 日','') }}{{ current===calendar.peak?tr(' 听得最久',' 聽得最久',' · Longest day'):'' }}</b>
        <p>{{ description(current) }}</p>
      </template>
      <p v-else>{{ calendar.count ? tr('点选日期查看记录','點選日期查看記錄','Select a day for details') : tr('暂无逐日记录','暫無逐日記錄','No daily records available') }}</p>
    </div>
    <div class="wave" aria-hidden="true">
      <i v-for="d in calendar.days" :key="d.date" :class="{active:d===current,heard:d.heard}"
        :style="{height:(d.heard?16+84*Math.sqrt(d.seconds/peakSeconds):8)+'%'}"/>
    </div>
  </section>
</template>
<style scoped>
.dates { height:100%; background:linear-gradient(155deg,var(--echo-bg) 35%,color-mix(in srgb,var(--echo-bg) 85%,var(--echo-ink))); color:var(--echo-ink); }
.intro { padding:10cqw 7cqw 0; }
.total { display:flex; gap:4cqw; align-items:baseline; font-size:5cqw; margin:2cqw 0 6cqw; }
.total strong { font-size:27cqw; }
.grid-days { display:grid; grid-template-columns:repeat(7,1fr); width:88%; margin:auto; align-items:center; justify-items:center; row-gap:.6cqw; position:relative; }
.grid-days.short { row-gap:2.5cqw; }
.grid-days b { font-size:4cqw; font-weight:500; opacity:.8; padding-bottom:1cqw; }
button { width:11.5cqw; height:11.5cqw; border:0; background:none; color:inherit; font:500 4.4cqw/1 Georgia,serif; position:relative; padding:0; cursor:pointer; border-radius:50%; }
button svg { position:absolute; inset:0; width:100%; height:100%; }
button span { position:relative; display:grid; place-content:center; margin:auto; height:7.6cqw; width:7.6cqw; border-radius:100%; opacity:.68; }
.heard span { background:var(--echo-ink); color:var(--echo-bg); opacity:1; font-weight:bold; }
.peak span { background:var(--sun); color:#251c22; }
html:not(.phone-ui) button:hover:not([aria-pressed=true]) { background:color-mix(in srgb,currentColor 15%,transparent); }
button[aria-pressed=true] { box-shadow:0 0 0 .43cqw currentColor; }
.wave { position:absolute; bottom:7%; left:7%; width:86%; height:13cqw; display:flex; align-items:center; justify-content:space-between; }
.wave i { width:1.2cqw; background:currentColor; border-radius:2cqw; opacity:.35; }
.wave .heard { opacity:.75; }
.wave .active { background:var(--sun); opacity:1; box-shadow:0 0 0 .3cqw currentColor; }
.detail { position:absolute; bottom:29cqw; left:7cqw; font-size:4.9cqw; line-height:1.48; }
.detail p { margin:0; font-size:4.4cqw; }
@media(prefers-reduced-motion:no-preference) {
  .heard svg,.heard span { animation:stamp .36s var(--delay) cubic-bezier(.18,.74,.28,1.25) both; }
}
@keyframes stamp { from { opacity:0; transform:scale(.3) rotate(-12deg); } }
</style>
