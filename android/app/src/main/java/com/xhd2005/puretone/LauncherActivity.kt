package com.xhd2005.puretone

import android.app.Activity
import android.content.Intent
import android.os.Bundle

// Android can finish activities started through an alias when it is disabled.
// Keep the player task attached to MainActivity across launcher icon changes.
class LauncherActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        startActivity(
            Intent(this, MainActivity::class.java)
                .setAction(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_LAUNCHER)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        finish()
    }
}
