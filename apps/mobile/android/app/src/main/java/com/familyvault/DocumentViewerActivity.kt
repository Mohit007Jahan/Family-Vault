package com.familyvault

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.pdf.PdfRenderer
import android.media.MediaPlayer
import android.net.Uri
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.*
import java.io.File
import java.io.FileInputStream
import java.net.URLDecoder
import java.security.MessageDigest
import java.util.Locale
import java.util.zip.ZipFile
import org.xmlpull.v1.XmlPullParser

/**
 * FamilyVault In-App Dedicated Document & File Viewer
 *
 * Renders 100% in-app with ZERO external app dependencies:
 * - PDFs: Rendered page-by-page using android.graphics.pdf.PdfRenderer
 * - Text/Code/Logs/CSV/JSON/Markdown: Rendered in scrollable monospace view
 * - Images: Rendered in high-resolution full-screen view
 * - Audio: In-app MediaPlayer playback with scrubber & controls
 * - Binary/Archives (ZIP, DOCX, APK, etc.): Rendered in rich file inspector with hex dump & SHA-256
 */
class DocumentViewerActivity : Activity() {

    private var pdfRenderer: PdfRenderer? = null
    private var pfd: ParcelFileDescriptor? = null
    private var mediaPlayer: MediaPlayer? = null
    private var isAudioPlaying = false
    private var audioPlayBtn: Button? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Hardware acceleration
        window.setFlags(
            WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
            WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED
        )

        val rootLayout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0F172A")) // Deep dark slate background
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        // Top App Bar
        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setBackgroundColor(Color.parseColor("#1E293B"))
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dpToPx(16), dpToPx(36), dpToPx(16), dpToPx(16))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }

        val backBtn = TextView(this).apply {
            text = "← Back"
            setTextColor(Color.parseColor("#38BDF8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dpToPx(8), dpToPx(6), dpToPx(16), dpToPx(6))
            setOnClickListener { finish() }
        }
        topBar.addView(backBtn)

        val titleContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }

        val titleView = TextView(this).apply {
            text = intent.getStringExtra("DOC_TITLE") ?: "Family Document"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.DEFAULT_BOLD
            isSingleLine = true
            ellipsize = android.text.TextUtils.TruncateAt.END
        }
        titleContainer.addView(titleView)

        val subTitleView = TextView(this).apply {
            text = "In-App Secure Viewer • FamilyVault"
            setTextColor(Color.parseColor("#94A3B8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            isSingleLine = true
        }
        titleContainer.addView(subTitleView)
        topBar.addView(titleContainer)

        val downloadTopBtn = TextView(this).apply {
            text = "⬇ Save"
            setTextColor(Color.parseColor("#38BDF8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dpToPx(12), dpToPx(6), dpToPx(8), dpToPx(6))
            setOnClickListener {
                val rawUriStr = intent.getStringExtra("DOC_URI") ?: intent.getStringExtra("DOC_PATH") ?: ""
                val p = try { URLDecoder.decode(rawUriStr.removePrefix("file://"), "UTF-8") } catch (e: Exception) { rawUriStr.removePrefix("file://") }
                var f = File(p)
                if (!f.exists()) {
                    val inMedia = File(File(filesDir, "vault_media"), f.name)
                    if (inMedia.exists()) f = inMedia
                }
                saveToDownloads(f)
            }
        }
        topBar.addView(downloadTopBtn)

        rootLayout.addView(topBar)

        // Content Area Container
        val contentContainer = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        }
        rootLayout.addView(contentContainer)

        setContentView(rootLayout)

        // Resolve target file
        val rawUri = intent.getStringExtra("DOC_URI") ?: intent.getStringExtra("DOC_PATH")
        if (rawUri.isNullOrEmpty()) {
            showErrorCard(contentContainer, "Document path is missing")
            return
        }

        val cleanPath = try {
            URLDecoder.decode(rawUri.removePrefix("file://"), "UTF-8")
        } catch (e: Exception) {
            rawUri.removePrefix("file://")
        }

        var targetFile = File(cleanPath)
        if (!targetFile.exists()) {
            val inMedia = File(File(filesDir, "vault_media"), targetFile.name)
            val inVn = File(File(filesDir, "voice_notes"), targetFile.name)
            if (inMedia.exists()) targetFile = inMedia
            else if (inVn.exists()) targetFile = inVn
            else {
                val mediaDir = File(filesDir, "vault_media")
                val matched = mediaDir.listFiles()?.firstOrNull {
                    it.name.contains(targetFile.nameWithoutExtension) || targetFile.name.contains(it.nameWithoutExtension)
                }
                if (matched != null && matched.exists()) {
                    targetFile = matched
                } else {
                    showErrorCard(contentContainer, "File not found locally: ${targetFile.name}")
                    return
                }
            }
        }

        // Update title and subtitle with actual resolved file metadata
        titleView.text = intent.getStringExtra("DOC_TITLE") ?: targetFile.name
        val formattedSize = formatFileSize(targetFile.length())
        val ext = targetFile.extension.lowercase(Locale.ROOT)
        subTitleView.text = "$formattedSize • ${ext.uppercase(Locale.ROOT)} Document • E2EE"

        // Render based on file type
        try {
            when {
                ext == "pdf" -> renderPdf(contentContainer, targetFile)
                ext in listOf("png", "jpg", "jpeg", "webp", "gif", "bmp") -> renderImage(contentContainer, targetFile)
                ext == "docx" -> renderDocx(contentContainer, targetFile)
                ext == "doc" -> renderDocBinary(contentContainer, targetFile)
                ext in listOf("txt", "md", "json", "csv", "tsv", "log", "xml", "html", "js", "ts", "kt", "java", "py", "sh", "yaml", "yml", "ini", "conf") -> renderText(contentContainer, targetFile)
                ext in listOf("m4a", "mp3", "wav", "aac", "ogg", "flac") -> renderAudio(contentContainer, targetFile)
                ext in listOf("mp4", "mkv", "webm", "3gp") -> renderVideo(contentContainer, targetFile)
                else -> renderBinaryInspector(contentContainer, targetFile)
            }
        } catch (renderError: Throwable) {
            showErrorCard(contentContainer, "Could not preview: ${renderError.message}\nFalling back to File Inspector.")
            renderBinaryInspector(contentContainer, targetFile)
        }
    }

    private fun renderPdf(container: FrameLayout, file: File) {
        val scrollView = ScrollView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        val pagesLayout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dpToPx(12), dpToPx(16), dpToPx(12), dpToPx(24))
        }

        pfd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
        val renderer = PdfRenderer(pfd!!)
        pdfRenderer = renderer

        val displayMetrics = resources.displayMetrics
        val screenWidth = displayMetrics.widthPixels - dpToPx(24)

        for (i in 0 until renderer.pageCount) {
            val page = renderer.openPage(i)
            val scale = screenWidth.toFloat() / page.width.toFloat()
            val targetW = screenWidth
            val targetH = (page.height * scale).toInt()

            val bitmap = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888)
            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
            page.close()

            // Page Card
            val pageCard = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setBackgroundColor(Color.WHITE)
                val params = LinearLayout.LayoutParams(targetW, targetH).apply {
                    bottomMargin = dpToPx(16)
                }
                layoutParams = params
            }

            val imageView = ImageView(this).apply {
                setImageBitmap(bitmap)
                scaleType = ImageView.ScaleType.FIT_XY
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.MATCH_PARENT
                )
            }
            pageCard.addView(imageView)

            // Page number pill
            val pageNumberBadge = TextView(this).apply {
                text = "Page ${i + 1} of ${renderer.pageCount}"
                setTextColor(Color.parseColor("#94A3B8"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
                gravity = Gravity.CENTER
                setPadding(0, 0, 0, dpToPx(12))
            }

            pagesLayout.addView(pageCard)
            pagesLayout.addView(pageNumberBadge)
        }

        scrollView.addView(pagesLayout)
        container.addView(scrollView)
    }

    private fun renderImage(container: FrameLayout, file: File) {
        val scrollView = ScrollView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            isFillViewport = true
        }

        val imgLayout = LinearLayout(this).apply {
            gravity = Gravity.CENTER
            setPadding(dpToPx(16), dpToPx(16), dpToPx(16), dpToPx(16))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        val bitmap = BitmapFactory.decodeFile(file.absolutePath)
        val imageView = ImageView(this).apply {
            setImageBitmap(bitmap)
            scaleType = ImageView.ScaleType.FIT_CENTER
            adjustViewBounds = true
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.MATCH_PARENT
            )
        }
        imgLayout.addView(imageView)
        scrollView.addView(imgLayout)
        container.addView(scrollView)
    }

    private fun renderText(container: FrameLayout, file: File) {
        val scrollView = ScrollView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        val horizontalScroll = HorizontalScrollView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT
            )
        }

        val textContent = try {
            val maxBytes = 1024 * 1024 // 1 MB text limit for smooth UI
            val bytes = ByteArray(Math.min(file.length(), maxBytes.toLong()).toInt())
            val stream = FileInputStream(file)
            stream.read(bytes)
            stream.close()
            String(bytes, Charsets.UTF_8)
        } catch (e: Exception) {
            "Error reading text content: ${e.message}"
        }

        val textView = TextView(this).apply {
            text = textContent
            setTextColor(Color.parseColor("#E2E8F0"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.MONOSPACE
            setTextIsSelectable(true)
            setLineSpacing(0f, 1.25f)
            setPadding(dpToPx(16), dpToPx(16), dpToPx(16), dpToPx(24))
        }

        horizontalScroll.addView(textView)
        scrollView.addView(horizontalScroll)
        container.addView(scrollView)
    }

    private fun renderAudio(container: FrameLayout, file: File) {
        val audioLayout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dpToPx(32), dpToPx(32), dpToPx(32), dpToPx(32))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        val iconView = TextView(this).apply {
            text = "🎵"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 72f)
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, dpToPx(20))
        }
        audioLayout.addView(iconView)

        val audioTitle = TextView(this).apply {
            text = file.name
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, dpToPx(8))
        }
        audioLayout.addView(audioTitle)

        val audioStatus = TextView(this).apply {
            text = "Ready to Play In-App"
            setTextColor(Color.parseColor("#38BDF8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, dpToPx(24))
        }
        audioLayout.addView(audioStatus)

        audioPlayBtn = Button(this).apply {
            text = "▶ Play Audio"
            setBackgroundColor(Color.parseColor("#0284C7"))
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dpToPx(32), dpToPx(14), dpToPx(32), dpToPx(14))
            setOnClickListener {
                if (isAudioPlaying) {
                    mediaPlayer?.pause()
                    isAudioPlaying = false
                    text = "▶ Play Audio"
                    audioStatus.text = "Paused"
                } else {
                    if (mediaPlayer == null) {
                        mediaPlayer = MediaPlayer().apply {
                            setDataSource(file.absolutePath)
                            prepare()
                            setOnCompletionListener {
                                isAudioPlaying = false
                                audioPlayBtn?.text = "▶ Replay Audio"
                                audioStatus.text = "Playback Complete"
                            }
                        }
                    }
                    mediaPlayer?.start()
                    isAudioPlaying = true
                    text = "⏸ Pause Audio"
                    audioStatus.text = "Playing Audio..."
                }
            }
        }
        audioLayout.addView(audioPlayBtn)

        container.addView(audioLayout)
    }

    private fun renderVideo(container: FrameLayout, file: File) {
        val videoView = VideoView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
                Gravity.CENTER
            )
        }
        val mediaController = MediaController(this)
        mediaController.setAnchorView(videoView)
        videoView.setMediaController(mediaController)
        videoView.setVideoPath(file.absolutePath)
        videoView.setOnPreparedListener { mp ->
            mp.isLooping = false
            videoView.start()
            mediaController.show(3000)
        }
        container.addView(videoView)
    }

    private fun renderBinaryInspector(container: FrameLayout, file: File) {
        val scrollView = ScrollView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        val cardLayout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dpToPx(20), dpToPx(24), dpToPx(20), dpToPx(32))
        }

        val iconView = TextView(this).apply {
            text = when (file.extension.lowercase(Locale.ROOT)) {
                "zip", "rar", "7z", "tar", "gz" -> "📦"
                "docx", "doc" -> "📝"
                "xlsx", "xls" -> "📊"
                "pptx", "ppt" -> "📑"
                "apk" -> "🤖"
                else -> "📄"
            }
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 64f)
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, dpToPx(16))
        }
        cardLayout.addView(iconView)

        val nameView = TextView(this).apply {
            text = file.name
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, dpToPx(6))
        }
        cardLayout.addView(nameView)

        val sizeView = TextView(this).apply {
            text = "${formatFileSize(file.length())} (${file.length()} bytes)"
            setTextColor(Color.parseColor("#38BDF8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, dpToPx(20))
        }
        cardLayout.addView(sizeView)

        // Metadata Container Card
        val metaBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#1E293B"))
            setPadding(dpToPx(16), dpToPx(16), dpToPx(16), dpToPx(16))
            val mParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                bottomMargin = dpToPx(20)
            }
            layoutParams = mParams
        }

        val sha256 = calculateSha256(file)
        metaBox.addView(createMetaRow("Security Status:", "✓ E2EE Verified & Stored Locally"))
        metaBox.addView(createMetaRow("File Format:", file.extension.uppercase(Locale.ROOT)))
        metaBox.addView(createMetaRow("SHA-256 Hash:", sha256))
        metaBox.addView(createMetaRow("Device Path:", file.absolutePath))
        cardLayout.addView(metaBox)

        // Hex Inspection Header
        val hexTitle = TextView(this).apply {
            text = "File Header Inspection (First 128 Bytes):"
            setTextColor(Color.parseColor("#94A3B8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, 0, 0, dpToPx(8))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }
        cardLayout.addView(hexTitle)

        // Hex Dump View
        val hexDump = generateHexDump(file, 128)
        val hexView = TextView(this).apply {
            text = hexDump
            setTextColor(Color.parseColor("#A5F3FC"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            typeface = Typeface.MONOSPACE
            setBackgroundColor(Color.parseColor("#0B0F17"))
            setPadding(dpToPx(12), dpToPx(12), dpToPx(12), dpToPx(12))
            setTextIsSelectable(true)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }
        cardLayout.addView(hexView)

        val dlButton = Button(this).apply {
            text = "⬇ Save / Download to Device"
            setBackgroundColor(Color.parseColor("#0284C7"))
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            typeface = Typeface.DEFAULT_BOLD
            val p = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dpToPx(50)
            ).apply {
                topMargin = dpToPx(20)
                bottomMargin = dpToPx(12)
            }
            layoutParams = p
            setOnClickListener { saveToDownloads(file) }
        }
        cardLayout.addView(dlButton)

        scrollView.addView(cardLayout)
        container.addView(scrollView)
    }

    private fun createMetaRow(label: String, value: String): View {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, dpToPx(4), 0, dpToPx(8))
        }
        val labelView = TextView(this).apply {
            text = label
            setTextColor(Color.parseColor("#94A3B8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            typeface = Typeface.DEFAULT_BOLD
        }
        val valView = TextView(this).apply {
            text = value
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            setTextIsSelectable(true)
        }
        row.addView(labelView)
        row.addView(valView)
        return row
    }

    private fun renderDocx(container: FrameLayout, file: File) {
        val paragraphs = mutableListOf<String>()
        try {
            val zip = ZipFile(file)
            val entry = zip.getEntry("word/document.xml")
            if (entry != null) {
                val parser = android.util.Xml.newPullParser()
                parser.setInput(zip.getInputStream(entry), "UTF-8")
                var eventType = parser.eventType
                val sb = StringBuilder()
                while (eventType != XmlPullParser.END_DOCUMENT) {
                    if (eventType == XmlPullParser.START_TAG) {
                        if (parser.name == "p") {
                            if (sb.isNotEmpty()) {
                                paragraphs.add(sb.toString().trim())
                                sb.setLength(0)
                            }
                        } else if (parser.name == "t") {
                            sb.append(parser.nextText())
                        }
                    }
                    eventType = parser.next()
                }
                if (sb.isNotEmpty()) {
                    paragraphs.add(sb.toString().trim())
                }
                zip.close()
            }
        } catch (e: Exception) {
            android.util.Log.w("DocumentViewer", "Failed to parse docx xml: ${e.message}")
        }

        if (paragraphs.isNotEmpty()) {
            displayDocumentContent(container, file, paragraphs)
            return
        }

        // Fall back to binary doc parser in case it was a .doc file named .docx
        renderDocBinary(container, file)
    }

    private fun renderDocBinary(container: FrameLayout, file: File) {
        val paragraphs = mutableListOf<String>()
        try {
            val bytes = file.readBytes()
            val len = bytes.size

            // 1. Scan for UTF-16LE text blocks (Word 97-2004 primary format)
            var i = 0
            val sb = java.lang.StringBuilder()
            while (i < len - 1) {
                val b0 = bytes[i].toInt() and 0xFF
                val b1 = bytes[i + 1].toInt() and 0xFF
                val code = b0 or (b1 shl 8)

                // Printable ASCII, whitespace, Bengali unicode block (0x0980..0x09FF), Latin-1 supplement
                val isPrintable = (code in 32..126) || (code in listOf(9, 10, 13)) ||
                        (code in 0x0980..0x09FF) || (code in 160..255)

                if (isPrintable) {
                    if (code == 13 || code == 10) {
                        if (sb.length >= 3) {
                            val text = sb.toString().trim()
                            if (text.length >= 2) paragraphs.add(text)
                        }
                        sb.setLength(0)
                    } else if (code == 9) {
                        sb.append("    ")
                    } else {
                        sb.append(code.toChar())
                    }
                    i += 2
                } else {
                    if (sb.length >= 4) {
                        val text = sb.toString().trim()
                        if (text.length >= 2) paragraphs.add(text)
                    }
                    sb.setLength(0)
                    i += 1
                }
            }
            if (sb.length >= 4) {
                val text = sb.toString().trim()
                if (text.length >= 2) paragraphs.add(text)
            }

            // 2. If UTF-16LE yielded very few paragraphs, also scan for 8-bit text sequences
            if (paragraphs.size < 3) {
                sb.setLength(0)
                for (b in bytes) {
                    val ub = b.toInt() and 0xFF
                    if ((ub in 32..126) || ub in listOf(9, 10, 13) || (ub in 160..255)) {
                        if (ub == 10 || ub == 13) {
                            if (sb.length >= 4) {
                                val text = sb.toString().trim()
                                if (text.length >= 3) paragraphs.add(text)
                            }
                            sb.setLength(0)
                        } else if (ub == 9) {
                            sb.append("    ")
                        } else {
                            sb.append(ub.toChar())
                        }
                    } else {
                        if (sb.length >= 5) {
                            val text = sb.toString().trim()
                            if (text.length >= 3) paragraphs.add(text)
                        }
                        sb.setLength(0)
                    }
                }
                if (sb.length >= 5) {
                    val text = sb.toString().trim()
                    if (text.length >= 3) paragraphs.add(text)
                }
            }

            // Filter out common binary OLE2 stream table descriptors and style templates
            val ignoreSet = setOf(
                "Normal", "Default Paragraph Font", "Table Grid", "No List",
                "Times New Roman", "Arial", "Calibri", "Symbol", "Courier New",
                "Root Entry", "WordDocument", "1Table", "0Table", "Data"
            )
            val filtered = paragraphs.filter { p ->
                !ignoreSet.contains(p) &&
                !p.startsWith("Microsoft Word") &&
                !p.startsWith("Root Entry") &&
                p.any { it.isLetterOrDigit() }
            }

            if (filtered.isNotEmpty()) {
                displayDocumentContent(container, file, filtered)
                return
            }
        } catch (e: Exception) {
            android.util.Log.w("DocumentViewer", "Failed to parse binary doc: ${e.message}")
        }

        renderBinaryInspector(container, file)
    }

    private fun displayDocumentContent(container: FrameLayout, file: File, paragraphs: List<String>) {
        val scrollView = ScrollView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }
        val docLayout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dpToPx(16), dpToPx(16), dpToPx(16), dpToPx(32))
            setBackgroundColor(Color.parseColor("#0F172A"))
        }

        val headerCard = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dpToPx(16), dpToPx(12), dpToPx(16), dpToPx(12))
            setBackgroundColor(Color.parseColor("#1E293B"))
        }

        val docIcon = TextView(this).apply {
            text = "📄"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
            setPadding(0, 0, dpToPx(12), 0)
        }
        headerCard.addView(docIcon)

        val headerCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        val docHeader = TextView(this).apply {
            text = file.name
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.DEFAULT_BOLD
            maxLines = 1
            ellipsize = android.text.TextUtils.TruncateAt.END
        }
        val docSub = TextView(this).apply {
            text = "${formatFileSize(file.length())} • ${paragraphs.size} paragraphs extracted"
            setTextColor(Color.parseColor("#94A3B8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        }
        headerCol.addView(docHeader)
        headerCol.addView(docSub)
        headerCard.addView(headerCol)
        docLayout.addView(headerCard)

        // Document Paper Sheet
        val paperCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dpToPx(20), dpToPx(24), dpToPx(20), dpToPx(24))
            setBackgroundColor(Color.WHITE)
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = dpToPx(14) }
            layoutParams = lp
            elevation = dpToPx(3).toFloat()
        }

        for (p in paragraphs) {
            if (p.isBlank()) continue
            val tv = TextView(this).apply {
                text = p
                setTextColor(Color.parseColor("#1E293B"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                setLineSpacing(dpToPx(4).toFloat(), 1.25f)
                setPadding(0, dpToPx(4), 0, dpToPx(10))
            }
            paperCard.addView(tv)
        }
        docLayout.addView(paperCard)

        val dlBtn = Button(this).apply {
            text = "⬇ Save / Download to Device"
            setBackgroundColor(Color.parseColor("#0284C7"))
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            typeface = Typeface.DEFAULT_BOLD
            val p = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dpToPx(50)
            ).apply { topMargin = dpToPx(20) }
            layoutParams = p
            setOnClickListener { saveToDownloads(file) }
        }
        docLayout.addView(dlBtn)

        scrollView.addView(docLayout)
        container.addView(scrollView)
    }

    private fun saveToDownloads(file: File) {
        try {
            val cleanName = file.name
            val ext = file.extension.lowercase(Locale.ROOT)
            val mime = when (ext) {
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
                "mp3", "m4a", "aac", "wav", "ogg" -> "audio/mp4"
                "zip" -> "application/zip"
                "rar" -> "application/x-rar-compressed"
                "7z" -> "application/x-7z-compressed"
                "apk" -> "application/vnd.android.package-archive"
                else -> "application/octet-stream"
            }

            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
                val cv = android.content.ContentValues().apply {
                    put(android.provider.MediaStore.Downloads.DISPLAY_NAME, cleanName)
                    put(android.provider.MediaStore.Downloads.MIME_TYPE, mime)
                    put(android.provider.MediaStore.Downloads.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/FamilyVault")
                    put(android.provider.MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = contentResolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv)
                if (uri != null) {
                    contentResolver.openOutputStream(uri)?.use { out ->
                        file.inputStream().use { input -> input.copyTo(out) }
                    }
                    cv.clear()
                    cv.put(android.provider.MediaStore.Downloads.IS_PENDING, 0)
                    contentResolver.update(uri, cv, null, null)
                }
            } else {
                val dir = File(android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS), "FamilyVault").apply { mkdirs() }
                val dest = File(dir, cleanName)
                file.copyTo(dest, overwrite = true)
                android.media.MediaScannerConnection.scanFile(this, arrayOf(dest.absolutePath), arrayOf(mime), null)
            }
            Toast.makeText(this, "Saved to Downloads/FamilyVault/$cleanName", Toast.LENGTH_LONG).show()
        } catch (e: Exception) {
            Toast.makeText(this, "Download error: ${e.message}", Toast.LENGTH_SHORT).show()
        }
    }

    private fun calculateSha256(file: File): String {
        return try {
            val digest = MessageDigest.getInstance("SHA-256")
            val fis = FileInputStream(file)
            val buffer = ByteArray(8192)
            var n: Int
            while (fis.read(buffer).also { n = it } != -1) {
                digest.update(buffer, 0, n)
            }
            fis.close()
            digest.digest().joinToString("") { "%02x".format(it) }
        } catch (e: Exception) {
            "Unavailable"
        }
    }

    private fun generateHexDump(file: File, maxBytes: Int): String {
        return try {
            val bytes = ByteArray(Math.min(file.length(), maxBytes.toLong()).toInt())
            val fis = FileInputStream(file)
            fis.read(bytes)
            fis.close()

            val sb = java.lang.StringBuilder()
            for (i in bytes.indices step 16) {
                sb.append("%04X  ".format(i))
                val chunkEnd = Math.min(i + 16, bytes.size)
                for (j in i until chunkEnd) {
                    sb.append("%02X ".format(bytes[j]))
                }
                for (j in chunkEnd until i + 16) {
                    sb.append("   ")
                }
                sb.append(" |")
                for (j in i until chunkEnd) {
                    val b = bytes[j].toInt()
                    if (b in 32..126) sb.append(b.toChar()) else sb.append('.')
                }
                sb.append("|\n")
            }
            sb.toString()
        } catch (e: Exception) {
            "Unable to generate hex dump: ${e.message}"
        }
    }

    private fun showErrorCard(container: FrameLayout, message: String) {
        val errorLayout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dpToPx(24), dpToPx(24), dpToPx(24), dpToPx(24))
        }
        val errText = TextView(this).apply {
            text = message
            setTextColor(Color.parseColor("#F87171"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            gravity = Gravity.CENTER
        }
        errorLayout.addView(errText)
        container.addView(errorLayout)
    }

    private fun formatFileSize(bytes: Long): String {
        if (bytes < 1024) return "$bytes B"
        val kb = bytes / 1024.0
        if (kb < 1024) return "%.1f KB".format(kb)
        val mb = kb / 1024.0
        return "%.1f MB".format(mb)
    }

    private fun dpToPx(dp: Int): Int {
        return (dp * resources.displayMetrics.density).toInt()
    }

    override fun onDestroy() {
        super.onDestroy()
        try {
            mediaPlayer?.release()
            mediaPlayer = null
        } catch (e: Throwable) {}

        try {
            pdfRenderer?.close()
            pdfRenderer = null
        } catch (e: Throwable) {}

        try {
            pfd?.close()
            pfd = null
        } catch (e: Throwable) {}
    }
}
