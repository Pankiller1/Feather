package com.xhd2005.puretone.player

import android.content.Context
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.common.C
import androidx.media3.common.DataReader
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.audio.AudioProcessor.AudioFormat
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.ParsableByteArray
import androidx.media3.common.util.UnstableApi
import androidx.media3.extractor.Extractor
import androidx.media3.extractor.ExtractorInput
import androidx.media3.extractor.ExtractorOutput
import androidx.media3.extractor.PositionHolder
import androidx.media3.extractor.SeekMap
import androidx.media3.extractor.TrackOutput
import androidx.media3.extractor.mkv.MatroskaExtractor
import java.io.EOFException
import java.io.IOException
import java.nio.ByteBuffer
import kotlin.math.abs

@UnstableApi
internal class FeatherRenderersFactory(
    context: Context, private val karaoke: KaraokeProcessor, private val dsp: PureToneDspAudioProcessor,
) : DefaultRenderersFactory(context) {
    override fun buildAudioSink(
        context: Context, enableFloatOutput: Boolean, enableAudioTrackPlaybackParams: Boolean,
    ): AudioSink {
        // Float passthrough bypasses the processor chain. Mix before stereo DSP.
        return DefaultAudioSink.Builder(context)
            .setEnableFloatOutput(false)
            .setEnableAudioTrackPlaybackParams(enableAudioTrackPlaybackParams)
            .setAudioProcessors(arrayOf(karaoke, dsp))
            .build()
    }
}

internal object NativeKaraoke {
    init { System.loadLibrary("feather_karaoke_android") }
    external fun decoder(rate: Int): Long
    external fun closeDecoder(handle: Long)
    external fun pending(handle: Long): Boolean
    external fun reset(handle: Long)
    external fun decode(handle: Long, track: Int, timeUs: Long, data: ByteArray, size: Int, out: ByteArray): Long
    external fun sink(voice: Float, backing: Float): Long
    external fun closeSink(handle: Long)
    external fun mix(handle: Long, voice: Float, backing: Float, src: ByteBuffer, offset: Int, size: Int, dst: ByteBuffer): Boolean
}

internal data class KaraokeGains(val voice: Float, val backing: Float)

// The loader queues *separate* stereo pairs. Only the playback thread applies the mix,
// so moving the slider doesn't wait for the 30-second prebuffer or reload the stream.
@UnstableApi
internal class KaraokeProcessor : BaseAudioProcessor() {
    @Volatile var gains: KaraokeGains? = null
    private var sink = 0L

    override fun onConfigure(inputAudioFormat: AudioFormat): AudioFormat {
        if (gains == null || inputAudioFormat.channelCount != 4 || inputAudioFormat.encoding != C.ENCODING_PCM_16BIT) {
            return AudioFormat.NOT_SET
        }
        return AudioFormat(inputAudioFormat.sampleRate, 2, C.ENCODING_PCM_16BIT)
    }

    override fun queueInput(inputBuffer: ByteBuffer) {
        val size = inputBuffer.remaining()
        if (size == 0) return
        val levels = gains ?: SILENCE
        if (sink == 0L) sink = NativeKaraoke.sink(levels.voice, levels.backing)
        val output = replaceOutputBuffer(size / 2)
        check(NativeKaraoke.mix(sink, levels.voice, levels.backing, inputBuffer, inputBuffer.position(), size, output))
        inputBuffer.position(inputBuffer.limit())
        output.position(size / 2)
        output.flip()
    }
    override fun onFlush() {
        if (sink != 0L) NativeKaraoke.closeSink(sink)
        sink = 0L
    }
    override fun onReset() = onFlush()

    private companion object { val SILENCE = KaraokeGains(0f, 0f) }
}

// Delegate MKV parsing, range reads and seeking to Media3. Give its player one
// timestamped PCM stream instead of two independently scheduled MP3 tracks.
@UnstableApi
internal class KaraokeExtractor(
    private val expectedBytes: Long,
    private val expectedMs: Long,
) : Extractor, ExtractorOutput {
    private val mkv = MatroskaExtractor()
    private val packets = mutableMapOf<Int, StemTrack>()
    private lateinit var output: ExtractorOutput
    private lateinit var audio: TrackOutput
    private val pcm = ParsableByteArray(1152 * 8)
    private var decoder = 0L
    private var emitted = false
    private var rate = 0

    override fun sniff(input: ExtractorInput) = mkv.sniff(input)
    override fun init(output: ExtractorOutput) {
        this.output = output
        audio = output.track(0, C.TRACK_TYPE_AUDIO)
        mkv.init(this)
    }

    override fun read(input: ExtractorInput, seekPosition: PositionHolder): Int {
        if (expectedBytes > 0 && input.length > 0 && input.length != expectedBytes) throw IOException("伴奏长度不符")
        val status = mkv.read(input, seekPosition)
        if (status == Extractor.RESULT_END_OF_INPUT && (decoder == 0L || !emitted || NativeKaraoke.pending(decoder))) {
            throw IOException("伴奏音轨不完整")
        }
        return status
    }

    override fun track(id: Int, type: Int): TrackOutput {
        if (type != C.TRACK_TYPE_AUDIO) throw IOException("不支持的伴奏轨道")
        return packets.getOrPut(id) {
            if (packets.size >= 2) throw IOException("双音轨数量不符")
            StemTrack(packets.size)
        }
    }

    override fun endTracks() {
        if (packets.size != 2 || rate <= 0) throw IOException("缺少伴奏或人声")
        if (decoder == 0L) decoder = NativeKaraoke.decoder(rate)
        if (decoder == 0L) throw IOException("双音轨初始化失败")
        audio.format(Format.Builder().setSampleMimeType(MimeTypes.AUDIO_RAW)
            .setSampleRate(rate).setChannelCount(4).setPcmEncoding(C.ENCODING_PCM_16BIT)
            .setMaxInputSize(1152 * 8).build())
        output.endTracks()
    }

    override fun seekMap(seekMap: SeekMap) {
        if (expectedMs > 0 && seekMap.durationUs > 0 && abs(seekMap.durationUs / 1000 - expectedMs) > 2000) {
            throw IOException("伴奏与歌曲版本不符")
        }
        output.seekMap(seekMap)
    }

    override fun seek(position: Long, timeUs: Long) {
        packets.values.forEach { it.length = 0 }
        if (decoder != 0L) NativeKaraoke.reset(decoder)
        mkv.seek(position, timeUs)
    }

    override fun release() {
        if (decoder != 0L) NativeKaraoke.closeDecoder(decoder)
        decoder = 0L
        mkv.release()
    }

    private inner class StemTrack(private val index: Int) : TrackOutput {
        private val data = ByteArray(65536)
        var length = 0

        override fun format(format: Format) {
            if (format.sampleMimeType != MimeTypes.AUDIO_MPEG || format.channelCount != 2 ||
                format.sampleRate <= 0 || (rate != 0 && rate != format.sampleRate)) throw IOException("伴奏音轨格式不匹配")
            rate = format.sampleRate
        }

        override fun sampleData(input: DataReader, size: Int, allowEndOfInput: Boolean, sampleDataPart: Int): Int {
            if (size !in 0..(data.size - length)) throw IOException("音频帧过大")
            val count = input.read(data, length, size)
            if (count < 0 && !allowEndOfInput) throw EOFException()
            if (count > 0) length += count
            return count
        }

        override fun sampleData(input: ParsableByteArray, size: Int, sampleDataPart: Int) {
            if (size !in 0..(data.size - length)) throw IOException("音频帧过大")
            input.readBytes(data, length, size)
            length += size
        }

        override fun sampleMetadata(timeUs: Long, flags: Int, size: Int, offset: Int, cryptoData: TrackOutput.CryptoData?) {
            if (cryptoData != null || decoder == 0L || size <= 0 || offset < 0 || size != length - offset) {
                throw IOException("无效的双音轨帧")
            }
            val paired = NativeKaraoke.decode(decoder, index, timeUs, data, size, pcm.data)
            if (offset > 0) data.copyInto(data, 0, size, length)
            length = offset
            if (paired < 0) throw IOException("双音轨解码失败")
            if (paired == 0L) return
            val bytes = (paired and 65535).toInt()
            pcm.setPosition(0)
            audio.sampleData(pcm, bytes)
            audio.sampleMetadata(paired ushr 16, C.BUFFER_FLAG_KEY_FRAME, bytes, 0, null)
            emitted = true
        }
    }
}
