package com.familyvault

import android.app.Activity
import android.media.MediaPlayer
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.widget.ImageButton
import android.widget.MediaController
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import android.widget.VideoView
import java.io.File
import java.net.URLDecoder

/**
 * FamilyVault In-App Dedicated Video Player
 *
 * Plays video directly inside the application with full hardware acceleration,
 * dedicated playback controls (play/pause, seekbar, time, duration), and a clean
 * back button returning directly to ChatScreen without popping up external Android choosers.
 */
class VideoPlayerActivity : Activity() {

    private var videoView: VideoView? = null
    private var loadingSpinner: ProgressBar? = null
    private var mediaController: MediaController? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Enable hardware acceleration and keep screen on during playback
        window.setFlags(
            WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
            WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED
        )
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        // Set up custom layout programmatically
        val rootLayout = android.widget.RelativeLayout(this).apply {
            setBackgroundColor(android.graphics.Color.BLACK)
            layoutParams = android.widget.RelativeLayout.LayoutParams(
                android.widget.RelativeLayout.LayoutParams.MATCH_PARENT,
                android.widget.RelativeLayout.LayoutParams.MATCH_PARENT
            )
        }

        // 1. VideoView centered
        videoView = VideoView(this).apply {
            val vParams = android.widget.RelativeLayout.LayoutParams(
                android.widget.RelativeLayout.LayoutParams.MATCH_PARENT,
                android.widget.RelativeLayout.LayoutParams.MATCH_PARENT
            ).apply {
                addRule(android.widget.RelativeLayout.CENTER_IN_PARENT)
            }
            layoutParams = vParams
        }
        rootLayout.addView(videoView)

        // 2. Loading spinner
        loadingSpinner = ProgressBar(this).apply {
            val pParams = android.widget.RelativeLayout.LayoutParams(
                android.widget.RelativeLayout.LayoutParams.WRAP_CONTENT,
                android.widget.RelativeLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                addRule(android.widget.RelativeLayout.CENTER_IN_PARENT)
            }
            layoutParams = pParams
            visibility = View.VISIBLE
        }
        rootLayout.addView(loadingSpinner)

        // 3. Top Header Bar (Back button + Video Title)
        val headerBar = android.widget.LinearLayout(this).apply {
            orientation = android.widget.LinearLayout.HORIZONTAL
            setBackgroundColor(android.graphics.Color.parseColor("#CC000000"))
            val hParams = android.widget.RelativeLayout.LayoutParams(
                android.widget.RelativeLayout.LayoutParams.MATCH_PARENT,
                android.widget.RelativeLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                addRule(android.widget.RelativeLayout.ALIGN_PARENT_TOP)
            }
            layoutParams = hParams
            setPadding(24, 40, 24, 24)
        }

        val backButton = TextView(this).apply {
            text = "← Back"
            setTextColor(android.graphics.Color.WHITE)
            textSize = 17f
            setTypeface(null, android.graphics.Typeface.BOLD)
            setPadding(16, 8, 24, 8)
            setOnClickListener {
                finish()
            }
        }
        headerBar.addView(backButton)

        val titleView = TextView(this).apply {
            val rawTitle = intent.getStringExtra("VIDEO_TITLE") ?: "Family Video"
            text = rawTitle
            setTextColor(android.graphics.Color.WHITE)
            textSize = 15f
            setSingleLine(true)
            ellipsize = android.text.TextUtils.TruncateAt.END
            setPadding(8, 8, 16, 8)
        }
        headerBar.addView(titleView)

        rootLayout.addView(headerBar)

        setContentView(rootLayout)

        // Resolve and start video
        val rawUriString = intent.getStringExtra("VIDEO_URI")
        if (rawUriString.isNullOrEmpty()) {
            Toast.makeText(this, "Video path is missing", Toast.LENGTH_SHORT).show()
            finish()
            return
        }

        val cleanPath = try {
            URLDecoder.decode(rawUriString.removePrefix("file://"), "UTF-8")
        } catch (e: Exception) {
            rawUriString.removePrefix("file://")
        }

        var videoFile = File(cleanPath)
        if (!videoFile.exists()) {
            // Check fallback in vault_media
            val fallbackFile = File(File(filesDir, "vault_media"), videoFile.name)
            if (fallbackFile.exists()) {
                videoFile = fallbackFile
            } else {
                val mediaDir = File(filesDir, "vault_media")
                val matched = mediaDir.listFiles()?.firstOrNull {
                    it.name.contains(videoFile.nameWithoutExtension) || videoFile.name.contains(it.nameWithoutExtension)
                } ?: mediaDir.listFiles()?.filter {
                    it.extension.lowercase() in listOf("mp4", "mkv", "3gp", "webm")
                }?.maxByOrNull { it.lastModified() }

                if (matched != null && matched.exists()) {
                    videoFile = matched
                } else {
                    Toast.makeText(this, "Video file not found on device", Toast.LENGTH_LONG).show()
                    finish()
                    return
                }
            }
        }

        mediaController = MediaController(this).apply {
            setAnchorView(videoView)
        }

        videoView?.apply {
            setMediaController(mediaController)
            setVideoURI(Uri.fromFile(videoFile))
            setOnPreparedListener { mp ->
                loadingSpinner?.visibility = View.GONE
                mp.isLooping = false
                start()
                mediaController?.show(3000)
            }
            setOnErrorListener { _, what, extra ->
                loadingSpinner?.visibility = View.GONE
                Toast.makeText(this@VideoPlayerActivity, "Cannot play video format (code $what, $extra)", Toast.LENGTH_SHORT).show()
                true
            }
            setOnCompletionListener {
                mediaController?.show(0)
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        try {
            videoView?.stopPlayback()
        } catch (ignored: Throwable) {}
    }
}
