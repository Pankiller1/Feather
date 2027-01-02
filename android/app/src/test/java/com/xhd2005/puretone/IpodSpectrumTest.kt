package com.xhd2005.puretone

import com.xhd2005.puretone.player.IpodSpectrum
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.sin
import org.junit.Assert.*
import org.junit.Test

class IpodSpectrumTest {
    @Test fun readsStereoWithoutConsumingOrChangingPcm() {
        val input = ByteBuffer.allocate(4098).order(ByteOrder.LITTLE_ENDIAN)
        input.putShort(0)
        repeat(1024) { i ->
            val sample = (8000 * sin(2 * PI * 1000 * i / 48000)).toInt().toShort()
            input.putShort(sample).putShort(sample)
        }
        input.position(2)
        val original = input.array().clone()
        val probe = IpodSpectrum()
        probe.capture(input, 2, 2, false, 48000.0)
        assertTrue(probe.read().all { it == 0.0 })
        probe.capture(input, 2, 2, false, 48000.0)
        val levels = probe.read()
        assertEquals(16, levels.size)
        assertTrue(levels[8] > 0.9 && levels[12] < 0.3)
        assertEquals(2, input.position())
        assertArrayEquals(original, input.array())
    }
}
