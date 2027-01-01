//! KuGou's magic_acappella MKVs store two parallel stereo streams, backing first.
//! Keep both stems separate all the way through the deck buffer. Mixing upstream
//! of that buffer would delay a slider change by several seconds.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};

use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{Decoder, DecoderOptions, CODEC_TYPE_MP3};
use symphonia::core::formats::{Packet, Track};

pub struct KaraokeControl {
    // One atomic update for a preset changing both gains at once.
    gains: AtomicU64,
    ready: AtomicBool,
    // Ring position of the first frame of the upcoming repeat. A producer
    // can reach EOF seconds before the callback actually plays the last note.
    loop_start: AtomicUsize,
}

impl KaraokeControl {
    pub fn new(vocal: f32, accompaniment: f32) -> Self {
        let control = Self {
            gains: AtomicU64::new(0),
            ready: AtomicBool::new(false),
            loop_start: AtomicUsize::new(usize::MAX),
        };
        control.set(vocal, accompaniment);
        control
    }

    pub fn set(&self, vocal: f32, accompaniment: f32) {
        fn gain(value: f32) -> u64 {
            if value.is_finite() {
                value.clamp(0., 1.).to_bits() as u64
            } else {
                0
            }
        }
        self.gains
            .store(gain(vocal) << 32 | gain(accompaniment), Ordering::Relaxed);
    }

    pub fn ready(&self) -> bool {
        self.ready.load(Ordering::Acquire)
    }

    pub fn mark_ready(&self) {
        self.ready.store(true, Ordering::Release);
    }

    pub fn queue_loop(&self, write_index: usize) -> bool {
        self.loop_start
            .compare_exchange(usize::MAX, write_index, Ordering::AcqRel, Ordering::Acquire)
            .is_ok()
    }

    pub fn clear_loop(&self) {
        self.loop_start.store(usize::MAX, Ordering::Release);
    }

    pub fn has_queued_loop(&self) -> bool {
        self.loop_start.load(Ordering::Acquire) != usize::MAX
    }

    /// Called once per render block. Ring indices wrap at twice the capacity.
    pub fn loop_frames(
        &self,
        read_index: usize,
        capacity: usize,
        block_frames: usize,
    ) -> Option<usize> {
        let start = self.loop_start.load(Ordering::Acquire);
        if start == usize::MAX {
            return None;
        }
        let modulus = 2 * capacity;
        let distance = (read_index + modulus - start) % modulus;
        if distance == 0 || distance > block_frames * 4 {
            return None;
        }
        self.clear_loop();
        Some(distance / 4)
    }

    fn levels(&self) -> [f32; 2] {
        let bits = self.gains.load(Ordering::Relaxed);
        [
            f32::from_bits(bits as u32),
            f32::from_bits((bits >> 32) as u32),
        ]
    }
}

/// A short gain ramp avoids clicks when toggling a preset or releasing V.
pub struct StemFader {
    current: [f32; 2],
    target: [f32; 2],
    remaining: u32,
}

impl StemFader {
    pub fn new(control: &KaraokeControl) -> Self {
        let current = control.levels();
        Self {
            current,
            target: current,
            remaining: 0,
        }
    }

    #[inline]
    pub fn mix(&mut self, control: &KaraokeControl, frame: [f32; 4]) -> (f32, f32) {
        let target = control.levels();
        if self.target != target {
            self.target = target;
            self.remaining = 192;
        }
        if self.remaining > 0 {
            for (gain, target) in self.current.iter_mut().zip(self.target) {
                *gain += (target - *gain) / self.remaining as f32;
            }
            self.remaining -= 1;
        }
        let [backing, vocal] = self.current;
        (
            frame[0] * backing + frame[2] * vocal,
            frame[1] * backing + frame[3] * vocal,
        )
    }
}

/// Decode the second track alongside the main decoder. Pair packets by PTS,
/// allowing bounded reordering, and never play a single unmatched stem.
pub struct VocalDecoder {
    vocal_id: u32,
    sample_rate: u32,
    decoder: Box<dyn Decoder>,
    pending: VecDeque<Packet>,
    samples: Option<SampleBuffer<f32>>,
    after_seek: bool,
}

impl VocalDecoder {
    pub fn new(tracks: &[Track]) -> Result<Self, String> {
        let [backing, vocal] = tracks else {
            return Err("K 歌需要独立的伴奏和人声两条音轨".into());
        };
        let a = &backing.codec_params;
        let v = &vocal.codec_params;
        if backing.id == vocal.id
            || a.codec != CODEC_TYPE_MP3
            || a.codec != v.codec
            || a.sample_rate.is_none()
            || a.sample_rate != v.sample_rate
            || a.time_base.is_none()
            || a.time_base != v.time_base
        {
            return Err("K 歌音轨格式不匹配，无法同步播放".into());
        }
        let decoder = symphonia::default::get_codecs()
            .make(v, &DecoderOptions::default())
            .map_err(|e| format!("K 歌人声解码器初始化失败: {e}"))?;
        Ok(Self {
            vocal_id: vocal.id,
            sample_rate: a.sample_rate.unwrap(),
            decoder,
            pending: VecDeque::new(),
            samples: None,
            after_seek: false,
        })
    }

    pub fn reset(&mut self) {
        self.decoder.reset();
        self.pending.clear();
        self.after_seek = true;
    }

    pub fn has_unpaired_packets(&self) -> bool {
        !self.pending.is_empty()
    }

    fn pair(&mut self, packet: Packet) -> Result<Option<(Packet, Packet)>, String> {
        if let Some(first) = self.pending.front() {
            if first.track_id() != packet.track_id() {
                if first.ts() != packet.ts() {
                    // Seeking the backing track can land between packets of one pair.
                    // Discard just that unmatched packet before locking to a common PTS.
                    if !self.after_seek {
                        return Err("K 歌伴奏与人声时间戳不一致".into());
                    }
                    self.after_seek = false;
                    if first.ts() > packet.ts() {
                        return Ok(None);
                    }
                    self.pending.pop_front();
                    return self.pair(packet);
                }
                self.after_seek = false;
                let other = self.pending.pop_front().unwrap();
                return Ok(Some(if packet.track_id() == self.vocal_id {
                    (other, packet)
                } else {
                    (packet, other)
                }));
            }
        }
        if self.pending.len() >= 32 {
            return Err("K 歌音轨不完整，缺少对应的伴奏或人声".into());
        }
        self.pending.push_back(packet);
        Ok(None)
    }

    pub fn push(&mut self, packet: Packet) -> Result<Option<(Packet, &[f32])>, String> {
        let Some((backing, vocal)) = self.pair(packet)? else {
            return Ok(None);
        };
        let pcm = self
            .decoder
            .decode(&vocal)
            .map_err(|e| format!("K 歌人声解码失败: {e}"))?;
        let spec = *pcm.spec();
        if spec.channels.count() != 2 || spec.rate != self.sample_rate {
            return Err("K 歌人声轨采样率或声道数不匹配".into());
        }
        if self
            .samples
            .as_ref()
            .is_none_or(|b| b.capacity() < pcm.capacity() * 2)
        {
            self.samples = Some(SampleBuffer::new(pcm.capacity() as u64, spec));
        }
        let samples = self.samples.as_mut().unwrap();
        samples.copy_interleaved_ref(pcm);
        Ok(Some((backing, samples.samples())))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use symphonia::core::codecs::CodecParameters;
    use symphonia::core::units::TimeBase;

    fn track(id: u32, rate: u32) -> Track {
        let mut params = CodecParameters::new();
        params
            .for_codec(CODEC_TYPE_MP3)
            .with_sample_rate(rate)
            .with_time_base(TimeBase::new(1, 1000));
        Track::new(id, params)
    }

    fn packet(id: u32, pts: u64) -> Packet {
        Packet::new_from_slice(id, pts, 26, &[])
    }

    #[test]
    fn rejects_missing_or_incompatible_stems() {
        assert!(VocalDecoder::new(&[track(1, 44_100)]).is_err());
        assert!(VocalDecoder::new(&[track(1, 44_100), track(2, 48_000)]).is_err());
        assert!(VocalDecoder::new(&[track(1, 44_100), track(1, 44_100)]).is_err());
    }

    #[test]
    fn pairs_matching_timestamps_in_either_order_and_relocks_after_seek() {
        let mut decoder = VocalDecoder::new(&[track(5, 44_100), track(9, 44_100)]).unwrap();
        assert!(decoder.pair(packet(9, 0)).unwrap().is_none());
        assert!(decoder.pair(packet(9, 26)).unwrap().is_none());
        let (a, v) = decoder.pair(packet(5, 0)).unwrap().unwrap();
        assert_eq!((a.track_id(), v.track_id(), a.ts(), v.ts()), (5, 9, 0, 0));
        assert!(decoder.pair(packet(5, 52)).is_err());

        decoder.reset();
        assert!(!decoder.has_unpaired_packets());
        assert!(decoder.pair(packet(5, 1000)).unwrap().is_none());
        assert!(decoder.pair(packet(9, 1026)).unwrap().is_none());
        let (a, v) = decoder.pair(packet(5, 1026)).unwrap().unwrap();
        assert_eq!((a.ts(), v.ts()), (1026, 1026));
        assert!(!decoder.has_unpaired_packets());
        assert!(decoder.pair(packet(5, 1052)).unwrap().is_none());
        assert!(decoder.pair(packet(9, 1053)).is_err());
    }

    #[test]
    fn bounds_pending_packets_when_one_stem_stops_arriving() {
        let mut decoder = VocalDecoder::new(&[track(1, 44_100), track(2, 44_100)]).unwrap();
        for i in 0..32 {
            assert!(decoder.pair(packet(1, i * 26)).unwrap().is_none());
        }
        assert!(decoder.pair(packet(1, 32 * 26)).is_err());
    }

    #[test]
    fn invalid_gains_are_sanitized_before_the_audio_thread() {
        let control = KaraokeControl::new(f32::NAN, 1.5);
        assert_eq!(control.levels(), [1.0, 0.0]);
        control.set(-1.0, f32::INFINITY);
        assert_eq!(control.levels(), [0.0, 0.0]);
    }
}

/// Decoder for demuxers that deliver individual MP3 packets (Media3 on Android).
/// Preserve the two stereo pairs through the playback queue. Only the sink applies gains.
pub struct StemDecoder {
    voice: VocalDecoder,
    backing: Box<dyn Decoder>,
    pcm: Option<SampleBuffer<f32>>,
}

impl StemDecoder {
    pub fn new(rate: u32) -> Result<Self, String> {
        use symphonia::core::{codecs::CodecParameters, units::TimeBase};
        let mut params = CodecParameters::new();
        params
            .for_codec(CODEC_TYPE_MP3)
            .with_sample_rate(rate)
            .with_time_base(TimeBase::new(1, 1_000_000));
        let backing = symphonia::default::get_codecs()
            .make(&params, &DecoderOptions::default())
            .map_err(|e| e.to_string())?;
        let voice = VocalDecoder::new(&[Track::new(0, params.clone()), Track::new(1, params)])?;
        Ok(Self {
            backing,
            voice,
            pcm: None,
        })
    }

    pub fn reset(&mut self) {
        self.voice.reset();
        self.backing.reset();
    }

    pub fn pending(&self) -> bool {
        self.voice.has_unpaired_packets()
    }

    /// Returns the paired presentation time and the number of little-endian PCM bytes.
    pub fn decode(
        &mut self,
        track: u32,
        pts_us: u64,
        data: &[u8],
        out: &mut [u8],
    ) -> Result<Option<(u64, usize)>, String> {
        if track > 1 || data.is_empty() || data.len() > 65536 {
            return Err("无效的 K 歌音轨".into());
        }
        let packet = Packet::new_from_slice(track, pts_us, 0, data);
        let rate = self.voice.sample_rate;
        let Some((packet, vocal)) = self.voice.push(packet)? else {
            return Ok(None);
        };
        let audio = self.backing.decode(&packet).map_err(|e| e.to_string())?;
        let spec = *audio.spec();
        if spec.channels.count() != 2
            || spec.rate != rate
            || audio.frames() * 2 != vocal.len()
            || vocal.len() * 4 > out.len()
        {
            return Err("K 歌采样不匹配".into());
        }
        if self
            .pcm
            .as_ref()
            .is_none_or(|b| b.capacity() < audio.capacity() * 2)
        {
            self.pcm = Some(SampleBuffer::new(audio.capacity() as u64, spec));
        }
        let pcm = self.pcm.as_mut().unwrap();
        pcm.copy_interleaved_ref(audio);
        for ((b, v), dst) in pcm
            .samples()
            .chunks_exact(2)
            .zip(vocal.chunks_exact(2))
            .zip(out.chunks_exact_mut(8))
        {
            for (sample, bytes) in b.iter().chain(v).zip(dst.chunks_exact_mut(2)) {
                bytes.copy_from_slice(&((*sample * 32768.) as i16).to_le_bytes());
            }
        }
        Ok(Some((packet.ts(), 4 * vocal.len())))
    }
}

/// The sink calls this once per audio buffer, even while a slider is being dragged.
pub struct StereoSink {
    control: KaraokeControl,
    fader: StemFader,
}

impl StereoSink {
    pub fn new(vocal: f32, backing: f32) -> Self {
        let control = KaraokeControl::new(vocal, backing);
        let fader = StemFader::new(&control);
        Self { control, fader }
    }

    pub fn render(&mut self, vocal: f32, backing: f32, input: &[u8], output: &mut [u8]) -> bool {
        if input.len() % 8 != 0 || output.len() < input.len() / 2 {
            return false;
        }
        self.control.set(vocal, backing);
        for (src, dst) in input.chunks_exact(8).zip(output.chunks_exact_mut(4)) {
            let frame =
                std::array::from_fn(|i| i16::from_le_bytes([src[i * 2], src[i * 2 + 1]]) as f32);
            let (l, r) = self.fader.mix(&self.control, frame);
            dst[..2].copy_from_slice(&(l as i16).to_le_bytes());
            dst[2..].copy_from_slice(&(r as i16).to_le_bytes());
        }
        true
    }
}

#[cfg(test)]
mod mobile_tests {
    use super::*;

    #[test]
    fn stereo_pairs_keep_their_timestamp_and_reset_after_seeking() {
        // Silent MPEG-1 layer III stereo frame, 128 kbps / 44.1 kHz.
        let mut data = vec![0; 417];
        data[..4].copy_from_slice(&[0xff, 0xfb, 0x90, 0]);
        let mut decoder = StemDecoder::new(44100).unwrap();
        let mut pcm = vec![1; 1152 * 8];
        assert_eq!(decoder.decode(1, 0, &data, &mut pcm).unwrap(), None);
        assert!(decoder.pending());
        decoder.reset();
        assert!(!decoder.pending());
        assert_eq!(decoder.decode(0, 501234, &data, &mut pcm).unwrap(), None);
        assert_eq!(
            decoder.decode(1, 501234, &data, &mut pcm).unwrap(),
            Some((501234, 1152 * 8))
        );
        assert!(pcm.iter().all(|v| *v == 0));
        assert!(!decoder.pending());
        assert!(decoder.decode(3, 0, &data, &mut pcm).is_err());
    }

    #[test]
    fn switching_guide_and_original_uses_the_buffered_stems_and_saturates() {
        let frame = [2000i16, -6000, 4000, -30000]
            .map(i16::to_le_bytes)
            .concat();
        let input = frame.repeat(256);
        let mut out = vec![0; 256 * 4];
        let mut sink = StereoSink::new(0., 1.);
        for (v, b, left, right) in [
            (0., 1., 2000, -6000),
            (0.3, 1., 3200, -15000),
            (1., 1., 6000, -32768),
            (0., 0., 0, 0),
        ] {
            assert!(sink.render(v, b, &input, &mut out));
            assert_eq!(i16::from_le_bytes([out[1020], out[1021]]), left);
            assert_eq!(i16::from_le_bytes([out[1022], out[1023]]), right);
        }
        assert!(!sink.render(0., 1., &input[1..], &mut out));
    }
}
