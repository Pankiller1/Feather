<script setup lang="ts">
import { computed } from 'vue';
import { Icon } from '@iconify/vue';
import iconPlay from '@iconify/icons-tabler/player-play-filled';
import iconRight from '@iconify/icons-tabler/chevron-right';
import type { SongPlayStat } from '@/stores/stats';
import type { useReplayCatalog } from '../useReplayCatalog';
import DesktopReplayPeriod from '../components/DesktopReplayPeriod.vue';
import EchoAlbum from './EchoAlbum.vue';
import { useEchoText, pad } from './presentation';
import type { EchoEdition } from './report';

const props = defineProps<{
  edition: EchoEdition; index: number; catalog: ReturnType<typeof useReplayCatalog>; cover: string; sample: boolean;
}>();
defineEmits<{ month: [id: string]; close: [] }>();
const { tr, title, t, duration, effectiveLocale, name } = useEchoText();
const page = computed(() => props.edition.pages[props.index]);
const summary = computed(() => props.edition.summary);
const peak = computed(() => Math.max(1,...props.edition.activity));
const hour = computed(() => summary.value.peakHour?.hour ?? 0);
const feature = computed(() => {
  const { first, repeat, companion, ranking } = props.edition;
  if (page.value === 'first' && first) return { song:first.track,
    note: new Date(first.at).toLocaleDateString(effectiveLocale.value,{ month:'long',day:'numeric' }) + tr(' 首次记录',' 首次記錄',' · First logged') };
  if (page.value === 'repeat' && repeat) return { song:repeat.track,
    note:tr('连续播放了 ','連續播放了 ','Played ') + repeat.count + tr(' 遍',' 遍',' times in a row') };
  if (page.value === 'companion' && companion.track) return { song:companion.track,
    note:tr('听了 ','聽了 ','Heard in ') + companion.count + tr(' 个月',' 個月',' months') };
  if (page.value === 'song' && ranking[0]) return { song:ranking[0], note:t('monthly.playsCount',{count:ranking[0].count}) };
});
function image(track: SongPlayStat) {
  return props.sample ? track.coverUrl : props.catalog.resolve(track)?.coverUrl || track.coverUrl;
}
function artIndex(track: SongPlayStat) {
  return Array.from(track.key).reduce((n,c) => n + c.charCodeAt(0),0);
}
</script>

<template>
  <img v-if="page==='cover'" class="front" :src="cover" alt="" draggable="false" />
  <div v-else class="leaf" :class="{ reverse:feature || page==='clock' }">
    <header><b>{{ title(page) }}</b><span>{{ edition.id.replace('-', ' / ') }}</span></header>
    <main>
      <template v-if="page==='time'">
        <div>
          <p>{{ edition.annual ? tr('有记录的月份','有記錄的月份','Months recorded') + ' · ' + edition.favorites.length : name(edition.id) }}</p>
          <h2 class="total">{{ duration(summary.seconds) }}</h2>
        </div>
        <div>
          <div class="bars">
            <i v-for="(value,i) in edition.activity" :key="i" :style="{height:Math.max(2, value/peak*100)+'%',opacity:value===peak ? 1 : value ? .62 : .13}"></i>
          </div>
          <div class="axis">
            <span>{{ edition.annual ? tr('1 月','1 月','Jan') : '01' }}</span>
            <span>{{ edition.annual ? tr('12 月','12 月','Dec') : edition.activity.length }}</span>
          </div>
        </div>
        <div>
          <h2>{{ summary.days }} {{ tr('天有音乐相伴','天有音樂相伴','listening days') }}</h2>
          <p>{{ t('monthly.playsCount',{count:summary.plays}) }}</p>
        </div>
      </template>
      <template v-else-if="page==='clock'">
        <div class="clock">
          <span v-for="n in 24" :key="n" :class="{active:n-1===hour}" :style="{transform:'rotate('+((n-1)*15)+'deg)'}"></span>
          <strong>{{ pad(hour) }}:00</strong>
        </div>
        <div>
          <h2>{{ pad(hour) }}:00 – {{ pad((hour+1)%24) }}:00</h2>
          <p>{{ tr('最常听的时段','最常聽的時段','Peak hour') }} · {{ duration(summary.peakHour!.seconds) }}</p>
        </div>
      </template>
      <template v-else-if="feature">
        <button type="button" class="record" :class="page" :disabled="sample" :aria-label="feature.song.title" @click="catalog.play(feature.song)">
          <span v-if="page==='repeat'" class="vinyl"></span>
          <EchoAlbum :src="image(feature.song)" :index="artIndex(feature.song)" />
          <span v-if="!sample" class="play"><Icon :icon="iconPlay" /></span>
        </button>
        <div class="song-name">
          <h2 :title="feature.song.title">{{ feature.song.title }}</h2>
          <p>{{ feature.song.artist }}</p>
        </div>
        <strong class="fact">
          <span v-if="page==='companion'" class="calendar" aria-hidden="true">
            <i v-for="(heard,i) in edition.companionMonths" :key="i" :class="{heard}">{{ pad(i+1) }}</i>
          </span>
          {{ feature.note }}
        </strong>
      </template>
      <template v-else-if="page==='artist' && edition.artist">
        <div class="stack">
          <button v-for="(song,i) in edition.artistSongs.slice(0,3)" :key="song.key"
            type="button" :disabled="sample" :aria-label="song.title" :style="{'--angle':(i-(Math.min(edition.artistSongs.length,3)-1)/2)*12+'deg'}" @click="catalog.play(song)">
            <EchoAlbum :src="image(song)" :index="artIndex(song)" />
          </button>
        </div>
        <div>
          <h2>{{ edition.artist[0] }}</h2>
          <p>{{ t('monthly.playsCount',{count:edition.artist[1]}) }}</p>
        </div>
      </template>
      <div v-else-if="page==='months'" class="months">
        <button v-for="entry in edition.favorites" :key="entry.month" type="button" @click="$emit('month',entry.month)">
          <span>{{ entry.month.slice(-2) }}</span>
          <EchoAlbum v-if="entry.track" :src="image(entry.track)" :index="artIndex(entry.track)" />
          <b>{{ entry.track?.title || name(entry.month) }}</b><Icon :icon="iconRight" />
        </button>
      </div>
      <template v-else-if="page==='compare' && edition.comparison">
        <div v-for="row in [edition.comparison.previous,edition.comparison.selected]" :key="row.year">
          <p>{{ row.year }}</p><h2 class="total">{{ duration(row.seconds) }}</h2><p>{{ row.topArtist }}</p>
        </div>
        <div><p>{{ tr('仅比较共同存档月份','僅比較共同封存月份','Matching months only') }}</p><p>{{ edition.comparison.months.join(' · ') }}</p></div>
      </template>
      <div v-else-if="page==='ranking'" class="rank">
        <button v-for="(song,i) in edition.ranking.slice(0,5)" :key="song.key" type="button" :disabled="sample" @click="catalog.play(song)">
          <span>{{ i+1 }}</span>
          <EchoAlbum :src="image(song)" :index="artIndex(song)" />
          <b>{{ song.title }}<small>{{ song.artist }}</small></b>
          <span>{{ song.count }}×</span>
        </button>
      </div>
      <DesktopReplayPeriod v-else-if="page==='back'" :edition="edition" :catalog="catalog" :cover="cover" :sample="sample" @close="$emit('close')" />
    </main>
    <footer><b>Feather</b><span>{{ pad(index+1) }}</span></footer>
  </div>
</template>

<style scoped>
.front,.leaf { display:block; width:100%; height:100%; }
.leaf { display:grid; grid-template-rows:13cqw minmax(0,1fr) 13cqw; padding:6cqw 8cqw; background:var(--echo-paper); color:#201e23; line-height:1.35; }
.leaf.reverse { color:var(--echo-ink); background:var(--echo-bg); }
header,footer { display:flex; min-width:0; align-items:center; justify-content:space-between; font-size:5.1cqw; letter-spacing:-.025em; }
header { border-bottom:1px solid color-mix(in srgb,currentColor 33%,transparent); }
footer { border-top:1px solid color-mix(in srgb,currentColor 33%,transparent); }
main { display:flex; flex-direction:column; justify-content:space-evenly; min-height:0; gap:3cqw; padding:4cqw 0; }
main > * { min-width:0; }
h2,p { margin:0; color:inherit; overflow-wrap:anywhere; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
h2 { font-size:8.3cqw; letter-spacing:-.045em; line-height:1.25; }
.axis { display:flex; justify-content:space-between; font-size:4cqw; margin-top:2cqw; opacity:.76; }
.leaf h2 { font-weight:600; }
p { font-size:4.9cqw; margin:1.5cqw 0; opacity:.9; }
.total { color:var(--echo-accent); font-size:10.2cqw; margin:3cqw 0; font-variant-numeric:tabular-nums; }
.bars { height:38cqw; display:flex; align-items:end; gap:1cqw; }
.bars i { flex:1; border-radius:1cqw; background:var(--echo-accent); transform-origin:bottom; }
.clock { width:77cqw; height:77cqw; align-self:center; position:relative; display:grid; place-items:center; }
.clock span { position:absolute; top:0; left:49.5%; width:1%; height:8%; background:currentColor; opacity:.6; transform-origin:50% 625%; }
.clock span.active { height:19%; transform-origin:50% 263.16%; opacity:1; width:2.5%; border-radius:3cqw; }
.clock strong { font:18cqw Baskerville, Georgia, serif; letter-spacing:-.06em; }
button { padding:0; border:none; background:none; color:inherit; cursor:pointer; font:inherit; }
button:disabled { pointer-events:none; }
.record { position:relative; width:73cqw; align-self:center; transform:rotate(-3deg); box-shadow:0 4cqw 9cqw #0003; border-radius:4cqw; }
.record.repeat { width:59cqw; margin-right:22cqw; transform:rotate(-6deg); }
.vinyl { position:absolute; top:1%; left:42%; width:98%; aspect-ratio:1; border-radius:100%; box-shadow:0 2cqw 4cqw #0004; background:radial-gradient(circle,#171719 1%,var(--echo-paper) 1.5% 4%,var(--echo-accent) 4.5% 34%,transparent 34.5%),conic-gradient(from 45deg,#fff4,#fff0,#fff3,#fff0,#fff4),repeating-radial-gradient(#171617 0 1%,#2d2a2e 1% 1.8%); }
.record.first { width:61cqw; padding:3cqw 3cqw 10cqw; border-radius:1cqw; background:var(--echo-paper); transform:rotate(5deg); }
.record.first :deep(.album) { border-radius:0; }
.record.companion { width:60cqw; transform:none; }
.calendar { display:flex; gap:.8cqw; margin-bottom:4cqw; }
.calendar i { font-size:3.2cqw; flex:1; font-style:normal; padding:2cqw 0; border-radius:1cqw; opacity:.5; border:1px solid currentColor; }
.calendar .heard { background:var(--echo-ink); color:var(--echo-bg); opacity:1; }
.record .play { display:grid; place-items:center; position:absolute; bottom:4cqw; right:4cqw; background:#fff; color:#191720; width:12cqw; height:12cqw; border-radius:50%; font-size:6cqw; box-shadow:0 1cqw 2cqw #0003; }
.song-name { text-align:center; }
.fact { text-align:center; font-size:5.2cqw; }
.stack { display:flex; justify-content:center; align-items:center; height:76cqw; }
.stack button { width:55cqw; flex:none; margin:0 -20cqw; transform:rotate(var(--angle)); box-shadow:0 3cqw 6cqw #0003; border-radius:3cqw; }
.stack button:hover { z-index:2; }
.months,.rank { display:flex; justify-content:center; flex-direction:column; gap:1.35cqw; }
.months button,.rank button { display:flex; gap:2.6cqw; align-items:center; font-size:4.6cqw; height:8.7cqw; text-align:left; }
.rank button { height:22cqw; border-bottom:1px solid #0002; }
.months :deep(.album) { width:8cqw; }
.rank :deep(.album) { width:16cqw; }
button span,.months svg { flex:none; color:var(--echo-accent); font-variant-numeric:tabular-nums; font-weight:600; }
button b { flex:1; }
button b,small { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
small { font-size:3.85cqw; opacity:.7; font-weight:400; }
button:enabled:hover { color:var(--echo-accent); }
.record:enabled:hover,.stack button:enabled:hover { transform:rotate(0) scale(1.04); }
@media (prefers-reduced-motion:no-preference) {
  .record,.stack button { transition:transform .32s ease; }
  main { animation:ink-in .36s ease-out both; }
  .bars i { animation:grow .69s cubic-bezier(.23,.75,.22,1) both; }
}
@keyframes ink-in { from { opacity:0; transform:translateY(2cqw); } }
@keyframes grow { from { transform:scaleY(.04); } }
</style>
