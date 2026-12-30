<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef } from 'vue';
import { Icon } from '@iconify/vue';
import iconAdjust from '@iconify/icons-tabler/adjustments-horizontal';
import { useI18n } from '@/i18n';
import { useUiStore } from '@/stores/ui';
import { useNeteaseStore } from '@/stores/netease';
import { getScopeRevision } from '@/services/providers/context';
import { dailyCategories, saveCategory, type DailyCategory } from '@/services/netease/discovery';
import { useDesktopText } from '../desktopText';

const emit = defineEmits<{ saved: [] }>();
const { t } = useI18n();
const tr = useDesktopText();
const ui = useUiStore();
const account = useNeteaseStore();
const scope = getScopeRevision();
let disposed = false;
onScopeDispose(() => { disposed = true; });
const current = () => !disposed && scope === getScopeRevision() && account.loggedIn;
const open = ref(false);
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const categories = shallowRef<DailyCategory[]>([]);
const chosen = ref('');
const category = computed(() => categories.value.find(group => group.id === chosen.value));
const tags = ref<string[]>([]);

function select(group: DailyCategory) {
  chosen.value = group.id;
  tags.value = group.tags.filter(tag => tag.selected).map(tag => tag.id);
}
function toggle(id: string) {
  tags.value = tags.value.includes(id) ? tags.value.filter(key => key !== id) : [...tags.value, id];
}

async function edit() {
  if (!current() || loading.value || saving.value) return;
  open.value = true;
  error.value = '';
  loading.value = true;
  categories.value = [];
  try {
    const groups = await dailyCategories();
    if (!current()) return;
    categories.value = groups;
    select(groups.find(item => item.selected) ?? groups[0]);
  } catch {
    error.value = tr('暂时无法获取风格选项', '暫時無法取得風格選項', 'Style options are unavailable.');
  } finally {
    loading.value = false;
  }
}

async function save() {
  if (!current() || saving.value || !category.value || !tags.value.length) return;
  saving.value = true;
  error.value = '';
  try {
    await saveCategory(category.value, tags.value);
    if (!current()) return;
    open.value = false;
    ui.showToast(tr('已保存到网易云音乐', '已儲存到網易雲音樂', 'Preferences saved to NetEase.'));
    emit('saved');
  } catch {
    error.value = tr('保存失败，请重试', '儲存失敗，請重試', 'Couldn’t save preferences. Try again.');
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="mb-4" @keydown.space.stop>
    <button type="button" class="inline-flex items-center gap-1.5 am-accent-text" :aria-expanded="open"
            :disabled="saving" @click="open ? open = false : edit()">
      <Icon :icon="iconAdjust" class="size-4" />{{ tr('调整推荐偏好', '調整推薦偏好', 'Edit recommendations') }}
    </button>
    <div v-if="open" class="panel mt-2 rounded-2xl p-4 space-y-3" :aria-busy="loading || saving">
      <div v-if="loading" role="status">{{ t('common.loading') }}</div>
      <template v-if="categories.length">
        <div class="flex flex-wrap gap-2 items-center">
          <span>{{ tr('场景', '情境', 'Scene') }}</span>
          <button type="button" v-for="group in categories" :key="group.id" :aria-pressed="group.id === chosen"
                  :disabled="saving" @click="select(group)">{{ group.name }}</button>
        </div>
        <div class="flex flex-wrap gap-2 items-center">
          <span>{{ tr('风格', '風格', 'Style') }}</span>
          <button type="button" v-for="tag in category?.tags" :key="tag.id" :aria-pressed="tags.includes(tag.id)"
                  :disabled="saving || (tags.length >= 32 && !tags.includes(tag.id))" @click="toggle(tag.id)">{{ tag.name }}</button>
        </div>
        <div class="flex flex-wrap gap-2 items-center justify-end">
          <span class="mr-auto text-[12px]">{{ tr('保存后将更新当前网易云账号的日推偏好', '儲存後將更新目前網易雲帳號的日推偏好', 'Changes apply to your NetEase account.') }}</span>
          <button type="button" :disabled="saving" @click="open = false">{{ t('common.cancel') }}</button>
          <button type="button" class="save" :disabled="saving || !tags.length" @click="save">
            {{ saving ? t('common.loading') : tr('保存并刷新', '儲存並重新整理', 'Save and refresh') }}
          </button>
        </div>
      </template>
      <div v-if="error" role="alert">{{ error }} <button v-if="!categories.length" type="button" @click="edit">{{ t('common.retry') }}</button></div>
    </div>
  </div>
</template>

<style scoped>
.panel { color: var(--text-secondary); background: var(--bg-subtle); font-size: 13px; }
button { border: 0; background: transparent; cursor: pointer; font-size: 13px; font-weight: 500; }
.panel button { padding: 6px 13px; border-radius: 999px; background: var(--dt-glass-pill-bg); color: var(--text-primary); }
.panel button[aria-pressed=true], .panel .save { background: var(--accent); color: var(--accent-fg); }
button:enabled:hover { filter: brightness(1.1); }
button:disabled { opacity: .55; cursor: default; }
</style>
