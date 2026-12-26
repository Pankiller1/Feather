<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconCheck from '@iconify/icons-tabler/check';
import iconCopy from '@iconify/icons-tabler/copy';
import iconX from '@iconify/icons-tabler/x';
import { useI18n } from '@/i18n';
import { useReplayLanStore } from '@/stores/replayLan';

const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const lan = useReplayLanStore();
const dialog = ref<HTMLDialogElement>();
const generatedCode = ref<HTMLInputElement>();
const input = ref('');
const busy = ref(false);
const copied = ref(false);
const copyFailed = ref(false);
const confirmForget = ref(false);
const errorKeys = {
  invalid: 'monthly.pairInvalid',
  expired: 'monthly.pairExpired',
  storage: 'monthly.pairStorage',
  offline: 'monthly.lanOffline',
} as const;
const error = computed(() => {
  if (lan.pairError) return t(errorKeys[lan.pairError]);
  if (lan.status === 'blocked') return t('monthly.lanBlocked');
  if (lan.status === 'transfer-failed') return t('monthly.lanTransferFailed');
  return '';
});

onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => {
  input.value = '';
  if (!lan.paired) lan.cancelPairing();
  dialog.value?.close();
});
watch(() => lan.pairing, () => {
  input.value = '';
  copied.value = copyFailed.value = false;
});

async function submit(operation: 'create' | 'join' | 'forget') {
  if (busy.value || lan.checking) return;
  busy.value = true;
  try {
    if (operation === 'create') await lan.createPairCode();
    if (operation === 'join' && input.value.trim()) await lan.joinPair(input.value.trim());
    if (operation === 'forget') {
      await lan.forgetPair();
      confirmForget.value = false;
    }
  } finally {
    busy.value = false;
  }
}

async function copyCode() {
  const code = lan.pairCode;
  if (!code) return;
  copied.value = copyFailed.value = false;
  try {
    await navigator.clipboard.writeText(code);
    if (code === lan.pairCode) copied.value = true;
  } catch {
    if (code !== lan.pairCode || !generatedCode.value) return;
    generatedCode.value.focus();
    generatedCode.value.select();
    copyFailed.value = true;
  }
}
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialog" class="replay-pair" aria-labelledby="replay-pair-title"
      @keydown.stop @cancel.prevent="emit('close')" @click.self="emit('close')"
    >
      <div class="grid gap-4 p-5">
        <div class="flex items-center justify-between gap-2">
          <h2 id="replay-pair-title" class="text-base font-bold text-[var(--text-primary)]">
            {{ t('monthly.pairTitle') }}
          </h2>
          <button type="button" class="dt-ghost-btn" :aria-label="t('common.close')" @click="emit('close')">
            <Icon :icon="iconX" class="w-4 h-4" />
          </button>
        </div>
        <template v-if="lan.paired">
          <div role="status" class="flex items-center gap-2 font-semibold text-[var(--tone-success-fg)]">
            <Icon :icon="iconCheck" class="w-4 h-4" />
            {{ t('monthly.lanPaired') }}
          </div>
          <p>{{ t('monthly.pairSaved') }}</p>
          <div class="flex flex-wrap items-center justify-end gap-2">
            <button
              v-if="confirmForget" type="button" class="dt-ghost-btn"
              :disabled="busy" @click="confirmForget = false"
            >{{ t('common.cancel') }}</button>
            <button
              type="button" class="dt-ghost-btn forget" :disabled="busy || lan.checking"
              @click="confirmForget ? submit('forget') : confirmForget = true"
            >{{ t(confirmForget ? 'monthly.pairConfirmForget' : 'monthly.pairForget') }}</button>
            <button v-if="!confirmForget" type="button" class="dt-ghost-btn primary" @click="emit('close')">
              {{ t('common.done') }}
            </button>
          </div>
        </template>
        <template v-else-if="lan.pairing">
          <p v-if="lan.pairCode || !error" role="status">
            {{ t(lan.pairCode ? 'monthly.pairUseCode' : 'monthly.pairWaiting') }}
          </p>
          <input
            v-if="lan.pairCode" ref="generatedCode" :value="lan.pairCode" readonly
            class="code" :aria-label="t('monthly.pairCode')" @click="generatedCode?.select()"
          />
          <p>{{ t('monthly.pairDeadline') }}</p>
          <p v-if="copyFailed" role="alert">{{ t('monthly.pairCopyFailed') }}</p>
          <div class="flex flex-wrap items-center justify-end gap-2">
            <button type="button" class="dt-ghost-btn" @click="emit('close')">{{ t('common.cancel') }}</button>
            <button v-if="lan.pairCode" type="button" class="dt-ghost-btn primary" @click="copyCode">
              <Icon :icon="copied ? iconCheck : iconCopy" />
              {{ t(copied ? 'common.copied' : 'common.copy') }}
            </button>
          </div>
        </template>
        <template v-else>
          <p>{{ t('monthly.pairIntro') }}</p>
          <button
            type="button" class="dt-ghost-btn primary justify-center"
            :disabled="busy || lan.checking" @click="submit('create')"
          >{{ t('monthly.pairCreate') }}</button>
          <form class="grid gap-2 border-t border-[var(--hairline)] pt-4" @submit.prevent="submit('join')">
            <label for="replay-pair-input" class="font-semibold text-[var(--text-primary)]">
              {{ t('monthly.pairEnter') }}
            </label>
            <input
              id="replay-pair-input" v-model="input" type="text" maxlength="96" autocomplete="off" autofocus
              autocorrect="off" autocapitalize="characters" :spellcheck="false"
              :placeholder="t('monthly.pairHint')" :disabled="busy"
            />
            <div class="flex flex-wrap gap-2 justify-end items-center">
              <span v-if="lan.checking" role="status">{{ t('monthly.lanChecking') }}</span>
              <button type="submit" class="dt-ghost-btn primary" :disabled="busy || lan.checking || !input.trim()">
                {{ t('monthly.lanPair') }}
              </button>
            </div>
          </form>
        </template>
        <p v-if="error" role="alert" class="text-[var(--tone-danger-fg)]">{{ error }}</p>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.replay-pair {
  margin: auto;
  width: min(448px, calc(100% - 32px));
  max-height: calc(100% - 32px);
  overflow: auto;
  padding: 0;
  border: 1px solid var(--hairline);
  border-radius: var(--dt-radius-panel);
  color: var(--text-secondary);
  background: var(--dt-canvas-solid);
  box-shadow: var(--dt-dock-shadow);
  font-size: var(--dt-text-body);
  line-height: 1.55;
}
.replay-pair::backdrop { background: rgba(0, 0, 0, .38); }
.replay-pair input {
  min-width: 0;
  width: 100%;
  border: 1px solid var(--hairline);
  border-radius: var(--dt-radius-control);
  padding: 10px;
  color: var(--text-primary);
  background: var(--bg-subtle);
  font: 13px ui-monospace, monospace;
  user-select: text;
  -webkit-user-select: text;
}
.replay-pair input:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
.replay-pair input::placeholder { font-family: var(--dt-font-sans); }
.replay-pair .code { text-align: center; font-size: clamp(11px, 3vw, 15px); font-weight: 600; }
.replay-pair .primary { background: var(--accent); color: var(--accent-fg); font-weight: 600; }
.replay-pair .primary:hover:not(:disabled) { filter: brightness(1.08); }
.replay-pair .forget { color: var(--tone-danger-fg); }
</style>
