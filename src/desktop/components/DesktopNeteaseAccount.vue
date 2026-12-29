<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconNetease from '@iconify/icons-tabler/brand-netease-music';
import iconChevronDown from '@iconify/icons-tabler/chevron-down';
import iconDeviceCheck from '@iconify/icons-tabler/device-mobile-check';
import iconLoader from '@iconify/icons-tabler/loader-2';
import iconLogout from '@iconify/icons-tabler/logout';
import iconQr from '@iconify/icons-tabler/qrcode';
import iconRefresh from '@iconify/icons-tabler/refresh';
import iconX from '@iconify/icons-tabler/x';
import QRCode from 'qrcode';
import { useI18n } from '@/i18n';
import { useNeteaseStore } from '@/stores/netease';
import { useUiStore } from '@/stores/ui';
import { useDesktopText } from '../desktopText';

const netease = useNeteaseStore();
const ui = useUiStore();
const { t } = useI18n();
const tr = useDesktopText();
const signIn = computed(() => tr('登录网易云音乐', '登入網易雲音樂', 'Sign in to NetEase'));
const expiredLabel = computed(() => tr('登录已过期', '登入已過期', 'Session expired'));
const label = computed(() => {
  if (netease.expired && netease.profile) return expiredLabel.value;
  return netease.profile ? netease.profile.nickname || t('platforms.signedIn') : signIn.value;
});
const account = ref<HTMLElement>();
const trigger = ref<HTMLButtonElement>();
const expanded = ref(false);
const avatarFailed = ref(false);
watch(() => netease.profile?.avatar, () => { avatarFailed.value = false; });
const signingOut = ref(false);
const dialog = ref<HTMLDialogElement>();
const attempt = ref(0);
const qr = ref('');
const phase = ref<'loading' | 'waiting' | 'scanned' | 'expired' | 'error'>('loading');
const status = computed(() => {
  switch (phase.value) {
    case 'loading': return tr('正在获取二维码…', '正在取得 QR Code…', 'Getting a QR code…');
    case 'waiting': return tr('打开网易云音乐 App，使用「扫一扫」登录', '開啟網易雲音樂 App，使用「掃一掃」登入', 'Scan with the NetEase Cloud Music app.');
    case 'scanned': return tr('已扫码，请在手机上确认登录', '已掃描，請在手機上確認登入', 'Scanned. Confirm sign-in on your phone.');
    case 'expired': return tr('二维码已过期，请刷新后重新扫码', 'QR Code 已過期，請重新整理後再掃描', 'This QR code expired. Get a new one to sign in.');
    case 'error': return tr('登录失败，请检查网络后重试', '登入失敗，請檢查網路後重試', 'Couldn’t sign in. Check your connection and try again.');
  }
});

function toggleAccount() {
  if (!netease.profile) netease.openLogin();
  else expanded.value = !expanded.value;
}

function dismissAccount() {
  expanded.value = false;
  trigger.value?.focus();
}

watch(expanded, (open, _, cleanup) => {
  if (!open) return;
  const outside = (event: Event) => {
    if (account.value && !event.composedPath().includes(account.value)) expanded.value = false;
  };
  window.addEventListener('pointerdown', outside, true);
  window.addEventListener('focusin', outside, true);
  cleanup(() => {
    window.removeEventListener('pointerdown', outside, true);
    window.removeEventListener('focusin', outside, true);
  });
});

async function logout() {
  if (signingOut.value) return;
  signingOut.value = true;
  try {
    await netease.logout();
    dismissAccount();
  } catch {
    ui.showToast(tr('退出登录失败，请重试', '登出失敗，請重試', 'Couldn’t sign out. Try again.'));
  } finally {
    signingOut.value = false;
  }
}

// A QR ticket belongs to exactly one opening or refresh. Never overlap polls
// or let a late response replace the next QR code.
watch([() => netease.loginOpen, attempt], async ([open], _, cleanup) => {
  qr.value = '';
  if (!open) {
    dialog.value?.close();
    return;
  }
  expanded.value = false;
  phase.value = 'loading';
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let ticket = '';
  function release() {
    if (ticket) void netease.cancelQr(ticket).catch(() => {});
    ticket = '';
  }
  cleanup(() => {
    cancelled = true;
    clearTimeout(timer);
    // closeLogin and a successful sign-in already clear the store's ticket.
    // Refreshing or removing an open dialog still needs explicit cancellation.
    if (netease.loginOpen) release();
  });

  function fail() {
    if (cancelled) return;
    release();
    qr.value = '';
    phase.value = 'error';
  }
  async function poll() {
    if (cancelled || !netease.loginOpen) return;
    try {
      const result = await netease.pollQr(ticket);
      if (cancelled) return;
      if (result === 'success') {
        ticket = '';
        if (netease.loginOpen) netease.closeLogin();
        return;
      }
      // Once scanned, the code must stay hidden even if a later poll lags.
      if (result !== 'waiting') {
        qr.value = '';
        phase.value = result;
      }
      if (result === 'expired') return release();
      timer = setTimeout(poll, 2000);
    } catch {
      fail();
    }
  }

  await nextTick();
  if (cancelled) return;
  if (!dialog.value?.open) dialog.value?.showModal();
  try {
    const result = await netease.startQr();
    ticket = result.ticket;
    if (cancelled) return release();
    const url = new URL(result.url);
    if (url.origin !== 'https://music.163.com' || url.pathname !== '/login' || !url.searchParams.get('codekey')) {
      return fail();
    }
    const png = await QRCode.toDataURL(result.url, { width: 432, margin: 4 });
    if (cancelled) return;
    qr.value = png;
    phase.value = 'waiting';
    timer = setTimeout(poll, 2000);
  } catch {
    fail();
  }
}, { immediate: true, flush: 'post' });
</script>

<template>
  <div
    ref="account" class="relative" data-account-popover data-netease-account
    @keydown.space.stop @keydown.esc.stop="dismissAccount"
  >
    <button
      ref="trigger" type="button" :aria-label="label" :title="label"
      :aria-expanded="netease.profile ? expanded : undefined"
      :aria-haspopup="netease.profile ? undefined : 'dialog'"
      class="dt-account-button dt-liquid-pill h-7.5 pl-1 pr-2.5 rounded-full flex items-center gap-1.5 cursor-pointer max-w-[164px]"
      @click="toggleAccount"
    >
      <img
        v-if="netease.profile?.avatar && netease.loggedIn && !avatarFailed" :src="netease.profile.avatar" alt=""
        referrerpolicy="no-referrer" class="size-5.5 rounded-full object-cover shrink-0" @error="avatarFailed = true"
      />
      <span v-else class="size-5.5 rounded-full bg-[#e53941] text-white grid place-items-center shrink-0">
        <Icon :icon="iconNetease" class="size-4" />
      </span>
      <span class="dt-account-name text-[11.5px] font-semibold text-[var(--text-primary)] truncate">{{ label }}</span>
      <Icon v-if="netease.profile" :icon="iconChevronDown" class="size-3 text-[var(--text-secondary)] shrink-0" />
    </button>
    <Transition name="dt-popover">
      <div
        v-if="expanded && netease.profile"
        class="dt-popover dt-popover-origin-tr absolute right-0 top-[38px] w-[242px] rounded-[16px] p-2 z-[95]"
      >
        <div class="px-3 py-2.5 mb-1 border-b border-[var(--hairline)]">
          <div class="text-[11px] text-[var(--text-secondary)]">{{ t('platforms.netease') }}</div>
          <div class="text-[14px] text-[var(--text-primary)] font-semibold truncate">{{ netease.profile.nickname }}</div>
          <div class="text-[11px] text-[var(--text-secondary)]">
            {{ netease.expired ? expiredLabel : 'UID ' + netease.profile.userId }}
          </div>
        </div>
        <button v-if="netease.expired" type="button" class="dt-ghost-btn w-full" :disabled="signingOut" @click="netease.openLogin()">
          <Icon :icon="iconQr" class="size-4" />
          {{ tr('重新登录', '重新登入', 'Sign in again') }}
        </button>
        <button type="button" data-netease-logout class="dt-ghost-btn w-full" :disabled="signingOut" @click="logout">
          <Icon :icon="iconLogout" class="size-4" />
          {{ tr('退出登录', '登出', 'Sign out') }}
        </button>
      </div>
    </Transition>
  </div>
  <Teleport to="body">
    <dialog
      ref="dialog" class="netease-login" data-netease-login aria-labelledby="netease-login-title" aria-describedby="netease-login-status"
      @keydown.stop @cancel.prevent="netease.closeLogin()" @click.self="netease.closeLogin()"
    >
      <div class="relative flex flex-col items-center text-center px-6 pt-7 pb-5">
        <button
          type="button" class="absolute top-3 right-3 size-7 grid place-items-center rounded-full border-0 bg-[var(--dt-glass-pill-bg)] hover:bg-[var(--dt-hover-row)] cursor-pointer"
          :aria-label="t('common.close')" @click="netease.closeLogin()"
        >
          <Icon :icon="iconX" class="size-4" />
        </button>
        <div class="flex items-center gap-2">
          <span class="size-7 rounded-[9px] grid place-items-center text-white bg-[#e53941]"><Icon :icon="iconNetease" class="size-5" /></span>
          <h2 id="netease-login-title" class="text-[18px] text-[var(--text-primary)] font-bold">{{ signIn }}</h2>
        </div>
        <div class="mt-6 size-[216px] max-w-full grid place-items-center rounded-[16px] bg-white border border-[var(--hairline)] overflow-hidden">
          <img v-if="qr" data-netease-qr :src="qr" :alt="tr('登录二维码', '登入 QR Code', 'Sign-in QR code')" draggable="false" class="size-full" />
          <Icon v-else-if="phase === 'loading'" :icon="iconLoader" class="size-8 text-gray-500 motion-safe:animate-spin" />
          <Icon v-else-if="phase === 'scanned'" :icon="iconDeviceCheck" class="size-14 text-emerald-600" />
          <Icon v-else :icon="iconQr" class="size-14 text-gray-400" />
        </div>
        <p id="netease-login-status" class="mt-4 text-[13px] leading-relaxed" role="status">{{ status }}</p>
        <button
          type="button" class="dt-ghost-btn mt-1" data-netease-refresh
          :disabled="phase === 'loading'" @click="attempt++"
        >
          <Icon :icon="iconRefresh" class="size-3.5" />
          {{ phase === 'error' ? t('common.retry') : tr('刷新二维码', '重新整理 QR Code', 'Get a new code') }}
        </button>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.netease-login {
  margin: auto;
  width: min(376px, calc(100% - 32px));
  max-height: calc(100% - 32px);
  overflow: auto;
  padding: 0;
  border: 1px solid var(--hairline);
  border-radius: var(--dt-radius-sheet);
  background: var(--dt-canvas-solid);
  box-shadow: var(--dt-dock-shadow);
  color: var(--text-secondary);
}
.netease-login::backdrop { background: rgb(0 0 0 / 38%); }
</style>
