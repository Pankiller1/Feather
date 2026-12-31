//! A held turntable reads the primary deck without consuming the decoder queue.
//! The audio callback does no seeking, allocation, file I/O or IPC.
use super::{decoder::decode_file_into_deck, AudioEngineState, DeckControl};
use ringbuf::traits::{Consumer, Observer, Split};
use ringbuf::{HeapCons, HeapRb};
use std::collections::VecDeque;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use tauri::State;

type Frame = [f32; 2];
const EXTRA_RATE: u32 = 44_100;

// Used only outside the already decoded interval, e.g. dragging backwards
// immediately after a seek. Read the same local/cached file and track. Never
// open another URL or consume bytes from the main progressive reader.
struct Window {
    ctrl: Arc<DeckControl>,
    pcm: HeapCons<f32>,
    start_ms: u64,
}

impl Drop for Window {
    fn drop(&mut self) {
        self.ctrl.stop_flag.store(true, Ordering::Release);
    }
}

impl Window {
    fn load(engine: &AudioEngineState, position: u64) -> Option<Self> {
        let file = engine.active_file.lock().ok()?.clone().or_else(|| {
            engine
                .active_stream
                .lock()
                .ok()?
                .as_ref()
                .map(|s| s.best_stable_path())
        })?;
        let index = *engine.active_audio_track_index.lock().ok()?;
        Self::from_file(file, index, position)
    }

    fn from_file(file: std::path::PathBuf, index: Option<i32>, position: u64) -> Option<Self> {
        let start_ms = position.saturating_sub(2_500);
        let (prod, pcm) = HeapRb::new(EXTRA_RATE as usize * 2 * 5).split();
        let mut ctrl = DeckControl::new(0, EXTRA_RATE);
        ctrl.preview_only = true;
        let ctrl = Arc::new(ctrl);
        ctrl.playing.store(true, Ordering::Release);
        ctrl.reset_timeline(start_ms);
        let worker = ctrl.clone();
        std::thread::Builder::new()
            .name("vinyl-preview".into())
            .spawn(move || {
                let _ = decode_file_into_deck(
                    &file,
                    index,
                    start_ms,
                    EXTRA_RATE,
                    prod,
                    worker,
                    |_| {},
                    |_| {},
                );
            })
            .ok()?;
        Some(Self {
            ctrl,
            pcm,
            start_ms,
        })
    }
}

// Both slices meet at the physical wrap point of a stereo ring. The producer
// can still be publishing the second channel of its last frame.
fn frame_at((a, b): (&[f32], &[f32]), index: usize) -> Option<Frame> {
    let i = index.checked_mul(2)?;
    let s = if i < a.len() {
        a.get(i..)?
    } else {
        b.get(i - a.len()..)?
    };
    Some([*s.first()?, *s.get(1)?])
}

fn interpolate(a: Frame, b: Frame, fraction: f32) -> Frame {
    [
        a[0] + (b[0] - a[0]) * fraction,
        a[1] + (b[1] - a[1]) * fraction,
    ]
}

#[derive(Default)]
struct Cursor {
    origin_ms: f64,
    target_ms: f64,
    position_ms: f64,
    velocity: f64,
    gain: f32,
    idle_frames: usize,
    extra: Option<Window>,
}

pub(super) struct Vinyl {
    history: VecDeque<Frame>,
    cursor: Cursor,
}

impl Vinyl {
    pub fn new(rate: u32) -> Self {
        Self {
            history: VecDeque::with_capacity(rate.min(96_000) as usize * 3),
            cursor: Cursor::default(),
        }
    }

    #[inline]
    pub fn remember(&mut self, frame: Frame) {
        if self.history.len() == self.history.capacity() {
            self.history.pop_front();
        }
        self.history.push_back(frame);
    }

    pub fn clear_history(&mut self) {
        self.history.clear();
    }

    fn hold(&mut self, position_ms: u64) {
        let ms = position_ms as f64;
        self.cursor = Cursor {
            origin_ms: ms,
            target_ms: ms,
            position_ms: ms,
            ..Default::default()
        };
    }

    fn move_to(&mut self, position_ms: u64, control: &DeckControl, future: usize) -> bool {
        let c = &mut self.cursor;
        c.idle_frames = 0;
        let target = position_ms as f64;
        if c.target_ms == target {
            return false;
        }
        let direction = (target - c.target_ms).signum();
        c.target_ms = target;
        let ms_per_frame = control.speed_milli.load(Ordering::Relaxed) as f64
            / control.output_sample_rate.load(Ordering::Relaxed) as f64;
        let lookahead = (target + direction * 450.).max(0.);
        if lookahead.min(target) >= c.origin_ms - self.history.len() as f64 * ms_per_frame
            && lookahead.max(target) < c.origin_ms + future as f64 * ms_per_frame
        {
            return false;
        }
        !c.extra.as_ref().is_some_and(|w| {
            lookahead >= w.start_ms as f64 && lookahead < w.start_ms as f64 + 4_950.
        })
    }

    pub fn render(
        &mut self,
        control: &DeckControl,
        consumer: &HeapCons<f32>,
        out: &mut [f32],
    ) -> usize {
        let rate = control.output_sample_rate.load(Ordering::Relaxed) as f64;
        let frames_per_ms = rate / control.speed_milli.load(Ordering::Relaxed) as f64;
        let c = &mut self.cursor;
        // The UI renews a stationary hold. A killed webview cannot mute playback forever.
        c.idle_frames += out.len() / 2;
        if c.idle_frames > rate as usize * 3 {
            control.vinyl_id.store(0, Ordering::Release);
            if let Some(window) = &c.extra {
                window.ctrl.stop_flag.store(true, Ordering::Release);
            }
            return 0;
        }
        if (c.target_ms - c.position_ms).abs() < 0.01 && c.gain == 0. {
            return 0;
        }
        let ahead = consumer.as_slices();
        let history = &self.history;
        let sample = |i: isize| {
            if i < 0 {
                history
                    .len()
                    .checked_sub(i.unsigned_abs())
                    .and_then(|p| history.get(p).copied())
            } else {
                frame_at(ahead, i as usize)
            }
        };
        let extra = c.extra.as_ref().map(|w| {
            (
                w.ctrl.timeline_base_ms.load(Ordering::Acquire) as f64,
                w.pcm.as_slices(),
            )
        });
        // Critically damped tracking interpolates infrequent pointer events at
        // device rate. The signed slope changes pitch and direction together.
        let dt = 1_000. / rate;
        let ramp = (dt / 3.) as f32;
        let mut rendered = 0;
        for (i, stereo) in out.chunks_exact_mut(2).enumerate() {
            let error = c.target_ms - c.position_ms;
            if error.abs() > 240. {
                // Skip a missed batch rather than replaying a delayed gesture.
                c.position_ms = c.target_ms - error.signum() * 60.;
                c.gain = 0.;
            }
            c.velocity += ((c.target_ms - c.position_ms) / 12. - 2. * c.velocity) * (dt / 12.);
            c.velocity = c.velocity.clamp(-8., 8.);
            c.position_ms += c.velocity * dt;
            let desired = (c.velocity.abs() * 24.).min(1.) as f32;
            c.gain += (desired - c.gain).clamp(-ramp, ramp);
            if c.velocity.abs() < 0.001 && (c.target_ms - c.position_ms).abs() < 0.01 {
                c.position_ms = c.target_ms;
                c.velocity = 0.;
                c.gain = 0.;
                break;
            }
            let offset = (c.position_ms - c.origin_ms) * frames_per_ms;
            let k = offset.floor() as isize;
            let pair = sample(k)
                .zip(sample(k + 1))
                .map(|(a, b)| interpolate(a, b, (offset - k as f64) as f32))
                .or_else(|| {
                    let (base, data) = extra?;
                    let p = (c.position_ms - base) * EXTRA_RATE as f64 / 1_000.;
                    if p < 0. {
                        return None;
                    }
                    let j = p as usize;
                    Some(interpolate(
                        frame_at(data, j)?,
                        frame_at(data, j + 1)?,
                        p.fract() as f32,
                    ))
                });
            if let Some([l, r]) = pair {
                stereo[0] = l * c.gain;
                stereo[1] = r * c.gain;
                rendered = i + 1;
            } else {
                c.gain = 0.;
            }
        }
        rendered
    }
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Action {
    Hold,
    Move,
    Release,
}

#[tauri::command]
pub fn echo_player_vinyl(
    audio: State<'_, Arc<AudioEngineState>>,
    track_seq: u64,
    session_id: u64,
    action: Action,
    position_ms: u64,
) -> bool {
    if session_id == 0 || audio.track_seq.load(Ordering::Acquire) != track_seq {
        return false;
    }
    let Ok(mut decks) = audio.mixer.decks.lock() else {
        return false;
    };
    let Some(slot) = decks.primary.as_mut() else {
        return false;
    };
    let ctrl = &slot.control;
    if ctrl.track_seq != track_seq
        || ctrl.karaoke.is_some()
        || ctrl.stop_flag.load(Ordering::Acquire)
    {
        return false;
    }
    let id = ctrl.vinyl_id.load(Ordering::Acquire);
    match action {
        Action::Hold => {
            if ctrl.ended_emitted.load(Ordering::Acquire) {
                return false;
            }
            slot.vinyl.hold(position_ms);
            ctrl.vinyl_id.store(session_id, Ordering::Release);
            if let Some(old) = decks.fading_out.take() {
                old.control.playing.store(false, Ordering::Relaxed);
                old.control.stop_flag.store(true, Ordering::Release);
            }
        }
        Action::Move if id == session_id => {
            if slot
                .vinyl
                .move_to(position_ms, ctrl, slot.consumer.occupied_len() / 2)
            {
                drop(decks);
                let window = Window::load(&audio, position_ms);
                let Ok(mut decks) = audio.mixer.decks.lock() else {
                    return false;
                };
                let Some(slot) = decks.primary.as_mut() else {
                    return false;
                };
                if slot.control.track_seq != track_seq
                    || slot.control.vinyl_id.load(Ordering::Acquire) != session_id
                {
                    return false;
                }
                slot.vinyl.cursor.extra = window;
            }
        }
        Action::Release if id == session_id || id == 0 => {
            ctrl.vinyl_id.store(0, Ordering::Release);
            slot.vinyl.cursor = Cursor::default();
        }
        _ => return false,
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::mixer::{DeckEnvelope, MixerDeckSlot, MixerSharedState};
    use ringbuf::traits::Producer;

    #[test]
    fn signed_velocity_reads_stereo_in_both_directions_without_consuming_samples() {
        let ctrl = DeckControl::new(5, 8000);
        let mut deck = Vinyl::new(8000);
        let (mut writer, ahead) = HeapRb::new(8000).split();
        for i in -4000..4000 {
            let left = i as f32 / 4000.;
            if i < 0 {
                deck.remember([left, -left]);
            } else {
                writer.push_slice(&[left, -left]);
            }
        }
        let mut scratch = |ms| {
            deck.hold(1000);
            let mut block = [0.; 640];
            assert_eq!(deck.render(&ctrl, &ahead, &mut block), 0);
            deck.move_to(ms, &ctrl, 4000);
            assert_eq!(deck.render(&ctrl, &ahead, &mut block), 320);
            assert!(block.chunks_exact(2).all(|frame| frame[0] == -frame[1]));
            assert_eq!(ahead.occupied_len(), 8000);
            block[638]
        };
        let slow = scratch(1040);
        let fast = scratch(1080);
        let reverse = scratch(920);
        assert!(slow > 0.05 && fast > slow * 1.9);
        assert!((fast + reverse).abs() < 0.0001);
        // Settling at a fixed position must not sustain a DC sample.
        deck.render(&ctrl, &ahead, &mut [0.; 4000]);
        assert_eq!(deck.render(&ctrl, &ahead, &mut [0.; 128]), 0);
        assert_eq!(deck.cursor.position_ms, 920.);
    }

    #[test]
    fn hold_freezes_clock_and_decoder_across_ring_wrap_then_seek_flushes_history() {
        let mixer = MixerSharedState::new(8000);
        let ctrl = Arc::new(DeckControl::new(5, 8000));
        ctrl.playing.store(true, Ordering::Release);
        let (mut writer, reader) = HeapRb::new(1600).split();
        writer.push_slice(&[0.25; 1600]);
        mixer.decks.lock().unwrap().primary = Some(MixerDeckSlot::new(
            reader,
            ctrl.clone(),
            DeckEnvelope::unity(),
            None,
        ));
        assert_eq!(mixer.render_stereo_block(&mut [0.; 1440]), 720);
        assert_eq!(writer.push_slice(&[0.5; 1440]), 1440);
        {
            let mut slots = mixer.decks.lock().unwrap();
            let slot = slots.primary.as_mut().unwrap();
            ctrl.vinyl_id.store(42, Ordering::Release);
            slot.vinyl.hold(90);
            slot.vinyl.move_to(150, &ctrl, 800);
        }
        let mut block = [0.; 640];
        assert_eq!(mixer.render_stereo_block(&mut block), 320);
        assert!(block[638] > 0.);
        assert_eq!(ctrl.current_position_ms(), 90);
        assert_eq!(writer.occupied_len(), 1600);
        ctrl.vinyl_id.store(0, Ordering::Release);
        mixer.render_stereo_block(&mut block);
        assert_eq!(ctrl.current_position_ms(), 130);
        ctrl.vinyl_id.store(43, Ordering::Release);
        ctrl.request_seek(20);
        mixer.render_stereo_block(&mut block);
        assert_eq!(ctrl.vinyl_id.load(Ordering::Acquire), 0);
        assert_eq!(ctrl.current_position_ms(), 20);
        assert_eq!(writer.occupied_len(), 0);
        assert!(mixer
            .decks
            .lock()
            .unwrap()
            .primary
            .as_ref()
            .unwrap()
            .vinyl
            .history
            .is_empty());
    }

    #[test]
    fn missing_audio_is_silent_and_an_abandoned_hold_expires() {
        let ctrl = DeckControl::new(5, 8000);
        let mut deck = Vinyl::new(8000);
        let (_, ahead) = HeapRb::new(20).split();
        ctrl.vinyl_id.store(2, Ordering::Release);
        deck.hold(200);
        assert!(deck.move_to(100, &ctrl, 0));
        for _ in 0..2 {
            assert_eq!(deck.render(&ctrl, &ahead, &mut [0.; 24000]), 0);
            assert_eq!(ctrl.vinyl_id.load(Ordering::Acquire), 2);
            assert!(!deck.move_to(100, &ctrl, 0));
        }
        for _ in 0..4 {
            deck.render(&ctrl, &ahead, &mut [0.; 16000]);
        }
        assert_eq!(ctrl.vinyl_id.load(Ordering::Acquire), 0);
    }

    #[test]
    fn cached_preview_fills_a_bounded_window_and_the_decoder_exits() {
        use std::{io::Write, time::Duration};
        // Local synthetic PCM fixture. No audio device or network.
        let path = std::env::temp_dir().join(format!("vinyl-{}.wav", rand::random::<u64>()));
        let data_len = 8_000u32 * 8 * 2;
        let mut bytes = b"RIFF".to_vec();
        bytes.extend((data_len + 36).to_le_bytes());
        bytes.extend(b"WAVEfmt \x10\0\0\0\x01\0\x01\0");
        bytes.extend(8000_u32.to_le_bytes());
        bytes.extend(16000_u32.to_le_bytes());
        bytes.extend(b"\x02\0\x10\0data");
        bytes.extend(data_len.to_le_bytes());
        bytes.resize(44 + data_len as usize, 32);
        std::fs::File::create_new(&path)
            .unwrap()
            .write_all(&bytes)
            .unwrap();
        let window = Window::from_file(path.clone(), None, 3500).unwrap();
        for _ in 0..300 {
            if Arc::strong_count(&window.ctrl) == 1 {
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        std::fs::remove_file(path).unwrap();
        assert_eq!(Arc::strong_count(&window.ctrl), 1);
        assert!(window.pcm.occupied_len() > EXTRA_RATE as usize * 9);
        let ctrl = DeckControl::new(5, 8000);
        let mut deck = Vinyl::new(8000);
        let (_, ahead) = HeapRb::new(20).split();
        deck.hold(7000);
        deck.cursor.extra = Some(window);
        assert!(!deck.move_to(3500, &ctrl, 0));
        let mut block = [0.; 128];
        assert_eq!(deck.render(&ctrl, &ahead, &mut block), 64);
        assert!(block[126] > 0.2);
    }
}
