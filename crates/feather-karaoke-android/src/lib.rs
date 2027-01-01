//! One decoder per Media3 extractor and one mixer per sink. Handles are private
//! to their Kotlin owner and only accessed on its serialized Media3 thread.
use feather_karaoke_core::{StemDecoder, StereoSink};
use jni::{
    objects::{JByteArray, JByteBuffer, JObject},
    sys::{jboolean, jfloat, jint, jlong},
    JNIEnv,
};
use std::panic::{catch_unwind, AssertUnwindSafe};

// Reuse the two JNI transfer buffers for the lifetime of the extractor. Keep
// the largest packet and PCM frame off the Android loader thread's stack.
struct Decoder {
    stems: StemDecoder,
    packet: Box<[i8]>,
    pcm: Box<[u8]>,
}

#[no_mangle]
extern "system" fn Java_com_xhd2005_puretone_player_NativeKaraoke_decoder(
    _: JNIEnv,
    _: JObject,
    rate: jint,
) -> jlong {
    if !(8000..=48000).contains(&rate) {
        return 0;
    }
    StemDecoder::new(rate as u32).map_or(0, |stems| {
        Box::into_raw(Box::new(Decoder {
            stems,
            packet: vec![0; 65536].into_boxed_slice(),
            pcm: vec![0; 1152 * 8].into_boxed_slice(),
        })) as jlong
    })
}

#[no_mangle]
extern "system" fn Java_com_xhd2005_puretone_player_NativeKaraoke_closeDecoder(
    _: JNIEnv,
    _: JObject,
    handle: jlong,
) {
    if handle != 0 {
        unsafe {
            drop(Box::from_raw(handle as *mut Decoder));
        }
    }
}

#[no_mangle]
extern "system" fn Java_com_xhd2005_puretone_player_NativeKaraoke_pending(
    _: JNIEnv,
    _: JObject,
    handle: jlong,
) -> jboolean {
    unsafe { (handle as *const Decoder).as_ref() }.is_some_and(|d| d.stems.pending()) as jboolean
}

#[no_mangle]
extern "system" fn Java_com_xhd2005_puretone_player_NativeKaraoke_reset(
    _: JNIEnv,
    _: JObject,
    handle: jlong,
) {
    if let Some(d) = unsafe { (handle as *mut Decoder).as_mut() } {
        d.stems.reset()
    }
}

// A negative value signals failure, zero waits for the matching packet.
// The high bits carry the paired PTS (us), the low 16 bits carry the PCM byte count.
#[no_mangle]
extern "system" fn Java_com_xhd2005_puretone_player_NativeKaraoke_decode(
    env: JNIEnv,
    _: JObject,
    handle: jlong,
    track: jint,
    pts: jlong,
    packet: JByteArray,
    size: jint,
    pcm: JByteArray,
) -> jlong {
    catch_unwind(AssertUnwindSafe(|| -> Option<i64> {
        let decoder = unsafe { (handle as *mut Decoder).as_mut()? };
        if size <= 0 || !(0..=(i64::MAX >> 16)).contains(&pts) {
            return None;
        }
        let data = decoder.packet.get_mut(..size as usize)?;
        env.get_byte_array_region(packet, 0, data).ok()?;
        // JNI bytes are signed; both views use the same one-byte layout.
        let bytes = unsafe { std::slice::from_raw_parts(data.as_ptr().cast(), size as usize) };
        let Some((time, len)) = decoder
            .stems
            .decode(track as u32, pts as u64, bytes, &mut decoder.pcm)
            .ok()?
        else {
            return Some(0);
        };
        env.set_byte_array_region(pcm, 0, unsafe {
            std::slice::from_raw_parts(decoder.pcm.as_ptr().cast(), len)
        })
        .ok()?;
        Some(((time as i64) << 16) | len as i64)
    }))
    .ok()
    .flatten()
    .unwrap_or(-1)
}

#[no_mangle]
extern "system" fn Java_com_xhd2005_puretone_player_NativeKaraoke_sink(
    _: JNIEnv,
    _: JObject,
    voice: jfloat,
    backing: jfloat,
) -> jlong {
    Box::into_raw(Box::new(StereoSink::new(voice, backing))) as jlong
}

#[no_mangle]
extern "system" fn Java_com_xhd2005_puretone_player_NativeKaraoke_closeSink(
    _: JNIEnv,
    _: JObject,
    handle: jlong,
) {
    if handle != 0 {
        unsafe {
            drop(Box::from_raw(handle as *mut StereoSink));
        }
    }
}

#[no_mangle]
extern "system" fn Java_com_xhd2005_puretone_player_NativeKaraoke_mix(
    env: JNIEnv,
    _: JObject,
    handle: jlong,
    vocal: jfloat,
    backing: jfloat,
    input: JByteBuffer,
    offset: jint,
    len: jint,
    output: JByteBuffer,
) -> jboolean {
    let render = || -> Option<bool> {
        let sink = unsafe { (handle as *mut StereoSink).as_mut()? };
        let count = usize::try_from(len).ok()?;
        let start = usize::try_from(offset).ok()?;
        if start.checked_add(count)? > env.get_direct_buffer_capacity(&input).ok()?
            || count / 2 > env.get_direct_buffer_capacity(&output).ok()?
        {
            return None;
        }
        let src = unsafe { env.get_direct_buffer_address(&input).ok()?.add(start) };
        let dest = env.get_direct_buffer_address(&output).ok()?;
        if (src as usize) < (dest as usize) + count / 2 && (dest as usize) < (src as usize) + count
        {
            return None;
        }
        // The input and replacement buffers live through this call and do not overlap.
        unsafe {
            Some(sink.render(
                vocal,
                backing,
                std::slice::from_raw_parts(src, count),
                std::slice::from_raw_parts_mut(dest, count / 2),
            ))
        }
    };
    render().unwrap_or(false) as jboolean
}
