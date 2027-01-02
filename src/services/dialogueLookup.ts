import { nativeHttpRequest } from '@/native/echoHttp';
import { echoSystem } from '@/native/echoSystem';
import type { ParsedLyrics, Song } from '@/types/music';
import { alignDialogue, type DialoguePlan } from '@/utils/dialogueAlignment';
import { dialogueArtists, lineKey, prepareDialogue, type DialogueLine } from '@/utils/dialogueStage';
import { downloadKugouLyrics, parseLrcText } from './playback/krcParser';
import { rankLyrics } from './playback/kugouLyricSelection';
import { isDirectAudioUri } from './playback/urlResolver';
import { canUseKugou, getScopeRevision, scopedKey } from './providers/context';

async function kugouPlan(song: Song, names: string[], lines: DialogueLine[], current: () => boolean) {
  // Search by Chinese names first: some tagged editions are absent from
  // results for the full bilingual artist credit.
  const short = names.map(n => n.match(/\p{Script=Han}{2,}/u)?.[0] ?? n).join('、');
  const seen = new Set<string>();
  let best: DialoguePlan = {};
  for (const artist of new Set([short, names.join('、')])) {
    if (!current() || seen.size >= 3) break;
    const params = new URLSearchParams({
      keyword: `${artist} - ${song.title}`, ver: '1', man: 'yes', client: 'pc',
      duration: String(Math.round(song.duration * 1000)),
    });
    const response = await nativeHttpRequest({
      method: 'GET', url: `https://lyrics.kugou.com/search?${params}`, callTimeoutMs: 4000,
    });
    const rows = JSON.parse(response.body)?.candidates;
    for (const row of [...rankLyrics(rows, song, true), ...rankLyrics(rows, { ...song, artist }, true)]) {
      if (!current() || seen.size >= 3) break;
      if (seen.has(String(row.id))) continue;
      seen.add(String(row.id));
      const extra = await downloadKugouLyrics(row);
      if (!extra || !current()) continue;
      const plan = alignDialogue(lines, prepareDialogue(extra.lines, song));
      if (Object.keys(plan).length > Object.keys(best).length) best = plan;
      if (Object.keys(best).length >= lines.length * .8) return best;
    }
  }
  return best;
}

export async function lookupDialogue(song: Song, lyrics: ParsedLyrics, lines: DialogueLine[], track: string,
  active: () => boolean): Promise<DialoguePlan> {
  const names = dialogueArtists(song);
  if (!track || !lines.length || lines.every(l => l.tagged)) return {};
  // NetEase's original LRC and YRC come from the very same response.
  if (lyrics.source === 'netease' && lyrics.dialogueLrc) {
    return alignDialogue(lines, prepareDialogue(parseLrcText(lyrics.dialogueLrc).lines, song));
  }
  if (names.length !== 2 || !canUseKugou() || song.platform === 'netease' || !song.duration ||
      !song.title || song.isCloudTrack || song.localFilePath || isDirectAudioUri(song.resolvedUrl) ||
      !['kugou-krc', 'kugou-lrc'].includes(lyrics.source)) return {};

  const revision = getScopeRevision();
  const current = () => active() && getScopeRevision() === revision;
  // Version against both text and word clock. Only persist positions and
  // roles, separately from editable assignments and their backup.
  const signature = lineKey(0, JSON.stringify([names, lines.map(l =>
    [l.roleKey, l.words?.map(w => [w.startMs, w.text.length])])]));
  const key = scopedKey('dialogue.auto.v1:' + track);
  const cached = await echoSystem.kvGetJson<{ signature: string; plan: DialoguePlan } | null>(key, null).catch(() => null);
  if (!current()) return {};
  if (cached?.signature === signature && cached.plan) return cached.plan;
  const plan = await kugouPlan(song, names, lines, current);
  if (!current()) return {};
  if (Object.keys(plan).length) await echoSystem.kvSetJson(key, { signature, plan }).catch(() => {});
  return current() ? plan : {};
}
