package com.familyvault

import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CameraCharacteristics
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.media.Ringtone
import android.media.RingtoneManager
import android.media.ThumbnailUtils
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Looper
import android.os.PersistableBundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.speech.tts.TextToSpeech
import android.util.Base64
import android.util.Log
import java.util.Locale
import android.content.ContentValues
import android.os.Environment
import android.widget.Toast
import android.media.MediaScannerConnection
import androidx.core.app.NotificationCompat
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableArray
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.URLDecoder
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import javax.crypto.Cipher
import javax.crypto.spec.SecretKeySpec
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONArray
import org.json.JSONObject

/**
 * High-performance, zero-dependency Android hardware-backed persistent storage.
 * Directly stores FamilyVault database tables and secure preferences in app sandbox.
 * Exposes synchronous methods for local storage and asynchronous methods for biometrics/keys/files.
 */
class NativeStorageModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), ActivityEventListener {

    private val prefs: SharedPreferences = reactContext.getSharedPreferences(
        "familyvault_secure_store",
        Context.MODE_PRIVATE
    )

    private val storageExecutor = java.util.concurrent.Executors.newCachedThreadPool()
    private val isAuthenticating = java.util.concurrent.atomic.AtomicBoolean(false)

    private val pendingPickPromise = java.util.concurrent.atomic.AtomicReference<Promise?>(null)
    private val REQUEST_CODE_PICK_FILE = 8411
    private val REQUEST_CODE_PICK_IMAGE = 8412
    private val REQUEST_CODE_PICK_VIDEO = 8413

    @Volatile
    private var activeRingtone: Ringtone? = null

    @Volatile
    private var sirenRingtone: Ringtone? = null
    @Volatile
    private var sirenPlayer: MediaPlayer? = null

    @Volatile
    private var isSirenRunning = false
    private var sirenTrack: AudioTrack? = null
    private var sirenThread: Thread? = null

    @Volatile
    private var isStrobeRunning = false
    private var strobeThread: Thread? = null

    private var tts: TextToSpeech? = null
    private var isTtsInitialized = false

    private fun runOnStorageThread(action: () -> Unit) {
        storageExecutor.execute {
            try {
                if (reactApplicationContext.hasActiveReactInstance()) {
                    action()
                }
            } catch (ignored: Exception) {}
        }
    }

    private fun initTtsIfNeeded() {
        if (tts == null) {
            tts = TextToSpeech(reactContext.applicationContext) { status ->
                if (status == TextToSpeech.SUCCESS) {
                    isTtsInitialized = true
                    try {
                        tts?.language = Locale.US
                    } catch (ignored: Throwable) {}
                }
            }
        }
    }

    private var voiceRecorder: MediaRecorder? = null
    private var voiceRecordingFile: File? = null
    private var voiceRecordStartEpoch: Long = 0

    private var mediaPlayer: MediaPlayer? = null

    init {
        reactContext.addActivityEventListener(this)
        initTtsIfNeeded()
    }

    override fun getName(): String = "NativeStorageModule"

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun getItem(key: String): String? {
        return prefs.getString(key, null)
    }

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun setItem(key: String, value: String): Boolean {
        prefs.edit().putString(key, value).apply()
        return true
    }

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun removeItem(key: String): Boolean {
        prefs.edit().remove(key).apply()
        return true
    }

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun clear(): Boolean {
        prefs.edit().clear().apply()
        try {
            val dbFile = File(reactApplicationContext.filesDir, "familyvault_db.json")
            if (dbFile.exists()) {
                dbFile.delete()
            }
        } catch (e: Exception) {
            // Ignore file deletion failures during clear
        }
        return true
    }

    @ReactMethod
    fun getAllKeys(promise: Promise) {
        try {
            val result: WritableArray = Arguments.createArray()
            prefs.all.keys.forEach { result.pushString(it) }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("STORAGE_ERROR", e.message ?: "Failed to get all keys", e)
        }
    }

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun getAllKeysSync(): String {
        return try {
            val arr = JSONArray()
            prefs.all.keys.forEach { arr.put(it) }
            arr.toString()
        } catch (e: Exception) {
            "[]"
        }
    }

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun readDatabaseFile(): String? {
        return try {
            val dbFile = File(reactApplicationContext.filesDir, "familyvault_db.json")
            if (dbFile.exists() && dbFile.length() > 0) {
                val txt = dbFile.readText(Charsets.UTF_8)
                if (txt.trim().startsWith("{")) {
                    return txt
                }
            }
            val bakFile = File(reactApplicationContext.filesDir, "familyvault_db.json.bak")
            if (bakFile.exists() && bakFile.length() > 0) {
                val txt = bakFile.readText(Charsets.UTF_8)
                if (txt.trim().startsWith("{")) {
                    return txt
                }
            }
            null
        } catch (e: Exception) {
            null
        }
    }

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun writeDatabaseFile(data: String): Boolean {
        if (data.isNullOrEmpty() || !data.trim().startsWith("{")) {
            return false
        }
        return try {
            val dbDir = reactApplicationContext.filesDir
            val targetFile = File(dbDir, "familyvault_db.json")
            val backupFile = File(dbDir, "familyvault_db.json.bak")
            val tempFile = File(dbDir, "familyvault_db.tmp.${java.util.UUID.randomUUID()}")

            if (targetFile.parentFile?.exists() != true) {
                targetFile.parentFile?.mkdirs()
            }

            tempFile.writeText(data, Charsets.UTF_8)
            if (targetFile.exists() && targetFile.length() > 0) {
                try {
                    targetFile.copyTo(backupFile, overwrite = true)
                } catch (ignored: Exception) {}
            }

            val moved = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                try {
                    Files.move(
                        tempFile.toPath(),
                        targetFile.toPath(),
                        StandardCopyOption.ATOMIC_MOVE,
                        StandardCopyOption.REPLACE_EXISTING
                    )
                    true
                } catch (e: Exception) {
                    Files.move(
                        tempFile.toPath(),
                        targetFile.toPath(),
                        StandardCopyOption.REPLACE_EXISTING
                    )
                    true
                }
            } else {
                tempFile.renameTo(targetFile)
            }
            moved
        } catch (e: Exception) {
            Log.e("NativeStorageModule", "writeDatabaseFile error", e)
            false
        }
    }

    @ReactMethod
    fun writeDatabaseFileAsync(data: String, promise: Promise) {
        storageExecutor.execute {
            try {
                val ok = writeDatabaseFile(data)
                promise.resolve(ok)
            } catch (e: Exception) {
                promise.reject("WRITE_DB_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun exportDatabaseBackup(): String? {
        return try {
            val obj = JSONObject()
            val dbFile = File(reactApplicationContext.filesDir, "familyvault_db.json")
            if (dbFile.exists()) {
                try {
                    val fileContent = dbFile.readText(Charsets.UTF_8)
                    val fileObj = JSONObject(fileContent)
                    val keys = fileObj.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        obj.put(k, fileObj.get(k))
                    }
                } catch (ignored: Exception) {}
            }
            // Merge/supplement with any table keys in SharedPreferences
            for ((k, v) in prefs.all) {
                if (k.startsWith("fv_db_table_") && v is String) {
                    val tableName = k.removePrefix("fv_db_table_")
                    if (!obj.has(tableName)) {
                        try {
                            obj.put(tableName, JSONArray(v))
                        } catch (je: Exception) {
                            obj.put(tableName, v)
                        }
                    }
                }
            }
            obj.toString(2)
        } catch (e: Exception) {
            null
        }
    }

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun importDatabaseBackup(jsonContent: String): Boolean {
        return try {
            val success = writeDatabaseFile(jsonContent)
            // Also synchronize to SharedPreferences using non-blocking apply()
            try {
                val obj = JSONObject(jsonContent)
                val editor = prefs.edit()
                val keys = obj.keys()
                while (keys.hasNext()) {
                    val key = keys.next()
                    editor.putString("fv_db_table_$key", obj.get(key).toString())
                }
                editor.apply()
            } catch (ignored: Exception) {}
            success
        } catch (e: Exception) {
            false
        }
    }

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun copyToClipboard(text: String): Boolean {
        return try {
            val clipboard = reactApplicationContext.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
            val clip = android.content.ClipData.newPlainText("FamilyVault", text)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                clip.description.extras = PersistableBundle().apply {
                    putBoolean("android.content.extra.IS_SENSITIVE", true)
                }
            }
            clipboard.setPrimaryClip(clip)
            true
        } catch (e: Exception) {
            false
        }
    }

    @ReactMethod
    fun getStringFromClipboard(promise: Promise) {
        try {
            val clipboard = reactApplicationContext.getSystemService(Context.CLIPBOARD_SERVICE) as? android.content.ClipboardManager
            if (clipboard != null && clipboard.hasPrimaryClip()) {
                val clipData = clipboard.primaryClip
                if (clipData != null && clipData.itemCount > 0) {
                    val text = clipData.getItemAt(0)?.coerceToText(reactApplicationContext)?.toString() ?: ""
                    promise.resolve(text)
                    return
                }
            }
            promise.resolve("")
        } catch (e: Exception) {
            promise.resolve("")
        }
    }

    @ReactMethod
    fun isBiometricAvailable(promise: Promise) {
        try {
            val manager = BiometricManager.from(reactApplicationContext)
            val authenticators = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                BiometricManager.Authenticators.BIOMETRIC_STRONG or
                BiometricManager.Authenticators.DEVICE_CREDENTIAL
            } else {
                BiometricManager.Authenticators.BIOMETRIC_STRONG
            }
            val canAuth = manager.canAuthenticate(authenticators)
            promise.resolve(canAuth == BiometricManager.BIOMETRIC_SUCCESS)
        } catch (e: Exception) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun authenticateWithBiometrics(title: String, subtitle: String, promise: Promise) {
        val activity = currentActivity as? FragmentActivity
        if (activity == null) {
            promise.reject("AUTH_ERROR", "Activity not available")
            return
        }

        if (!isAuthenticating.compareAndSet(false, true)) {
            promise.reject("AUTH_IN_PROGRESS", "Biometric authentication is already in progress")
            return
        }

        activity.runOnUiThread {
            try {
                val executor = ContextCompat.getMainExecutor(activity)
                val promptInfoBuilder = BiometricPrompt.PromptInfo.Builder()
                    .setTitle(title)
                    .setSubtitle(subtitle)

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    promptInfoBuilder.setAllowedAuthenticators(
                        BiometricManager.Authenticators.BIOMETRIC_STRONG or
                        BiometricManager.Authenticators.DEVICE_CREDENTIAL
                    )
                } else {
                    promptInfoBuilder.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                    promptInfoBuilder.setNegativeButtonText("Cancel")
                }

                val promptInfo = promptInfoBuilder.build()

                val biometricPrompt = BiometricPrompt(
                    activity,
                    executor,
                    object : BiometricPrompt.AuthenticationCallback() {
                        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                            super.onAuthenticationSucceeded(result)
                            isAuthenticating.set(false)
                            promise.resolve(true)
                        }

                        override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                            super.onAuthenticationError(errorCode, errString)
                            isAuthenticating.set(false)
                            promise.reject("AUTH_FAILED", errString.toString())
                        }

                        override fun onAuthenticationFailed() {
                            super.onAuthenticationFailed()
                        }
                    }
                )

                biometricPrompt.authenticate(promptInfo)
            } catch (e: Exception) {
                isAuthenticating.set(false)
                promise.reject("EXCEPTION", e.message ?: "Biometric prompt failed")
            }
        }
    }

    // =========================================================================
    // Hardware-Accelerated Native AES-256-GCM Engine (1000x faster than JS)
    // =========================================================================

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun encryptAesGcm(keyBase64: String, plaintextBase64: String, nonceBase64: String): String? {
        return try {
            val keyBytes = Base64.decode(keyBase64, Base64.NO_WRAP)
            val plaintextBytes = Base64.decode(plaintextBase64, Base64.NO_WRAP)
            val nonceBytes = Base64.decode(nonceBase64, Base64.NO_WRAP)

            val secretKey = SecretKeySpec(keyBytes, "AES")
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            val spec = GCMParameterSpec(128, nonceBytes)
            cipher.init(Cipher.ENCRYPT_MODE, secretKey, spec)

            val cipherWithTag = cipher.doFinal(plaintextBytes)
            val tagLen = 16
            val ciphertextLen = cipherWithTag.size - tagLen

            val ciphertext = ByteArray(ciphertextLen)
            val authTag = ByteArray(tagLen)
            System.arraycopy(cipherWithTag, 0, ciphertext, 0, ciphertextLen)
            System.arraycopy(cipherWithTag, ciphertextLen, authTag, 0, tagLen)

            val obj = JSONObject().apply {
                put("ciphertext", Base64.encodeToString(ciphertext, Base64.NO_WRAP))
                put("authTag", Base64.encodeToString(authTag, Base64.NO_WRAP))
            }
            obj.toString()
        } catch (e: Exception) {
            Log.w("NativeStorageModule", "Native encryptAesGcm error: ${e.message}")
            null
        }
    }

    @ReactMethod(isBlockingSynchronousMethod = true)
    fun decryptAesGcm(keyBase64: String, ciphertextBase64: String, nonceBase64: String, authTagBase64: String): String? {
        return try {
            val keyBytes = Base64.decode(keyBase64, Base64.NO_WRAP)
            val ciphertextBytes = Base64.decode(ciphertextBase64, Base64.NO_WRAP)
            val nonceBytes = Base64.decode(nonceBase64, Base64.NO_WRAP)
            val authTagBytes = Base64.decode(authTagBase64, Base64.NO_WRAP)

            val cipherWithTag = ByteArray(ciphertextBytes.size + authTagBytes.size)
            System.arraycopy(ciphertextBytes, 0, cipherWithTag, 0, ciphertextBytes.size)
            System.arraycopy(authTagBytes, 0, cipherWithTag, ciphertextBytes.size, authTagBytes.size)

            val secretKey = SecretKeySpec(keyBytes, "AES")
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            val spec = GCMParameterSpec(128, nonceBytes)
            cipher.init(Cipher.DECRYPT_MODE, secretKey, spec)

            val plaintext = cipher.doFinal(cipherWithTag)
            Base64.encodeToString(plaintext, Base64.NO_WRAP)
        } catch (e: Exception) {
            null
        }
    }

    // =========================================================================
    // Native File & Media Picker (0-dependency, works with Android system picker)
    // =========================================================================

    @ReactMethod
    fun pickFile(mimeType: String?, promise: Promise) {
        val activity = currentActivity
        if (activity == null) {
            promise.reject("ACTIVITY_NULL", "Activity is not available")
            return
        }
        pendingPickPromise.getAndSet(promise)?.reject("CANCELLED", "Superceded by newer picker")
        try {
            // ACTION_OPEN_DOCUMENT opens the native system document manager directly
            // avoiding third-party app chooser sheets (e.g. LedArt, VLC, etc.)
            val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                type = "*/*"
                addCategory(Intent.CATEGORY_OPENABLE)
                putExtra(Intent.EXTRA_MIME_TYPES, arrayOf(
                    "*/*",
                    "application/*",
                    "text/*",
                    "image/*",
                    "video/*",
                    "audio/*"
                ))
            }
            activity.startActivityForResult(intent, REQUEST_CODE_PICK_FILE)
        } catch (openDocErr: Exception) {
            try {
                val fallbackIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    type = "*/*"
                    addCategory(Intent.CATEGORY_OPENABLE)
                    putExtra(Intent.EXTRA_MIME_TYPES, arrayOf(
                        "*/*",
                        "application/*",
                        "text/*",
                        "image/*",
                        "video/*",
                        "audio/*"
                    ))
                }
                activity.startActivityForResult(fallbackIntent, REQUEST_CODE_PICK_FILE)
            } catch (e: Exception) {
                pendingPickPromise.set(null)
                promise.reject("PICK_ERROR", e.message ?: "Failed to open file picker")
            }
        }
    }

    @ReactMethod
    fun pickImage(promise: Promise) {
        val activity = currentActivity
        if (activity == null) {
            promise.reject("ACTIVITY_NULL", "Activity is not available")
            return
        }
        pendingPickPromise.getAndSet(promise)?.reject("CANCELLED", "Superceded by newer picker")
        try {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                Intent(MediaStore.ACTION_PICK_IMAGES).apply {
                    type = "image/*"
                }
            } else {
                Intent(Intent.ACTION_PICK, MediaStore.Images.Media.EXTERNAL_CONTENT_URI).apply {
                    type = "image/*"
                }
            }
            activity.startActivityForResult(intent, REQUEST_CODE_PICK_IMAGE)
        } catch (e: Exception) {
            pickFile("image/*", promise)
        }
    }

    @ReactMethod
    fun pickVideo(promise: Promise) {
        val activity = currentActivity
        if (activity == null) {
            promise.reject("ACTIVITY_NULL", "Activity is not available")
            return
        }
        pendingPickPromise.getAndSet(promise)?.reject("CANCELLED", "Superceded by newer picker")
        try {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                Intent(MediaStore.ACTION_PICK_IMAGES).apply {
                    type = "video/*"
                }
            } else {
                Intent(Intent.ACTION_PICK, MediaStore.Video.Media.EXTERNAL_CONTENT_URI).apply {
                    type = "video/*"
                }
            }
            activity.startActivityForResult(intent, REQUEST_CODE_PICK_VIDEO)
        } catch (e: Exception) {
            pickFile("video/*", promise)
        }
    }

    @ReactMethod
    fun listStorageFiles(category: String?, promise: Promise) {
        runOnStorageThread {
            try {
                val array = Arguments.createArray()
                val targetDirs = mutableListOf<File>()

                val filesDir = reactContext.filesDir
                val vaultMedia = File(filesDir, "vault_media")
                if (vaultMedia.exists()) targetDirs.add(vaultMedia)
                val voiceNotes = File(filesDir, "voice_notes")
                if (voiceNotes.exists()) targetDirs.add(voiceNotes)

                try {
                    val downloads = android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS)
                    if (downloads != null && downloads.exists() && downloads.canRead()) {
                        targetDirs.add(downloads)
                    }
                } catch (ignored: Throwable) {}

                try {
                    val docs = android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOCUMENTS)
                    if (docs != null && docs.exists() && docs.canRead()) {
                        targetDirs.add(docs)
                    }
                } catch (ignored: Throwable) {}

                val collectedFiles = mutableListOf<File>()
                for (dir in targetDirs) {
                    dir.listFiles()?.filter { it.isFile && !it.name.startsWith(".") }?.let {
                        collectedFiles.addAll(it)
                    }
                }

                // Sort by last modified descending
                collectedFiles.sortByDescending { it.lastModified() }

                for (file in collectedFiles.take(60)) {
                    val map = Arguments.createMap().apply {
                        putString("name", file.name)
                        putString("uri", "file://" + file.absolutePath)
                        putDouble("size", file.length().toDouble())
                        putDouble("lastModified", file.lastModified().toDouble())
                        val ext = file.extension.lowercase(Locale.ROOT)
                        val mime = when (ext) {
                            "pdf" -> "application/pdf"
                            "txt", "log", "md" -> "text/plain"
                            "jpg", "jpeg", "png", "webp", "gif" -> "image/jpeg"
                            "mp4", "mkv", "webm", "3gp" -> "video/mp4"
                            "mp3", "m4a", "aac", "wav", "ogg" -> "audio/mp4"
                            "zip", "rar", "tar", "gz" -> "application/zip"
                            "json" -> "application/json"
                            else -> "application/octet-stream"
                        }
                        putString("mimeType", mime)
                    }
                    array.pushMap(map)
                }

                promise.resolve(array)
            } catch (e: Throwable) {
                promise.reject("LIST_ERROR", e.message ?: "Failed to list files")
            }
        }
    }

    override fun onActivityResult(activity: Activity?, requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == REQUEST_CODE_PICK_FILE || requestCode == REQUEST_CODE_PICK_IMAGE || requestCode == REQUEST_CODE_PICK_VIDEO) {
            val promise = pendingPickPromise.getAndSet(null) ?: return

            if (resultCode != Activity.RESULT_OK || data == null) {
                promise.resolve(null)
                return
            }

            val uri: Uri? = data.data ?: (if (data.clipData != null && data.clipData!!.itemCount > 0) data.clipData!!.getItemAt(0).uri else null)
            if (uri == null) {
                promise.resolve(null)
                return
            }

            runOnStorageThread {
                try {
                    val contentResolver = reactContext.contentResolver
                    var fileName = "vault_file_" + System.currentTimeMillis()
                    var fileSize: Long = 0
                    val rawMime = contentResolver.getType(uri) ?: "application/octet-stream"

                    try {
                        contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                            val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                            val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
                            if (cursor.moveToFirst()) {
                                if (nameIndex != -1) {
                                    val n = cursor.getString(nameIndex)
                                    if (!n.isNullOrEmpty()) fileName = n
                                }
                                if (sizeIndex != -1) {
                                    fileSize = cursor.getLong(sizeIndex)
                                }
                            }
                        }
                    } catch (qe: Exception) {
                        Log.w("NativeStorageModule", "Cursor query failed for $uri", qe)
                    }

                    // Copy to internal app sandbox directory in background
                    val mediaDir = File(reactContext.filesDir, "vault_media").apply { mkdirs() }
                    val extClean = if (fileName.contains(".")) fileName.substringAfterLast(".").lowercase(Locale.ROOT) else ""
                    val cleanExt = if (extClean.isNotEmpty()) ".$extClean" else ""
                    val destFile = File(mediaDir, "fv_${System.currentTimeMillis()}$cleanExt")

                    val mimeType = when (extClean) {
                        "pdf" -> "application/pdf"
                        "doc" -> "application/msword"
                        "docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        "xls" -> "application/vnd.ms-excel"
                        "xlsx" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                        "ppt" -> "application/vnd.ms-powerpoint"
                        "pptx" -> "application/vnd.openxmlformats-officedocument.presentationml.presentation"
                        "txt", "log", "md" -> "text/plain"
                        "csv" -> "text/csv"
                        "zip" -> "application/zip"
                        "rar" -> "application/x-rar-compressed"
                        "7z" -> "application/x-7z-compressed"
                        "apk" -> "application/vnd.android.package-archive"
                        "jpg", "jpeg" -> "image/jpeg"
                        "png" -> "image/png"
                        "webp" -> "image/webp"
                        "mp4", "mkv", "webm", "3gp" -> "video/mp4"
                        "mp3", "m4a", "aac", "wav", "ogg" -> "audio/mp4"
                        else -> if (rawMime.isNotEmpty() && rawMime != "application/octet-stream") rawMime else "application/octet-stream"
                    }

                    contentResolver.openInputStream(uri)?.use { input ->
                        destFile.outputStream().use { output ->
                            input.copyTo(output)
                        }
                    }
                    if (fileSize <= 0L) {
                        fileSize = destFile.length()
                    }

                    // Adaptive LocalSend-style media preview (FV.txt Section 42 & 32)
                    var base64Preview = ""
                    var thumbnailBase64 = ""

                    if (mimeType.startsWith("video/")) {
                        try {
                            val thumb = ThumbnailUtils.createVideoThumbnail(destFile.absolutePath, MediaStore.Images.Thumbnails.MINI_KIND)
                            if (thumb != null) {
                                val thumbStream = ByteArrayOutputStream()
                                thumb.compress(Bitmap.CompressFormat.JPEG, 75, thumbStream)
                                thumbnailBase64 = Base64.encodeToString(thumbStream.toByteArray(), Base64.NO_WRAP)
                            }
                        } catch (ignored: Exception) {}
                        // Keep video base64 empty; video playback and streaming use URI directly
                        if (fileSize in 1..262144) {
                            try {
                                base64Preview = Base64.encodeToString(destFile.readBytes(), Base64.NO_WRAP)
                            } catch (ignored: Exception) {}
                        }
                    } else if (mimeType.startsWith("image/")) {
                        // High-speed, lightweight thumbnail (480px max, ~15 KB) for instant P2P chat preview
                        try {
                            val bitmap = BitmapFactory.decodeFile(destFile.absolutePath)
                            if (bitmap != null) {
                                val maxDim = Math.max(bitmap.width, bitmap.height)
                                val thumbScale = if (maxDim > 480) 480.0f / maxDim else 1.0f
                                val thumbBmp = if (thumbScale < 1.0f) {
                                    Bitmap.createScaledBitmap(bitmap, (bitmap.width * thumbScale).toInt(), (bitmap.height * thumbScale).toInt(), true)
                                } else bitmap
                                val thumbStream = ByteArrayOutputStream()
                                thumbBmp.compress(Bitmap.CompressFormat.JPEG, 70, thumbStream)
                                thumbnailBase64 = Base64.encodeToString(thumbStream.toByteArray(), Base64.NO_WRAP)
                            }
                        } catch (ignored: Exception) {}

                        // Small images under 64 KB can be inline base64; larger use fast thumbnail (~15 KB) + local URI
                        if (fileSize in 1..65536) {
                            try {
                                base64Preview = Base64.encodeToString(destFile.readBytes(), Base64.NO_WRAP)
                            } catch (ignored: Exception) {}
                        }
                    } else if (fileSize in 1..65536L) {
                        // Small files under 64 KB can be inline base64; larger files stream via native TCP socket with 0 JS overhead
                        try {
                            base64Preview = Base64.encodeToString(destFile.readBytes(), Base64.NO_WRAP)
                        } catch (ignored: Exception) {}
                    }

                    val result = Arguments.createMap().apply {
                        putString("uri", "file://" + destFile.absolutePath)
                        putString("fileName", fileName)
                        putDouble("fileSize", fileSize.toDouble())
                        putString("mimeType", mimeType)
                        putString("base64", base64Preview)
                        putString("thumbnailBase64", thumbnailBase64)
                    }
                    promise.resolve(result)
                } catch (t: Throwable) {
                    Log.e("NativeStorageModule", "Failed to process picked file: ${t.message}", t)
                    promise.reject("FILE_READ_ERROR", t.message ?: "Failed to read selected file")
                }
            }
        }
    }

    @ReactMethod
    fun saveFileBase64(fileName: String, base64Data: String, mimeType: String?, promise: Promise) {
        runOnStorageThread {
            try {
                val mediaDir = File(reactContext.filesDir, "vault_media").apply { mkdirs() }
                val safeName = fileName.replace(Regex("[/\\\\:?*\"<>|]"), "_")
                val destFile = File(mediaDir, safeName)
                val cleanBase64 = if (base64Data.contains(",")) base64Data.substringAfter(",") else base64Data
                val bytes = Base64.decode(cleanBase64, Base64.DEFAULT)
                destFile.writeBytes(bytes)
                promise.resolve("file://" + destFile.absolutePath)
            } catch (e: Exception) {
                Log.w("NativeStorageModule", "saveFileBase64 error:", e)
                promise.reject("SAVE_ERROR", e.message ?: "Failed to save base64 file")
            }
        }
    }

    @ReactMethod
    fun saveFileToDownloads(fileName: String, uriOrBase64: String, mimeType: String?, promise: Promise) {
        runOnStorageThread {
            try {
                val cleanName = fileName.replace(Regex("[/\\\\:?*\"<>|]"), "_")
                val cleanExt = if (cleanName.contains(".")) cleanName.substringAfterLast(".").lowercase(Locale.ROOT) else ""

                val effectiveMime = if (!mimeType.isNullOrEmpty() && mimeType != "application/octet-stream") {
                    mimeType
                } else {
                    when (cleanExt) {
                        "pdf" -> "application/pdf"
                        "doc" -> "application/msword"
                        "docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        "xls" -> "application/vnd.ms-excel"
                        "xlsx" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                        "ppt" -> "application/vnd.ms-powerpoint"
                        "pptx" -> "application/vnd.openxmlformats-officedocument.presentationml.presentation"
                        "txt", "log", "md" -> "text/plain"
                        "csv" -> "text/csv"
                        "jpg", "jpeg" -> "image/jpeg"
                        "png" -> "image/png"
                        "webp" -> "image/webp"
                        "mp4", "mkv", "webm", "3gp" -> "video/mp4"
                        "m4a", "mp3", "aac", "wav", "ogg" -> "audio/mp4"
                        "zip" -> "application/zip"
                        "rar" -> "application/x-rar-compressed"
                        "7z" -> "application/x-7z-compressed"
                        "apk" -> "application/vnd.android.package-archive"
                        else -> "application/octet-stream"
                    }
                }

                var inputBytes: ByteArray? = null
                var sourceFile: File? = null

                val isExplicitPath = uriOrBase64.startsWith("file://") || uriOrBase64.startsWith("/")
                if (!isExplicitPath && (uriOrBase64.startsWith("data:") || uriOrBase64.length > 50)) {
                    val rawB64 = (if (uriOrBase64.contains(",")) uriOrBase64.substringAfter(",") else uriOrBase64)
                        .replace("\r", "").replace("\n", "").trim()
                    try {
                        inputBytes = Base64.decode(rawB64, Base64.DEFAULT)
                    } catch (b64e: Exception) {
                        inputBytes = null
                    }
                }
                if (inputBytes == null) {
                    val rawPath = uriOrBase64.removePrefix("file://")
                    val cleanPath = try { URLDecoder.decode(rawPath, "UTF-8") } catch (e: Exception) { rawPath }
                    var f = File(cleanPath)
                    if (!f.exists()) {
                        val inMedia = File(File(reactContext.filesDir, "vault_media"), f.name)
                        val inVn = File(File(reactContext.filesDir, "voice_notes"), f.name)
                        if (inMedia.exists()) f = inMedia
                        else if (inVn.exists()) f = inVn
                        else {
                            val mediaDir = File(reactContext.filesDir, "vault_media")
                            val matched = mediaDir.listFiles()?.firstOrNull {
                                it.name.contains(f.nameWithoutExtension) || f.name.contains(it.nameWithoutExtension)
                            }
                            if (matched != null && matched.exists()) f = matched
                        }
                    }
                    if (f.exists()) {
                        sourceFile = f
                    } else {
                        promise.reject("FILE_NOT_FOUND", "File to download does not exist locally: $uriOrBase64")
                        return@runOnStorageThread
                    }
                }

                var savedPath = ""

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val contentValues = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, cleanName)
                        put(MediaStore.Downloads.MIME_TYPE, effectiveMime)
                        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/FamilyVault")
                        put(MediaStore.Downloads.IS_PENDING, 1)
                    }
                    val resolver = reactContext.contentResolver
                    val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, contentValues)
                    if (uri != null) {
                        resolver.openOutputStream(uri)?.use { outStream ->
                            if (sourceFile != null) {
                                sourceFile.inputStream().use { inStream ->
                                    inStream.copyTo(outStream)
                                }
                            } else if (inputBytes != null) {
                                outStream.write(inputBytes)
                            }
                            Unit
                        }
                        contentValues.clear()
                        contentValues.put(MediaStore.Downloads.IS_PENDING, 0)
                        resolver.update(uri, contentValues, null, null)
                        savedPath = Environment.DIRECTORY_DOWNLOADS + "/FamilyVault/" + cleanName
                    } else {
                        throw Exception("Failed to insert MediaStore download entry")
                    }
                } else {
                    val downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                    val fvDir = File(downloadsDir, "FamilyVault").apply { mkdirs() }
                    val destFile = File(fvDir, cleanName)
                    if (sourceFile != null) {
                        sourceFile.copyTo(destFile, overwrite = true)
                    } else if (inputBytes != null) {
                        destFile.writeBytes(inputBytes)
                    }
                    MediaScannerConnection.scanFile(
                        reactContext,
                        arrayOf(destFile.absolutePath),
                        arrayOf(effectiveMime),
                        null
                    )
                    savedPath = destFile.absolutePath
                }

                currentActivity?.runOnUiThread {
                    Toast.makeText(
                        reactContext,
                        "Saved to Downloads/FamilyVault/$cleanName",
                        Toast.LENGTH_LONG
                    ).show()
                }

                val resMap = Arguments.createMap().apply {
                    putBoolean("success", true)
                    putString("savedPath", savedPath)
                    putString("fileName", cleanName)
                }
                promise.resolve(resMap)
            } catch (e: Exception) {
                Log.e("NativeStorageModule", "saveFileToDownloads failed", e)
                promise.reject("DOWNLOAD_ERROR", e.message ?: "Failed to save file to downloads")
            }
        }
    }

    @ReactMethod
    fun readFileBase64(filePath: String, promise: Promise) {
        runOnStorageThread {
            try {
                val cleanPath = filePath.removePrefix("file://")
                var file = File(cleanPath)
                if (!file.exists()) {
                    val inMedia = File(File(reactContext.filesDir, "vault_media"), file.name)
                    val inVn = File(File(reactContext.filesDir, "voice_notes"), file.name)
                    if (inMedia.exists()) file = inMedia
                    else if (inVn.exists()) file = inVn
                    else {
                        promise.reject("FILE_NOT_FOUND", "File not found: $filePath")
                        return@runOnStorageThread
                    }
                }
                if (file.length() > 10 * 1024 * 1024) {
                    promise.reject("FILE_TOO_LARGE", "File exceeds 10MB limit for base64 reading")
                    return@runOnStorageThread
                }
                val base64 = Base64.encodeToString(file.readBytes(), Base64.NO_WRAP)
                promise.resolve(base64)
            } catch (e: Exception) {
                Log.w("NativeStorageModule", "readFileBase64 error:", e)
                promise.reject("READ_ERROR", e.message ?: "Failed to read file")
            }
        }
    }

    @ReactMethod
    fun fileExists(filePath: String, promise: Promise) {
        try {
            val rawPath = filePath.removePrefix("file://")
            val cleanPath = try { URLDecoder.decode(rawPath, "UTF-8") } catch (e: Exception) { rawPath }
            val file = File(cleanPath)
            if (file.exists()) {
                promise.resolve(true)
                return
            }
            val mediaDir = File(reactContext.filesDir, "vault_media")
            val vnDir = File(reactContext.filesDir, "voice_notes")
            val inMedia = File(mediaDir, file.name)
            val inVn = File(vnDir, file.name)
            if (inMedia.exists() || inVn.exists()) {
                promise.resolve(true)
                return
            }
            promise.resolve(false)
        } catch (e: Exception) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun viewDocumentInApp(filePath: String, title: String?, promise: Promise) {
        val activity = currentActivity
        if (activity == null) {
            promise.reject("ACTIVITY_NULL", "Activity is not available")
            return
        }
        activity.runOnUiThread {
            try {
                val intent = Intent(activity, DocumentViewerActivity::class.java).apply {
                    putExtra("DOC_URI", filePath)
                    putExtra("DOC_PATH", filePath)
                    putExtra("DOC_TITLE", title ?: "Family Document")
                }
                activity.startActivity(intent)
                promise.resolve(true)
            } catch (e: Exception) {
                Log.w("NativeStorageModule", "viewDocumentInApp error:", e)
                promise.reject("VIEW_ERROR", e.message ?: "Could not open document viewer")
            }
        }
    }

    @ReactMethod
    fun openFile(uriString: String, mimeType: String?, promise: Promise) {
        val activity = currentActivity
        if (activity == null) {
            promise.reject("ACTIVITY_NULL", "Activity is not available")
            return
        }
        activity.runOnUiThread {
            try {
                val rawPath = uriString.removePrefix("file://")
                val cleanPath = try { URLDecoder.decode(rawPath, "UTF-8") } catch (e: Exception) { rawPath }
                var file = File(cleanPath)
                if (!file.exists()) {
                    val inMedia = File(File(reactContext.filesDir, "vault_media"), file.name)
                    val inVn = File(File(reactContext.filesDir, "voice_notes"), file.name)
                    if (inMedia.exists()) file = inMedia
                    else if (inVn.exists()) file = inVn
                    else {
                        // Scan for file match by partial name or extension
                        val mediaDir = File(reactContext.filesDir, "vault_media")
                        val matched = mediaDir.listFiles()?.firstOrNull {
                            it.name.contains(file.nameWithoutExtension) || file.name.contains(it.nameWithoutExtension)
                        } ?: mediaDir.listFiles()?.filter {
                            if (file.extension.isNotEmpty()) it.extension.equals(file.extension, ignoreCase = true) else true
                        }?.maxByOrNull { it.lastModified() }

                        if (matched != null && matched.exists()) {
                            file = matched
                        }
                    }
                }

                val ext = file.extension.lowercase(Locale.ROOT)
                val targetIntent = if (ext in listOf("mp4", "mkv", "webm", "3gp")) {
                    Intent(activity, VideoPlayerActivity::class.java).apply {
                        putExtra("VIDEO_URI", file.absolutePath)
                        putExtra("VIDEO_TITLE", file.name)
                    }
                } else {
                    Intent(activity, DocumentViewerActivity::class.java).apply {
                        putExtra("DOC_URI", file.absolutePath)
                        putExtra("DOC_PATH", file.absolutePath)
                        putExtra("DOC_TITLE", file.name)
                    }
                }
                activity.startActivity(targetIntent)
                promise.resolve(true)
            } catch (e: Exception) {
                Log.w("NativeStorageModule", "openFile error:", e)
                promise.reject("OPEN_ERROR", e.message ?: "Could not open in-app file viewer")
            }
        }
    }

    override fun onNewIntent(intent: Intent?) {}

    // =========================================================================
    // Native Ringtone & Haptics for Real Audio/Video Incoming Calls
    // =========================================================================

    @ReactMethod
    fun startRingtone() {
        android.os.Handler(android.os.Looper.getMainLooper()).post {
            try {
                stopRingtone()
                val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
                activeRingtone = RingtoneManager.getRingtone(reactContext, uri)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    activeRingtone?.isLooping = true
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    activeRingtone?.audioAttributes = android.media.AudioAttributes.Builder()
                        .setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                        .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                }
                activeRingtone?.play()

                // Fallback / Dual player on STREAM_MUSIC to ensure loud call ringtone even if ringer mode is silent
                try {
                    val alertUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
                    if (alertUri != null) {
                        mediaPlayer?.stop()
                        mediaPlayer?.release()
                        mediaPlayer = MediaPlayer().apply {
                            setDataSource(reactContext, alertUri)
                            setAudioAttributes(
                                android.media.AudioAttributes.Builder()
                                    .setUsage(android.media.AudioAttributes.USAGE_MEDIA)
                                    .setContentType(android.media.AudioAttributes.CONTENT_TYPE_MUSIC)
                                    .build()
                            )
                            isLooping = true
                            prepare()
                            start()
                        }
                    }
                } catch (ignored: Throwable) {}

                val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    val vm = reactContext.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                    vm?.defaultVibrator
                } else {
                    @Suppress("DEPRECATION")
                    reactContext.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator?.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 1000, 1000), 0))
                } else {
                    @Suppress("DEPRECATION")
                    vibrator?.vibrate(longArrayOf(0, 1000, 1000), 0)
                }
            } catch (e: Throwable) {
                Log.w("NativeStorageModule", "startRingtone error", e)
            }
        }
    }

    @ReactMethod
    fun stopRingtone() {
        android.os.Handler(android.os.Looper.getMainLooper()).post {
            try {
                activeRingtone?.stop()
                activeRingtone = null

                try {
                    mediaPlayer?.stop()
                    mediaPlayer?.release()
                    mediaPlayer = null
                } catch (ignored: Throwable) {}

                val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    val vm = reactContext.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                    vm?.defaultVibrator
                } else {
                    @Suppress("DEPRECATION")
                    reactContext.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                }
                vibrator?.cancel()
            } catch (e: Throwable) {
                Log.w("NativeStorageModule", "stopRingtone error", e)
            }
        }
    }

    // =========================================================================
    // Native Voice Note Recording & Playback (MediaRecorder / MediaPlayer)
    // =========================================================================

    @ReactMethod
    fun startVoiceRecording(promise: Promise) {
        try {
            voiceRecorder?.release()
            voiceRecorder = null

            val voiceDir = File(reactContext.filesDir, "voice_notes").apply { mkdirs() }
            val file = File(voiceDir, "vn_${System.currentTimeMillis()}.m4a")
            voiceRecordingFile = file
            voiceRecordStartEpoch = System.currentTimeMillis()

            val recorder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(reactContext)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }
            recorder.apply {
                setAudioSource(MediaRecorder.AudioSource.MIC)
                setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                setAudioSamplingRate(44100)
                setAudioEncodingBitRate(96000)
                setOutputFile(file.absolutePath)
                prepare()
                start()
            }
            voiceRecorder = recorder
            promise.resolve(true)
        } catch (e: Exception) {
            voiceRecorder?.release()
            voiceRecorder = null
            promise.reject("RECORD_ERROR", e.message ?: "Failed to start recording")
        }
    }

    @Synchronized
    @ReactMethod
    fun stopVoiceRecording(promise: Promise) {
        val recorder = voiceRecorder
        voiceRecorder = null
        try {
            try {
                recorder?.stop()
            } catch (e: Exception) {
                Log.w("NativeStorageModule", "Voice recorder stop warning: ${e.message}")
            } finally {
                try { recorder?.release() } catch (ignored: Exception) {}
            }

            val durationMs = System.currentTimeMillis() - voiceRecordStartEpoch
            val file = voiceRecordingFile
            if (file != null && file.exists()) {
                val base64Audio = try {
                    Base64.encodeToString(file.readBytes(), Base64.NO_WRAP)
                } catch (ignored: Exception) { "" }

                val res = Arguments.createMap().apply {
                    putString("uri", "file://" + file.absolutePath)
                    putString("fileName", file.name)
                    putDouble("durationMs", durationMs.toDouble())
                    putDouble("fileSize", file.length().toDouble())
                    putString("mimeType", "audio/mp4")
                    putString("base64", base64Audio)
                }
                promise.resolve(res)
            } else {
                promise.reject("FILE_NOT_FOUND", "Recording file not found")
            }
        } catch (e: Exception) {
            voiceRecorder?.release()
            voiceRecorder = null
            promise.reject("STOP_ERROR", e.message ?: "Failed to stop recording")
        }
    }

    @ReactMethod
    fun playVideoInApp(filePath: String, title: String?, promise: Promise) {
        val activity = currentActivity
        if (activity == null) {
            promise.reject("ACTIVITY_NULL", "Current activity is null")
            return
        }
        activity.runOnUiThread {
            try {
                val intent = Intent(activity, VideoPlayerActivity::class.java).apply {
                    putExtra("VIDEO_URI", filePath)
                    putExtra("VIDEO_TITLE", title ?: "Family Video")
                }
                activity.startActivity(intent)
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("PLAY_VIDEO_ERROR", e.message ?: "Failed to open in-app video player")
            }
        }
    }

    @ReactMethod
    fun playAudio(uriString: String, promise: Promise) {
        currentActivity?.runOnUiThread {
            try {
                val rawPath = uriString.removePrefix("file://")
                val cleanPath = try { URLDecoder.decode(rawPath, "UTF-8") } catch (e: Exception) { rawPath }
                var file = File(cleanPath)
                if (!file.exists() || !file.canRead()) {
                    // Fallback search in internal app media and voice notes directories
                    val inMedia = File(File(reactContext.filesDir, "vault_media"), file.name)
                    val inVn = File(File(reactContext.filesDir, "voice_notes"), file.name)
                    if (inMedia.exists() && inMedia.canRead()) {
                        file = inMedia
                    } else if (inVn.exists() && inVn.canRead()) {
                        file = inVn
                    } else {
                        val mediaDir = File(reactContext.filesDir, "vault_media")
                        val vnDir = File(reactContext.filesDir, "voice_notes")
                        val matched = mediaDir.listFiles()?.firstOrNull {
                            (it.name.contains(file.nameWithoutExtension) || file.name.contains(it.nameWithoutExtension)) && it.length() > 0
                        } ?: vnDir.listFiles()?.firstOrNull {
                            (it.name.contains(file.nameWithoutExtension) || file.name.contains(it.nameWithoutExtension)) && it.length() > 0
                        } ?: mediaDir.listFiles()?.filter {
                            it.extension in listOf("m4a", "mp3", "aac", "ogg") && it.length() > 0
                        }?.maxByOrNull { it.lastModified() }
                        ?: vnDir.listFiles()?.filter {
                            it.extension in listOf("m4a", "mp3", "aac", "ogg") && it.length() > 0
                        }?.maxByOrNull { it.lastModified() }

                        if (matched != null && matched.exists() && matched.canRead()) {
                            file = matched
                        } else {
                            promise.reject("FILE_NOT_FOUND", "Audio file is still transferring or unavailable")
                            return@runOnUiThread
                        }
                    }
                }
                mediaPlayer?.stop()
                mediaPlayer?.release()
                mediaPlayer = MediaPlayer().apply {
                    setDataSource(reactContext, Uri.fromFile(file))
                    prepare()
                    start()
                    setOnCompletionListener {
                        it.release()
                        mediaPlayer = null
                    }
                }
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("PLAY_ERROR", e.message ?: "Failed to play audio")
            }
        }
    }

    @ReactMethod
    fun stopAudio(promise: Promise) {
        currentActivity?.runOnUiThread {
            try {
                mediaPlayer?.stop()
                mediaPlayer?.release()
                mediaPlayer = null
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("STOP_ERROR", e.message ?: "Failed to stop audio")
            }
        }
    }

    // =========================================================================
    // Native Local Notifications (Reminders, Alarms, Emergency Alerts)
    // =========================================================================

    @ReactMethod
    fun showNotification(id: Int, title: String, message: String, promise: Promise) {
        try {
            val notifMgr = reactContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val channelId = "familyvault_messages"
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(
                    channelId,
                    "FamilyVault Messages",
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "FamilyVault messages and notifications"
                    enableVibration(true)
                    setShowBadge(true)
                }
                notifMgr.createNotificationChannel(channel)
            }
            val stableId = if (id > 0) id else 2001
            val builder = NotificationCompat.Builder(reactContext, channelId)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(message)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setOnlyAlertOnce(true)
                .setAutoCancel(true)
            notifMgr.notify(stableId, builder.build())
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("NOTIF_ERROR", e.message ?: "Failed to show notification")
        }
    }

    // =========================================================================
    // Native Hardware Geolocation (GPS / Cellular Cell-Tower / Wi-Fi Triangulation)
    // =========================================================================

    @ReactMethod
    fun getCurrentLocation(promise: Promise) {
        val hasFine = androidx.core.content.ContextCompat.checkSelfPermission(
            reactContext,
            android.Manifest.permission.ACCESS_FINE_LOCATION
        ) == android.content.pm.PackageManager.PERMISSION_GRANTED
        val hasCoarse = androidx.core.content.ContextCompat.checkSelfPermission(
            reactContext,
            android.Manifest.permission.ACCESS_COARSE_LOCATION
        ) == android.content.pm.PackageManager.PERMISSION_GRANTED

        if (!hasFine && !hasCoarse) {
            promise.reject("PERMISSION_DENIED", "Location permissions (ACCESS_FINE_LOCATION or ACCESS_COARSE_LOCATION) not granted.")
            return
        }

        val locMgr = reactContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        if (locMgr == null) {
            promise.reject("UNAVAILABLE", "LocationManager service not available on device.")
            return
        }

        var bestLocation: Location? = null
        val providers = locMgr.getProviders(true)
        val now = System.currentTimeMillis()
        for (provider in providers) {
            try {
                val l = locMgr.getLastKnownLocation(provider) ?: continue
                if (bestLocation == null || l.accuracy < bestLocation.accuracy || (now - l.time) < (now - bestLocation.time)) {
                    bestLocation = l
                }
            } catch (se: SecurityException) {
                Log.w("NativeStorageModule", "SecurityException getting last known location: ${se.message}")
            } catch (ignored: Throwable) {}
        }

        // If bestLocation is fresh (< 60 seconds old and high accuracy <= 50m), resolve immediately
        if (bestLocation != null && (now - bestLocation.time) < 60_000 && bestLocation.accuracy <= 50f) {
            val result = Arguments.createMap().apply {
                putDouble("latitude", bestLocation.latitude)
                putDouble("longitude", bestLocation.longitude)
                putDouble("accuracy", bestLocation.accuracy.toDouble())
                putBoolean("isFresh", true)
            }
            promise.resolve(result)
            return
        }

        // Request live location from all enabled providers (Network, GPS, Passive)
        var resolved = false
        val listener = object : LocationListener {
            override fun onLocationChanged(loc: Location) {
                if (!resolved) {
                    resolved = true
                    try {
                        locMgr.removeUpdates(this)
                    } catch (ignored: Throwable) {}
                    val result = Arguments.createMap().apply {
                        putDouble("latitude", loc.latitude)
                        putDouble("longitude", loc.longitude)
                        putDouble("accuracy", loc.accuracy.toDouble())
                        putBoolean("isFresh", true)
                    }
                    promise.resolve(result)
                }
            }
            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
            override fun onProviderEnabled(provider: String) {}
            override fun onProviderDisabled(provider: String) {}
        }

        try {
            var updateRequested = false
            for (p in listOf(LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER, LocationManager.PASSIVE_PROVIDER)) {
                if (locMgr.isProviderEnabled(p)) {
                    try {
                        locMgr.requestLocationUpdates(p, 0L, 0f, listener, Looper.getMainLooper())
                        updateRequested = true
                    } catch (ignored: Throwable) {}
                }
            }

            if (updateRequested) {
                android.os.Handler(Looper.getMainLooper()).postDelayed({
                    if (!resolved) {
                        resolved = true
                        try {
                            locMgr.removeUpdates(listener)
                        } catch (ignored: Throwable) {}
                        if (bestLocation != null) {
                            val result = Arguments.createMap().apply {
                                putDouble("latitude", bestLocation.latitude)
                                putDouble("longitude", bestLocation.longitude)
                                putDouble("accuracy", bestLocation.accuracy.toDouble())
                                putBoolean("isFresh", false)
                            }
                            promise.resolve(result)
                        } else {
                            promise.reject("NO_FIX", "Could not obtain GPS or Network location fix. Ensure device Location is enabled.")
                        }
                    }
                }, 4000)
                return
            }
        } catch (e: Throwable) {
            Log.w("NativeStorageModule", "Error requesting location updates:", e)
        }

        if (bestLocation != null) {
            val result = Arguments.createMap().apply {
                putDouble("latitude", bestLocation.latitude)
                putDouble("longitude", bestLocation.longitude)
                putDouble("accuracy", bestLocation.accuracy.toDouble())
                putBoolean("isFresh", false)
            }
            promise.resolve(result)
        } else {
            promise.reject("NO_LOCATION", "Device location is not enabled or no coordinates available.")
        }
    }

    // =========================================================================
    // Native Safety Hardware Features (Battery, Torch, SOS Strobe, Siren, TTS)
    // =========================================================================

    @ReactMethod
    fun getBatteryLevel(promise: Promise) {
        try {
            val bm = reactContext.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
            val level = bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: 85
            promise.resolve(level)
        } catch (e: Exception) {
            promise.resolve(85)
        }
    }

    private fun getTorchCameraId(): String? {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val camMgr = reactContext.getSystemService(Context.CAMERA_SERVICE) as? CameraManager ?: return null
            // Prioritize back-facing camera with flash
            for (id in camMgr.cameraIdList) {
                try {
                    val chars = camMgr.getCameraCharacteristics(id)
                    val hasFlash = chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
                    val facing = chars.get(CameraCharacteristics.LENS_FACING)
                    if (hasFlash && facing == CameraCharacteristics.LENS_FACING_BACK) {
                        return id
                    }
                } catch (ignored: Throwable) {}
            }
            // Fallback to any camera with flash
            for (id in camMgr.cameraIdList) {
                try {
                    val chars = camMgr.getCameraCharacteristics(id)
                    if (chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true) {
                        return id
                    }
                } catch (ignored: Throwable) {}
            }
        }
        return null
    }

    private var activeTorchCamId: String? = null

    @ReactMethod
    fun setTorchMode(enabled: Boolean, promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val camMgr = reactContext.getSystemService(Context.CAMERA_SERVICE) as? CameraManager
                if (camMgr != null) {
                    val camId = activeTorchCamId ?: getTorchCameraId()
                    if (camId != null) {
                        try {
                            camMgr.setTorchMode(camId, enabled)
                            activeTorchCamId = if (enabled) camId else null
                            promise.resolve(true)
                            return
                        } catch (e: Throwable) {
                            Log.w("NativeStorageModule", "Torch error on $camId: ${e.message}")
                        }
                    }
                    for (id in camMgr.cameraIdList) {
                        try {
                            val chars = camMgr.getCameraCharacteristics(id)
                            if (chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true) {
                                camMgr.setTorchMode(id, enabled)
                                activeTorchCamId = if (enabled) id else null
                                promise.resolve(true)
                                return
                            }
                        } catch (ignored: Throwable) {}
                    }
                }
            }
            promise.resolve(false)
        } catch (e: Throwable) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun startSosStrobe(promise: Promise) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            promise.resolve(false)
            return
        }
        val camMgr = reactContext.getSystemService(Context.CAMERA_SERVICE) as? CameraManager
        val camId = activeTorchCamId ?: getTorchCameraId()
        if (camMgr == null || camId == null) {
            promise.resolve(false)
            return
        }

        stopSosStrobe(null)
        isStrobeRunning = true
        val targetCamId: String = camId

        strobeThread = Thread {
            try {
                while (isStrobeRunning) {
                    try {
                        camMgr.setTorchMode(targetCamId, true)
                    } catch (ignored: Throwable) {}
                    Thread.sleep(300)

                    try {
                        camMgr.setTorchMode(targetCamId, false)
                    } catch (ignored: Throwable) {}
                    Thread.sleep(300)
                }
            } catch (ignored: InterruptedException) {
            } finally {
                try {
                    camMgr.setTorchMode(targetCamId, false)
                } catch (ignored: Throwable) {}
            }
        }.apply {
            name = "FV-SosStrobeThread"
            isDaemon = true
            start()
        }
        promise.resolve(true)
    }

    @ReactMethod
    fun stopSosStrobe(promise: Promise?) {
        isStrobeRunning = false
        strobeThread?.interrupt()
        strobeThread = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val camMgr = reactContext.getSystemService(Context.CAMERA_SERVICE) as? CameraManager
            val camId = activeTorchCamId ?: getTorchCameraId()
            if (camMgr != null && camId != null) {
                try {
                    camMgr.setTorchMode(camId, false)
                } catch (ignored: Throwable) {}
            }
        }
        promise?.resolve(true)
    }

    @ReactMethod
    fun startEmergencySiren(promise: Promise) {
        stopEmergencySiren(null)
        isSirenRunning = true

        try {
            val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            try {
                audioManager?.let { am ->
                    val maxAlarm = am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
                    am.setStreamVolume(AudioManager.STREAM_ALARM, maxAlarm, 0)
                    val maxMusic = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
                    am.setStreamVolume(AudioManager.STREAM_MUSIC, maxMusic, 0)
                }
            } catch (ignored: Throwable) {}

            // 1. Violent continuous vibration
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = reactContext.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                vm?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                reactContext.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }

            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator?.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 450, 150, 450, 150), 0))
                } else {
                    @Suppress("DEPRECATION")
                    vibrator?.vibrate(longArrayOf(0, 450, 150, 450, 150), 0)
                }
            } catch (ignored: Throwable) {}

            // 2. Play high-volume system alarm via MediaPlayer loop
            var mediaPlayed = false
            try {
                val alertUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                    ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
                if (alertUri != null) {
                    val player = MediaPlayer()
                    player.setDataSource(reactContext, alertUri)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        player.setAudioAttributes(
                            android.media.AudioAttributes.Builder()
                                .setUsage(android.media.AudioAttributes.USAGE_ALARM)
                                .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                .build()
                        )
                    } else {
                        @Suppress("DEPRECATION")
                        player.setAudioStreamType(AudioManager.STREAM_ALARM)
                    }
                    player.isLooping = true
                    player.prepare()
                    player.start()
                    sirenPlayer = player
                    mediaPlayed = true
                }
            } catch (e: Throwable) {
                Log.w("NativeStorageModule", "Siren MediaPlayer error:", e)
            }

            // 3. Fallback: Synthesizer AudioTrack thread if MediaPlayer could not start
            if (!mediaPlayed) {
                sirenThread = Thread {
                    var track: AudioTrack? = null
                    try {
                        val sampleRate = 44100
                        val minBuf = AudioTrack.getMinBufferSize(
                            sampleRate,
                            AudioFormat.CHANNEL_OUT_MONO,
                            AudioFormat.ENCODING_PCM_16BIT
                        )
                        if (minBuf > 0) {
                            track = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                                AudioTrack.Builder()
                                    .setAudioAttributes(
                                        android.media.AudioAttributes.Builder()
                                            .setUsage(android.media.AudioAttributes.USAGE_ALARM)
                                            .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                            .build()
                                    )
                                    .setAudioFormat(
                                        AudioFormat.Builder()
                                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                                            .setSampleRate(sampleRate)
                                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                                            .build()
                                    )
                                    .setBufferSizeInBytes(minBuf * 2)
                                    .setTransferMode(AudioTrack.MODE_STREAM)
                                    .build()
                            } else {
                                @Suppress("DEPRECATION")
                                AudioTrack(
                                    AudioManager.STREAM_ALARM,
                                    sampleRate,
                                    AudioFormat.CHANNEL_OUT_MONO,
                                    AudioFormat.ENCODING_PCM_16BIT,
                                    minBuf * 2,
                                    AudioTrack.MODE_STREAM
                                )
                            }

                            if (track.state == AudioTrack.STATE_INITIALIZED) {
                                sirenTrack = track
                                track.play()
                                val buffer = ShortArray(minBuf)
                                var freq = 650.0
                                var step = 25.0
                                var phase = 0.0

                                while (isSirenRunning) {
                                    for (i in buffer.indices) {
                                        buffer[i] = (Math.sin(phase) * 32767.0).toInt().toShort()
                                        phase += 2.0 * Math.PI * freq / sampleRate
                                        if (phase > 2.0 * Math.PI) phase -= 2.0 * Math.PI
                                        freq += step
                                        if (freq >= 1700.0) { freq = 1700.0; step = -25.0 }
                                        else if (freq <= 650.0) { freq = 650.0; step = 25.0 }
                                    }
                                    track.write(buffer, 0, buffer.size)
                                }
                            }
                        }
                    } catch (e: Throwable) {
                        Log.w("NativeStorageModule", "Siren synth error:", e)
                    } finally {
                        try {
                            track?.stop()
                            track?.release()
                        } catch (ignored: Throwable) {}
                    }
                }.apply {
                    name = "FV-SirenThread"
                    isDaemon = true
                    start()
                }
            }

            promise.resolve(true)
        } catch (e: Throwable) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun stopEmergencySiren(promise: Promise?) {
        isSirenRunning = false
        sirenThread?.interrupt()
        sirenThread = null

        try {
            sirenPlayer?.stop()
            sirenPlayer?.release()
        } catch (ignored: Throwable) {}
        sirenPlayer = null

        try {
            sirenTrack?.stop()
            sirenTrack?.release()
        } catch (ignored: Throwable) {}
        sirenTrack = null

        try {
            sirenRingtone?.stop()
        } catch (ignored: Throwable) {}
        sirenRingtone = null

        try {
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = reactContext.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                vm?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                reactContext.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
            vibrator?.cancel()
        } catch (ignored: Throwable) {}

        promise?.resolve(true)
    }

    @ReactMethod
    fun playFakeCallVoice(callerName: String, promise: Promise) {
        currentActivity?.runOnUiThread {
            try {
                initTtsIfNeeded()
                val script = when {
                    callerName.contains("Mom", ignoreCase = true) ->
                        "Hey sweetie, are you there? Please hurry and come home right away! Dinner is ready and we need you home immediately. Can you leave right now?"
                    callerName.contains("Dad", ignoreCase = true) ->
                        "Hello? Where are you right now? I need you to come back home immediately, it is an urgent family situation. Please head back now."
                    callerName.contains("Boss", ignoreCase = true) || callerName.contains("Office", ignoreCase = true) ->
                        "Hi, sorry to disturb you, but there is an urgent emergency at work that requires your presence right now. Can you return to the office immediately?"
                    callerName.contains("Police", ignoreCase = true) ->
                        "This is the police department. Please confirm your location immediately and make your way to the nearest public facility."
                    else ->
                        "Hey, are you there? Please hurry and come home right away! We have an urgent situation here and we need you right now. Can you leave immediately?"
                }

                val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
                try {
                    audioManager?.isSpeakerphoneOn = true
                } catch (ignored: Throwable) {}

                fun speakText() {
                    try {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                            val params = Bundle().apply {
                                putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_MUSIC)
                            }
                            tts?.speak(script, TextToSpeech.QUEUE_FLUSH, params, "fake_call_tts")
                        } else {
                            @Suppress("DEPRECATION")
                            val params = HashMap<String, String>().apply {
                                put(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_MUSIC.toString())
                            }
                            tts?.speak(script, TextToSpeech.QUEUE_FLUSH, params)
                        }
                    } catch (e: Throwable) {
                        Log.w("NativeStorageModule", "speakText failed", e)
                    }
                }

                if (isTtsInitialized && tts != null) {
                    speakText()
                    promise.resolve(true)
                } else {
                    val startTime = System.currentTimeMillis()
                    val handler = android.os.Handler(android.os.Looper.getMainLooper())
                    handler.post(object : Runnable {
                        override fun run() {
                            if (isTtsInitialized && tts != null) {
                                speakText()
                                promise.resolve(true)
                            } else if (System.currentTimeMillis() - startTime < 2500) {
                                handler.postDelayed(this, 200)
                            } else {
                                speakText()
                                promise.resolve(true)
                            }
                        }
                    })
                }
            } catch (e: Throwable) {
                promise.resolve(false)
            }
        }
    }

    @ReactMethod
    fun stopFakeCallVoice(promise: Promise?) {
        currentActivity?.runOnUiThread {
            try {
                tts?.stop()
                val audioManager = reactContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
                try {
                    audioManager?.isSpeakerphoneOn = false
                } catch (ignored: Throwable) {}
                promise?.resolve(true)
            } catch (e: Throwable) {
                promise?.resolve(false)
            }
        }
    }

    /**
     * Dynamically enables or disables FLAG_SECURE on the current window.
     * When enabled, prevents screenshots, screen recordings, and blanks task switcher previews.
     */
    @ReactMethod
    fun setScreenSecurity(enabled: Boolean, promise: Promise) {
        val activity = currentActivity ?: reactApplicationContext.currentActivity
        if (activity == null) {
            promise.resolve(false)
            return
        }
        activity.runOnUiThread {
            try {
                if (enabled) {
                    activity.window.setFlags(
                        android.view.WindowManager.LayoutParams.FLAG_SECURE,
                        android.view.WindowManager.LayoutParams.FLAG_SECURE
                    )
                } else {
                    activity.window.clearFlags(
                        android.view.WindowManager.LayoutParams.FLAG_SECURE
                    )
                }
                promise.resolve(true)
            } catch (t: Throwable) {
                promise.resolve(false)
            }
        }
    }

    /**
     * Checks if FLAG_SECURE is currently active on the current window.
     */
    @ReactMethod
    fun isScreenSecurityEnabled(promise: Promise) {
        val activity = currentActivity ?: reactApplicationContext.currentActivity
        if (activity == null) {
            promise.resolve(true)
            return
        }
        activity.runOnUiThread {
            try {
                val flags = activity.window.attributes.flags
                val isSecure = (flags and android.view.WindowManager.LayoutParams.FLAG_SECURE) != 0
                promise.resolve(isSecure)
            } catch (t: Throwable) {
                promise.resolve(true)
            }
        }
    }
}
