package com.xhd2005.puretone.player

internal data class PhraseLoop(val id: Int, val start: Long, val end: Long, val originalSpeed: Float) {
    // Zero requests a seek. Tolerate decoder rounding near A but catch a repeat-one wrap to zero.
    fun nextCheckMs(position: Long, speed: Float, ended: Boolean): Long {
        if (ended || position >= end || position < start - 100) return 0L
        return ((end - position) / speed).toLong().coerceIn(1L, 1000L)
    }
}
