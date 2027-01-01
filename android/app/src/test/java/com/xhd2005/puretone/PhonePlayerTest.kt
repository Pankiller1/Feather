package com.xhd2005.puretone

import com.xhd2005.puretone.player.ColorOsLyricsPublisher
import com.xhd2005.puretone.player.NativeListeningClock
import com.xhd2005.puretone.player.NativeLyricLine
import org.junit.Assert.assertEquals
import org.junit.Test

class PhonePlayerTest {
    @Test fun timeAtSpeedSkipsStallsSeeksAndPausedIntervals() {
        val clock = NativeListeningClock()
        val events = mutableListOf<Pair<Long, Boolean>>()
        fun tick(t: Long, pos: Long) = clock.sample(t, pos, 8000, 2f) { ms, play -> events.add(ms to play) }
        tick(0, 0)
        tick(1000, 2000)
        tick(2000, 2000)
        tick(2100, 6000)
        clock.interrupt()
        tick(12000, 1000)
        tick(13000, 3000)
        tick(14000, 5000)
        tick(21000, 6000)
        clock.reset()
        tick(22000, 0)
        tick(24000, 4000)
        assertEquals(listOf(1000L to false, 1000L to true, 1000L to false, 2000L to true), events)
    }

    @Test fun colorOsUsesSameOffsetAsLockScreenAndHonorsTranslationSetting() {
        val source = listOf(NativeLyricLine(10, "A", "a"), NativeLyricLine(1234, "B", "b"))
        val shifted = ColorOsLyricsPublisher.alignedLines(source, 200, false)
        assertEquals(listOf(0L, 1034L), shifted.map { it.startMs })
        assertEquals(listOf("", ""), shifted.map { it.translation })
        val delayed = ColorOsLyricsPublisher.alignedLines(source, -200, true)
        assertEquals(210L, delayed.first().startMs)
        assertEquals("b", delayed.last().translation)
    }
}
