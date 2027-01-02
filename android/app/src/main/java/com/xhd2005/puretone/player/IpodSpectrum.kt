package com.xhd2005.puretone.player

import java.nio.ByteBuffer
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.log10
import kotlin.math.sqrt

/** One reader on the plugin thread, one writer on the audio thread.
 * A read requests just one more window. No FFT, locks or allocations in queueInput. */
internal class IpodSpectrum {
    private val samples = DoubleArray(1024)
    private var count = 0
    private var rate = 0.0
    @Volatile private var requested = false

    fun capture(input: ByteBuffer, bytes: Int, channels: Int, floating: Boolean, sampleRate: Double) {
        if (!requested) return
        val stride = channels * bytes
        val frames = minOf(samples.size, input.remaining() / stride)
        if (frames == 0) return
        val start = input.position()
        for (i in 0 until frames) {
            var sum = 0.0
            for (channel in 0 until channels) {
                val index = start + i * stride + channel * bytes
                sum += when {
                    floating -> input.getFloat(index).toDouble()
                    bytes == 4 -> input.getInt(index) / 2147483648.0
                    // Little-endian packed 24-bit PCM, take the high 16 bits.
                    bytes == 3 -> input.getShort(index + 1) / 32768.0
                    else -> input.getShort(index) / 32768.0
                }
            }
            samples[i] = sum / channels
        }
        count = frames
        rate = sampleRate
        requested = false
    }

    private val frequencies = intArrayOf(60, 90, 125, 180, 250, 360, 500, 710, 1000, 1400, 2000, 2800, 4000, 5600, 8000, 11200)
    private val levels = DoubleArray(frequencies.size)

    fun read(): DoubleArray {
        if (requested) return levels
        // Goertzel filters at logarithmically spaced frequencies.
        for (band in frequencies.indices) {
            val frequency = frequencies[band]
            if (count == 0 || frequency >= rate / 2) {
                levels[band] = 0.0
                continue
            }
            val coefficient = 2 * cos(2 * PI * frequency / rate)
            var a = 0.0
            var b = 0.0
            for (i in 0 until count) {
                val next = samples[i] + coefficient * a - b
                b = a
                a = next
            }
            val amplitude = 2 * sqrt(maxOf(0.0, a * a + b * b - coefficient * a * b)) / count
            levels[band] = ((20 * log10(amplitude + 1e-8) + 65) / 55).coerceIn(0.0, 1.0)
        }
        requested = true
        return levels
    }
}
