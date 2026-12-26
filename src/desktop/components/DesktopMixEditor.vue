<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { Icon } from '@iconify/vue';
import iconX from '@iconify/icons-tabler/x';
import iconPlus from '@iconify/icons-tabler/plus';
import { useUiStore } from '@/stores/ui';
import { useI18n } from '@/i18n';
import { useDesktopText } from '../desktopText';
import { useDesktopMixesStore, type SavedMix } from '../desktopMixesStore';
import { mixFields, mixOrders, resolveMix, validRecipe, type MixField, type MixCandidate, type MixRecipe, type MixRule } from '../smartMixes';

const props = defineProps<{ edit?: SavedMix; template?: MixRecipe; pool: MixCandidate[]; now: Date }>();
const emit = defineEmits<{ close: []; saved: [id: string] }>();
const mixes = useDesktopMixesStore();
const ui = useUiStore();
const { t } = useI18n();
const tr = useDesktopText();
const nameInput = ref<HTMLInputElement>();
const name = ref(props.edit?.name || '');
const busy = ref(false);
const renaming = props.edit?.kind === 'saved';
const initial = props.edit?.kind === 'smart' ? props.edit.recipe : props.template;
const recipe = ref<MixRecipe>(initial ? JSON.parse(JSON.stringify(initial)) :
  { match: 'all', rules: [{ field: 'liked' }], order: 'recent', limit: 0 });
const valid = computed(() => renaming || validRecipe(recipe.value));
const sample = computed(() => renaming ? [] : resolveMix(props.pool, recipe.value, props.now));
const fieldNames = computed(() => ({
  liked: tr('已喜欢','已喜歡','Liked'),
  lossless: tr('本地无损','本機無損','Local lossless'),
  unheard: tr('尚未有效播放','尚未有效播放','Never played'),
  night: tr('深夜听过','深夜聽過','Played at night'),
  anniversary: tr('去年同月听过','去年同月聽過','This month last year'),
  weekly: tr('近 7 天播放至少','近 7 天播放至少','Plays in 7 days ≥'),
  plays: tr('累计播放至少','累計播放至少','Total plays ≥'),
  idle: tr('未听天数至少','未聽天數至少','Days since last play ≥'),
  artist: tr('歌手包含','歌手包含','Artist contains'),
  album: tr('专辑包含','專輯包含','Album contains'),
  title: tr('歌名包含','歌名包含','Title contains'),
}));
const orderNames = computed(() => ({
  recent: tr('最近播放','最近播放','Recently played'),
  oldest: tr('最久未听','最久未聽','Least recent'),
  plays: tr('播放次数','播放次數','Most played'),
  weekly: tr('近 7 天播放次数','近 7 天播放次數','Most played in 7 days'),
  night: tr('深夜播放次数','深夜播放次數','Most played at night'),
  title: tr('歌名','歌名','Title'),
}));
function changeField(rule: MixRule, e: Event) {
  rule.field = (e.target as HTMLSelectElement).value as MixField;
  if (['weekly', 'idle', 'plays'].includes(rule.field)) rule.value = rule.field === 'idle' ? 30 : 1;
  else delete rule.value;
}
async function save() {
  if (!name.value.trim() || !valid.value || busy.value) return;
  busy.value = true;
  try {
    if (renaming && props.edit) {
      await mixes.rename(props.edit.id, name.value);
      emit('saved', props.edit.id);
    } else {
      const id = await mixes.saveRecipe(name.value, recipe.value, props.edit?.id);
      emit('saved', id);
    }
  } catch {
    ui.showToast(tr('未能保存，请重试','未能儲存，請重試','Could not save playlist. Try again.'));
  } finally {
    busy.value = false;
  }
}
const previousFocus = document.activeElement;
function keepFocus(event: KeyboardEvent) {
  const fields = (event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('input:enabled, select:enabled, button:enabled');
  const first = fields[0], last = fields[fields.length - 1];
  if (document.activeElement === (event.shiftKey ? first : last)) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }
}
onMounted(() => nextTick(() => nameInput.value?.select()));
onUnmounted(() => {
  if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
});
</script>

<template>
  <Teleport to="body">
    <div class="mix-overlay" @click.self="!busy && emit('close')" @keydown.stop @keydown.esc.prevent="!busy && emit('close')">
      <form class="mix-editor dt-popover dt-scroll" role="dialog" aria-modal="true" aria-labelledby="mix-title" @keydown.tab="keepFocus" @submit.prevent="save">
        <h2 id="mix-title" class="dt-apple-section-title">
          {{ renaming ? tr('重命名歌单','重新命名播放列表','Rename playlist') : edit ? tr('编辑规则','編輯規則','Edit rules') : tr('新建智能歌单','新增智慧型播放列表','New Smart Playlist') }}
        </h2>
        <input ref="nameInput" v-model="name" class="mix-name" maxlength="80" required
          :aria-label="tr('歌单名称','播放列表名稱','Playlist name')" :placeholder="tr('歌单名称','播放列表名稱','Playlist name')" />
        <template v-if="!renaming">
          <div class="editor-line">
            <select v-model="recipe.match" :aria-label="tr('匹配方式','符合方式','Rule matching')">
              <option value="all">{{ tr('符合全部条件','符合全部條件','Match all rules') }}</option>
              <option value="any">{{ tr('符合任一条件','符合任一條件','Match any rule') }}</option>
            </select>
            <button type="button" class="dt-ghost-btn am-accent-text ml-auto" @click="recipe.rules.push({ field: 'artist' })">
              <Icon :icon="iconPlus" />{{ tr('添加条件','加入條件','Add rule') }}
            </button>
          </div>
          <div v-for="(rule, i) in recipe.rules" :key="i" class="editor-line">
            <select :value="rule.field" :aria-label="tr('条件','條件','Rule') + (i+1)" @change="changeField(rule, $event)">
              <option v-for="field in mixFields" :key="field" :value="field">{{ fieldNames[field] }}</option>
            </select>
            <input v-if="['title','artist','album'].includes(rule.field)" v-model="rule.value" class="flex-1" :aria-label="fieldNames[rule.field]" required :placeholder="tr('关键词','關鍵字','Keyword')" />
            <template v-if="['weekly','idle','plays'].includes(rule.field)">
              <input v-model.number="rule.value" type="number" min="1" required :aria-label="fieldNames[rule.field]" class="w-20" />
              {{ rule.field === 'idle' ? tr('天','天','days') : tr('次','次','plays') }}
            </template>
            <button v-if="recipe.rules.length > 1" class="dt-ghost-btn ml-auto" type="button" :aria-label="t('common.delete')" @click="recipe.rules.splice(i, 1)">
              <Icon :icon="iconX" />
            </button>
          </div>
          <div class="editor-line sort-line">
            <label>{{ tr('排序','排序','Sort by') }}
              <select v-model="recipe.order">
                <option v-for="order in mixOrders" :key="order" :value="order">{{ orderNames[order] }}</option>
              </select>
            </label>
            <label>{{ tr('最多曲目数','最多曲目數','Limit') }}
              <input v-model.number="recipe.limit" class="w-20" type="number" min="0" required />
              {{ tr('0 不限','0 不限','0 for all') }}
            </label>
          </div>
          <div class="preview" aria-live="polite">
            <b>{{ valid ? t('common.totalSongs',{ count: sample.length }) : tr('请补全条件','請補全條件','Complete the rules') }}</b>
            <span v-if="sample.length" class="truncate">{{ sample.slice(0,3).map(s => s.title).join(' · ') }}</span>
            <span v-else>{{ tr('符合条件的歌曲会自动加入','符合條件的歌曲會自動加入','Matching songs appear automatically') }}</span>
          </div>
        </template>
        <footer class="editor-line justify-end">
          <button type="button" class="dt-ghost-btn" :disabled="busy" @click="emit('close')">{{ t('common.cancel') }}</button>
          <button type="submit" class="mix-submit" :disabled="!valid || !name.trim() || busy">{{ tr('保存','儲存','Save') }}</button>
        </footer>
      </form>
    </div>
  </Teleport>
</template>

<style scoped>
.mix-overlay { position:fixed; inset:0; z-index:200; display:grid; place-items:center; background:#11131d59; }
.mix-editor { width:min(490px,94vw); max-height:90vh; border-radius:20px; padding:24px; color:var(--text-primary); font-size:13px; }
.mix-editor input,.mix-editor select { min-width:0; border:1px solid var(--hairline); background:var(--bg-subtle); color:var(--text-primary); height:34px; padding:0 10px; border-radius:8px; }
.mix-editor input:focus,.mix-editor select:focus-visible { outline:2px solid var(--accent); }
.mix-editor .mix-name { width:100%; margin:18px 0 10px; font-size:14px; }
.editor-line,.editor-line label { display:flex; gap:8px; align-items:center; }
.editor-line { margin-top:10px; }
.sort-line { flex-wrap:wrap; justify-content:space-between; padding-top:16px; margin-top:16px; border-top:1px solid var(--hairline); }
.preview { display:flex; gap:10px; color:var(--text-secondary); margin:18px 0; }
.preview b { color:var(--accent); flex-shrink:0; }
.mix-submit { padding:8px 24px; border-radius:9px; color:var(--accent-fg); background:var(--accent); cursor:pointer; }
.mix-submit:disabled { opacity:.45; cursor:default; }
</style>
