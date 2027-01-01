<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import search from '@iconify/icons-tabler/search';
import user from '@iconify/icons-tabler/user';
import right from '@iconify/icons-tabler/chevron-right';
import refresh from '@iconify/icons-tabler/refresh';
import PureToneMark from '@/components/PureToneMark.vue';
import { useAccountsStore } from '@/stores/accounts';
import { usePlayerStore } from '@/stores/player';
import { useUiStore } from '@/stores/ui';
import type { PlaylistSummary } from '@/types/music';
import PhoneCollections from './PhoneCollections.vue';
import PhoneRadio from './PhoneRadio.vue';
import PhoneSongs from './PhoneSongs.vue';
import { useDiscoveryStore } from './discovery';

const emit = defineEmits<{
  open: [list: PlaylistSummary, source: HTMLElement | null];
  search: []; mine: []; featured: []; daily: [source: HTMLElement | null];
}>();
const accounts = useAccountsStore();
const player = usePlayerStore();
const ui = useUiStore();
const discovery = useDiscoveryStore();
const { daily, featured, radio } = discovery;
const pending = computed(() => daily.pending || featured.pending || radio.pending);
const pages = computed(() => Array.from({ length: Math.ceil(daily.rows.length / 4) },
  (_, i) => daily.rows.slice(i * 4, i * 4 + 4)));
const rail = ref<HTMLElement>();
watch(() => daily.rows, () => rail.value?.scrollTo(0, 0));
let timer: ReturnType<typeof setTimeout>;
function updateDay() {
  clearTimeout(timer);
  const now = new Date();
  discovery.checkDate(now);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  timer = setTimeout(updateDay, tomorrow.getTime() - now.getTime() + 100);
}
onMounted(() => {
  updateDay();
  document.addEventListener('visibilitychange', updateDay);
});
onBeforeUnmount(() => {
  clearTimeout(timer);
  document.removeEventListener('visibilitychange', updateDay);
});
function openDaily() {
  if (!accounts.isLoggedIn) ui.loginModalOpen = true;
  else if (!daily.rows.length) void daily.load();
  else emit('daily', rail.value?.querySelector<HTMLElement>('.art') ?? null);
}
</script>

<template>
  <section class="phone-page home">
    <header class="top">
      <h1><PureToneMark :size="32" />Feather</h1>
      <button aria-label="刷新推荐" class="refresh" :disabled="pending" @click="discovery.refresh"><Icon :icon="refresh" /></button>
      <button class="account" aria-label="我的账号" @click="accounts.isLoggedIn ? emit('mine') : ui.loginModalOpen = true">
        <img v-if="accounts.isLoggedIn && accounts.activeAccount?.avatar" :src="accounts.activeAccount.avatar" alt="" />
        <Icon v-else :icon="user" />
      </button>
    </header>
    <button class="search" @click="emit('search')"><Icon :icon="search" />搜索歌曲、歌手、歌单</button>
    <PhoneRadio />
    <button class="section-title" @click="openDaily">
      每日推荐<Icon :icon="right" />
      <span class="date">{{ discovery.date.getMonth() + 1 }} 月 {{ discovery.date.getDate() }} 日</span>
    </button>
    <div v-if="pages.length" ref="rail" class="daily">
      <PhoneSongs v-for="(page,i) in pages" :key="i" :songs="page" compact
        @select="(_, j) => player.playQueue(daily.rows, i * 4 + j, 'sequence')" />
    </div>
    <button v-else class="invite" @click="openDaily">
      <span class="calendar">{{ discovery.date.getDate() }}</span>
      <b>{{ !accounts.isLoggedIn ? '登录后查看今天的推荐' : daily.pending ? '正在获取今日推荐…' : '暂时无法获取推荐，点击重试' }}</b>
      <Icon :icon="right" />
    </button>
    <button class="section-title" @click="emit('featured')">精选歌单<Icon :icon="right" /></button>
    <PhoneCollections v-if="featured.rows.length" layout="rail" :lists="featured.rows.slice(0,10)" @open="(list, el) => emit('open',list,el)" />
    <button v-else-if="featured.failed" class="phone-note" @click="featured.load()">加载失败，点击重试</button>
    <div v-else class="skeleton" aria-label="正在加载"><i /><i /><i /></div>
  </section>
</template>

<style scoped>
.home { background:radial-gradient(ellipse 85% 35% at 95% 0, rgba(var(--accent-rgb),.085), transparent); }
.top,h1,.search,.account,.refresh,.invite { display:flex; align-items:center; }
.top { height:48px; }
h1 { font-size:24px; font-weight:740; letter-spacing:-1px; gap:9px; }
.refresh { margin-left:auto; width:44px; height:44px; font-size:19px; justify-content:center; color:var(--text-secondary); }
.refresh:disabled svg { animation:turn 1s linear infinite; }
@keyframes turn { to { transform:rotate(360deg); } }
.account { margin-left:4px; justify-content:center; width:36px; height:36px; border-radius:50%; font-size:19px; color:var(--ink); background:rgba(var(--accent-rgb),.13); overflow:hidden; }
.account img { width:100%; height:100%; object-fit:cover; }
.search { color:var(--text-secondary); background:var(--bg-subtle); width:100%; gap:9px; border-radius:24px; height:45px; padding:0 16px; font-size:15px; margin:14px 0 21px; }
.search svg { font-size:20px; }
.date { margin-left:auto; font-size:13px; font-weight:480; color:var(--text-secondary); letter-spacing:0; }
.daily { display:flex; gap:16px; overflow-x:auto; margin-inline:calc(-1 * var(--edge)); padding-inline:var(--edge); scroll-snap-type:x mandatory; scroll-padding-inline:var(--edge); }
.daily > * { flex:0 0 94%; min-width:0; scroll-snap-align:start; scroll-snap-stop:always; }
.daily > :last-child { flex-basis:100%; }
.invite { gap:14px; text-align:left; width:100%; padding:14px; border-radius:18px; background:var(--bg-subtle); }
.invite b { flex:1; font-size:15px; font-weight:510; }
.invite svg { color:var(--text-tertiary); }
.calendar { display:grid; place-items:center; height:42px; width:42px; color:var(--accent); background:var(--bg-canvas); border-radius:11px; border-top:9px solid var(--accent); font-size:21px; font-weight:650; }
.skeleton { display:flex; overflow:hidden; gap:14px; }
.skeleton i { flex:0 0 40%; aspect-ratio:1; border-radius:16px; background:var(--bg-subtle); }
</style>
