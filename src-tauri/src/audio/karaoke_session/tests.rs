//! Silent end-to-end fixtures, no files, device, account or network involved.
use super::*;
use std::io::Cursor;
use std::time::Instant;

#[test]
fn missing_catalogue_size_requires_a_full_response_with_exact_content_length() {
    let source: KaraokeSource =
        serde_json::from_str(r#"{"url":"https://example.invalid/song.mkv"}"#).unwrap();
    assert_eq!(source.bytes, None);
    let mut media = cache::FetchedTrackMedia {
        file: PlaybackFile::existing(PathBuf::new()),
        content_length: 4096,
        http_content_length: Some(4096),
        full_response: true,
        from_cache: false,
        suspected_short_trial: false,
    };
    assert!(source.accepts(&media));
    media.full_response = false;
    assert!(!source.accepts(&media));
    media.full_response = true;
    media.suspected_short_trial = true;
    assert!(!source.accepts(&media));
    media.suspected_short_trial = false;
    for header in [None, Some(0), Some(4095), Some(4097)] {
        media.http_content_length = header;
        assert!(!source.accepts(&media));
    }

    let mut source = KaraokeSource {
        bytes: Some(4096),
        ..source
    };
    assert!(!source.accepts(&media)); // Conflicting HTTP and catalogue lengths.
    media.http_content_length = None;
    assert!(source.accepts(&media));
    media.http_content_length = Some(4096);
    assert!(source.accepts(&media));
    for declared in [0, 4095, 4097] {
        source.bytes = Some(declared);
        assert!(!source.accepts(&media));
    }
    source.bytes = None;
    media.content_length = 0;
    media.http_content_length = Some(0);
    assert!(!source.accepts(&media));
}

fn element(id: &[u8], data: &[u8]) -> Vec<u8> {
    let size = (0x10000000u32 | data.len() as u32).to_be_bytes();
    [id, &size, data].concat()
}

// Four seconds of silent MPEG-1 layer III frames, interleaved in Matroska.
// Include a cue so a seek in either direction exercises the MKV demuxer.
fn mkv(tracks: u8, skew: i16) -> Vec<u8> {
    let ebml = element(
        &[0x1a, 0x45, 0xdf, 0xa3],
        &element(&[0x42, 0x82], b"matroska"),
    );
    let info = element(
        &[0x15, 0x49, 0xa9, 0x66],
        &[
            element(&[0x2a, 0xd7, 0xb1], &1_000_000u32.to_be_bytes()),
            element(&[0x44, 0x89], &4_023f64.to_be_bytes()),
        ]
        .concat(),
    );
    let mut entries = Vec::new();
    for id in 1..=tracks {
        let audio = element(
            &[0xe1],
            &[
                element(&[0x9f], &[2]),
                element(&[0xb5], &44_100f64.to_be_bytes()),
            ]
            .concat(),
        );
        entries.extend(element(
            &[0xae],
            &[
                element(&[0xd7], &[id]),
                element(&[0x73, 0xc5], &[id]),
                element(&[0x83], &[2]),
                element(&[0x86], b"A_MPEG/L3"),
                audio,
            ]
            .concat(),
        ));
    }
    let headers = element(&[0x16, 0x54, 0xae, 0x6b], &entries);
    let cue = |offset: u32| {
        element(
            &[0x1c, 0x53, 0xbb, 0x6b],
            &element(
                &[0xbb],
                &[
                    element(&[0xb3], &[0]),
                    element(
                        &[0xb7],
                        &[
                            element(&[0xf7], &[1]),
                            element(&[0xf1], &offset.to_be_bytes()),
                        ]
                        .concat(),
                    ),
                ]
                .concat(),
            ),
        )
    };
    let offset = info.len() + headers.len() + cue(0).len();
    let mut body = element(&[0xe7], &[0]);
    for i in 0..154 {
        let at = (i * 11520 + 220) / 441;
        for id in 1..=tracks {
            let ts = at as i16 + if id == 2 { skew } else { 0 };
            let mut block = vec![0x80 | id];
            block.extend(ts.to_be_bytes());
            block.extend([0x80, 0xff, 0xfb, 0xb0, 0x64]);
            block.resize(4 + 626, 0);
            body.extend(element(&[0xa3], &block));
        }
    }
    let cluster = element(&[0x1f, 0x43, 0xb6, 0x75], &body);
    let segment = element(
        &[0x18, 0x53, 0x80, 0x67],
        &[info, headers, cue(offset as u32), cluster].concat(),
    );
    [ebml, segment].concat()
}

fn control() -> Arc<DeckControl> {
    let mut c = DeckControl::new(7, 48_000);
    c.karaoke = Some(KaraokeControl::new(0.3, 1.0));
    c.duration_ms.store(4_000, Ordering::Release);
    Arc::new(c)
}

#[test]
fn rejects_fake_mkv_missing_or_misaligned_tracks_before_activation() {
    for (data, duration) in [
        (b"not a Matroska file".to_vec(), 4_000),
        (mkv(1, 0), 4_000),
        (mkv(2, 35), 4_000),
        (mkv(2, 0), 200_000),
    ] {
        let ctrl = control();
        ctrl.duration_ms.store(duration, Ordering::Release);
        let (tx, _rx) = create_deck_ringbuf();
        let result = decode_source_into_deck(
            Box::new(Cursor::new(data)),
            None,
            None,
            None,
            0,
            48_000,
            tx,
            ctrl.clone(),
            |_| panic!("unexpected activation"),
            |_| {},
        );
        assert!(result.is_err());
        assert!(!ctrl.karaoke.as_ref().unwrap().ready());
    }
}

#[test]
fn dual_mp3_prepares_paused_seeks_and_plays_to_end_in_memory() {
    let ctrl = control();
    let (prod, cons) = create_deck_ringbuf();
    let (tx, rx) = mpsc::channel();
    let mixer = MixerSharedState::new(48_000);
    let deck = MixerDeckSlot::new(cons, ctrl.clone(), DeckEnvelope::unity(), None);
    mixer.decks.lock().unwrap().primary = Some(deck);
    let worker = ctrl.clone();
    let handle = thread::spawn(move || {
        decode_source_into_deck(
            Box::new(Cursor::new(mkv(2, 0))),
            None,
            None,
            None,
            1_100,
            48_000,
            prod,
            worker,
            move |spec| {
                let _ = tx.send(spec);
            },
            |msg| eprintln!("{msg}"),
        )
    });
    let spec = rx.recv_timeout(Duration::from_secs(3)).unwrap();
    assert_eq!(spec.sample_rate, 44_100);
    assert_eq!(spec.channels, 2);
    assert!(ctrl.karaoke.as_ref().unwrap().ready());
    let mut pcm = [0f32; 2048];
    assert_eq!(mixer.render_stereo_block(&mut pcm), 0);
    assert_eq!(ctrl.current_position_ms(), 1_100);

    ctrl.request_seek(400);
    ctrl.playing.store(true, Ordering::Release);
    let deadline = Instant::now() + Duration::from_secs(4);
    let mut frames = 0;
    while !ctrl.ended_emitted.load(Ordering::Acquire) && Instant::now() < deadline {
        let n = mixer.render_stereo_block(&mut pcm);
        frames += n;
        assert!(pcm.iter().all(|s| *s == 0.));
        if n == 0 {
            thread::sleep(Duration::from_millis(1));
        }
    }
    ctrl.stop_flag.store(true, Ordering::Release);
    handle.join().unwrap().unwrap();
    assert!(ctrl.ended_emitted.load(Ordering::Acquire));
    assert!((173_000..=174_500).contains(&frames), "rendered {frames}");
}

#[test]
fn returning_to_parked_original_preserves_progress_and_pause_state() {
    let original = Arc::new(DeckControl::new(7, 48_000));
    let dual = control();
    let mut primary = MixerDeckSlot::new(
        create_deck_ringbuf().1,
        original.clone(),
        DeckEnvelope::unity(),
        Some(Box::new(|| {})),
    );
    let incoming = MixerDeckSlot::new(
        create_deck_ringbuf().1,
        dual.clone(),
        DeckEnvelope::unity(),
        None,
    );
    original.playing.store(true, Ordering::Release);
    original.reset_timeline(1000);
    dual.reset_timeline(1000);
    let parked = swap_source(&mut primary, incoming, false);
    assert!(!original.playing.load(Ordering::Acquire));
    assert!(dual.playing.load(Ordering::Acquire));
    assert!(primary.on_ended.is_some());
    dual.playing.store(false, Ordering::Release);
    dual.reset_timeline(3500);
    dual.speed_milli.store(1250, Ordering::Release);
    let retired = swap_source(&mut primary, parked, true);
    assert!(retired.on_ended.is_none());
    assert!(primary.on_ended.is_some());
    assert!(Arc::ptr_eq(&primary.control, &original));
    assert_eq!(original.seek_request_ms.load(Ordering::Acquire), 3500);
    assert_eq!(original.speed_milli.load(Ordering::Acquire), 1250);
    assert!(!original.playing.load(Ordering::Acquire));
}
