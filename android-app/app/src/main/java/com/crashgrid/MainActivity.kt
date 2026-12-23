package com.crashgrid

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.View
import android.widget.*

class MainActivity : Activity() {
    private lateinit var api: Api
    private lateinit var status: TextView
    private lateinit var email: EditText
    private lateinit var password: EditText
    private lateinit var code: EditText
    private lateinit var contact: EditText
    private lateinit var confirmViews: List<View>

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        api = Api(this)
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 48 + statusBarHeight(), 48, 96)
        }
        fun label(text: String, size: Float = 14f, bold: Boolean = false) = TextView(this).apply {
            this.text = text; textSize = size
            if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
            layout.addView(this)
        }
        fun field(hintText: String, type: Int = InputType.TYPE_CLASS_TEXT) = EditText(this).apply {
            hint = hintText; inputType = type; layout.addView(this)
        }
        fun button(text: String, action: () -> Unit) = Button(this).apply {
            this.text = text; setOnClickListener { action() }; layout.addView(this)
        }

        label("CrashGrid", 28f, bold = true)
        label("Possible-accident detection and winter road warnings. Experimental prototype, " +
            "not a replacement for emergency services.")
        status = label("", 16f, bold = true)
        status.setPadding(0, 24, 0, 24)

        email = field("Email", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS)
        password = field("Password (8+ chars, upper, lower, digit, symbol)",
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD)
        button("Sign in") { signIn() }
        button("Create account") { signUp() }
        code = field("Verification code from email", InputType.TYPE_CLASS_NUMBER)
        val confirm = button("Confirm account") { confirmAccount() }
        confirmViews = listOf(code, confirm)
        confirmViews.forEach { it.visibility = View.GONE }

        label("Emergency contact", 18f, bold = true).setPadding(0, 48, 0, 0)
        label("They get an email from AWS first and must click Confirm before they can be notified.")
        contact = field("Contact email", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS)
        button("Save contact") { saveContact() }

        label("Journey", 18f, bold = true).setPadding(0, 48, 0, 0)
        label("While a journey is active, CrashGrid reads motion sensors and shares your location " +
            "to warn you and others. Starting a journey means you agree.")
        button("Start journey") { startJourney() }
        button("Demo: simulate a crash") { demoCrash() }
        button("I'M OK (cancel alarm)") {
            startService(Intent(this, DriveService::class.java).setAction(DriveService.ACTION_OK))
        }
        button("End journey") {
            stopService(Intent(this, DriveService::class.java))
            show("Journey ended")
        }
        button("Sign out") {
            stopService(Intent(this, DriveService::class.java))
            api.signOut()
            show("Signed out")
        }

        setContentView(ScrollView(this).apply { addView(layout) })
        email.setText(api.email)
        show(when {
            !api.configured -> "App not configured: set CG_API, CG_REGION and CG_CLIENT_ID in gradle.properties"
            api.signedIn -> "Signed in as ${api.email}"
            else -> "Sign in or create an account"
        })
    }

    private fun show(message: String) = runOnUiThread { status.text = message }

    private fun statusBarHeight(): Int {
        val id = resources.getIdentifier("status_bar_height", "dimen", "android")
        return if (id > 0) resources.getDimensionPixelSize(id) else 0
    }

    /** Runs [work] off the main thread and reports failures in the status line. */
    private fun background(working: String, work: () -> String) {
        show(working)
        Thread {
            show(runCatching(work).getOrElse { it.message ?: "Something went wrong" })
        }.start()
    }

    private fun signIn() {
        val e = email.text.toString().trim()
        val p = password.text.toString()
        if (e.isEmpty() || p.isEmpty()) return show("Enter email and password")
        background("Signing in…") { api.login(e, p); "Signed in as $e" }
    }

    private fun signUp() {
        val e = email.text.toString().trim()
        val p = password.text.toString()
        if (e.isEmpty() || p.isEmpty()) return show("Enter email and password")
        show("Creating account…")
        Thread {
            val result = runCatching { api.signUp(e, p) }
            runOnUiThread {
                if (result.isSuccess) {
                    confirmViews.forEach { it.visibility = View.VISIBLE }
                    status.text = "Check your email for a code, enter it below, then sign in"
                } else status.text = result.exceptionOrNull()?.message ?: "Sign-up failed"
            }
        }.start()
    }

    private fun confirmAccount() {
        val e = email.text.toString().trim()
        val c = code.text.toString().trim()
        if (c.isEmpty()) return show("Enter the code from your email")
        show("Confirming…")
        Thread {
            val result = runCatching { api.confirmSignUp(e, c) }
            runOnUiThread {
                if (result.isSuccess) {
                    confirmViews.forEach { it.visibility = View.GONE }
                    status.text = "Account confirmed. Now tap Sign in"
                } else status.text = result.exceptionOrNull()?.message ?: "Confirmation failed"
            }
        }.start()
    }

    private fun saveContact() {
        val c = contact.text.toString().trim()
        if (!api.signedIn) return show("Sign in first")
        if (!c.contains("@")) return show("Enter a valid contact email")
        background("Saving…") { api.setContact(c); "Ask $c to click the confirmation link in their email" }
    }

    private fun startJourney() {
        if (!api.signedIn) show("Sign in first")
        else if (!hasLocation()) requestPermissions()
        else {
            startForegroundService(Intent(this, DriveService::class.java))
            show("Journey active. Drive safely.")
        }
    }

    private fun demoCrash() {
        if (!DriveService.running) return show("Start a journey first")
        startService(Intent(this, DriveService::class.java).setAction(DriveService.ACTION_TEST))
        show("Demo crash: 30 s countdown. Tap I'M OK to cancel, or wait to send a real report")
    }

    private fun hasLocation() =
        checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private fun requestPermissions() {
        val wanted = mutableListOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
        if (Build.VERSION.SDK_INT >= 33) wanted += Manifest.permission.POST_NOTIFICATIONS
        requestPermissions(wanted.toTypedArray(), 1)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (hasLocation()) startJourney() else show("Location permission is required to start a journey")
    }
}
