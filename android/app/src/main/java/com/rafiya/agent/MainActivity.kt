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
