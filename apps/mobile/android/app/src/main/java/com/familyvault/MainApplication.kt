package com.familyvault

import android.app.Application
import android.content.Intent
import android.os.Build
import android.util.Log
import com.facebook.react.ReactApplication
import com.facebook.react.ReactNativeHost
import com.facebook.react.ReactPackage
import com.facebook.react.config.ReactFeatureFlags
import com.facebook.react.defaults.DefaultReactNativeHost
import com.facebook.react.shell.MainReactPackage
import com.facebook.soloader.SoLoader
import java.io.File
import java.io.PrintWriter

/**
 * MainApplication: Initializes the React Native Android runtime,
 * loads native packages with autolinking, and binds the JavaScript bundle.
 */
class MainApplication : Application(), ReactApplication {

    override val reactNativeHost: ReactNativeHost =
        object : DefaultReactNativeHost(this) {
            override fun getUseDeveloperSupport(): Boolean = BuildConfig.DEBUG

            override fun getPackages(): List<ReactPackage> = listOf(
                MainReactPackage(),
                FamilyVaultNativePackage()
            )

            override fun getJSMainModuleName(): String = "index"

            override fun getBundleAssetName(): String = "index.android.bundle"

            override val isHermesEnabled: Boolean = true

            override val isNewArchEnabled: Boolean = false
        }

    override fun onCreate() {
        super.onCreate()

        // 0. Bail out early if running inside isolated crash reporter process to prevent infinite fork loop
        val processName = if (Build.VERSION.SDK_INT >= 28) {
            getProcessName()
        } else {
            try {
                File("/proc/self/cmdline").readText().trim { it <= ' ' || it == '\u0000' }
            } catch (e: Exception) {
                null
            }
        }
        if (processName != null && processName.endsWith(":crash")) {
            return
        }

        // 1. Initialize native SoLoader FIRST before any React Native classes or flags are referenced
        SoLoader.init(this, false)

        // 2. Explicitly enforce Old Architecture (Bridge mode) without Codegen/NDK requirements
        ReactFeatureFlags.enableBridgelessArchitecture = false
        ReactFeatureFlags.enableFabricRenderer = false
        ReactFeatureFlags.useTurboModules = false

        // 3. Robust uncaught exception trap that displays diagnostic screen in isolated process (:crash)
        val defaultHandler = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            val stack = Log.getStackTraceString(throwable)
            Log.e("FamilyVault", "FATAL EXCEPTION on thread ${thread.name}: ${throwable.message}\n$stack", throwable)

            // Save stack trace to internal storage
            try {
                val dir = getExternalFilesDir(null) ?: filesDir
                val logFile = File(dir, "familyvault_crash.txt")
                PrintWriter(logFile).use { writer ->
                    writer.println("Thread: ${thread.name}")
                    writer.println("Message: ${throwable.message}")
                    writer.println(stack)
                }
            } catch (ignored: Throwable) {}

            // Launch isolated diagnostic screen
            try {
                val safeStack = if (stack.length > 50000) stack.substring(0, 50000) + "\n...[truncated]" else stack
                val crashIntent = Intent(this, CrashReportActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
                    putExtra("thread_name", thread.name)
                    putExtra("error_message", throwable.message ?: throwable.javaClass.simpleName)
                    putExtra("error_stack", safeStack)
                }
                startActivity(crashIntent)
            } catch (t: Throwable) {
                Log.e("FamilyVault", "Could not start CrashReportActivity", t)
                defaultHandler?.uncaughtException(thread, throwable)
                return@setDefaultUncaughtExceptionHandler
            }

            // Cleanly kill the failed process so Android OS does not show "Family Vault keeps stopping"
            android.os.Process.killProcess(android.os.Process.myPid())
            System.exit(10)
        }
    }
}
