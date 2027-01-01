package com.xhd2005.puretone.plugins

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothClass
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioDeviceInfo as Device
import android.media.AudioManager
import android.media.MediaRoute2Info
import android.media.MediaRouter
import android.media.MediaRouter2
import android.media.RouteDiscoveryPreference
import android.os.Build
import android.provider.Settings
import androidx.annotation.RequiresApi
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

internal fun outputKind(type: Int, deviceClass: Int? = null): String = when (type) {
    Device.TYPE_BUILTIN_SPEAKER -> "speaker"
    Device.TYPE_WIRED_HEADSET, Device.TYPE_WIRED_HEADPHONES -> "wired"
    Device.TYPE_USB_DEVICE, Device.TYPE_USB_ACCESSORY -> "usb"
    Device.TYPE_USB_HEADSET -> "usbHeadset"
    Device.TYPE_BLE_SPEAKER -> "btSpeaker"
    Device.TYPE_BLE_HEADSET, Device.TYPE_HEARING_AID -> "btHeadset"
    Device.TYPE_BLUETOOTH_A2DP -> when (deviceClass) {
        BluetoothClass.Device.AUDIO_VIDEO_LOUDSPEAKER,
        BluetoothClass.Device.AUDIO_VIDEO_HIFI_AUDIO -> "btSpeaker"
        BluetoothClass.Device.AUDIO_VIDEO_WEARABLE_HEADSET,
        BluetoothClass.Device.AUDIO_VIDEO_HEADPHONES -> "btHeadset"
        else -> "bluetooth"
    }
    Device.TYPE_HDMI, Device.TYPE_HDMI_ARC, Device.TYPE_HDMI_EARC -> "hdmi"
    Device.TYPE_LINE_ANALOG, Device.TYPE_LINE_DIGITAL, Device.TYPE_AUX_LINE -> "line"
    else -> "other"
}

private data class Output(val id: String, val name: String, val type: Int, val active: Boolean)

// Keep API 30 classes out of the plugin loaded by older Android versions.
@RequiresApi(30)
private class SystemRoutes(context: Context) {
    private val router = MediaRouter2.getInstance(context)
    private val callback = object : MediaRouter2.RouteCallback() {}
    init {
        val filter = RouteDiscoveryPreference.Builder(listOf(MediaRoute2Info.FEATURE_LIVE_AUDIO), false).build()
        router.registerRouteCallback(context.mainExecutor, callback, filter)
    }

    fun read(): List<Output> {
        val selected = router.systemController.selectedRoutes
        return (selected + router.routes.filter { it.isSystemRoute }).distinctBy { it.id }.map { route ->
            Output(route.id, route.name.toString(), route.type, selected.any { it.id == route.id })
        }
    }

    fun transfer(id: String): Boolean {
        val route = router.routes.firstOrNull { it.isSystemRoute && it.id == id } ?: return false
        router.transferTo(route)
        return true
    }
    fun close() = router.unregisterRouteCallback(callback)
}

@CapacitorPlugin(name = "AudioOutput", permissions = [
    Permission(alias = "devices", strings = [Manifest.permission.BLUETOOTH_CONNECT])
])
class AudioOutputPlugin : Plugin() {
    private val audio by lazy { context.getSystemService(Context.AUDIO_SERVICE) as AudioManager }
    private var system: SystemRoutes? = null
    private val stream = AudioManager.STREAM_MUSIC
    private val permitted get() = Build.VERSION.SDK_INT < 31 ||
        getPermissionState("devices") == PermissionState.GRANTED

    private fun run(call: PluginCall, block: () -> JSObject) {
        activity.runOnUiThread {
            try { call.resolve(block()) }
            catch (e: Exception) { call.reject("系统未允许操作音频设备", e) }
        }
    }

    @SuppressLint("MissingPermission")
    private fun bluetoothClasses(): Map<String, Int> {
        if (!permitted) return emptyMap()
        return runCatching {
            val adapter = context.getSystemService(BluetoothManager::class.java)?.adapter
            adapter?.bondedDevices.orEmpty().mapNotNull { device ->
                val name = device.name ?: return@mapNotNull null
                val type = device.bluetoothClass?.deviceClass ?: return@mapNotNull null
                name to type
            }.toMap()
        }.getOrDefault(emptyMap())
    }

    @Suppress("DEPRECATION")
    private fun physical(): List<Device> {
        if (Build.VERSION.SDK_INT >= 33) {
            val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build()
            val devices = runCatching { audio.getAudioDevicesForAttributes(attrs) }.getOrNull()
            if (!devices.isNullOrEmpty()) return devices
        }
        val outputs = audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
        val type = when {
            audio.isBluetoothA2dpOn -> Device.TYPE_BLUETOOTH_A2DP
            audio.isWiredHeadsetOn -> outputs.firstOrNull { outputKind(it.type) in setOf("wired", "usb", "usbHeadset") }?.type
            else -> null
        }
        return outputs.filter { it.type == type }.take(1)
    }

    private fun routes(): List<Output> {
        val routes = if (Build.VERSION.SDK_INT >= 30) runCatching {
            val router = system ?: SystemRoutes(context).also { system = it }
            router.read()
        }.getOrDefault(emptyList()) else emptyList()
        val actual = physical()
        // Without route visibility Android can expose only a generic DEFAULT_ROUTE.
        if (routes.any { it.active } && (routes.size > 1 || actual.isEmpty())) return routes
        val legacy = context.getSystemService(Context.MEDIA_ROUTER_SERVICE) as MediaRouter
        val selected = legacy.getSelectedRoute(MediaRouter.ROUTE_TYPE_LIVE_AUDIO)
        val current = routes.firstOrNull { it.active }
        val result = mutableListOf<Output>()
        if (actual.isEmpty()) {
            result += current ?: Output("current", selected?.name?.toString().orEmpty(), 0, true)
        } else {
            for (device in actual) {
                val name = if (outputKind(device.type) == "speaker") "本机扬声器" else device.productName.toString()
                result += Output("device:" + device.id, name, device.type, true)
            }
        }
        for (device in audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            if (outputKind(device.type) == "other" || result.any { it.type == device.type }) continue
            val name = if (device.type == Device.TYPE_BUILTIN_SPEAKER) "本机扬声器" else device.productName.toString()
            result += Output("device:" + device.id, name, device.type, false)
        }
        return result
    }

    @PluginMethod
    fun read(call: PluginCall) = run(call) { snapshot() }

    internal fun snapshot(): JSObject {
        val outputs = routes()
        val classes = if (outputs.any { it.type == Device.TYPE_BLUETOOTH_A2DP }) bluetoothClasses() else emptyMap()
        val rows = JSArray()
        for (route in outputs) {
            val row = JSObject()
            row.put("id", route.id)
            row.put("name", route.name)
            row.put("kind", outputKind(route.type, classes[route.name]))
            row.put("active", route.active)
            rows.put(row)
        }
        return JSObject().apply {
            put("routes", rows)
            put("canIdentify", permitted)
            put("fixed", audio.isVolumeFixed)
            put("volume", audio.getStreamVolume(stream))
            put("max", audio.getStreamMaxVolume(stream))
            put("min", if (Build.VERSION.SDK_INT >= 28) audio.getStreamMinVolume(stream) else 0)
        }
    }

    @PluginMethod
    fun identify(call: PluginCall) {
        if (permitted) call.resolve() else requestPermissionForAlias("devices", call, "identified")
    }

    @PermissionCallback
    private fun identified(call: PluginCall) {
        call.resolve()
    }

    @PluginMethod
    fun volume(call: PluginCall) = run(call) {
        val level = requireNotNull(call.getInt("value"))
        require(!audio.isVolumeFixed && routes().any { it.active && it.id == call.getString("id") })
        val min = if (Build.VERSION.SDK_INT >= 28) audio.getStreamMinVolume(stream) else 0
        audio.setStreamVolume(stream, level.coerceIn(min, audio.getStreamMaxVolume(stream)), 0)
        JSObject()
    }

    @PluginMethod
    fun transfer(call: PluginCall) = run(call) {
        val id = requireNotNull(call.getString("id"))
        val sent = Build.VERSION.SDK_INT >= 30 && runCatching { system?.transfer(id) == true }.getOrDefault(false)
        JSObject().apply { put("sent", sent) }
    }

    @PluginMethod
    fun openSystem(call: PluginCall) = run(call) {
        val shown = Build.VERSION.SDK_INT >= 34 && runCatching {
            MediaRouter2.getInstance(context).showSystemOutputSwitcher()
        }.getOrDefault(false)
        if (!shown) {
            val fallback = Intent(Settings.ACTION_SOUND_SETTINGS)
            if (Build.VERSION.SDK_INT < 29 || runCatching {
                activity.startActivity(Intent(Settings.Panel.ACTION_VOLUME))
            }.isFailure) activity.startActivity(fallback)
        }
        JSObject()
    }

    private fun unregister() {
        if (Build.VERSION.SDK_INT >= 30) runCatching { system?.close() }
        system = null
    }

    @PluginMethod
    fun stop(call: PluginCall) = run(call) { unregister(); JSObject() }

    override fun handleOnDestroy() {
        unregister()
        super.handleOnDestroy()
    }
}
