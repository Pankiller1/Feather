<script setup lang="ts">
import { computed } from 'vue';
import EchoCalendar from './EchoCalendar.vue';
import EchoLandscape from './EchoLandscape.vue';
import EchoMusicPage from './EchoMusicPage.vue';
import { useEchoText, pad } from './presentation';
import { sceneImage, theme } from './art';
import type { EchoEdition } from './report';
import type { useReplayCatalog } from '../useReplayCatalog';

const props = defineProps<{
  edition: EchoEdition; index: number; catalog: ReturnType<typeof useReplayCatalog>; cover: string; sample: boolean;
}>();
defineEmits<{ month: [id:string] }>();
const { tr, t, duration, name, effectiveLocale } = useEchoText();
const page = computed(()=>props.edition.pages[props.index]);
const month = computed(()=>theme(props.edition.id).month);
const summary = computed(()=>props.edition.summary);
const streak = computed(()=>props.edition.calendar?.streak);
const startWeekday = computed(()=>new Date(+props.edition.id.slice(0,4),month.value-1,streak.value!.start)
  .toLocaleDateString(effectiveLocale.value,{weekday:'long'}));
const hour = computed(()=>summary.value.peakHour?.hour ?? 0);
const scene = computed(()=>sceneImage(props.edition.id, props.edition.activity));
const colors = computed(()=>{
  const { month:m, bg, ink, accent } = theme(props.edition.id);
  const base = ['#181923','#662822','#64152e','#174953','#103d44','#27421b','#124d49','#093c91','#211542','#351d3e','#173d30','#69221c','#0b214b'][m];
  const near = m===1 ? '#ae4332' : m===12 ? '#4368ad' : accent;
  const sun = ['#f8d78a','#ec6944','#ffb694','#ffe984','#ffbd6e','#fff8dc','#ffb381','#ffb126','#efbaff','#ffe9b3','#ffd565','#ee5932','#ffda87'][m];
  return {'--base':base,'--near':near,'--sun':sun,'--line':'#fff4de',
    '--far':m===1?'#c59779':m===12?'#8da8db':`color-mix(in srgb,${ink} 38%,${bg})`};
});
const clockText = computed(()=>{
  const h = hour.value;
  if (h<5 || h>=19) return tr('入夜以后','入夜以後','After dark');
  if (h<11) return tr('清晨来信','清晨來信','Morning light');
  if (h<14) return tr('午间小憩','午間小憩','At noon');
  if (h<17) return tr('午后时光','午後時光','Afternoon');
  return tr('日落之前','日落之前','At dusk');
});
const total = computed(()=>{
  const { seconds, plays } = summary.value;
  const minutes = Math.round(seconds/60);
  if (!seconds) return [plays,tr('次播放','次播放','plays')];
  if (seconds<60) return [Math.max(1,Math.round(seconds)),tr('秒','秒','sec')];
  if (minutes<60) return [minutes,tr('分钟','分鐘','min')];
  return [Math.floor(minutes/60),tr('小时','小時','hr'),minutes%60,tr('分钟','分鐘','min')];
});
const closing = computed(()=>{
  if (!month.value) return tr('年度留声','年度留聲','Year in music');
  return tr(['','新年的第一段旋律','花开的声音','风里的来信','雨停之后','花园漫步','游过六月','夏日航线','流星落下时','月光入怀','林间回声','落日余音','冬夜留声'][month.value],
    ['','新年的第一段旋律','花開的聲音','風裡的來信','雨停之後','花園漫步','游過六月','夏日航線','流星落下時','月光入懷','林間回聲','落日餘音','冬夜留聲'][month.value],
    theme(props.edition.id).label+' echoes');
});
</script>
<template>
  <img v-if="page==='cover'" class="front" :src="cover" alt="" draggable="false"/>
  <div v-else class="echo-print" :style="colors" :data-chapter="page" :data-motif="month">
    <EchoCalendar v-if="page==='calendar' && edition.calendar" :calendar="edition.calendar" :id="edition.id" :month="month"/>
    <section v-else-if="page==='time' && edition.annual" class="annual">
      <p class="kicker">FEATHER　 /　 {{ edition.id }}</p>
      <h2>{{ tr('这一年','這一年','This year') }}</h2>
      <div class="measure"><strong class="numeral">{{ summary.days || '—' }}</strong>{{ tr('天有歌','天有歌','days with music') }}</div>
      <svg class="constellation" viewBox="0 0 360 320" aria-hidden="true">
        <ellipse v-for="i in 10" :key="i" cx="180" cy="160" :transform="'rotate('+(-39+i*4)+' 180 160)'"
          :rx="180+i*5" :ry="85+i*6" stroke="currentColor" stroke-width=".8" fill="none" opacity=".44"/>
        <circle v-for="i in summary.days" :key="'day'+i" :r="1.6+(i*17%13)/5"
          :cx="180+Math.sin(i*2.39996)*Math.sqrt(i/summary.days)*132"
          :cy="160+Math.cos(i*2.39996)*Math.sqrt(i/summary.days)*132" fill="currentColor" :opacity=".6+(i*23%17)/43"/>
      </svg>
      <div class="caption">
        <p>{{ duration(summary.seconds) }}　·　{{ t('monthly.playsCount',{count:summary.plays}) }}</p>
        <small v-if="summary.days">{{ tr('每一点，都是听过音乐的一天。','每一點，都是聽過音樂的一天。','One dot for each listening day.') }}</small>
        <small v-else>{{ tr('暂无逐日记录','暫無逐日記錄','No daily records available') }}</small>
      </div>
    </section>
    <section v-else-if="page==='time'" class="opener">
      <template v-if="month===12 && edition.calendar?.peak">
        <svg class="winter" viewBox="0 0 360 240" aria-hidden="true">
          <g v-for="d in edition.calendar.days" :key="d.day"
            :transform="'translate('+(25+(d.day-1)%8*44+Math.sin(d.day*5)*9)+' '+(26+Math.floor((d.day-1)/8)*38+Math.cos(d.day*3)*10)+')'">
            <path v-if="d.heard" d="M0-14Q1-1 11 0Q1 1 0 14Q-1 1-11 0Q-1-1 0-14"
              :fill="d===edition.calendar.peak?'var(--sun)':'currentColor'"
              :opacity=".35+.65*Math.sqrt(d.seconds/edition.calendar.peak.seconds)"
              :transform="'scale('+(.32+Math.sqrt(d.seconds/edition.calendar.peak.seconds))+')'"/>
            <circle v-else r="1.7" fill="currentColor" opacity=".38"/>
          </g>
        </svg>
        <EchoLandscape class="horizon low" :month="month" bare/>
      </template>
      <EchoLandscape v-else-if="month===1 || month===7" class="horizon" :month="month"/>
      <img v-else :src="scene" class="vignette" alt=""/>
      <p class="kicker">{{ name(edition.id) }}　 /　 {{ tr('听歌时光','聽歌時光','Listening time') }}</p>
      <div class="measure"><strong class="numeral">{{ total[0] }}</strong>{{ total[1] }}</div>
      <div v-if="total.length>2" class="measure lower"><strong class="numeral">{{ pad(Number(total[2])) }}</strong>{{ total[3] }}</div>
      <div class="caption">
        <p v-if="summary.plays && summary.seconds">{{ t('monthly.playsCount',{count:summary.plays}) }}</p>
        <p v-else>{{ name(edition.id) }}</p>
        <small v-if="month===12 && edition.calendar?.peak">{{ tr('每天一颗星，听得越久越亮。','每天一顆星，聽得越久越亮。','A brighter star for a longer listen.') }}</small>
        <small v-else-if="summary.days">{{ summary.days }} {{ tr('天有音乐相伴','天有音樂相伴','listening days') }}</small>
        <small v-else>{{ tr('暂无逐日记录','暫無逐日記錄','No daily records available') }}</small>
      </div>
    </section>
    <section v-else-if="page==='clock'" class="evening" :class="{daylight:hour>=5 && hour<18}">
      <EchoLandscape :month="month" :hours="edition.hours" class="skyline"/>
      <h2>{{ clockText }}</h2>
      <strong class="numeral">{{ pad(hour) }}:00</strong>
      <div class="caption">
        <p>{{ pad(hour) }}:00 – {{ pad((hour+1)%24) }}:00</p>
        <p>{{ tr('是你听歌最久的时段。','是你聽歌最久的時段。','Your busiest listening hour.') }}</p>
        <small>{{ tr('累计收听','累計收聽','Time spent') }}　{{ duration(summary.peakHour!.seconds) }}</small>
      </div>
    </section>
    <section v-else-if="page==='streak' && streak" class="streak">
      <p class="kicker">{{ tr('这个月最长的连续收听','這個月最長的連續收聽','Longest listening streak') }}</p>
      <h2>{{ tr('从'+startWeekday+'开始。','從'+startWeekday+'開始。','From '+startWeekday) }}</h2>
      <EchoLandscape :month="month" class="ridge"/>
      <div class="run">
        <i v-for="i in streak.count" :key="i" :style="{'--i':i}">{{ streak.count<=8?streak.start+i-1:'' }}</i>
      </div>
      <div class="measure"><strong class="numeral">{{ streak.count }}</strong>{{ tr('天没有间断','天沒有間斷','days in a row') }}</div>
      <p class="caption">{{ pad(month) }} / {{ pad(streak.start) }}　—　{{ pad(month) }} / {{ pad(streak.end) }}</p>
    </section>
    <section v-else-if="page==='compare' && edition.comparison" class="compare">
      <p class="kicker">{{ tr('历年同期','歷年同期','Year over year') }}</p>
      <div v-for="row in [edition.comparison.previous,edition.comparison.selected]" :key="row.year">
        <strong class="numeral">{{ row.year }}</strong><p>{{ duration(row.seconds) }}</p>
        <small>{{ row.topArtist }}</small>
      </div>
      <aside>{{ tr('仅比较共同存档月份','僅比較共同封存月份','Matching months only') }}<br>{{ edition.comparison.months.join(' · ') }}</aside>
    </section>
    <section v-else-if="page==='back'" class="ending">
      <img :src="scene" alt=""/>
      <p class="kicker">{{ name(edition.id) }}</p>
      <h2>{{ closing }}</h2>
      <div class="signature"><em>Feather</em><span>{{ edition.id.replace('-',' / ') }}</span></div>
    </section>
    <EchoMusicPage v-else :edition="edition" :page="page" :sample="sample" :catalog="catalog" @month="$emit('month',$event)"/>
  </div>
</template>

<style>
.echo-print {
  --serif:"Songti SC","STSong","Noto Serif CJK SC","SimSun",serif;
  --display:Baskerville,"Times New Roman",serif;
  height:100%; position:relative; isolation:isolate; font:500 5.4cqw/1.48 -apple-system,"PingFang SC",sans-serif;
  background:var(--echo-paper); color:var(--base);
}
.echo-print :is(h2,p,aside) { margin:0; color:inherit; }
.echo-print h2 { font:700 9cqw/1.22 var(--serif); letter-spacing:.02em; }
.echo-print .numeral { font:400 31cqw/1 var(--display); letter-spacing:-.058em; font-variant-numeric:lining-nums; }
.echo-print .kicker { font-size:4.4cqw; letter-spacing:.07em; font-weight:600; }
.echo-print .caption { position:absolute; left:8%; right:7%; bottom:6.5%; }
.echo-print small { font-size:4.5cqw; }
.echo-print .measure { display:flex; gap:4cqw; align-items:baseline; }
.echo-print :where(button) { color:inherit; padding:0; border:0; background:none; cursor:pointer; font:inherit; }
.echo-print button:disabled { pointer-events:none; }
@media(prefers-reduced-motion:no-preference) {
  .echo-print :is(.kicker,h2,.caption,.measure,.intro,.signature,.detail) { animation:echo-arrive .55s .26s ease-out both; }
  .echo-print :is(.caption,.signature,.detail) { animation-delay:.52s; }
  @keyframes echo-arrive { from { opacity:0; translate:0 4cqw; } }
}
</style>
<style scoped>
.front,.ending img { display:block; width:100%; height:100%; }
section { height:100%; }
.opener,.annual,.ending,.streak { padding:12cqw 8cqw; background:var(--echo-bg); color:var(--echo-ink); }
.opener { background:linear-gradient(var(--echo-bg) 76%,var(--base) 76%); }
.opener .measure { margin-top:7cqw; position:relative; }
.opener .kicker { position:relative; }
.opener .lower { justify-content:flex-end; margin-top:-1cqw; animation-delay:.45s; }
.lower .numeral { font-size:26cqw; }
.horizon,.skyline,.ridge { position:absolute; left:0; }
.horizon { top:45%; width:100%; height:38%; }
.winter { width:100%; position:absolute; left:0; top:44%; }
.horizon.low { top:65%; height:24%; }
.vignette { position:absolute; top:15%; left:0; width:100%; }
[data-motif="5"] .vignette,[data-motif="8"] .vignette { top:20%; }
[data-motif="11"] .vignette { top:11%; }
.opener .caption { color:var(--line); bottom:0; left:0; right:0; padding:3cqw 8cqw 10cqw; background:var(--base); }
.annual h2,.streak h2 { margin-top:7cqw; }
.annual .measure { margin-top:3cqw; }
.constellation { position:absolute; width:96%; top:37%; left:2%; overflow:visible; }
.annual .caption { font-size:4.9cqw; }
.annual .measure { font-size:5cqw; }
.evening { background:linear-gradient(var(--base),var(--near) 26%,#efac80 49%,var(--base) 50%); color:var(--line); }
.evening.daylight { background:linear-gradient(#e5e8eb,#f5ceb5 49%,var(--base) 50%); }
.daylight h2 { color:var(--base); }
.skyline { bottom:49.7%; height:32%; }
.evening h2 { position:absolute; top:7%; right:8%; writing-mode:vertical-rl; font-size:7.5cqw; letter-spacing:.16em; }
.evening .numeral { position:absolute; top:54%; left:7%; font-size:28cqw; }
.evening .caption { border-top:1px solid #ffffff88; padding-top:4cqw; }
.evening small { display:block; margin-top:4cqw; }
.streak { background:var(--echo-paper); color:var(--base); }
.ridge { top:31%; }
.run { position:absolute; left:0; top:58%; width:100%; display:flex; gap:1cqw; justify-content:center; padding:3cqw 6cqw; border-block:1px solid; background:var(--echo-paper); }
.run i { flex:1; max-width:10cqw; height:10cqw; background:var(--echo-accent); color:white; border-radius:8cqw; text-align:center; font:4.5cqw/10cqw var(--display); }
.streak .measure { position:absolute; top:70%; color:var(--echo-accent); }
.streak .caption { font-family:var(--display); letter-spacing:.06em; }
.compare>div,.compare aside,.compare .kicker { padding:6cqw 8cqw; }
.compare>div:nth-child(3) { background:var(--echo-bg); color:var(--echo-ink); }
.compare .numeral { font-size:20cqw; }
.compare aside { font-size:4cqw; }
.compare small { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.ending img { position:absolute; inset:0; }
.ending h2 { position:relative; margin-top:6cqw; }
.ending .kicker { position:relative; }
.signature { position:absolute; left:0; bottom:0; width:100%; padding:7cqw 8cqw; background:var(--echo-bg); display:flex; align-items:center; justify-content:space-between; }
.signature em { font:italic 700 8cqw var(--display); }
.signature span { font:4cqw var(--display); letter-spacing:.1em; }
@media(prefers-reduced-motion:no-preference) {
  .constellation,.horizon,.ridge,.skyline { animation:echo-arrive .9s .16s ease-out both; }
  .run i { animation:echo-arrive .34s calc(.2s + var(--i)*.025s) both; }
}
</style>
