import { shallowReactive } from 'vue';
import { fixCoverUrl, kugouApi } from '@/services/kugou/kugouEngine';
import { extractArtistRefsFromSong, resolveAlbumFromSong } from '@/services/playback/artistNavigation';
import type { AlbumSummary, ArtistSummary, ArtistDetail, Song, SongArtistRef } from '@/types/music';

export function artworkSources(url?: string, second?: string) {
  const urls = [url, second].filter((s): s is string => !!s).map(s => fixCoverUrl(s));
  const large = urls.map(s => s.replace(/(kugou\.com\/[^?#]*?\/)(?:120|150|200|240|400|480)\//i, (_, prefix) => prefix + '800/'));
  return [...new Set(large.flatMap((s, i) => [s, urls[i]]))];
}

// One request per artist within the open song sheet, shared with the picker
// and profile. Late responses only update the sheet that requested them.
function portrait(person: SongArtistRef) {
  const entry = shallowReactive({
    id: person.id && person.id !== '0' ? person.id : '',
    name: person.name, avatar: '', alternative: '', detail: null as ArtistDetail | null,
  });
  let pending: Promise<void> | undefined;
  let lookedUp = false;
  async function lookup() {
    if (lookedUp) return;
    lookedUp = true;
    const result = await kugouApi.resolveArtistByName(person.name).catch(() => null);
    if (!result) { lookedUp = false; return; }
    if (entry.id && result.id !== entry.id) return;
    entry.id = result.id;
    entry.alternative = result.avatar;
  }
  async function load() {
    if (pending) return pending;
    pending = (async () => {
      if (!entry.id) await lookup();
      if (!entry.id) return;
      const detail = await kugouApi.getArtistDetail(entry.id).catch(() => null);
      entry.detail = detail;
      entry.avatar = detail?.avatar || '';
      if (!entry.avatar && !entry.alternative) await lookup();
    })();
    try { await pending; } finally { if (!entry.detail) pending = undefined; }
  }
  return { entry, load, lookup };
}

export function songArtwork(song: Song) {
  const artists = extractArtistRefsFromSong(song).map(portrait);
  const album = shallowReactive({ name:song.album, image:song.coverUrl });
  let resolved: ReturnType<typeof resolveAlbumFromSong> | undefined;
  function resolve() {
    return resolved ??= resolveAlbumFromSong(song).then(value => {
      if (!value) resolved = undefined;
      return value;
    }).catch(() => { resolved = undefined; return null; });
  }
  void artists[0]?.load();
  void resolve().then(async value => {
    if (!value) return;
    album.name = value.albumName || album.name;
    album.image = value.albumCover || album.image;
    const cover = await kugouApi.getAlbumArtwork(value.albumId).catch(() => '');
    if (cover) album.image = cover;
  });
  return { song, artists, album, resolve };
}
export function albumArtwork(item: AlbumSummary) {
  return {
    song:{ artist:item.artist, coverUrl:item.coverUrl }, artists:[] as ReturnType<typeof portrait>[],
    album:shallowReactive({ name:item.name, image:item.coverUrl }),
    resolve:async () => ({ albumId:item.id, albumName:item.name, albumCover:item.coverUrl }),
  };
}
export function artistArtwork(item: ArtistSummary) {
  const artist = portrait(item);
  artist.entry.alternative = item.avatar;
  return {
    song:{ artist:item.name, coverUrl:item.avatar }, artists:[artist],
    album:shallowReactive({ name:'', image:'' }),
    resolve:async () => null,
  };
}
export type SongArtwork = ReturnType<typeof artistArtwork> | ReturnType<typeof songArtwork> | ReturnType<typeof albumArtwork>;
