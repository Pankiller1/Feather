package com.xhd2005.puretone.player

import android.content.ComponentName
import android.net.Uri
import android.os.SystemClock
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import androidx.media3.session.PlatformLyricsSessionAccess
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.common.util.concurrent.ListenableFuture
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.TimeUnit

@UnstableApi
@RunWith(AndroidJUnit4::class)
class PhoneListeningTest {
    private val inst = InstrumentationRegistry.getInstrumentation()
    private val context = inst.targetContext

    private fun await(condition: () -> Boolean) {
        val until = SystemClock.elapsedRealtime() + 12000
        while (SystemClock.elapsedRealtime() < until) {
            var ready = false
            inst.runOnMainSync { ready = condition() }
            if (ready) return
            Thread.sleep(100)
        }
        fail("Timed out waiting for playback or metadata")
    }

    @Test fun backgroundAudioAndLockScreenUseDecoderPosition() {
        val audio = File.createTempFile("silence", ".wav", context.cacheDir)
        val bytes = 44100 * 2 * 16
        audio.writeBytes(ByteBuffer.allocate(bytes + 44).order(ByteOrder.LITTLE_ENDIAN)
            .put("RIFF".toByteArray()).putInt(bytes + 36).put("WAVEfmt ".toByteArray())
            .putInt(16).putShort(1).putShort(1).putInt(44100).putInt(88200)
            .putShort(2).putShort(16).put("data".toByteArray()).putInt(bytes).array())
        val token = SessionToken(context, ComponentName(context, EchoPlaybackService::class.java))
        lateinit var future: ListenableFuture<MediaController>
        inst.runOnMainSync { future = MediaController.Builder(context, token).buildAsync() }
        val controller = future.get(10, TimeUnit.SECONDS)
        val svc = requireNotNull(EchoPlaybackService.activeService)
        val account = "audit" + SystemClock.elapsedRealtime()
        try {
            inst.runOnMainSync { svc.listeningJournal.switchAccount(account) }
            svc.onAppForegroundChanged(false)
            svc.loadTrack(Uri.fromFile(audio).toString(), emptyMap(),
                TrackMetadataPayload("Audio", "Artist", "", null, 16000), true, 23, songId = "audit")
            svc.setNativeLiveLyricSyncEnabled(true, true)
            svc.setDesktopLyricsTimeline(listOf(NativeLyricLine(0, "One"), NativeLyricLine(11000, "Two")), 1000, expectedSeq = 23)
            svc.setDesktopLyricsTimeline(listOf(NativeLyricLine(0, "Stale")), expectedSeq = 22)
            await { controller.isPlaying && controller.mediaMetadata.artist.toString() == "One" }
            lateinit var platform: android.media.session.MediaController
            inst.runOnMainSync {
                platform = requireNotNull(PlatformLyricsSessionAccess.get(svc.sessions.first())).controller
            }
            fun hasCloudLyrics(): Boolean {
                val meta = platform.metadata ?: return false
                return meta.getString(ColorOsLyricsPublisher.LYRIC_INFO_KEY)?.contains("Two") == true &&
                    meta.getString(ColorOsLyricsPublisher.ANDROID_LYRIC_KEY)?.contains("[00:10.000]Two") == true
            }
            await { hasCloudLyrics() }
            svc.setNativeLiveLyricSyncEnabled(true, false)
            await { !hasCloudLyrics() && controller.mediaMetadata.artist.toString() == "One" }
            svc.setNativeLiveLyricSyncEnabled(false, true)
            await { hasCloudLyrics() && controller.mediaMetadata.artist.toString() == "Artist" }
            svc.setNativeLiveLyricSyncEnabled(true, true)
            await { controller.currentPosition >= 8600 }
            svc.pause()
            await { !controller.isPlaying }
            svc.seekTo(10200)
            await { controller.mediaMetadata.artist.toString() == "Two" }
            svc.setDesktopLyricsTimeline(emptyList(), expectedSeq = 23)
            await { controller.mediaMetadata.artist.toString() == "Artist" }
            inst.runOnMainSync {
                val rows = svc.listeningJournal.read(account, 0L)
                assertEquals(1, rows.count { it.has("song") })
                val elapsed = rows.sumOf { it.getLong("ms") }
                assertTrue("heard $elapsed ms", elapsed in 7800..10500)
                assertTrue(svc.listeningJournal.read(account, rows.last().getLong("id")).isEmpty())
            }
        } finally {
            svc.stopPlayback()
            inst.runOnMainSync { controller.release() }
            audio.delete()
        }
    }
}
