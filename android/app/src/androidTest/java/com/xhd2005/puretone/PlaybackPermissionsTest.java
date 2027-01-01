package com.xhd2005.puretone;

import static org.junit.Assert.*;

import android.content.Context;
import android.content.pm.PackageManager;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.Arrays;
import java.util.List;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class PlaybackPermissionsTest {

    @Test
    public void playbackDoesNotRequestMicrophoneAccess() throws Exception {
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("com.xhd2005.puretone", appContext.getPackageName());
        List<String> permissions = Arrays.asList(appContext.getPackageManager()
            .getPackageInfo(appContext.getPackageName(), PackageManager.GET_PERMISSIONS).requestedPermissions);
        assertTrue(permissions.contains("android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK"));
        assertFalse(permissions.contains("android.permission.RECORD_AUDIO"));
        assertFalse(permissions.contains("android.permission.FOREGROUND_SERVICE_MICROPHONE"));
    }
}
