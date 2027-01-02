import { describe, expect, it } from 'vitest';
import { orderedTracks, phoneSortMode, playlistBaseOrder, selectSort } from '@/phone/playlistSort';
import { normalizePlaylistTrack } from '@/services/kugou/kugouEngine';
import { createPinia } from 'pinia';
import { useSettingsStore } from '@/stores/settings';
import { albumArtwork, artistArtwork } from '@/phone/songArtwork';
import { mergeCloudPlaylistsWithPendingGuards } from '@/stores/playlists';
import type { PlaylistSummary, Song } from '@/types/music';

const rows = [['C','B'],['B','A'],['A','C']].map(([title, artist], i):Song => ({
  id:String(i), title, artist, hash:'', album:'', coverUrl:'', duration:60, addedAt:10 + i,
}));

describe('phone playlist order', () => {
  it('changes field and direction independently without mutating the source', () => {
    for (const [mode, expected] of Object.entries({
      'default:asc':'CBA', 'default:desc':'ABC', 'title:asc':'ABC', 'title:desc':'CBA',
      'artist:asc':'BCA', 'artist:desc':'ACB',
    })) {
      expect(orderedTracks(rows, phoneSortMode(mode)).songs.map(t => t.title).join('')).toBe(expected);
    }
    expect(rows.map(t => t.title).join('')).toBe('CBA');
    expect(selectSort(phoneSortMode('title:desc'),'artist')).toEqual({field:'artist',direction:'desc'});
    expect(selectSort(phoneSortMode('artist:desc'),'asc')).toEqual({field:'artist',direction:'asc'});
    expect(phoneSortMode('constructor:bad')).toEqual(phoneSortMode(null));
  });

  it('honors server position zero, ties and missing metadata across pages', () => {
    const manual = [2,'0',0].map((sort,i) => normalizePlaylistTrack({sort,collecttime:i+1,filename:'A'+i}));
    expect(playlistBaseOrder(manual,true)).toEqual([manual[2],manual[1],manual[0]]);
    for (const sort of [undefined, null, '', false, -1]) {
      const partial = [...manual,normalizePlaylistTrack({sort})];
      expect(playlistBaseOrder(partial,false)).toEqual(partial);
      expect(playlistBaseOrder(partial,true)).toEqual([...partial].reverse());
    }
  });

  it('builds the first offset of each group in either direction, keeping ties stable', () => {
    const songs = ['周杰伦','单依纯','单依纯','《重庆》','Éva','9','あい','방탄','Zara','桜'].map((artist,i) =>
      ({...rows[0],artist,id:String(i)}));
    const asc = orderedTracks(songs,phoneSortMode('artist:asc'));
    expect(asc.groups.map(g => g.label)).toEqual(['A','B','C','E','S','Z','#']);
    expect(asc.groups.map(g => g.index)).toEqual([0,1,2,3,4,7,9]);
    const desc = orderedTracks(songs,phoneSortMode('artist:desc'));
    expect(desc.groups.map(g => g.label)).toEqual(['#','Z','S','E','C','B','A']);
    expect(desc.songs.filter(s => s.artist === '单依纯').map(s => s.id)).toEqual(['1','2']);
    expect(orderedTracks(songs,phoneSortMode(null)).groups).toEqual([]);
    expect(orderedTracks(songs,phoneSortMode('title:asc')).groups).toEqual([]);
  });

  it('interleaves pinyin and Latin spelling and folds common foreign names', () => {
    const songs = ['华晨宇','Hello','Борис','Γιάννης','عمر','Ｌｏｖｅ','Han','花'].map(title => ({...rows[0],title}));
    const result = orderedTracks(songs,phoneSortMode('title:asc'));
    expect(result.groups.map(g => g.label)).toEqual(['A','B','G','H','L']);
    expect(result.songs.slice(3,7).map(t => t.title)).toEqual(['Han','Hello','花','华晨宇']);
  });
});

describe('phone album navigation and cloud reconciliation', () => {
  const album: PlaylistSummary = {
    id:'album:42', name:'A', collectedAlbumId:'42', globalCollectionId:'', isOwner:false, trackCount:8, coverUrl:'a.jpg',
  };
  const own = { ...album, id:'7', listId:'7', collectedAlbumId:undefined, isOwner:true };
  const synced = { ...album, id:'555', listId:'555', coverUrl:'' };
  it('uses the catalog id even when the collection has its own wrapper id', async () => {
    const target = albumArtwork({ id:synced.collectedAlbumId!, name:'A', coverUrl:'a.jpg', artist:'B' });
    expect((await target.resolve()).albumId).toBe('42');
  });
  it('keeps the local cover, matches the remote album and leaves same-named playlists intact', () => {
    const guards = { created:[{playlist:album,expiresAt:900}], deleted:[], counts:{} };
    expect(mergeCloudPlaylistsWithPendingGuards([own], guards, 50)).toEqual([album,own]);
    expect(mergeCloudPlaylistsWithPendingGuards([own,synced], guards, 100)).toEqual([own,{...synced,coverUrl:'a.jpg'}]);
    expect(mergeCloudPlaylistsWithPendingGuards([own,synced], {
      created:[], deleted:[{id:'555',listId:'555',expiresAt:900}], counts:{},
    }, 110)).toEqual([own]);
  });
});


describe('phone library sections', () => {
  it('defaults to both sections and restores separate visibility choices', async () => {
    const settings = useSettingsStore(createPinia());
    expect(settings.exportSnapshot()).toMatchObject({ phoneShowArtists:true, phoneShowAlbums:true });
    settings.phoneShowAlbums = false;
    const restored = useSettingsStore(createPinia());
    await restored.importSnapshot(settings.exportSnapshot());
    expect(restored.exportSnapshot()).toMatchObject({ phoneShowArtists:true, phoneShowAlbums:false });
    await restored.importSnapshot({ phoneShowArtists:false });
    expect(restored.exportSnapshot()).toMatchObject({ phoneShowArtists:false, phoneShowAlbums:false });
  });

  it('opens a followed artist directly by catalog ID even with a shared stage name', () => {
    const target = artistArtwork({ id:'42', name:'Star', avatar:'artist.jpg', songCount:1, albumCount:2, fansCount:3 });
    expect(target.artists).toHaveLength(1);
    expect(target.artists[0].entry).toMatchObject({ id:'42', name:'Star', alternative:'artist.jpg' });
  });
});
