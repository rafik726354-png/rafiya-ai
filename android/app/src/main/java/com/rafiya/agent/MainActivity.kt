package com.rafiya.agent

import android.Manifest
import android.annotation.SuppressLint
import android.app.role.RoleManager
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.SslErrorHandler
import android.net.http.SslError
import android.webkit.WebViewClient
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var pendingWebPermissionRequest: PermissionRequest? = null

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val micGranted = results[Manifest.permission.RECORD_AUDIO] == true ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED
        pendingWebPermissionRequest?.let { req ->
            if (micGranted) {
                req.grant(req.resources)
            } else {
                req.deny()
            }
            pendingWebPermissionRequest = null
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            addJavascriptInterface(RafiyaAndroidBridge(), "RafiyaAndroid")

            webViewClient = object : WebViewClient() {
                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: android.webkit.WebResourceError?
                ) {
                    super.onReceivedError(view, request, error)
                    if (request?.isForMainFrame == true) {
                        showConnectionError("সার্ভারে সংযোগ করা যাচ্ছে না। ইন্টারনেট ও সার্ভারের অবস্থা পরীক্ষা করে আবার চেষ্টা করুন।")
                    }
                }

                override fun onReceivedHttpError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    errorResponse: android.webkit.WebResourceResponse?
                ) {
                    super.onReceivedHttpError(view, request, errorResponse)
                    if (request?.isForMainFrame == true && (errorResponse?.statusCode ?: 0) >= 400) {
                        showConnectionError("সার্ভার HTTP ত্রুটি দিয়েছে। পরে আবার চেষ্টা করুন।")
                    }
                }

                override fun onReceivedSslError(
                    view: WebView?,
                    handler: SslErrorHandler?,
                    error: SslError?
                ) {
                    handler?.cancel()
                    showConnectionError("নিরাপদ HTTPS সংযোগ যাচাই করা যায়নি। নিরাপত্তার জন্য সংযোগ বন্ধ রাখা হয়েছে।")
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val targetUri = request?.url ?: return false
                    val trustedHost = Uri.parse(BuildConfig.RAFIYA_BACKEND_URL).host
                    return targetUri.host != trustedHost &&
                        targetUri.host != "127.0.0.1" &&
                        targetUri.host != "localhost"
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest?) {
                    if (request == null) return
                    val wantsAudio = request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                    if (!wantsAudio) {
                        request.deny()
                        return
                    }
                    val hasMic = ContextCompat.checkSelfPermission(
                        this@MainActivity,
                        Manifest.permission.RECORD_AUDIO
                    ) == PackageManager.PERMISSION_GRANTED
                    if (hasMic) {
                        request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                    } else {
                        pendingWebPermissionRequest = request
                        requestRequiredPermissions()
                    }
                }
            }
        }

        setContentView(webView)
        requestRequiredPermissions()
        webView.loadUrl(BuildConfig.RAFIYA_BACKEND_URL)
    }

    private fun showConnectionError(message: String) {
        val safeMessage = message
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")
        val html = """
            <!doctype html>
            <html lang="bn">
            <head>
              <meta name="viewport" content="width=device-width, initial-scale=1">
              <meta charset="utf-8">
              <style>
                body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1120;color:#e5e7eb;font-family:Arial,sans-serif;padding:24px;box-sizing:border-box}
                main{max-width:420px;text-align:center;background:#111c31;border:1px solid #263650;border-radius:20px;padding:28px}
                h2{color:#5eead4;margin-top:0}p{line-height:1.7;color:#cbd5e1}
                button{margin-top:16px;border:0;border-radius:12px;background:#0f9f91;color:white;padding:14px 24px;font-size:16px;font-weight:700}
                small{display:block;margin-top:18px;color:#94a3b8}
              </style>
            </head>
            <body><main>
              <h2>RAFIYA AI</h2>
              <p>$safeMessage</p>
              <button onclick="location.reload()">আবার চেষ্টা করুন</button>
              <small>API key অ্যাপের মধ্যে দেবেন না। সার্ভারের সংযোগ ঠিক হলে অ্যাপ চালু হবে।</small>
            </main></body></html>
        """.trimIndent()
        webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    }

    private fun requestRequiredPermissions() {
        val needed = mutableListOf<String>()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
            != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.RECORD_AUDIO)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (needed.isNotEmpty()) {
            permissionLauncher.launch(needed.toTypedArray())
        }
    }

    private fun isAssistantRoleHeld(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val roleManager = getSystemService(RoleManager::class.java)
            if (roleManager != null && roleManager.isRoleAvailable(RoleManager.ROLE_ASSISTANT)) {
                return roleManager.isRoleHeld(RoleManager.ROLE_ASSISTANT)
            }
        }
        return false
    }

    inner class RafiyaAndroidBridge {
        @JavascriptInterface
        fun getStatusJson(): String {
            val obj = JSONObject()
            obj.put("isNativeAndroid", true)
            obj.put("serviceState", AssistantStateStore.getState(this@MainActivity).wireValue)
            obj.put("voiceInteractionSupported", true)
            obj.put("isDefaultAssistant", isAssistantRoleHeld())
            obj.put(
                "batteryOptimizationIgnored",
                BatteryOptimizationHelper.isIgnoringBatteryOptimizations(this@MainActivity)
            )
            obj.put(
                "micPermissionGranted",
                ContextCompat.checkSelfPermission(
                    this@MainActivity,
                    Manifest.permission.RECORD_AUDIO
                ) == PackageManager.PERMISSION_GRANTED
            )
            obj.put(
                "notificationPermissionGranted",
                Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
                    ContextCompat.checkSelfPermission(
                        this@MainActivity,
                        Manifest.permission.POST_NOTIFICATIONS
                    ) == PackageManager.PERMISSION_GRANTED
            )
            return obj.toString()
        }

        @JavascriptInterface
        fun startService(summary: String) {
            AssistantForegroundService.sendCommand(
                this@MainActivity,
                AssistantForegroundService.ACTION_START,
                summary
            )
        }

        @JavascriptInterface
        fun pauseService() {
            AssistantForegroundService.sendCommand(
                this@MainActivity,
                AssistantForegroundService.ACTION_PAUSE
            )
        }

        @JavascriptInterface
        fun stopService() {
            AssistantForegroundService.sendCommand(
                this@MainActivity,
                AssistantForegroundService.ACTION_STOP
            )
        }

        @JavascriptInterface
        fun requestPermissions() {
            runOnUiThread { requestRequiredPermissions() }
        }

        @JavascriptInterface
        fun requestBatteryExemption() {
            runOnUiThread {
                BatteryOptimizationHelper.requestIgnoreBatteryOptimizations(this@MainActivity)
            }
        }

        @JavascriptInterface
        fun openAssistantSettings() {
            runOnUiThread {
                BatteryOptimizationHelper.openDefaultAssistantSettings(this@MainActivity)
            }
        }
    }
}
