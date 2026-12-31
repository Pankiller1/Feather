<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Icon } from '@iconify/vue';
import iconRefresh from '@iconify/icons-tabler/refresh';
import iconChevronLeft from '@iconify/icons-tabler/chevron-left';
import iconChevronRight from '@iconify/icons-tabler/chevron-right';
import iconNetease from '@iconify/icons-tabler/brand-netease-music';
import iconPlay from '@iconify/icons-tabler/player-play-filled';
import iconPlus from '@iconify/icons-tabler/plus';
import iconHeartbeat from '@iconify/icons-tabler/heartbeat';
import iconShuffle from '@iconify/icons-tabler/arrows-shuffle';
import iconSparkles from '@iconify/icons-tabler/sparkles';
import iconLoader from '@iconify/icons-tabler/loader-2';
import { useI18n } from '@/i18n';
import { echoSystem } from '@/native/echoSystem';
import { getScopeRevision, scopedKey } from '@/services/providers/context';
import { usePlayerStore } from '@/stores/player';
import { useNeteaseStore } from '@/stores/netease';
import { useNeteaseLibraryStore } from '@/stores/neteaseLibrary';
import DesktopCoverCard from '../components/DesktopCoverCard.vue';
import DesktopEmptyState from '../components/DesktopEmptyState.vue';
import DesktopSegmentedGlider from '../components/DesktopSegmentedGlider.vue';
import DesktopSmartImage from '../components/DesktopSmartImage.vue';
import { useDesktopText } from '../desktopText';
import { useIntelligence } from '../ai/service';
import { stylePreferences } from '@/services/netease/discovery';
import NeteaseDailyPreferences from '../netease/NeteaseDailyPreferences.vue';
import NeteaseDailyBanner from '../netease/NeteaseDailyBanner.vue';
import NeteasePlaylistActions from '../netease/NeteasePlaylistActions.vue';
import NeteaseCharts from '../netease/NeteaseCharts.vue';
import NeteaseTracks from '../netease/NeteaseTracks.vue';
import { browseRequest } from '../netease/browse';
import { showHeartbeatActions } from '../netease/features';
import { useNeteaseBrowsePage } from '../netease/useNeteaseBrowsePage';

const router = useRouter();
const account = useNeteaseStore();
const player = usePlayerStore();
const library = useNeteaseLibraryStore();
const { t } = useI18n();
const tr = useDesktopText();
const ai = useIntelligence();

// DesktopShell keys this view by both the full route and account revision.
const request = browseRequest(useRoute());
const { name, keywords, page, size, tab } = request;
const revision = getScopeRevision();
const {
  result, needsLogin, busy, failed, load, dislike, subscriptions, loadSubscriptions,
  activeIndex, progress, play, enqueue, cancel,
} = useNeteaseBrowsePage(request, router);
const heartbeatSeed = computed(() => {
  const songs = result.value.songs;
  if (name !== 'playlist' || !songs) return;
  const current = songs[activeIndex.value];
  return current && !current.isGray ? current : songs.find(song => !song.isGray);
});

function startHeartbeat() {
  if (!heartbeatSeed.value) return;
  cancel();
  void player.startNeteaseRadio({
    kind: 'heartbeat', seed: heartbeatSeed.value,
    favoriteId: result.value.detail?.isFavorite ? request.id : undefined,
  });
}

const pageCount = computed(() => Math.max(page, Math.ceil((result.value.total ?? 0) / size)));
const refreshCount = ref(0);
const filter = ref('');
const title = computed(() => {
  switch (name) {
    case 'home': {
      const hour = new Date().getHours();
      const greeting = hour < 12 ? t('home.greetingMorning') : hour < 18 ? t('home.greetingAfternoon') : t('home.greetingEvening');
      const nickname = account.loggedIn && account.profile?.nickname;
      return nickname ? greeting + tr('，', '，', ', ') + nickname : t('platforms.netease');
    }
    case 'rankings': return t('desktop.nav.rankings');
    case 'library': return t('library.title');
    case 'daily': return t('library.daily');
    case 'desktop-replay': return tr('听歌档案', '聽歌檔案', 'Listening history');
    case 'search': return keywords || t('search.hotTitle');
    case 'playlist': return result.value.detail?.name || t('playlist.defaultName');
    default: return t('platforms.netease');
  }
});
const groups = computed(() => {
  const playlists = result.value.playlists ?? [];
  if (name === 'library') {
    const q = filter.value.trim().toLowerCase();
    const matches = playlists.filter(p => !q || p.name.toLowerCase().includes(q));
    return [
      { title: t('playlist.createdSection'), items: matches.filter(p => p.isOwner) },
      { title: t('playlist.collectedSection'), items: matches.filter(p => !p.isOwner) },
    ].filter(group => group.items.length);
  }
  return playlists.length ? [{
    title: result.value.personalized ? tr('为你推荐的歌单', '為你推薦的歌單', 'Playlists for you') :
      name === 'home' ? tr('推荐歌单', '推薦歌單', 'Recommended playlists') : '',
    items: playlists,
  }] : [];
});
const countLabel = computed(() => {
  if ((busy.value && !result.value.detail) || failed.value || needsLogin.value || name === 'home') return '';
  const { total, songs, playlists, charts } = result.value;
  if (charts) return t('desktop.rankings.chartsUnit', { count: charts.length });
  if (songs) return t('common.songsCount', { count: total ?? songs.length });
  if (playlists) return t('desktop.library.playlistCount', { count: total ?? playlists.length });
  return '';
});
const emptyLabel = computed(() => {
  if (name === 'library' && !filter.value.trim()) return t('library.emptyPlaylists');
  if (name === 'rankings') return t('desktop.rankings.emptyError');
  if (name === 'playlist') return t('playlist.empty');
  if (name === 'desktop-replay') return tr('这段时间还没有听歌记录', '這段時間還沒有聽歌紀錄', 'No plays for this period yet.');
  if (name === 'daily') return t('desktop.table.empty');
  if (name === 'home') return tr('暂时没有推荐歌单', '暫時沒有推薦歌單', 'No playlist recommendations yet');
  return t('search.noResults');
});

const tastes = ref<Awaited<ReturnType<typeof stylePreferences>>>([]);
let tasteRequest = 0;
function refresh(force = false) {
  void load(force);
  if (name === 'home' && account.loggedIn) {
    const token = ++tasteRequest;
    void stylePreferences().then(items => {
      if (token === tasteRequest && revision === getScopeRevision()) tastes.value = items.slice(0, 8);
    }).catch(() => { /* A missing preference profile doesn't block recommendations. */ });
  }
}
onMounted(() => refresh());

function changeTab(next: string) {
  if (tab === next) return;
  void router.replace({ name: 'search', query: { q: keywords, tab: next } });
}

function searchHotKeyword(keyword: string) {
  // Hot searches bypass the title-bar input. Write only to its current scoped history.
  const key = scopedKey('search.history.v1');
  void echoSystem.kvGetJson<string[]>(key, []).then(history => {
    if (revision !== getScopeRevision()) return;
    const past = Array.isArray(history) ? history.filter(q => q !== keyword) : [];
    return echoSystem.kvSetJson(key, [keyword, ...past.slice(0, 11)]);
  }).catch(() => {});
  void router.push({ name: 'search', query: { q: keyword } });
}

function changePage(next: number) {
  if (next < 1 || next === page || next > pageCount.value || busy.value) return;
  const query = { page: String(next) };
  void router.replace(name === 'playlist'
    ? { name, params: { id: request.id }, query }
    : { name: 'search', query: { ...query, q: keywords, tab } });
}

function jumpToPage(event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.validity.valid && Number.isInteger(input.valueAsNumber)) changePage(input.valueAsNumber);
  else input.value = String(page);
}
</script>

<template>
  <div class="h-full dt-scroll px-8 pt-5 pb-28 dt-stage-pad" :data-netease-view="name">
    <div class="dt-stage-container">
      <div v-if="progress" class="sticky top-0 z-10 h-0 flex justify-center pointer-events-none">
        <div role="status" data-netease-preparing
             class="dt-popover pointer-events-auto flex gap-2 items-center h-10 px-4 rounded-full text-[12.5px] tabular-nums">
          <Icon :icon="iconLoader" class="size-4 animate-spin am-accent-text" />
          <span>{{ tr('正在加载歌单', '正在載入歌單', 'Loading playlist') }}</span>
          <span v-if="progress.total">{{ progress.loaded }} / {{ progress.total }}</span>
          <button type="button" class="border-0 bg-transparent cursor-pointer am-accent-text font-medium"
                  @click="cancel" @keydown.space.stop>{{ t('common.cancel') }}</button>
        </div>
      </div>
      <header class="flex gap-4 items-center border-b border-[var(--hairline)] pb-4 mb-5">
        <div v-if="result.detail" class="playlist-cover shrink-0 rounded-xl overflow-hidden shadow-sm">
          <DesktopSmartImage :src="result.detail.coverUrl" eager />
        </div>
        <div class="flex-1 min-w-0">
          <div v-if="name !== 'home'" class="text-[11.5px] font-medium text-[var(--text-secondary)] mb-1 truncate">
            {{ t('platforms.netease') }}
            <span v-if="name === 'search' && keywords"> · {{ t('desktop.search.resultsLabel') }}</span>
            <span v-if="countLabel"> · {{ countLabel }}</span>
            <span v-if="result.detail?.isPrivate"> · {{ t('playlist.privateBadge') }}</span>
          </div>
          <h1 class="dt-apple-title truncate" :title="title">{{ title }}</h1>
          <div v-if="result.detail?.creator" class="mt-1.5 truncate font-medium text-[13px]">{{ result.detail.creator }}</div>
          <p v-if="result.detail?.description" class="m-0 mt-1 text-[12px] text-[var(--text-secondary)] line-clamp-2"
             :title="result.detail.description">{{ result.detail.description }}</p>
        </div>
        <button
          v-if="name === 'library' && !needsLogin" type="button" data-netease-create-playlist
          class="play-action dt-spring-press bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 shrink-0"
          :disabled="library.busy" @click="library.openCreate()" @keydown.space.stop
        >
          <Icon :icon="iconPlus" class="size-4" />
          {{ t('desktop.sidebar.newPlaylist') }}
        </button>
        <button
          v-if="!needsLogin"
          type="button"
          class="dt-liquid-pill rounded-full size-8 flex items-center justify-center shrink-0 border-0 cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          :title="t('library.syncNow')"
          :aria-label="t('library.syncNow')"
          :disabled="busy"
          @click="refreshCount++; refresh(true)"
        >
          <Icon :icon="iconRefresh" class="size-4" :class="{ 'animate-spin': busy }" />
        </button>
      </header>

      <NeteaseDailyBanner v-if="name === 'home'" :key="refreshCount" />
      <div v-if="name === 'home' && account.loggedIn && tastes.length" class="flex flex-wrap gap-2 mb-6 items-center" data-netease-styles>
        <span class="font-semibold text-[13px] mr-1">{{ tr('你的曲风偏好', '你的曲風偏好', 'Your favorite genres') }}</span>
        <span v-for="taste in tastes" :key="taste.name" class="rounded-full bg-[var(--dt-selected-row)] am-accent-text px-3 py-1.5 text-[12px] font-medium">
          {{ taste.name }} {{ taste.ratio }}
        </span>
      </div>
      <template v-if="name === 'daily' && !needsLogin">
        <DesktopSegmentedGlider class="mb-4" :model-value="request.styled ? 'style' : 'daily'"
          :options="[{ id: 'daily', label: t('library.daily') }, { id: 'style', label: tr('风格推荐', '風格推薦', 'By style') }]"
          @update:model-value="value => router.replace({ name: 'daily', query: value === 'style' ? { tab: 'style' } : {} })" />
        <NeteaseDailyPreferences v-if="request.styled" @saved="load(true)" />
      </template>
      <div v-if="name === 'desktop-replay' && !needsLogin" class="mb-5 flex flex-wrap items-center gap-3 justify-between">
        <h2 class="dt-apple-section-title">{{ tr('我的听歌排行', '我的聽歌排行', 'My top songs') }}</h2>
        <DesktopSegmentedGlider :model-value="request.weekly ? 'week' : 'all'"
          :options="[{ id: 'week', label: tr('最近一周', '最近一週', 'This week') }, { id: 'all', label: tr('所有时间', '所有時間', 'All time') }]"
          @update:model-value="value => router.replace({ name: 'desktop-replay', query: { period: value } })" />
      </div>
      <div v-if="name === 'search' && keywords" class="mb-4 flex items-center justify-between gap-3 flex-wrap">
        <DesktopSegmentedGlider
          :model-value="tab"
          :options="[{ id: 'songs', label: t('search.songsTab') }, { id: 'playlists', label: t('search.playlistsTab') }]"
          @update:model-value="changeTab"
        />
        <button type="button" class="text-[13px] border-0 bg-transparent cursor-pointer am-accent-text hover:underline"
                @click="router.push('/search')">{{ t('desktop.search.backToHot') }}</button>
      </div>
      <input v-if="name === 'library' && !needsLogin" v-model="filter" type="search"
             class="dt-liquid-pill w-full max-w-72 mb-5 px-3 h-8 rounded-full border-0 text-[13px] text-[var(--text-primary)]"
             :placeholder="t('desktop.library.filterPlaceholder')" :aria-label="t('desktop.library.filterPlaceholder')" />

      <DesktopEmptyState
        v-if="needsLogin"
        :icon="iconNetease"
        :title="account.expired ? tr('登录已过期', '登入已過期', 'Your session expired') : tr('登录网易云音乐', '登入網易雲音樂', 'Sign in to NetEase Music')"
        :description="name === 'desktop-replay' ? tr('扫码登录查看你的听歌排行。', '掃碼登入查看你的聽歌排行。', 'Sign in to see your top songs.') :
            tr('扫码后即可查看每日推荐和你的歌单。', '掃碼後即可查看每日推薦和你的歌單。', 'Scan to see your daily picks and playlists.')"
      >
        <template #actions>
          <button type="button" class="dt-accent-btn h-8 px-4 rounded-full text-[13px] border-0 cursor-pointer"
                  data-netease-login-cta @click="account.openLogin()">{{ tr('扫码登录', '掃碼登入', 'Sign in with QR') }}</button>
        </template>
      </DesktopEmptyState>
      <div v-else-if="busy && !result.detail" role="status" class="space-y-3">
        <span class="sr-only">{{ t('common.loading') }}</span>
        <div v-if="name === 'library' || name === 'home' || name === 'rankings' || (name === 'search' && tab === 'playlists')" class="dt-cover-grid">
          <div v-for="i in 6" :key="i" class="aspect-square dt-skeleton-shimmer rounded-xl" />
        </div>
        <template v-else>
          <div v-for="i in 6" :key="i" class="h-10 dt-skeleton-shimmer rounded-lg" />
        </template>
      </div>
      <DesktopEmptyState v-else-if="failed" :title="tr('加载失败，请稍后重试', '載入失敗，請稍後重試', 'Couldn’t load this page. Try again soon.')">
        <template #actions>
          <button type="button" class="dt-accent-btn h-8 px-4 rounded-full text-[13px] border-0 cursor-pointer" @click="load(true)">
            {{ t('common.retry') }}
          </button>
        </template>
      </DesktopEmptyState>
      <!-- Retain the scroll position while a confirmed edit refreshes the visible page. -->
      <div v-else :inert="busy || undefined" :aria-busy="busy">
        <div v-if="result.songs?.length || result.detail" class="flex items-center flex-wrap gap-2.5 mb-3 empty:hidden" @keydown.space.stop>
          <template v-if="result.songs?.length">
            <button
              type="button" data-netease-play-all
              class="play-action dt-spring-press bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90"
              @click="play()"
            >
              <Icon :icon="iconPlay" class="size-4" />
              {{ name === 'search' && (page > 1 || result.hasMore)
                ? tr('播放本页', '播放本頁', 'Play this page') : t('desktop.hero.playAll') }}
            </button>
            <button
              type="button" data-netease-shuffle
              class="play-action dt-spring-press bg-[var(--bg-subtle)] hover:bg-[var(--dt-selected-row)] am-accent-text"
              @click="play(undefined, true)"
            >
              <Icon :icon="iconShuffle" class="size-4" />{{ t('desktop.hero.shuffle') }}
            </button>
            <button
              v-if="showHeartbeatActions && heartbeatSeed" type="button" data-netease-heartbeat
              class="play-action dt-spring-press bg-[var(--bg-subtle)] hover:bg-[var(--dt-selected-row)] am-accent-text"
              :disabled="player.radioLoading" :title="t('desktop.netease.startHeartbeat') + ' · ' + heartbeatSeed.title"
              @click="startHeartbeat"
            >
              <Icon :icon="player.radioLoading ? iconLoader : iconHeartbeat" class="size-4" :class="{ 'animate-spin': player.radioLoading }" />
              {{ t('desktop.netease.heartbeat') }}
            </button>
            <button
              v-if="name === 'playlist' && ai.settings.enabled && ai.settings.organizer" type="button"
              class="play-action dt-spring-press bg-[var(--bg-subtle)] hover:bg-[var(--dt-selected-row)] am-accent-text"
              @click="ai.openAssistant('organizer', '', { name: title, songs: result.songs, playlistId: request.id, total: result.total })"
            >
              <Icon :icon="iconSparkles" class="size-4" />{{ tr('AI 歌单整理师', 'AI 歌單整理師', 'AI playlist organizer') }}
            </button>
          </template>
          <NeteasePlaylistActions v-if="result.detail" :playlist="result.detail" :subscriptions="subscriptions"
                                  @retry="loadSubscriptions(true)" />
        </div>
        <div v-if="result.hot?.length" class="hot-grid grid gap-x-6 gap-y-1">
          <button
            v-for="item in result.hot" :key="item.rank" type="button"
            class="border-0 cursor-pointer bg-transparent rounded-xl hover:bg-[var(--dt-hover-row)] flex items-center gap-2.5 p-2.5 text-left text-[var(--text-primary)]"
            @click="searchHotKeyword(item.keyword)"
          >
            <span class="shrink-0 font-bold text-center w-6 tabular-nums" :class="item.rank <= 3 ? 'am-accent-text' : 'text-[var(--text-secondary)]'">{{ item.rank }}</span>
            <span class="min-w-0">
              <span class="block truncate font-medium text-[14px]">{{ item.keyword }}</span>
              <span v-if="item.reason" class="block truncate text-[12px] text-[var(--text-secondary)]">{{ item.reason }}</span>
            </span>
          </button>
        </div>
        <NeteaseCharts v-else-if="result.charts?.length" :charts="result.charts"
                       @open="id => router.push({ name: 'playlist', params: { id } })"
                       @play="chart => play(undefined, false, chart)" />
        <NeteaseTracks v-else-if="result.songs?.length" :songs="result.songs" :playlist="result.detail"
                       :plays="result.plays" :on-daily-dislike="name === 'daily' ? dislike : undefined"
                       :offset="(page - 1) * size" :active-index="activeIndex" @play="play" @enqueue="enqueue" />
        <template v-else-if="groups.length">
          <section v-for="group in groups" :key="group.title" class="mb-7">
            <div v-if="group.title" class="mb-3.5"><h2 class="dt-apple-section-title">{{ group.title }}</h2></div>
            <div class="dt-cover-grid">
              <DesktopCoverCard
                v-for="item in group.items" :key="item.id" data-netease-playlist
                :title="item.name" :cover-url="item.coverUrl" :show-play="true"
                :badge="item.isFavorite ? t('library.favorites') : item.isPrivate ? t('playlist.privateBadge') : ''"
                :subtitle="item.trackCount || name === 'library' ? t('common.songsCount', { count: item.trackCount }) : item.creator"
                @open="router.push({ name: 'playlist', params: { id: item.id } })"
                @play="play(undefined, false, item)"
                @keydown.space.stop
              />
            </div>
          </section>
        </template>
        <DesktopEmptyState v-else :title="emptyLabel" />

        <nav v-if="page > 1 || result.hasMore" class="mt-5 flex items-center justify-center gap-3.5">
          <button type="button" class="page-button dt-liquid-pill" :disabled="page === 1" @click="changePage(page - 1)">
            <Icon :icon="iconChevronLeft" class="size-3.5" />{{ tr('上一页', '上一頁', 'Previous') }}
          </button>
          <span class="tabular-nums text-[12px] text-[var(--text-secondary)]">
            <input v-if="pageCount > 2" type="number" min="1" :max="pageCount" :value="page" required
                   class="page-input rounded-md text-center" :aria-label="tr('跳转页码', '跳轉頁碼', 'Go to page')"
                   @change="jumpToPage" />
            <template v-else>{{ page }}</template>
            / {{ pageCount }}
          </span>
          <button type="button" class="page-button dt-liquid-pill" data-netease-next :disabled="!result.hasMore" @click="changePage(page + 1)">
            {{ tr('下一页', '下一頁', 'Next') }}<Icon :icon="iconChevronRight" class="size-3.5" />
          </button>
        </nav>
      </div>
    </div>
  </div>
</template>

<style scoped>
.hot-grid { grid-template-columns: repeat(auto-fill, minmax(min(288px, 100%), 1fr)); }
.playlist-cover { width: clamp(76px, 20cqw, 136px); aspect-ratio: 1; }
.play-action {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 18px;
  border: 0;
  border-radius: 10px;
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
}
.page-input { width: 6ch; padding: 4px; border: 1px solid var(--hairline); background: var(--bg-subtle); color: var(--text-primary); }
.page-input::-webkit-inner-spin-button { appearance: none; }
.page-button {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  padding: 6px 12px;
  border: 0;
  border-radius: 999px;
  color: var(--text-primary);
  font-size: 12px;
  cursor: pointer;
}
.page-button:disabled { opacity: .42; cursor: default; }
</style>
