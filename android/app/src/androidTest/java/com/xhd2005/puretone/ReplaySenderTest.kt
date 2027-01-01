package com.xhd2005.puretone

import androidx.test.platform.app.InstrumentationRegistry
import com.xhd2005.puretone.plugins.ReplaySender
import java.net.Socket
import javax.crypto.spec.SecretKeySpec
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assume.assumeTrue
import org.junit.Test

class ReplaySenderTest {
    @Test fun destinationsAreLocalIpv4Only() {
        assertEquals("192.168.5.9", ReplaySender.address("192.168.5.9")?.hostAddress)
        for (host in listOf("localhost", "127.0.0.1", "8.8.8.8", "feather.test", "10.2.0.256", "::1")) {
            assertNull(ReplaySender.address(host))
        }
    }

    // Run alongside cargo test --lib emulator_upload -- --ignored on the host.
    @Test fun encryptedUploadToRust() {
        assumeTrue(InstrumentationRegistry.getArguments().getString("replayLoopback") == "true")
        val key = SecretKeySpec(ByteArray(32) { 7 }, "AES")
        val fixture = """{"deviceId":"mobile-test","totalPlays":3,"details":{"test":{"song":{"title":"听歌样例"}}}}"""
        Socket("10.0.2.2", 43831).use { socket ->
            socket.soTimeout = 5000
            assertEquals("saved", ReplaySender().exchange(socket, key, fixture.toByteArray()) { true })
        }
    }
}
