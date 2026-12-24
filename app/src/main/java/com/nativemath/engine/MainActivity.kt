package com.nativemath.engine

import android.annotation.SuppressLint
import android.os.Bundle
import android.util.Log
import android.webkit.ConsoleMessage
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.nativemath.engine.engine.MathBridge
import com.nativemath.engine.engine.MathEngine

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView

    companion object {
        private const val TAG = "NativeMathMain"
        private const val LOCAL_APP_URL = "file:///android_asset/web/index.html"
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Buat WebView langsung sebagai layout utama (bisa juga diganti setContentView(R.layout.activity_main))
        webView = WebView(this)
        setContentView(webView)

        configureWebView()
        setupBackNavigation()

        // Cek status mesin C++ di Logcat saat aplikasi pertama kali dibuka
        Log.i(TAG, "Status Mesin: ${MathEngine.checkStatus()}")

        // Muat antarmuka HTML/CSS/JS lokal (100% Offline)
        webView.loadUrl(LOCAL_APP_URL)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        val settings: WebSettings = webView.settings

        // Aktifkan JavaScript & penyimpanan lokal (localStorage untuk riwayat/tema)
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true

        // Izinkan akses file lokal dari folder assets/web/ (termasuk CSS, JS, dan KaTeX)
        settings.allowFileAccess = true
        settings.allowContentAccess = true

        // Mode 100% Offline: blokir pemuatan resource dari jaringan luar
        settings.blockNetworkLoads = true
        settings.cacheMode = WebSettings.LOAD_NO_CACHE

        // Nonaktifkan zoom bawaan agar terasa seperti aplikasi native
        settings.setSupportZoom(false)
        settings.builtInZoomControls = false
        settings.displayZoomControls = false

        // Daftarkan jembatan komunikasi Kotlin <-> JavaScript
        val mathBridge = MathBridge(
            context = this,
            webView = webView,
            scope = lifecycleScope
        )
        webView.addJavascriptInterface(mathBridge, MathBridge.JS_INTERFACE_NAME)

        // Pastikan tautan luar tidak membuka web di luar assets lokal
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val url = request?.url?.toString() ?: return true
                return !url.startsWith("file:///android_asset/")
            }
        }

        // Teruskan console.log() dari JavaScript ke Logcat Android Studio untuk memudahkan debugging
        webView.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                consoleMessage?.let {
                    Log.d(
                        "WebViewJS",
                        "${it.message()} [line ${it.lineNumber()}]"
                    )
                }
                return true
            }
        }
    }

    /**
     * Jika WebView punya riwayat halaman internal, tombol Back kembali ke halaman sebelumnya.
     * Jika tidak, tutup aplikasi seperti biasa.
     */
    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    override fun onDestroy() {
        // Bersihkan WebView agar tidak terjadi kebocoran memori (memory leak)
        webView.removeJavascriptInterface(MathBridge.JS_INTERFACE_NAME)
        webView.destroy()
        super.onDestroy()
    }
}
