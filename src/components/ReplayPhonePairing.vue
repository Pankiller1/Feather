<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import QRCode from 'qrcode';
import { useDesktopText } from '@/desktop/desktopText';
import { useDesktopPhoneReplay } from '@/stores/desktopPhoneReplay';
import { isMacDesktopRuntime } from '@/platform/runtime';
import { useI18n } from '@/i18n';

const emit = defineEmits<{ close: [] }>();
const dialog = ref<HTMLDialogElement>();
const phone = useDesktopPhoneReplay();
const qr = ref('');
const confirm = ref(false);
const tr = useDesktopText();
const { t } = useI18n();
watch(() => [phone.code, phone.ip], async ([code, ip], _, cleanup) => {
  let stale = false;
  cleanup(() => { stale = true; });
  qr.value = '';
  if (!code) return;
  const os = isMacDesktopRuntime() ? 'macos' : 'windows';
  const image = await QRCode.toDataURL('feather-replay://pair/' + code + '?ip=' + ip + '&os=' + os,
    { width:440, margin:3 }).catch(() => '');
  if (!stale) qr.value = image;
});
onMounted(() => {
  dialog.value?.showModal();
  if (!phone.paired) phone.pair();
});
onBeforeUnmount(() => { if (!phone.busy) phone.cancel(); });
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" aria-labelledby="phone-replay-title" @keydown.stop
      @cancel.prevent="emit('close')" @click.self="emit('close')">
      <div class="grid gap-3 p-5">
        <h2 id="phone-replay-title">{{ tr('配对 Android 手机','配對 Android 手機','Pair an Android phone') }}</h2>
        <template v-if="phone.paired">
          <strong>{{ tr('手机已配对','手機已配對','Phone paired') }}</strong>
          <p>{{ tr('只接收手机的听歌记录，不会把这台电脑的档案发到手机。',
            '只接收手機的聽歌記錄，不會把這台電腦的檔案傳到手機。',
            'Receives listening history from the phone. Your desktop archive stays on this computer.') }}</p>
          <p v-if="phone.lastReceived">{{ t('monthly.lanSynced', { time:new Date(phone.lastReceived).toLocaleString() }) }}</p>
        </template>
        <template v-else-if="phone.code">
          <p>{{ tr('两端使用同一酷狗账号和局域网。在手机「我的 → 设置 → 账号与同步」扫码，或输入下方配对码。',
            '兩端使用同一酷狗帳號和區域網路。在手機「我的 → 設定 → 帳號與同步」掃碼，或輸入下方配對碼。',
            'Use the same KuGou account and local network. Scan or enter this code in the Android account and sync settings.') }}</p>
          <img v-if="qr" :src="qr" alt="" width="208" height="208" />
          <input :aria-label="t('monthly.pairCode')" :value="phone.code" readonly @click="($event.target as HTMLInputElement).select()" />
          <p>{{ t('monthly.pairDeadline') }}</p>
        </template>
        <p v-if="phone.error" role="alert">
          {{ t(phone.error === 'blocked' ? 'monthly.lanBlocked' : phone.error === 'expired' ? 'monthly.pairExpired' : 'monthly.pairStorage') }}
        </p>
        <div class="flex justify-end items-center gap-3">
          <button v-if="phone.paired" class="dt-ghost-btn danger" :disabled="phone.busy"
            @click="confirm ? phone.forget() : confirm = true">{{ t(confirm ? 'monthly.pairConfirmForget' : 'monthly.pairForget') }}</button>
          <button v-else-if="!phone.code" class="dt-ghost-btn" :disabled="phone.busy" @click="phone.pair()">{{ t('monthly.lanPair') }}</button>
          <button class="dt-ghost-btn" @click="emit('close')">{{ t('common.close') }}</button>
        </div>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
dialog { margin:auto; width:min(422px,calc(100% - 32px)); max-height:calc(100% - 32px); overflow:auto; padding:0; border:1px solid var(--hairline); border-radius:var(--dt-radius-panel); color:var(--text-secondary); background:var(--dt-canvas-solid); box-shadow:var(--dt-dock-shadow); font-size:var(--dt-text-body); line-height:1.6; }
dialog::backdrop { background:#0006; }
img { margin:auto; border-radius:12px; }
h2 { font-size:17px; font-weight:700; color:var(--text-primary); }
input { border-radius:10px; padding:10px; min-width:0; width:100%; background:var(--bg-subtle); color:var(--text-primary); text-align:center; font:600 13px ui-monospace,monospace; user-select:text; -webkit-user-select:text; }
.danger,[role=alert] { color:var(--tone-danger-fg); }
</style>
