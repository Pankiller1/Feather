package com.xhd2005.puretone

import com.xhd2005.puretone.player.PhraseLoop
import org.junit.Assert.assertEquals
import org.junit.Test

class PhraseLoopTest {
    private val loop = PhraseLoop(1, 1000, 5000, 1.25f)

    @Test fun deadlineFollowsMediaSpeed() {
        assertEquals(1000L, loop.nextCheckMs(1000, 0.5f, false))
        assertEquals(400L, loop.nextCheckMs(4700, 0.75f, false))
        assertEquals(150L, loop.nextCheckMs(4700, 2f, false))
        assertEquals(1L, loop.nextCheckMs(4999, 2f, false))
    }

    @Test fun wrapsAtBoundaryEofAndRepeatOne() {
        assertEquals(0L, loop.nextCheckMs(5000, 1f, false))
        assertEquals(0L, loop.nextCheckMs(5010, 1f, false))
        assertEquals(0L, loop.nextCheckMs(4900, 1f, true))
        assertEquals(0L, loop.nextCheckMs(0, 1f, false))
        assertEquals(1000L, loop.nextCheckMs(990, 1f, false))
    }
}
