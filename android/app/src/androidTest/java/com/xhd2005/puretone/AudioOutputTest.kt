package com.xhd2005.puretone

import android.media.AudioManager
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.xhd2005.puretone.plugins.AudioOutputPlugin
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AudioOutputTest {
    @Test fun readsActiveDeviceAndCurrentMediaVolumeWithoutChangingIt() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val plugin = activity.bridge.getPlugin("AudioOutput").instance as AudioOutputPlugin
                val audio = activity.getSystemService(AudioManager::class.java)!!
                val before = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
                val state = plugin.snapshot()
                val routes = state.getJSONArray("routes")
                assertTrue((0 until routes.length()).any { routes.getJSONObject(it).getBoolean("active") })
                assertEquals(before, state.getInt("volume"))
                assertEquals(before, audio.getStreamVolume(AudioManager.STREAM_MUSIC))
                assertEquals(audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC), state.getInt("max"))
            }
        }
    }
}
