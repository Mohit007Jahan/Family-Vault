package com.familyvault

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

/**
 * CrashReportActivity: Dedicated isolated diagnostic activity.
 * Runs in a separate process (:crash) so it reliably captures and displays
 * any fatal startup exception rather than letting Android show "Family Vault keeps stopping".
 */
class CrashReportActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val threadName = intent.getStringExtra("thread_name") ?: "main"
        val errorMessage = intent.getStringExtra("error_message") ?: "No error message"
        val errorStack = intent.getStringExtra("error_stack") ?: "No stack trace recorded"

        val rootLayout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0F172A"))
            setPadding(40, 60, 40, 40)
        }

        val headerText = TextView(this).apply {
            text = "Family Vault Diagnostic Notice"
            setTextColor(Color.parseColor("#38BDF8"))
            textSize = 20f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, 0, 0, 12)
        }
        rootLayout.addView(headerText)

        val threadView = TextView(this).apply {
            text = "Thread: $threadName\nIssue: $errorMessage"
            setTextColor(Color.parseColor("#F87171"))
            textSize = 13.5f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, 0, 0, 16)
        }
        rootLayout.addView(threadView)

        val stackScroll = ScrollView(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
            setBackgroundColor(Color.parseColor("#1E293B"))
            setPadding(20, 20, 20, 20)
        }

        val stackView = TextView(this).apply {
            text = errorStack
            setTextColor(Color.parseColor("#E2E8F0"))
            textSize = 11.5f
            typeface = Typeface.MONOSPACE
            setTextIsSelectable(true)
        }
        stackScroll.addView(stackView)
        rootLayout.addView(stackScroll)

        // Copy button row
        val buttonRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                setMargins(0, 20, 0, 0)
            }
        }

        val copyButton = Button(this).apply {
            text = "📋 Copy Full Error"
            setBackgroundColor(Color.parseColor("#334155"))
            setTextColor(Color.WHITE)
            layoutParams = LinearLayout.LayoutParams(
                0,
                LinearLayout.LayoutParams.WRAP_CONTENT,
                1f
            ).apply {
                setMargins(0, 0, 10, 0)
            }
            setOnClickListener {
                val fullReport = "--- Family Vault Diagnostic Report ---\nThread: $threadName\nIssue: $errorMessage\n\nStacktrace:\n$errorStack"
                val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                val clip = ClipData.newPlainText("Family Vault Diagnostic", fullReport)
                clipboard.setPrimaryClip(clip)
                Toast.makeText(this@CrashReportActivity, "Full error copied to clipboard!", Toast.LENGTH_LONG).show()
            }
        }
        buttonRow.addView(copyButton)

        val restartButton = Button(this).apply {
            text = "Restart Family Vault"
            setBackgroundColor(Color.parseColor("#2563EB"))
            setTextColor(Color.WHITE)
            layoutParams = LinearLayout.LayoutParams(
                0,
                LinearLayout.LayoutParams.WRAP_CONTENT,
                1.3f
            ).apply {
                setMargins(10, 0, 0, 0)
            }
            setOnClickListener {
                val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
                }
                if (launchIntent != null) {
                    startActivity(launchIntent)
                }
                finish()
                android.os.Process.killProcess(android.os.Process.myPid())
            }
        }
        buttonRow.addView(restartButton)

        rootLayout.addView(buttonRow)

        setContentView(rootLayout)
    }
}
