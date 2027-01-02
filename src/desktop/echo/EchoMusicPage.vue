<script setup lang="ts">
import { computed } from 'vue';
import { Icon } from '@iconify/vue';
import iconPlay from '@iconify/icons-tabler/player-play-filled';
import type { SongPlayStat } from '@/stores/stats';
import type { useReplayCatalog } from '../useReplayCatalog';
import type { EchoEdition, EchoPage } from './report';
import { useEchoText, pad } from './presentation';
import EchoAlbum from './EchoAlbum.vue';

const props = defineProps<{
  edition:EchoEdition; page:EchoPage; sample:boolean; catalog:ReturnType<typeof useReplayCatalog>;
}>();
defineEmits<{month:[id:string]}>();
const { title, name, t, tr, effectiveLocale } = useEchoText();
const song = computed(()=>{
  const { first, repeat, companion, reunion, ranking } = props.edition;
  switch (props.page) {
    case 'first': return first?.track;
    case 'repeat': return repeat?.track;
    case 'companion': return companion.track;
    case 'reunion': return reunion?.track;
    case 'song': return ranking[0];
  }
});
const repeated = computed(()=>props.edition.repeat?.track?.key===song.value?.key);
const firstDate = computed(()=>new Date(props.edition.first!.at)
  .toLocaleDateString(effectiveLocale.value,{month:'long',day:'numeric'}));
function artwork(track:SongPlayStat) {
  const src = props.sample ? track.coverUrl : props.catalog.resolve(track)?.coverUrl || track.coverUrl;
  return { src, index:Array.from(track.key).reduce((n,c)=>n+c.charCodeAt(0),0) };
}
const shelf = computed(()=>Array.from({length:12},(_,i)=>
  props.edition.favorites.find(f=>f.month.endsWith('-'+pad(i+1)))));
const list = computed(()=>props.page==='album'?props.edition.album!.tracks.slice(0,3):props.edition.artistSongs.slice(0,3));
const rank = computed(()=>props.edition.ranking.slice(0,5));
</script>

<template>
  <section v-if="page==='months'" class="months">
    <h2>{{ tr('一月一首','一月一首','Month by month') }}</h2>
    <p>{{ tr('每个月，听得最多的那首歌。','每個月，聽得最多的那首歌。','The most played song of each month.') }}</p>
    <div class="sleeves">
      <button v-for="(entry,i) in shelf" :key="i" type="button" :style="{'--i':i}" :disabled="!entry"
        :title="entry?.track?.title" :aria-label="entry?name(entry.month)+' '+(entry.track?.title||''):pad(i+1)"
        @click="entry && $emit('month',entry.month)">
        <EchoAlbum v-if="entry?.track" v-bind="artwork(entry.track)"/>
        <span>{{ pad(i+1) }}</span>
      </button>
    </div>
    <small>01　 —　 12　　/　　{{ edition.id }}</small>
  </section>
  <section v-else-if="page==='ranking'" class="rank">
    <p class="kicker">{{ name(edition.id) }}　/　TOP {{ rank.length }}</p>
    <h2>{{ title(page) }}</h2>
    <button v-for="(track,i) in rank" :key="track.key" type="button" class="track" :style="{'--i':i}" :disabled="sample" @click="catalog.play(track)">
      <em>{{ pad(i+1) }}</em>
      <EchoAlbum v-bind="artwork(track)"/>
      <span><b>{{ track.title }}</b><small>{{ track.artist }}</small>
        <i :style="{width:track.count/rank[0].count*100+'%'}"></i>
      </span>
      <strong>{{ track.count }}×</strong>
    </button>
  </section>
  <section v-else-if="page==='returns'" class="returns">
    <p class="kicker">{{ title(page) }}　/　{{ name(edition.id) }}</p>
    <div class="measure"><strong class="numeral">{{ edition.returns.length }}</strong>{{ tr('首歌','首歌','songs') }}</div>
    <p>{{ tr('本机月初七天听过的歌，月底七天又听了一遍。','本機月初七天聽過的歌，月底七天又聽了一遍。','Heard on this device in both the first and last seven days.') }}</p>
    <button v-for="(entry,i) in edition.returns.slice(0,3)" :key="entry.key" type="button" class="track" :style="{'--i':i}" :disabled="sample" @click="catalog.play(entry.track)">
      <EchoAlbum v-bind="artwork(entry.track)"/>
      <span><b>{{ entry.track.title }}</b><small>{{ entry.track.artist }}</small></span>
      <em>{{ pad(entry.first) }} → {{ pad(entry.last) }}</em>
    </button>
  </section>
  <section v-else-if="page==='artist'||page==='album'" class="collection" :class="page">
    <p class="kicker">{{ title(page) }}　/　{{ edition.id }}</p>
    <div class="fan">
      <button v-for="(track,i) in list" :key="track.key" :style="{'--tilt':(i-(list.length-1)/2)*14+'deg','--i':i}"
        :disabled="sample" :aria-label="track.title" type="button" @click="catalog.play(track)">
        <EchoAlbum v-bind="artwork(track)"/>
      </button>
    </div>
    <div class="collection-text" v-if="page==='album' && edition.album">
      <h2>{{ edition.album.title }}</h2>
      <p>{{ list[0].artist }}</p>
      <small>{{ edition.album.tracks.length }} {{ tr('首曲目','首曲目','tracks') }}　·　{{ t('monthly.playsCount',{count:edition.album.plays}) }}</small>
    </div>
    <div class="collection-text" v-else-if="edition.artist">
      <h2>{{ edition.artist[0] }}</h2>
      <div class="measure"><strong class="numeral">{{ edition.artist[1] }}</strong>{{ tr('次播放','次播放','plays') }}</div>
    </div>
  </section>
  <section v-else-if="song" class="feature" :class="page">
    <p class="kicker">{{ title(page) }}　 /　 {{ edition.id.replace('-',' · ') }}</p>
    <svg v-if="page==='companion'" class="gold-lines" viewBox="0 0 360 330" aria-hidden="true">
      <ellipse v-for="i in 16" :key="i" cx="180" cy="165" rx="226" :ry="52+i*5.5" :transform="'rotate('+(-25+i*3)+' 180 165)'"
        stroke="currentColor" stroke-width="1" fill="none" opacity=".5"/>
    </svg>
    <svg v-else-if="page==='song'" class="grooves" viewBox="0 0 360 340" aria-hidden="true">
      <path v-for="i in 19" :key="i" :d="'M-5 '+(105+8*i)+' Q104 '+(245+i*3)+' 360 '+(2+10*i)" stroke="currentColor" opacity=".28" fill="none"/>
    </svg>
    <button :disabled="sample" :aria-label="song.title" class="record" type="button" @click="catalog.play(song)">
      <span v-if="page==='song'||page==='repeat'" class="vinyl"></span>
      <EchoAlbum v-bind="artwork(song)"/>
      <span v-if="page==='first'" class="stamp">{{ firstDate }}</span>
      <span v-if="!sample" class="playmark"><Icon :icon="iconPlay"/></span>
    </button>
    <div class="credit">
      <h2 :title="song.title" :class="{short:song.title.length<6}">{{ song.title }}</h2>
      <p>{{ song.artist }}</p>
    </div>
    <div class="caption">
      <template v-if="page==='song'">
        <div class="measure"><strong class="numeral">{{ song.count }}</strong>{{ tr('次播放','次播放','plays') }}</div>
        <small v-if="repeated">{{ tr('有一次，你连续听了 ','有一次，你連續聽了 ','At one point, you played it ') }}{{ edition.repeat!.count }}{{ tr(' 遍。',' 遍。',' times in a row.') }}</small>
      </template>
      <template v-else-if="page==='companion'">
        <div class="measure"><strong class="numeral">{{ edition.companion.count }}</strong>{{ tr('个月，都听过它。','個月，都聽過它。','months together') }}</div>
        <div class="strip"><i v-for="(heard,i) in edition.companionMonths" :key="i" :class="{heard}">{{ pad(i+1) }}</i></div>
      </template>
      <p v-else-if="page==='first'">{{ firstDate }}<br>{{ tr('Feather 第一次记下你听这首歌。','Feather 第一次記下你聽這首歌。','First logged by Feather.') }}</p>
      <div class="measure" v-else-if="page==='repeat'">
        <strong class="numeral">{{ edition.repeat!.count }}</strong>{{ tr('遍，连续播放。','遍，連續播放。','times in a row') }}
      </div>
      <template v-else-if="page==='reunion' && edition.reunion">
        <div class="measure"><strong class="numeral">{{ edition.reunion.gap }}</strong>{{ tr('天后','天後','days later') }}</div>
        <small>{{ edition.reunion.month }}-{{ pad(edition.reunion.day) }}　{{ tr('在本机再次听见','在本機再次聽見','On this device again') }}</small>
      </template>
    </div>
  </section>
</template>

<style scoped>
section { height:100%; padding:11cqw 8cqw; }
h2,.credit p,.collection p { display:-webkit-box; overflow:hidden; overflow-wrap:anywhere; -webkit-box-orient:vertical; -webkit-line-clamp:2; }
.credit p,.collection p { -webkit-line-clamp:1; margin-top:1.4cqw; }
.months p { font-size:4.7cqw; margin-top:2cqw; }
.sleeves { display:grid; grid-template-columns:repeat(3,1fr); gap:4cqw 2.6cqw; margin:6cqw 0; }
.sleeves button { position:relative; aspect-ratio:1; background:#17142010; }
.sleeves span { position:absolute; left:0; top:0; padding:.3cqw 1.6cqw; font:4.6cqw var(--display); background:#131522ed; color:#ffe3a2; }
.sleeves :deep(.album) { border-radius:0; }
html:not(.phone-ui) .sleeves button:enabled:hover { transform:translateY(-1cqw); }
.rank h2 { margin:5cqw 0 7cqw; }
.track { display:flex; width:100%; text-align:left; align-items:center; gap:3cqw; height:23cqw; }
.track em { font:italic 5.5cqw var(--display); }
.track :deep(.album) { width:16cqw; flex:none; border-radius:1cqw; }
.track span:not(.album) { flex:1; min-width:0; }
.track b,.track small { display:block; white-space:nowrap; text-overflow:ellipsis; overflow:hidden; }
.track b { font-size:4.8cqw; }
.track small { font-size:4cqw; opacity:.8; }
.track strong { font:5.4cqw var(--display); }
.track i { display:block; background:var(--echo-accent); height:.7cqw; margin-top:1.2cqw; }
html:not(.phone-ui) .track:enabled:hover { opacity:.72; }
.returns,.first,.collection.album { background:var(--echo-accent); color:#fff7df; }
.returns .measure { margin-top:8cqw; }
.returns>p:not(.kicker) { margin:3cqw 0 7cqw; font:600 6cqw/1.45 var(--serif); }
.returns .track { border-top:1px solid #fff5; }
.collection { display:flex; flex-direction:column; justify-content:space-between; }
.fan { display:flex; align-items:center; justify-content:center; height:73cqw; }
.fan button { flex:none; position:relative; width:54cqw; margin:0 -18cqw; transform:rotate(var(--tilt)); transform-origin:50% 85%; }
html:not(.phone-ui) .fan button:enabled:hover { z-index:1; transform:translateY(-4cqw); }
.fan :deep(.album) { border:1cqw solid #fffaee; border-radius:.3cqw; box-shadow:0 3cqw 8cqw #0c17223b; }
.collection-text { min-height:41cqw; }
.collection-text .measure { margin-top:2cqw; }
.collection-text .numeral { font-size:19cqw; }
.collection-text small { display:block; margin-top:3cqw; }
.album .fan { flex-direction:column; }
.album .fan button { margin:-21cqw 0; }
.album .fan button:first-child { translate:-8cqw; }
.album .fan button:last-child { translate:9cqw; }
.feature { position:relative; }
.feature .kicker { position:relative; z-index:1; }
.grooves,.gold-lines { position:absolute; top:48cqw; width:100%; left:0; }
.gold-lines { top:52cqw; }
.credit { position:absolute; top:23cqw; left:8cqw; width:84%; }
.credit h2 { font-size:8.1cqw; }
.credit h2.short { font-size:12cqw; }
.credit p { font-size:5cqw; }
.record { width:56cqw; position:absolute; top:62cqw; left:11cqw; transform:rotate(-8deg); }
.record :deep(.album) { border-radius:0; border:1.4cqw solid #fff6de; box-shadow:0 2cqw 6cqw #13142042; }
.vinyl { width:118%; height:118%; position:absolute; left:54%; top:-1%; border-radius:50%; background:radial-gradient(circle,#f7deb6 0 2%,#192234 2% 2.6%,var(--sun) 2.6% 28%,#192234 28.5% 29%,transparent 29%),conic-gradient(from 45deg,#fff3,#fff0,#fff3,#fff0,#fff3),repeating-radial-gradient(#101828 0 .9%,#243243 1% 1.6%); }
.playmark { position:absolute; display:grid; place-items:center; bottom:4cqw; right:4cqw; width:11cqw; height:11cqw; border-radius:50%; color:#16161f; background:#fff9ee; font-size:5cqw; box-shadow:0 2px 10px #0002; }
.feature .numeral { font-size:25cqw; }
.feature .measure { margin-bottom:1.5cqw; }
.companion,.repeat { background:var(--echo-bg); color:var(--echo-ink); }
.companion .record { left:21cqw; width:58cqw; transform:rotate(7deg); }
.strip { margin-top:4cqw; display:flex; justify-content:space-between; }
.strip i { opacity:.55; font:4cqw var(--display); }
.strip .heard { opacity:1; }
.strip .heard:after { content:''; display:block; margin:1cqw auto 0; border-radius:50%; width:1.5cqw; height:1.5cqw; background:currentColor; }
.first .record,.reunion .record { width:67cqw; left:16cqw; top:28cqw; transform:rotate(5deg); }
.first .credit,.reunion .credit { top:105cqw; }
.reunion .record { width:60cqw; left:19cqw; top:25cqw; transform:rotate(-6deg); }
.reunion .credit { top:93cqw; }
.first .caption { border-top:1px solid #fff8; padding-top:5cqw; font-size:4.8cqw; }
.stamp { position:absolute; display:grid; place-items:center; font:4.3cqw var(--display); width:24cqw; height:24cqw; right:-5cqw; bottom:-3cqw; border-radius:50%; border:1.2cqw double #fff3c4; background:#8e351caa; transform:rotate(-21deg); }
.repeat .record { top:61cqw; width:61cqw; left:19.5cqw; transform:none; }
.repeat .vinyl { width:124%; height:124%; left:-12%; top:-12%; }
.repeat .record :deep(.album) { border-radius:50%; width:60%; margin:20%; border:0; }
html:not(.phone-ui) .record:enabled:hover .playmark { transform:scale(1.1); }
@media(prefers-reduced-motion:no-preference){
  .vinyl { animation:eject .89s .28s cubic-bezier(.17,.7,.2,1) both; }
  .fan button,.sleeves button,.track { animation:echo-arrive .42s calc(.22s + .065s * var(--i)) both; }
  .record,.credit,.collection-text { animation:echo-arrive .64s .25s both; }
  .stamp { animation:seal .32s .76s both; }
}
@keyframes eject { from { opacity:0; transform:translateX(-36%) rotate(-87deg); } }
@keyframes seal { from { opacity:0; scale:1.6; } }
</style>
