//! A temporary, same-song source swap. The original decoder stays parked while
//! singing, so leaving the stage never requires another URL or another download.
use super::karaoke::KaraokeControl;
use super::*;
use tokio::sync::oneshot;
use tokio_util::sync::CancellationToken;

#[derive(serde::Deserialize)]
pub struct KaraokeSource {
    url: String,
    bytes: Option<u64>,
}

impl KaraokeSource {
    fn accepts(&self, media: &cache::FetchedTrackMedia) -> bool {
        // A truncated MKV can still have a valid duration and first frame pair.
        // Require at least one independent size and agreement from every source.
        media.full_response
            && !media.suspected_short_trial
            && media.content_length > 0
            && self.bytes.or(media.http_content_length) == Some(media.content_length)
            && media
                .http_content_length
                .is_none_or(|n| n == media.content_length)
    }
}

pub(super) struct KaraokeSession {
    id: u64,
    token: CancellationToken,
    control: Arc<DeckControl>,
    original: Option<MixerDeckSlot>,
}

impl Drop for KaraokeSession {
    fn drop(&mut self) {
        self.token.cancel();
        // The mixer owns the active deck (it may still be fading out). Stop
        // only the parked original or a preparation that was never installed.
        let parked = self
            .original
            .as_ref()
            .map(|d| &d.control)
            .unwrap_or(&self.control);
        parked.stop_flag.store(true, Ordering::Release);
    }
}

impl KaraokeSession {
    fn matches(&self, seq: u64, id: u64) -> bool {
        self.id == id && self.control.track_seq == seq
    }
}

// Called under the same lock as render_stereo_block. The song, queue item and
// completion callback do not change. A pending seek wins over the preload point.
fn swap_source(
    primary: &mut MixerDeckSlot,
    mut incoming: MixerDeckSlot,
    restoring: bool,
) -> MixerDeckSlot {
    let old = &primary.control;
    let new = &incoming.control;
    let playing = old.playing.swap(false, Ordering::AcqRel);
    let position = old.current_position_ms();
    let rate = old.output_sample_rate.load(Ordering::Acquire);
    new.repeat_one
        .store(old.repeat_one.load(Ordering::Acquire), Ordering::Release);
    let speed = old.speed_milli.load(Ordering::Acquire);
    let rate_changed = rate != new.output_sample_rate.load(Ordering::Acquire);
    let speed_changed = speed != new.speed_milli.swap(speed, Ordering::AcqRel);
    new.commit_output_sample_rate_change(rate);
    if restoring
        || rate_changed
        || speed_changed
        || position.abs_diff(new.current_position_ms()) > 80
    {
        new.request_seek(position);
    }
    new.playing.store(playing, Ordering::Release);
    incoming.envelope = DeckEnvelope::fade_in(18, rate);
    std::mem::swap(&mut primary.on_ended, &mut incoming.on_ended);
    std::mem::replace(primary, incoming)
}

impl AudioEngineState {
    pub(super) fn discard_karaoke(&self) {
        if let Ok(mut session) = self.karaoke_session.lock() {
            session.take();
        }
    }

    fn exit_karaoke(&self, seq: u64, id: u64) {
        let Ok(mut guard) = self.karaoke_session.lock() else {
            return;
        };
        if !guard.as_ref().is_some_and(|s| s.matches(seq, id)) {
            return;
        }
        let Some(mut session) = guard.take() else {
            return;
        };
        if session.original.is_none() {
            return;
        }
        let Ok(mut active) = self.active_control.lock() else {
            return;
        };
        let Ok(mut slots) = self.mixer.decks.lock() else {
            return;
        };
        let Some(primary) = slots.primary.as_mut() else {
            return;
        };
        if self.track_seq.load(Ordering::Acquire) != seq
            || !Arc::ptr_eq(&primary.control, &session.control)
        {
            return;
        }
        if let Some(original) = session.original.take() {
            let retired = swap_source(primary, original, true);
            *active = Some(primary.control.clone());
            let spec = primary.control.get_spec();
            drop(slots);
            drop(active);
            drop(retired);
            let _ = self.app.emit("echo-player://audio-spec", spec);
        }
    }

    async fn prepare_karaoke(
        &self,
        http: &HttpState,
        remote: &KaraokeSource,
        source: &Arc<DeckControl>,
        control: Arc<DeckControl>,
        session_id: u64,
        token: CancellationToken,
    ) -> Result<MixerDeckSlot, String> {
        // The Matroska seek index is at the end of the stream. Keep the
        // current source playing through the fetch and the first paired frame.
        let duration = source.duration_ms.load(Ordering::Relaxed);
        let client = http.client_for_downloads();
        let media = self
            .cache
            .fetch_or_get(&client, &remote.url, None, None, Some(duration))
            .await?;
        if !remote.accepts(&media) {
            return Err("K 歌音源不完整".into());
        }
        let start = source.current_position_ms();
        let rate = source.output_sample_rate.load(Ordering::Acquire);
        control.reset_timeline(start);
        // No mixer slot exists to acknowledge a flush at this point.
        control.output_sample_rate.store(rate, Ordering::Release);
        control.speed_milli.store(
            source.speed_milli.load(Ordering::Acquire),
            Ordering::Release,
        );
        let (prod, cons) = create_deck_ringbuf();
        let slot = MixerDeckSlot::new(cons, control.clone(), DeckEnvelope::unity(), None);
        let (tx, rx) = oneshot::channel();
        let app = self.app.clone();
        let seq = source.track_seq;
        thread::spawn(move || {
            let result = decode_file_into_deck(
                media.file.path(),
                None,
                start,
                rate,
                prod,
                control.clone(),
                move |_| {
                    let _ = tx.send(());
                },
                |_| {},
            );
            // Before readiness, dropping tx rejects the preparation. A later
            // failure should restore this song, not invalidate its FLAC cache.
            if result.is_err()
                && !token.is_cancelled()
                && control.karaoke.as_ref().is_some_and(|k| k.ready())
            {
                let _ = app.emit(
                    "echo-player://error",
                    serde_json::json!({
                        "code": "KARAOKE_DECODE_ERROR",
                        "message": "K 歌音轨解码中断",
                        "trackSeq": seq,
                        "sessionId": session_id,
                    }),
                );
            }
        });
        rx.await.map_err(|_| "当前歌曲没有可用的双音轨")?;
        Ok(slot)
    }
}

#[tauri::command]
pub async fn echo_player_start_karaoke(
    audio: State<'_, Arc<AudioEngineState>>,
    http: State<'_, HttpState>,
    track_seq: u64,
    session_id: u64,
    source: KaraokeSource,
    vocal: f32,
    accompaniment: f32,
) -> Result<(), String> {
    let remote = source;
    if remote.bytes == Some(0)
        || !url::Url::parse(&remote.url)
            .is_ok_and(|u| matches!(u.scheme(), "https" | "http") && u.has_host())
    {
        return Err("无效的 K 歌音源".into());
    }
    let token = CancellationToken::new();
    let stale = "曲目已切换";
    let (source, control) = {
        let mut state = audio.karaoke_session.lock().map_err(|_| stale)?;
        let source = audio
            .active_control
            .lock()
            .map_err(|_| stale)?
            .clone()
            .ok_or(stale)?;
        if state.is_some()
            || track_seq != audio.track_seq.load(Ordering::Acquire)
            || source.track_seq != track_seq
            || source.stop_flag.load(Ordering::Acquire)
            || source.ended_emitted.load(Ordering::Acquire)
        {
            return Err(stale.into());
        }
        let mut ctrl = audio.prepare_deck_control(
            track_seq,
            source.output_sample_rate.load(Ordering::Acquire),
            0,
            source.duration_ms.load(Ordering::Acquire),
            false,
        );
        Arc::get_mut(&mut ctrl).ok_or(stale)?.karaoke =
            Some(KaraokeControl::new(vocal, accompaniment));
        *state = Some(KaraokeSession {
            id: session_id,
            token: token.clone(),
            control: ctrl.clone(),
            original: None,
        });
        (source, ctrl)
    };

    let prepared = tokio::select! {
        _ = token.cancelled() => return Err(stale.into()),
        _ = tokio::time::sleep(Duration::from_secs(20)) => Err("准备 K 歌超时".into()),
        slot = audio.prepare_karaoke(&http, &remote, &source, control.clone(), session_id, token.clone()) => slot,
    };
    let mut guard = audio.karaoke_session.lock().map_err(|_| stale)?;
    let session = guard
        .as_mut()
        .filter(|s| Arc::ptr_eq(&s.control, &control))
        .ok_or(stale)?;
    let result = (|| {
        let incoming = prepared?;
        let mut active = audio.active_control.lock().map_err(|_| stale)?;
        let mut slots = audio.mixer.decks.lock().map_err(|_| stale)?;
        let primary = slots.primary.as_mut().ok_or(stale)?;
        if track_seq != audio.track_seq.load(Ordering::Acquire)
            || !Arc::ptr_eq(&source, &primary.control)
            || source.ended_emitted.load(Ordering::Acquire)
        {
            return Err(stale.to_owned());
        }
        session.original = Some(swap_source(primary, incoming, false));
        *active = Some(control.clone());
        Ok(())
    })();
    if result.is_err() {
        guard.take();
    } else {
        let _ = audio
            .app
            .emit("echo-player://audio-spec", control.get_spec());
    }
    result
}

#[tauri::command]
pub fn echo_player_set_karaoke_mix(
    audio: State<'_, Arc<AudioEngineState>>,
    track_seq: u64,
    session_id: u64,
    vocal: f32,
    accompaniment: f32,
) -> bool {
    let Ok(guard) = audio.karaoke_session.lock() else {
        return false;
    };
    let Some(session) = guard.as_ref().filter(|s| s.matches(track_seq, session_id)) else {
        return false;
    };
    if let Some(karaoke) = &session.control.karaoke {
        karaoke.set(vocal, accompaniment);
        return true;
    }
    false
}

#[tauri::command]
pub fn echo_player_exit_karaoke(
    audio: State<'_, Arc<AudioEngineState>>,
    track_seq: u64,
    session_id: u64,
) {
    audio.exit_karaoke(track_seq, session_id);
}

#[cfg(test)]
mod tests;
