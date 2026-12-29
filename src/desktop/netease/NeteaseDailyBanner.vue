<script setup lang="ts">
import { onMounted, shallowRef } from 'vue';
import { useRouter } from 'vue-router';
import { Icon } from '@iconify/vue';
import iconChevronRight from '@iconify/icons-tabler/chevron-right';
import type { Song } from '@/types/music';
import { useI18n } from '@/i18n';
import { neteaseCatalog } from '@/services/netease/catalog';
import { useNeteaseStore } from '@/stores/netease';
import DesktopSmartImage from '../components/DesktopSmartImage.vue';
import { useDesktopText } from '../desktopText';

const { t } = useI18n();
const tr = useDesktopText();
const router = useRouter();
const account = useNeteaseStore();
const date = String(new Date().getDate()).padStart(2, '0');
const preview = shallowRef<Song[]>([]);

onMounted(async () => {
  // Failure of a private preview shouldn't block the public recommendations.
  if (!account.loggedIn) return;
  const songs = await neteaseCatalog.getEverydayRecommend().catch(() => []);
  preview.value = songs.slice(0, 3);
});
</script>

<template>
  <button
    type="button"
    class="daily-banner relative flex items-center gap-6 w-full mb-7 px-6 py-5 rounded-2xl overflow-hidden text-white text-left cursor-pointer border-0"
    :data-netease-login-cta="!account.loggedIn || undefined"
    @click="account.loggedIn ? router.push('/daily') : account.openLogin()"
  >
    <span class="date relative shrink-0 tabular-nums font-bold" aria-hidden="true">{{ date }}</span>
    <span class="relative min-w-0 flex-1">
      <span class="block text-[24px] leading-tight tracking-tight font-bold">{{ t('library.daily') }}</span>
      <span v-if="!account.loggedIn" class="block mt-1 text-[13px]">
        {{ account.expired
          ? tr('登录已过期，请重新扫码。', '登入已過期，請重新掃碼。', 'Your session expired. Scan again to sign in.')
          : tr('登录后查看每日推荐和你的歌单。', '登入後查看每日推薦和你的歌單。', 'Sign in for daily picks and your playlists.') }}
      </span>
      <span class="inline-flex gap-0.5 items-center mt-3 pl-3 pr-2 py-1.5 rounded-full text-[12px] font-semibold bg-white text-[#a61631]">
        {{ account.loggedIn ? tr('查看全部', '查看全部', 'View all') : tr('扫码登录', '掃碼登入', 'Sign in with QR') }}
        <Icon :icon="iconChevronRight" class="size-3.5" />
      </span>
    </span>
    <span v-if="account.loggedIn && preview.length" class="preview relative min-w-0 w-[46%] space-y-1.5">
      <span v-for="song in preview" :key="song.id" class="flex items-center gap-2.5">
        <span class="size-8 shrink-0 overflow-hidden rounded-md shadow-sm">
          <DesktopSmartImage :src="song.coverUrl" :size="96" />
        </span>
        <span class="truncate text-[13px] font-medium">{{ song.title }} <span class="ml-1.5 opacity-80 font-normal">{{ song.artist }}</span></span>
      </span>
    </span>
  </button>
</template>

<style scoped>
.daily-banner {
  min-height: 148px;
  background: radial-gradient(ellipse at 0 100%, #ff9160 0%, transparent 36%),
    linear-gradient(115deg, #f0304f, #bd1436 46%, #891039);
}
.daily-banner::before {
  content: '';
  position: absolute;
  inset: 0;
  background: repeating-radial-gradient(circle at 74px 50%, transparent 0 6px, #ffffff26 7px, transparent 8px);
  mask-image: linear-gradient(100deg, #000 0%, #0001 30%, #000b 105%);
}
.date {
  display: grid;
  place-items: center;
  width: 100px;
  height: 100px;
  border-radius: 50%;
  background: #8f1237a6;
  border: 1px solid #ffffff6b;
  box-shadow: inset 0 0 0 6px #ffffff1c, 0 8px 24px #76052b33;
  font-size: 44px;
  letter-spacing: -.05em;
}
@container dtstage (max-width: 555px) {
  .preview { display: none; }
}
@container dtstage (max-width: 360px) {
  .date { display: none; }
}
</style>
