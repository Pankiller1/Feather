<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { Icon } from '@iconify/vue';
import iconK from '@iconify/icons-tabler/letter-k';
import iconNetease from '@iconify/icons-tabler/brand-netease-music';
import iconCheck from '@iconify/icons-tabler/check';
import iconSelector from '@iconify/icons-tabler/selector';
import { useAccountsStore } from '@/stores/accounts';
import { useNeteaseStore } from '@/stores/netease';
import { usePlatformsStore } from '@/stores/platforms';
import { useI18n } from '@/i18n';
import { useDesktopText } from '../desktopText';

defineProps<{ compact: boolean }>();
const { t } = useI18n();
const tr = useDesktopText();
const accounts = useAccountsStore();
const netease = useNeteaseStore();
const store = usePlatformsStore();
const neteaseDetail = computed(() => {
  if (netease.expired) return tr('登录已过期', '登入已過期', 'Session expired');
  return netease.loggedIn ? netease.profile?.nickname || t('platforms.signedIn') : t('platforms.signedOut');
});
const options = computed(() => store.platforms.map(platform => ({
  id: platform.id,
  label: t(platform.nameKey),
  icon: platform.id === 'netease' ? iconNetease : iconK,
  tint: platform.id === 'netease' ? 'bg-[#e53941]' : 'bg-[#1678df]',
  detail: platform.id === 'netease'
    ? neteaseDetail.value
    : accounts.kugouLoggedIn
      ? accounts.kugouAccount?.nickname || t('platforms.signedIn')
      : t('platforms.signedOut'),
})));
const active = computed(() => options.value.find(option => option.id === store.activePlatform)!);

const trigger = ref<HTMLButtonElement>();
const menu = ref<HTMLElement>();
const open = ref(false);
const position = ref({ top: '', left: '' });

function dismiss() {
  open.value = false;
}

function closeAndFocus() {
  dismiss();
  trigger.value?.focus({ preventScroll: true });
}

function onOutside(e: Event) {
  const path = e.composedPath();
  if ((trigger.value && path.includes(trigger.value)) || (menu.value && path.includes(menu.value))) return;
  dismiss();
}

// The sidebar clips its content in compact mode. Anchor the menu in the window instead.
async function showMenu() {
  if (!trigger.value || store.switching) return;
  const rect = trigger.value.getBoundingClientRect();
  const scale = rect.height / trigger.value.offsetHeight || 1;
  position.value = { left: rect.left / scale + 'px', top: rect.bottom / scale + 5 + 'px' };
  open.value = true;
  await nextTick();
  menu.value?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
}

function onMenuKey(event: KeyboardEvent) {
  const buttons = Array.from(menu.value?.querySelectorAll('button') ?? []);
  const index = buttons.indexOf(event.target as HTMLButtonElement);
  switch (event.key) {
    case 'Home': buttons[0]?.focus(); break;
    case 'End': buttons[buttons.length - 1]?.focus(); break;
    case 'ArrowUp': buttons[(index + buttons.length - 1) % buttons.length]?.focus(); break;
    case 'ArrowDown': buttons[(index + 1) % buttons.length]?.focus(); break;
    case 'Escape': closeAndFocus(); break;
    case 'Tab': closeAndFocus(); return;
    default: return;
  }
  event.preventDefault();
}

async function select(id: typeof store.activePlatform) {
  closeAndFocus();
  if (store.switching || id === store.activePlatform) return;
  await store.switchPlatform(id);
}

watch(() => store.activePlatform, dismiss);
watch(open, (visible, _, cleanup) => {
  if (!visible) return;
  window.addEventListener('pointerdown', onOutside, true);
  window.addEventListener('focusin', onOutside, true);
  window.addEventListener('resize', dismiss);
  window.addEventListener('blur', dismiss);
  cleanup(() => {
    window.removeEventListener('pointerdown', onOutside, true);
    window.removeEventListener('focusin', onOutside, true);
    window.removeEventListener('resize', dismiss);
    window.removeEventListener('blur', dismiss);
  });
});
</script>

<template>
  <button
    ref="trigger"
    type="button"
    class="shrink-0 mx-2.5 mt-2.5 mb-1 h-9 rounded-[10px] border-0 flex items-center transition-colors cursor-pointer text-[var(--text-primary)] hover:bg-[var(--dt-hover-row)] disabled:cursor-wait"
    :class="[compact ? 'justify-center gap-0.5' : 'px-2 gap-2', open ? 'bg-[var(--dt-hover-row)]' : 'bg-transparent']"
    :title="t('platforms.switch') + ' · ' + active.label"
    :aria-label="t('platforms.switch') + ' · ' + active.label"
    aria-haspopup="menu"
    :aria-expanded="open"
    :aria-controls="open ? 'desktop-platform-menu' : undefined"
    :disabled="store.switching"
    data-platform-switcher
    @click="open ? dismiss() : showMenu()"
    @keydown.down.stop.prevent="showMenu"
    @keydown.up.stop.prevent="showMenu"
    @keydown.space.stop
  >
    <span class="platform-icon" :class="active.tint"><Icon :icon="active.icon" /></span>
    <span v-if="!compact" class="flex-1 truncate text-left text-[13px] font-semibold">{{ active.label }}</span>
    <Icon :icon="iconSelector" class="shrink-0 text-[var(--text-secondary)]" :class="compact ? 'size-3' : 'size-4'" />
  </button>
  <Teleport to="body">
    <Transition name="dt-popover">
      <div
        v-if="open"
        id="desktop-platform-menu"
        ref="menu"
        role="menu"
        :aria-label="t('platforms.switch')"
        class="dt-popover fixed z-[140] w-[236px] rounded-[16px] p-1.5 select-none"
        :style="position"
        @keydown.stop="onMenuKey"
      >
        <div class="px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">{{ t('platforms.switch') }}</div>
        <button
          v-for="item in options"
          :key="item.id"
          type="button"
          role="menuitemradio"
          :aria-checked="item.id === active.id"
          tabindex="-1"
          class="flex items-center gap-2.5 w-full p-2 cursor-pointer rounded-[10px] border-0 bg-transparent text-left text-[var(--text-primary)] hover:bg-[var(--dt-hover-row)] focus-visible:bg-[var(--dt-selected-row)]"
          @click="select(item.id)"
        >
          <span class="platform-icon" :class="item.tint"><Icon :icon="item.icon" /></span>
          <span class="flex-1 min-w-0">
            <span class="block truncate text-[13px] font-semibold">{{ item.label }}</span>
            <span class="block truncate text-[11.5px] text-[var(--text-secondary)]">{{ item.detail }}</span>
          </span>
          <Icon v-if="item.id === active.id" :icon="iconCheck" class="size-4 shrink-0 am-accent-text" />
        </button>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.platform-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 22px;
  height: 22px;
  color: white;
  font-size: 18px;
  border-radius: 7px;
}
</style>
