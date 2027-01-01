<script setup lang="ts">
import { Icon } from '@iconify/vue';
import { computed, onDeactivated, ref, watch } from 'vue';
import iconDevices from '@iconify/icons-tabler/devices';
import iconLink from '@iconify/icons-tabler/link';
import iconRefresh from '@iconify/icons-tabler/refresh';
import { isDesktopRuntime } from '@/platform/runtime';
import { useReplayLanStore } from '@/stores/replayLan';
import { useAccountsStore } from '@/stores/accounts';
import iconBell from '@iconify/icons-tabler/bell';
import iconBellOff from '@iconify/icons-tabler/bell-off';
import { useI18n } from '@/i18n';
import { useMonthlyReplayStore } from '@/stores/monthlyReplay';
import ReplayLanPairing from './ReplayLanPairing.vue';
import ReplayPhonePairing from './ReplayPhonePairing.vue';
import { useDesktopPhoneReplay } from '@/stores/desktopPhoneReplay';
import { useDesktopText } from '@/desktop/desktopText';
defineProps<{ section?: 'sync' | 'reminder' }>();

const { t, effectiveLocale } = useI18n();
const accounts = useAccountsStore();
const lan = isDesktopRuntime() ? useReplayLanStore() : null;
const pairingOpen = ref(false);
const phone = isDesktopRuntime() ? useDesktopPhoneReplay() : null;
const phoneOpen = ref(false);
const tr = useDesktopText();
function closePairing() { pairingOpen.value = phoneOpen.value = false; }
watch([() => accounts.activeAccount?.userid, () => accounts.isLoggedIn, () => lan?.enabled], closePairing);
onDeactivated(closePairing);
const detail = computed(() => {
  if (!lan?.enabled) return t('monthly.lanOff');
  if (lan.status === 'synced') {
    const time = new Date(lan.lastSync).toLocaleString(effectiveLocale.value, {
      month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
    return t('monthly.lanSynced', { time });
  }
  if (lan.status === 'offline') return t('monthly.lanOffline');
  if (lan.status === 'blocked') return t('monthly.lanBlocked');
  if (lan.status === 'checking') return t('monthly.lanChecking');
  if (lan.status === 'discovering') return t('monthly.lanDiscovering');
  if (lan.status === 'unmatched') return t(lan.paired ? 'monthly.pairMissing' : 'monthly.lanUnmatched');
  if (lan.status === 'transfer-failed') return t('monthly.lanTransferFailed');
  return t('monthly.lanWaiting');
});
const replay = useMonthlyReplayStore();
</script>

<template>
  <div v-if="section !== 'sync' && replay.ready" class="reminder" data-monthly-reminder>
    <Icon :icon="replay.enabled ? iconBell : iconBellOff" class="shrink-0 w-4 h-4" />
    <div class="flex-1">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <strong>{{ t('monthly.remind') }}</strong>
        <span>{{ t('monthly.schedule') }}</span>
        <span v-if="replay.enabled">{{ t('monthly.inApp') }}</span>
      </div>
    </div>
    <button
      type="button"
      class="reminder-switch"
      role="switch"
      :aria-label="t('monthly.remind')"
      :aria-checked="replay.enabled"
      @click="replay.setEnabled(!replay.enabled)"
    ><span /></button>
  </div>
  <div v-if="section !== 'reminder' && lan?.ready && accounts.isLoggedIn" class="reminder" data-replay-lan>
    <Icon :icon="iconDevices" class="shrink-0 w-4 h-4" />
    <div class="flex flex-wrap items-center gap-x-2 gap-y-1 flex-1">
      <strong>{{ t('monthly.lan') }}</strong>
      <span role="status">{{ detail }}</span>
      <div v-if="lan.enabled" class="flex flex-wrap items-center gap-3">
        <button
          type="button" class="lan-action am-tap"
          :disabled="!lan.canSyncNow" :aria-busy="lan.checking"
          @click="lan.syncNow()"
        >
          <Icon :icon="iconRefresh" :class="{ 'animate-spin': lan.checking }" aria-hidden="true" />
          {{ t('monthly.lanSyncNow') }}
        </button>
        <button
          type="button" class="lan-action am-tap" aria-haspopup="dialog"
          :aria-expanded="pairingOpen" @click="pairingOpen = true"
        >
          <Icon :icon="iconLink" aria-hidden="true" />
          {{ t(lan.paired ? 'monthly.lanPaired' : 'monthly.lanPair') }}
        </button>
        <button v-if="phone" type="button" class="lan-action am-tap" aria-haspopup="dialog"
          :disabled="!phone.ready" :aria-expanded="phoneOpen" @click="phoneOpen = true">
          <Icon :icon="iconDevices" aria-hidden="true" />
          {{ phone.paired ? tr('手机已配对','手機已配對','Phone paired') : tr('配对手机','配對手機','Pair phone') }}
        </button>
      </div>
    </div>
    <button
      type="button" role="switch" class="reminder-switch"
      :aria-label="t('monthly.lan')" :aria-checked="lan.enabled"
      @click="lan.setEnabled(!lan.enabled)"
    ><span /></button>
    <ReplayLanPairing v-if="pairingOpen && lan.enabled" @close="closePairing" />
    <ReplayPhonePairing v-if="phoneOpen && lan.enabled" @close="closePairing" />
  </div>
</template>

<style scoped>
.reminder {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.4;
}
.reminder strong { color: var(--text-primary); font-weight: 600; }
.lan-action {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  padding: 4px 0;
  white-space: nowrap;
  color: var(--accent);
  font-weight: 600;
  cursor: pointer;
}
.lan-action:disabled { opacity: .55; cursor: default; }
.reminder-switch {
  flex: none;
  cursor: pointer;
  width: 38px;
  border: 0;
  padding: 2px;
  background: rgba(128, 128, 128, .38);
  border-radius: 20px;
}
.reminder-switch span {
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: white;
  box-shadow: 0 1px 4px rgba(0, 0, 0, .18);
  transition: transform .2s ease;
}
.reminder-switch[aria-checked="true"] { background: var(--accent); }
.reminder-switch[aria-checked="true"] span { transform: translateX(16px); }
</style>
