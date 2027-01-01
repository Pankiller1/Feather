package com.xhd2005.puretone.player

import android.content.Context
import android.os.SystemClock
import org.json.JSONObject

/** One clock for screen-on and background playback. A seek breaks the interval,
 * not the play. Speed affects qualification, not time spent listening. */
internal class NativeListeningClock {
    private var lastAt = -1L
    private var position = 0L
    private var heard = 0L
    private var counted = false

    fun interrupt() { lastAt = -1L }
    fun reset() {
        interrupt()
        heard = 0L
        counted = false
    }

    fun sample(now: Long, pos: Long, duration: Long, speed: Float, accept: (Long, Boolean) -> Unit) {
        val elapsed = if (lastAt < 0) 0 else now - lastAt
        val delta = pos - position
        position = pos
        lastAt = now
        if (elapsed !in 1..5000 || delta <= 0 || delta > elapsed * speed + 1000) return
        heard += delta
        val qualified = !counted && heard >= if (duration > 0) minOf(30000, duration / 2) else 30000L
        if (qualified) counted = true
        accept(elapsed, qualified)
    }
}

/** Accessed on the service main thread. Only immutable, numbered deltas cross
 * the bridge. A restarted WebView can replay an unacknowledged batch safely. */
internal class ListeningJournal(context: Context) {
    private val prefs = context.getSharedPreferences("feather.listens.v1", Context.MODE_PRIVATE)
    private val clock = NativeListeningClock()
    private var owner = ""
    private var track: QueuedTrackEntry? = null
    private var seq = -1
    private var pending = 0L
    private var lastWall = 0L
    private var qualified = false

    fun switchAccount(id: String) {
        if (id == owner) return
        interrupt()
        clock.reset()
        owner = id
    }

    fun interrupt(repeat: Boolean = false) {
        flush()
        if (repeat) clock.reset() else clock.interrupt()
    }

    fun sample(entry: QueuedTrackEntry, sequence: Int, recovery: Boolean, pos: Long, duration: Long, speed: Float) {
        if (seq != sequence || track == null) {
            val same = recovery && track?.songId == entry.songId && track?.hash == entry.hash
            interrupt()
            if (!same) clock.reset()
            track = entry
            seq = sequence
        }
        clock.sample(SystemClock.elapsedRealtime(), pos, duration, speed) { ms, play ->
            val now = System.currentTimeMillis()
            if (now / 3600000 != lastWall / 3600000) flush()
            lastWall = now
            pending += ms
            qualified = qualified || play
            if (pending >= 10000 || qualified) flush()
        }
    }

    fun flush() {
        val item = track ?: return
        if (pending <= 0) return
        val id = prefs.getLong("last", 0) + 1
        val data = JSONObject().put("id", id).put("at", lastWall).put("ms", pending)
        if (qualified) {
            val meta = item.metadata
            data.put("song", JSONObject().put("id", item.songId.ifBlank { item.hash })
                .put("hash", item.hash).put("title", meta.title).put("artist", meta.artist)
                .put("album", meta.album).put("albumId", item.albumId).put("mixSongId", item.mixSongId)
                .put("duration", meta.durationMs / 1000).put("coverUrl", ""))
        }
        val edit = prefs.edit().putLong("last", id).putString("u$owner:$id", data.toString())
        if (id % 128L == 0L) {
            prefs.all.keys.filter { it.startsWith("u") && (it.substringAfterLast(':').toLongOrNull() ?: id) <= id - 4096 }
                .forEach { edit.remove(it) }
        }
        edit.apply()
        pending = 0
        qualified = false
    }

    fun read(account: String, ack: Long): List<JSONObject> {
        if (account == owner) flush()
        val prefix = "u$account:"
        val edit = prefs.edit()
        val result = prefs.all.keys.asSequence().filter { it.startsWith(prefix) }
            .mapNotNull { it.removePrefix(prefix).toLongOrNull() }.sorted().mapNotNull { id ->
                if (id <= ack) { edit.remove(prefix + id); null }
                else runCatching { JSONObject(prefs.getString(prefix + id, "")!!) }.getOrNull()
            }.take(256).toList()
        edit.apply()
        return result
    }
}
