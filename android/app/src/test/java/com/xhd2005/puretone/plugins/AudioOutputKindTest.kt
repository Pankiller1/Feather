package com.xhd2005.puretone.plugins

import android.bluetooth.BluetoothClass
import android.media.AudioDeviceInfo
import org.junit.Assert.assertEquals
import org.junit.Test

class AudioOutputKindTest {
    @Test fun recognizesWiredAndUsbOutputs() {
        assertEquals("speaker", outputKind(AudioDeviceInfo.TYPE_BUILTIN_SPEAKER))
        assertEquals("wired", outputKind(AudioDeviceInfo.TYPE_WIRED_HEADPHONES))
        assertEquals("usb", outputKind(AudioDeviceInfo.TYPE_USB_DEVICE))
        assertEquals("usbHeadset", outputKind(AudioDeviceInfo.TYPE_USB_HEADSET))
    }
    @Test fun bluetoothDoesNotGuessWhenClassIsUnavailable() {
        val a2dp = AudioDeviceInfo.TYPE_BLUETOOTH_A2DP
        assertEquals("bluetooth", outputKind(a2dp))
        assertEquals("btHeadset", outputKind(a2dp, BluetoothClass.Device.AUDIO_VIDEO_HEADPHONES))
        assertEquals("btSpeaker", outputKind(a2dp, BluetoothClass.Device.AUDIO_VIDEO_LOUDSPEAKER))
        assertEquals("btHeadset", outputKind(AudioDeviceInfo.TYPE_BLE_HEADSET))
        assertEquals("btSpeaker", outputKind(AudioDeviceInfo.TYPE_BLE_SPEAKER))
    }
}
