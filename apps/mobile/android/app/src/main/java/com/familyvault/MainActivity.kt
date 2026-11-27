package com.familyvault

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.WindowManager
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate

/**
 * MainActivity: The main native Android entrypoint hosting FamilyVault.
 * Extends ReactActivity to mount the React Native component tree.
 */
class MainActivity : ReactActivity() {

    companion object {
        private const val PERMISSION_REQ_CODE = 1001
    }

    override fun getMainComponentName(): String = "FamilyVault"

    override fun createReactActivityDelegate(): ReactActivityDelegate =
        DefaultReactActivityDelegate(this, mainComponentName, false)

    override fun onCreate(savedInstanceState: Bundle?) {
        try {
            // Enforce FLAG_SECURE to block screenshots and task switcher previews immediately
            window.setFlags(
                WindowManager.LayoutParams.FLAG_SECURE,
                WindowManager.LayoutParams.FLAG_SECURE
            )
            // Pass null instead of savedInstanceState to prevent Android from restoring stale React Native fragments
            super.onCreate(null)
        } catch (t: Throwable) {
            Log.e("FamilyVault", "Fatal error during MainActivity.onCreate", t)
            try {
                val intent = Intent(this, CrashReportActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
                    putExtra("thread_name", Thread.currentThread().name)
                    putExtra("error_message", t.message ?: t.javaClass.simpleName)
                    putExtra("error_stack", Log.getStackTraceString(t))
                }
                startActivity(intent)
                finish()
            } catch (ignored: Throwable) {}
        }
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        setIntent(intent)
    }

    override fun onStart() {
        super.onStart()
        checkAndRequestPermissions()
    }

    private fun checkAndRequestPermissions() {
        val permissionsToRequest = mutableListOf<String>()

        // Core dangerous permissions needed for media, voice, and emergency features
        val basePermissions = arrayOf(
            android.Manifest.permission.CAMERA,
            android.Manifest.permission.RECORD_AUDIO,
            android.Manifest.permission.ACCESS_FINE_LOCATION,
            android.Manifest.permission.ACCESS_COARSE_LOCATION
        )

        for (perm in basePermissions) {
            if (ContextCompat.checkSelfPermission(this, perm) !=
                android.content.pm.PackageManager.PERMISSION_GRANTED) {
                permissionsToRequest.add(perm)
            }
        }

        // Android 13+ (API 33) permissions
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val api33Permissions = arrayOf(
                android.Manifest.permission.POST_NOTIFICATIONS,
                android.Manifest.permission.NEARBY_WIFI_DEVICES,
                android.Manifest.permission.READ_MEDIA_IMAGES,
                android.Manifest.permission.READ_MEDIA_VIDEO
            )
            for (perm in api33Permissions) {
                if (ContextCompat.checkSelfPermission(this, perm) !=
                    android.content.pm.PackageManager.PERMISSION_GRANTED) {
                    permissionsToRequest.add(perm)
                }
            }
        } else {
            // Android 12 and below storage
            if (ContextCompat.checkSelfPermission(this, android.Manifest.permission.READ_EXTERNAL_STORAGE) !=
                android.content.pm.PackageManager.PERMISSION_GRANTED) {
                permissionsToRequest.add(android.Manifest.permission.READ_EXTERNAL_STORAGE)
            }
        }

        // Android 12+ (API 31) Bluetooth permissions
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val btPermissions = arrayOf(
                android.Manifest.permission.BLUETOOTH_SCAN,
                android.Manifest.permission.BLUETOOTH_CONNECT,
                android.Manifest.permission.BLUETOOTH_ADVERTISE
            )
            for (perm in btPermissions) {
                if (ContextCompat.checkSelfPermission(this, perm) !=
                    android.content.pm.PackageManager.PERMISSION_GRANTED) {
                    permissionsToRequest.add(perm)
                }
            }
        }

        if (permissionsToRequest.isNotEmpty()) {
            ActivityCompat.requestPermissions(
                this,
                permissionsToRequest.toTypedArray(),
                PERMISSION_REQ_CODE
            )
        }
    }
}
