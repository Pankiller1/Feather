package com.xhd2005.puretone.player

import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.audio.AudioProcessor.AudioFormat
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.ByteArrayDataSource
import androidx.media3.datasource.DataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.ProgressiveMediaSource
import androidx.media3.extractor.DefaultExtractorInput
import androidx.media3.extractor.ExtractorsFactory
import androidx.media3.extractor.PositionHolder
import androidx.media3.extractor.SeekMap
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@UnstableApi
@RunWith(AndroidJUnit4::class)
class KaraokePlaybackTest {
    private fun bytes(vararg data: Int) = ByteArray(data.size) { data[it].toByte() }
    private fun int(value: Int) = ByteBuffer.allocate(4).putInt(value).array()
    private fun tag(id: Int, data: ByteArray) = int(id).dropWhile { it == 0.toByte() }.toByteArray() +
        int(0x10000000 or data.size) + data

    // Two silent MP3 streams, interleaved in a small seekable Matroska container.
    private fun fixture(): ByteArray {
        val header = tag(0x1a45dfa3, tag(0x4282, "matroska".toByteArray()))
        val info = tag(0x1549a966, tag(0x2ad7b1, int(1000000)) +
            tag(0x4489, ByteBuffer.allocate(8).putDouble(4023.0).array()))
        fun track(id: Int) = tag(0xae, tag(0xd7, bytes(id)) + tag(0x73c5, bytes(id)) +
            tag(0x83, bytes(2)) + tag(0x86, "A_MPEG/L3".toByteArray()) +
            tag(0xe1, tag(0x9f, bytes(2)) + tag(0xb5, ByteBuffer.allocate(8).putDouble(44100.0).array())))
        val tracks = tag(0x1654ae6b, track(1) + track(2))
        fun cue(pos: Int) = tag(0x1c53bb6b, tag(0xbb, tag(0xb3, bytes(0)) +
            tag(0xb7, tag(0xf7, bytes(1)) + tag(0xf1, int(pos)))))
        val at = info.size + tracks.size + cue(0).size
        val body = ByteArrayOutputStream()
        body.write(tag(0xe7, bytes(0)))
        repeat(154) { i ->
            val time = (i * 11520 + 220) / 441
            for (id in 1..2) body.write(tag(0xa3, bytes(0x80 or id, time shr 8, time, 0x80,
                0xff, 0xfb, 0xb0, 0x64).copyOf(4 + 626)))
        }
        return header + tag(0x18538067, info + tracks + cue(at) + tag(0x1f43b675, body.toByteArray()))
    }

    @Test fun rejectsWrongRecordingAndTruncatedResponseBeforePlaying() {
        val extractor = KaraokeExtractor(1024L, 4023L)
        try {
            val shortInput = DefaultExtractorInput({ _, _, _ -> -1 }, 0, 512)
            assertThrows(IOException::class.java) { extractor.read(shortInput, PositionHolder()) }
            assertThrows(IOException::class.java) { extractor.seekMap(SeekMap.Unseekable(30_000_000)) }
        } finally { extractor.release() }
    }

    @Test fun regularPlaybackBypassesKaraoke() {
        val processor = KaraokeProcessor()
        val quad = AudioFormat(44100, 4, C.ENCODING_PCM_16BIT)
        assertEquals(AudioFormat.NOT_SET, processor.configure(quad))
        processor.gains = KaraokeGains(.3f, 1f)
        assertEquals(AudioFormat.NOT_SET, processor.configure(AudioFormat(44100, 2, C.ENCODING_PCM_16BIT)))
        processor.reset()
    }

    @Test fun changesMixOnBufferedPcm() {
        val processor = KaraokeProcessor()
        processor.gains = KaraokeGains(0f, 1f)
        val stereo = processor.configure(AudioFormat(44100, 4, C.ENCODING_PCM_16BIT))
        assertEquals(2, stereo.channelCount)
        processor.flush()
        val input = ByteBuffer.allocateDirect(8 * 256).order(ByteOrder.nativeOrder())
        repeat(256) { input.putShort(1000).putShort(2000).putShort(3000).putShort(4000) }
        for ((gain, expected) in listOf(0f to 1000, .3f to 1900, 1f to 4000, 0f to 1000)) {
            processor.gains = KaraokeGains(gain, 1f)
            input.rewind()
            processor.queueInput(input)
            val output = processor.output
            assertEquals(1024, output.remaining())
            assertEquals(expected, output.getShort(1020).toInt())
        }
        processor.reset()
    }

    @Test fun decodesPairedStemsSeeksAndPlaysToEnd() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val data = fixture()
        val done = CountDownLatch(1)
        val processor = KaraokeProcessor().apply { gains = KaraokeGains(.3f, 1f) }
        val dsp = PureToneDspAudioProcessor()
        lateinit var player: ExoPlayer
        var failure: PlaybackException? = null
        var sought = false
        val context = instrumentation.targetContext
        instrumentation.runOnMainSync {
            val source = ProgressiveMediaSource.Factory(DataSource.Factory { ByteArrayDataSource(data) },
                ExtractorsFactory { arrayOf(KaraokeExtractor(data.size.toLong(), 4023)) })
                .createMediaSource(MediaItem.fromUri("memory://test.mkv"))
            player = ExoPlayer.Builder(context, FeatherRenderersFactory(context, processor, dsp)).build()
            player.addListener(object : Player.Listener {
                override fun onPlayerError(error: PlaybackException) {
                    failure = error
                    done.countDown()
                }
                override fun onPlaybackStateChanged(state: Int) {
                    if (state == Player.STATE_READY && !sought) {
                        sought = true
                        player.seekTo(1900)
                        player.play()
                    } else if (state == Player.STATE_ENDED) done.countDown()
                }
            })
            player.setMediaSource(source)
            player.prepare()
        }
        try {
            assertTrue("playback timed out", done.await(14, TimeUnit.SECONDS))
            failure?.let { throw it }
            assertTrue(sought)
            assertTrue("no stereo output", dsp.getProcessedFrames() > 0)
        } finally { instrumentation.runOnMainSync { player.release() } }
    }
}
