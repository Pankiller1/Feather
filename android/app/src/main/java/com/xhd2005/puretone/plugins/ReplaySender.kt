package com.xhd2005.puretone.plugins

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.SystemClock
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.IOException
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** Outbound only. No media server or inbound command listener on the phone. */
internal class ReplaySender {
    private val random = SecureRandom()
    @Volatile private var generation = 0
    @Volatile private var active: Socket? = null

    fun cancel() {
        generation++
        runCatching { active?.close() }
    }

    fun ticket() = generation

    fun upload(context: Context, ticket: Int, secret: String, hint: String, payload: String): Pair<String, String> {
        val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = manager.activeNetwork ?: throw IOException("offline")
        val capabilities = manager.getNetworkCapabilities(network) ?: throw IOException("offline")
        if (!capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) &&
            !capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) throw IOException("wifi")
        require(secret.matches(Regex("[0-9a-f]{64}")))
        val key = SecretKeySpec(secret.chunked(2).map { it.toInt(16).toByte() }.toByteArray(), "AES")
        val data = payload.toByteArray()
        require(data.size in 1..8 * 1024 * 1024)
        val host = address(hint)
        fun transfer(ip: InetAddress): Pair<String, String> {
            check(ticket == generation)
            network.socketFactory.createSocket().use { socket ->
                active = socket
                try {
                    socket.connect(InetSocketAddress(ip, PORT), 1500)
                    socket.soTimeout = 11000
                    check(ticket == generation)
                    val result = exchange(socket, key, data) { ticket == generation }
                    return Pair(ip.hostAddress!!, result)
                } finally {
                    active = null
                }
            }
        }
        if (host != null) {
            try { return transfer(host) } catch (_: IOException) { /* DHCP may have moved the desktop. */ }
        }
        check(ticket == generation)
        val found = DatagramSocket().use { udp ->
            network.bindSocket(udp)
            udp.broadcast = true
            val header = "FRA1".toByteArray() + fresh(12)
            val bytes = header + seal(key, header, "discover".toByteArray())
            val packet = DatagramPacket(bytes, bytes.size, InetAddress.getByName("255.255.255.255"), PORT)
            repeat(2) {
                udp.send(packet)
                val until = SystemClock.elapsedRealtime() + 900
                while (ticket == generation) {
                    val left = until - SystemClock.elapsedRealtime()
                    if (left <= 0) break
                    udp.soTimeout = left.toInt()
                    val reply = DatagramPacket(ByteArray(64), 64)
                    try { udp.receive(reply) } catch (_: java.net.SocketTimeoutException) { break }
                    if (reply.port != PORT || !privateV4(reply.address) || reply.length != 33) continue
                    val result = runCatching { open(key, header, reply.data.copyOf(reply.length)) }.getOrNull()
                    if (result?.decodeToString() == "ready") return@use reply.address
                }
            }
            throw IOException("not found")
        }
        return transfer(found)
    }

    private fun fresh(size: Int) = ByteArray(size).also(random::nextBytes)

    private fun seal(key: SecretKeySpec, aad: ByteArray, data: ByteArray): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key)
        cipher.updateAAD(aad)
        return cipher.iv + cipher.doFinal(data)
    }

    private fun open(key: SecretKeySpec, aad: ByteArray, data: ByteArray): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, data, 0, 12))
        cipher.updateAAD(aad)
        return cipher.doFinal(data, 12, data.size - 12)
    }

    internal fun exchange(socket: Socket, key: SecretKeySpec, data: ByteArray, current: () -> Boolean): String {
        val output = DataOutputStream(socket.getOutputStream())
        val input = DataInputStream(socket.getInputStream())
        val local = fresh(16)
        output.write(local)
        val remote = ByteArray(16).also(input::readFully)
        val request = seal(key, "request".toByteArray() + local + remote, data)
        check(current())
        output.writeInt(request.size)
        output.write(request)
        output.flush()
        val length = input.readInt()
        require(length in 29..540) // receipt or pairing hello only
        val reply = ByteArray(length).also(input::readFully)
        return open(key, "response".toByteArray() + local + remote, reply).decodeToString()
    }

    companion object {
        private const val PORT = 43831
        private fun privateV4(ip: InetAddress) = ip is Inet4Address && (ip.isSiteLocalAddress || ip.isLinkLocalAddress)
        fun address(raw: String): InetAddress? {
            val parts = raw.split('.')
            if (parts.size != 4) return null
            val bytes = ByteArray(4) { i ->
                val n = parts[i].toIntOrNull() ?: return null
                if (n !in 0..255) return null
                n.toByte()
            }
            return InetAddress.getByAddress(bytes).takeIf(::privateV4)
        }
    }
}
