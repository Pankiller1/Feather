import { computed, ref, shallowRef, watch } from 'vue';
import { defineStore } from 'pinia';
import { echoSystem } from '@/native/echoSystem';
import { isDesktopRuntime } from '@/platform/runtime';
import { useStatsStore } from '@/stores/stats';
import type { EffectiveLocale } from '@/i18n';
import { chat, cleanSettings, defaults, type AiSettings, type Feature } from './client';
import type { Direction } from './director';
import type { Reading } from './reading';

const CREDENTIAL = 'desktop.ai.service.v1';
const ARCHIVE = 'desktop.ai.archive.v1';
interface Archive {
  directions: Record<string, Direction>;
  issues: Record<string, Reading>;
  echo?: Reading;
}
function empty(): Archive { return { directions: {}, issues: {} }; }

export const useIntelligence = defineStore('desktopIntelligence', () => {
  const stats = useStatsStore();
  const settings = shallowRef<AiSettings>({ ...defaults });
  const ready = ref(false);
  const hasKey = ref(false);
  const archive = shallowRef(empty());
  const busy = ref<Partial<Record<Feature, boolean>>>({});
  const cacheSize = computed(() => Object.keys(archive.value.directions).length +
    Object.keys(archive.value.issues).length + Number(!!archive.value.echo));
  // Credentials stay out of Pinia state, diagnostics and settings exports.
  let secret = '';
  let revision = 0;
  let writes = Promise.resolve();
  let loading = Promise.resolve();
  const archiveKey = computed(() => ARCHIVE + stats.archiveScope);

  function configure(config: AiSettings, key: string) {
    secret = key;
    hasKey.value = !!secret;
    revision++;
    busy.value = {};
    settings.value = config;
  }

  async function hydrate() {
    const stored = await echoSystem.kvGetJson<Partial<AiSettings> & { key?: string }>(CREDENTIAL, {});
    try {
      configure(cleanSettings(stored), isDesktopRuntime() && typeof stored.key === 'string' ? stored.key : '');
    } catch { configure({ ...defaults }, ''); }
    ready.value = true;
  }
  watch([archiveKey, () => settings.value.enabled], ([key, enabled], _, onCleanup) => {
    revision++;
    busy.value = {};
    archive.value = empty();
    let current = true;
    onCleanup(() => { current = false; });
    loading = writes.then(async () => {
      if (!enabled || !current) return;
      const cached = await echoSystem.kvGetJson<Archive>(key, empty());
      if (current && cached?.directions && cached?.issues) archive.value = cached;
    });
  }, { flush: 'sync' });
  void hydrate();

  function credentials(draft: AiSettings, entered: string, remove = false) {
    const config = cleanSettings(draft);
    // Never forward a saved key to a newly entered endpoint.
    const key = remove ? '' : entered.trim() || (settings.value.base === config.base ? secret : '');
    if (/[\r\n]/.test(key)) throw new Error('key');
    return { config, key };
  }

  async function save(draft: AiSettings, entered: string, remove = false) {
    const { config, key } = credentials(draft, entered, remove);
    if (remove) config.enabled = false;
    if (config.enabled && new URL(config.base).hostname === 'opencode.ai' && !key) throw new Error('key');
    await echoSystem.kvSetJson(CREDENTIAL, isDesktopRuntime() ? { ...config, key } : config)
      .catch(() => { throw new Error('storage'); });
    configure(config, key);
  }

  async function test(draft: AiSettings, entered: string, remove = false) {
    const { config, key } = credentials(draft, entered, remove);
    const result = await chat(config, key, 'en', 'Return exactly {"ok":true} for a connection test.', {});
    if (result.ok !== true) throw new Error('format');
  }

  async function persist(value: Archive) {
    const key = archiveKey.value;
    archive.value = value;
    const write = writes.then(() => echoSystem.kvSetJson(key, value));
    writes = write.catch(() => {});
    await write.catch(() => { throw new Error('storage'); });
  }

  async function clear() {
    revision++;
    busy.value = {};
    await persist(empty());
  }

  async function generate(
    feature: Feature, locale: EffectiveLocale, task: string, input: unknown,
    apply: (current: Archive, output: Record<string, unknown>) => Archive,
  ) {
    if (busy.value[feature] || !settings.value.enabled || !settings.value[feature]) return;
    const request = revision;
    busy.value[feature] = true;
    try {
      const result = await chat(settings.value, secret, locale, task, input);
      await loading;
      if (revision === request) await persist(apply(archive.value, result));
    } finally {
      if (request === revision) busy.value[feature] = false;
    }
  }

  async function removeDirection(id: string) {
    const directions = { ...archive.value.directions };
    delete directions[id];
    await persist({ ...archive.value, directions });
  }

  return { settings, hasKey, ready, archive, busy, cacheSize, save, test, generate, removeDirection, clear };
});
