import { computed, ref, shallowRef, watch } from 'vue';
import { defineStore } from 'pinia';
import { echoSystem } from '@/native/echoSystem';
import { nativeHttpCancel } from '@/native/echoHttp';
import { getScopeRevision } from '@/services/providers/context';
import type { Song } from '@/types/music';
import { isDesktopRuntime } from '@/platform/runtime';
import { useStatsStore } from '@/stores/stats';
import type { EffectiveLocale } from '@/i18n';
import { chat, cleanSettings, defaults, newSessionId, normalizeBase, providerFor, type AiSettings, type Feature, type MusicTool } from './client';
import { loadCatalog } from './modelCatalog';
import { parseTranslations, translationTask, type TranslationRow, type Translations } from './translation';
import type { Reading } from './reading';

const CREDENTIAL = 'desktop.ai.service.v1';
const ARCHIVE = 'desktop.ai.archive.v1';
export interface MusicSource {
  name: string;
  songs: Song[];
  playlistId?: string;
  total?: number;
}
interface Archive {
  translations: Record<string, Translations>;
  issues: Record<string, Reading>;
  echo?: Reading;
}
function empty(): Archive { return { translations: {}, issues: {} }; }

export const useIntelligence = defineStore('desktopIntelligence', () => {
  const stats = useStatsStore();
  const settings = shallowRef<AiSettings>({ ...defaults });
  const ready = ref(false);
  const hasKey = ref(false);
  const archive = shallowRef(empty());
  const busy = ref<Partial<Record<Feature, boolean>>>({});
  const assistant = shallowRef<{ feature: MusicTool; prompt: string; source?: MusicSource }>();
  const pending = new Map<MusicTool, string>();
  const cacheSize = computed(() => Object.keys(archive.value.translations).length +
    Object.keys(archive.value.issues).length + Number(!!archive.value.echo));
  // Credentials stay out of Pinia state, diagnostics and settings exports.
  let secret = '';
  let revision = 0;
  let writes = Promise.resolve();
  let loading = Promise.resolve();
  const archiveKey = computed(() => ARCHIVE + stats.archiveScope);

  // Reuse a random Go session for retries of the same track, period or test.
  // No account IDs, listening keys or questions go into the header.
  const sessions = new Map<Feature | 'test', { topic: string; id: string }>();
  function session(config: AiSettings, feature: Feature | 'test', topic: string) {
    if (providerFor(config.base) !== 'go') return;
    const previous = sessions.get(feature);
    if (previous?.topic === topic) return previous.id;
    const id = newSessionId();
    sessions.set(feature, { topic, id });
    return id;
  }

  function cancelTool(feature: MusicTool) {
    const id = pending.get(feature);
    if (id) void nativeHttpCancel(id).catch(() => {});
    pending.delete(feature);
    sessions.delete(feature);
    busy.value[feature] = false;
  }

  function closeAssistant() {
    cancelTool('listen');
    cancelTool('organizer');
    assistant.value = undefined;
  }

  function openAssistant(feature: MusicTool, prompt = '', source?: MusicSource) {
    if (!settings.value.enabled || !settings.value[feature]) return;
    closeAssistant();
    assistant.value = { feature, prompt, source };
  }
  watch(getScopeRevision, closeAssistant, { flush: 'sync' });

  // Requests for the interactive tools stay ephemeral. Only an explicit save
  // creates a playlist, never a copy of the prompt or the imported text.
  async function ask(feature: MusicTool, locale: EffectiveLocale, task: string, input: unknown) {
    if (!settings.value.enabled || !settings.value[feature] || busy.value[feature]) throw new Error('unavailable');
    const id = newSessionId();
    pending.set(feature, id);
    busy.value[feature] = true;
    const current = () => pending.get(feature) === id;
    try {
      const result = await chat(settings.value, secret, locale, task, input, session(settings.value, feature, ''), id);
      if (!current()) throw new Error('cancelled');
      return result;
    } catch (error) {
      // Native cancellation can surface as a network failure.
      if (!current()) throw new Error('cancelled');
      throw error;
    } finally {
      if (current()) {
        pending.delete(feature);
        busy.value[feature] = false;
      }
    }
  }

  function configure(config: AiSettings, key: string) {
    closeAssistant();
    sessions.clear();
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
    closeAssistant();
    sessions.clear();
    revision++;
    busy.value = {};
    archive.value = empty();
    let current = true;
    onCleanup(() => { current = false; });
    loading = writes.then(async () => {
      if (!enabled || !current) return;
      const cached = await echoSystem.kvGetJson<Archive>(key, empty());
      if (current && cached?.issues) archive.value = {
        translations: cached.translations ?? {}, issues: cached.issues, echo: cached.echo,
      };
    });
  }, { flush: 'sync' });
  void hydrate();

  function keyFor(base: string, entered: string, remove: boolean) {
    // Never forward a saved key to a newly entered endpoint.
    const key = remove ? '' : entered.trim() || (settings.value.base === base ? secret : '');
    if (/[\r\n]/.test(key)) throw new Error('key');
    return key;
  }

  async function listModels(input: string, entered: string, remove: boolean, refresh = false) {
    const base = normalizeBase(input);
    const key = providerFor(base) === 'custom' ? keyFor(base, entered, remove) : '';
    return loadCatalog(base, key, refresh);
  }

  function credentials(draft: AiSettings, entered: string, remove = false) {
    const config = cleanSettings(draft);
    return { config, key: keyFor(config.base, entered, remove) };
  }

  async function commitSettings(config: AiSettings, key: string) {
    await echoSystem.kvSetJson(CREDENTIAL, isDesktopRuntime() ? { ...config, key } : config)
      .catch(() => { throw new Error('storage'); });
    configure(config, key);
  }

  async function save(draft: AiSettings, entered: string, remove = false) {
    const { config, key } = credentials(draft, entered, remove);
    if (remove) config.enabled = false;
    if (config.enabled && new URL(config.base).hostname === 'opencode.ai' && !key) throw new Error('key');
    await commitSettings(config, key);
  }

  async function setSwitch(field: Feature | 'enabled', checked: boolean) {
    // Only activating the service requires a key. Other switches can be changed
    // even after a browser restart, when the session key is no longer available.
    if (field === 'enabled' && checked) return save({ ...settings.value, enabled: true }, '');
    await commitSettings({ ...settings.value, [field]: checked }, secret);
  }

  async function test(draft: AiSettings, entered: string, remove = false) {
    const { config, key } = credentials(draft, entered, remove);
    const result = await chat(config, key, 'en', 'Return exactly {"ok":true} for a connection test.', {},
      session(config, 'test', config.model));
    if (result.ok !== true) throw new Error('format');
  }

  async function persist(value: Archive) {
    const key = archiveKey.value;
    const previous = archive.value;
    archive.value = value;
    const write = writes.then(() => echoSystem.kvSetJson(key, value));
    writes = write.catch(() => {});
    await write.catch(() => {
      if (archive.value === value) archive.value = previous;
      throw new Error('storage');
    });
  }

  async function clear() {
    closeAssistant();
    sessions.clear();
    revision++;
    busy.value = {};
    await persist(empty());
  }

  async function generate(
    feature: 'echo' | 'magazine', locale: EffectiveLocale, task: string, input: unknown,
    apply: (current: Archive, output: Record<string, unknown>) => Archive,
    topic = '',
  ) {
    if (busy.value[feature] || !settings.value.enabled || !settings.value[feature]) return;
    const request = revision;
    busy.value[feature] = true;
    try {
      const result = await chat(settings.value, secret, locale, task, input, session(settings.value, feature, topic));
      await loading;
      if (revision === request) await persist(apply(archive.value, result));
    } finally {
      if (request === revision) busy.value[feature] = false;
    }
  }

  async function translateLyrics(id: string, locale: EffectiveLocale, rows: TranslationRow[]) {
    if (!settings.value.enabled || !settings.value.translation || busy.value.translation || !rows.length) return;
    const request = revision;
    const scope = getScopeRevision();
    const current = () => revision === request && scope === getScopeRevision();
    busy.value.translation = true;
    try {
      await loading;
      const result: Translations = {};
      for (let i = 0; i < rows.length; i += 40) {
        if (!current()) return;
        const batch = rows.slice(i, i + 40);
        const output = await chat(settings.value, secret, locale, translationTask, { lines: batch },
          session(settings.value, 'translation', id));
        if (!current()) return;
        Object.assign(result, parseTranslations(output, batch));
      }
      const translations = { ...archive.value.translations, [id]: { ...archive.value.translations[id], ...result } };
      await persist({ ...archive.value, translations });
      return current();
    } finally {
      if (revision === request) busy.value.translation = false;
    }
  }

  async function removeTranslation(id: string) {
    const translations = { ...archive.value.translations };
    delete translations[id];
    await persist({ ...archive.value, translations });
  }

  return { settings, hasKey, ready, archive, busy, cacheSize, listModels, save, setSwitch, test, generate, translateLyrics, removeTranslation, clear,
    assistant, openAssistant, closeAssistant, cancelTool, ask };
});
