package com.nativemath.engine

import android.annotation.SuppressLint
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import org.json.JSONObject
import java.io.File
import android.view.View
import android.widget.FrameLayout
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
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
    private var insetScript = ""

    private val cameraLauncher =
        registerForActivityResult(ActivityResultContracts.TakePicture()) { saved ->
            if (saved) recognize(scanUri())
        }

    private val galleryLauncher =
        registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
            if (uri != null) recognize(uri)
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Buat WebView langsung sebagai layout utama (bisa juga diganti setContentView(R.layout.activity_main))
        webView = WebView(this)
        // Edge-to-edge: background web mengisi sampai status bar & bar navigasi
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= 29) {
            window.isNavigationBarContrastEnforced = false
        }
        val root = FrameLayout(this)
        webView.setBackgroundColor(Color.TRANSPARENT)
        root.addView(webView)
        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            val density = resources.displayMetrics.density
            insetScript = "var s=document.documentElement.style;" +
                "s.setProperty('--sat','${bars.top / density}px');" +
                "s.setProperty('--sab','${maxOf(bars.bottom, ime.bottom) / density}px');"
            webView.evaluateJavascript(insetScript, null)
            WindowInsetsCompat.CONSUMED
        }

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
            scope = lifecycleScope,
            onTheme = ::applySystemBars,
            onScan = ::startScan
        )
        webView.addJavascriptInterface(mathBridge, MathBridge.JS_INTERFACE_NAME)

        // Pastikan tautan luar tidak membuka web di luar assets lokal
        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                view?.evaluateJavascript(insetScript, null)
            }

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

    private fun startScan(useCamera: Boolean) {
        try {
            if (useCamera) {
                cameraLauncher.launch(scanUri())
            } else {
                galleryLauncher.launch(
                    PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                )
            }
        } catch (e: Exception) {
            Log.w(TAG, "Cannot open camera or gallery", e)
            sendScan("", "Camera or gallery is not available.")
        }
    }

    private fun scanUri(): Uri =
        FileProvider.getUriForFile(this, "$packageName.files", File(cacheDir, "scan.jpg"))

    /** OCR offline dengan model ML Kit yang dibundel di APK. */
    private fun recognize(uri: Uri) {
        try {
            val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
            recognizer.process(InputImage.fromFilePath(this, uri))
                .addOnSuccessListener { sendScan(it.text, "") }
                .addOnFailureListener { sendScan("", "Could not read the image.") }
                .addOnCompleteListener { recognizer.close() }
        } catch (e: Exception) {
            Log.w(TAG, "OCR failed", e)
            sendScan("", "Could not open the image.")
        }
    }

    private fun sendScan(text: String, error: String) {
        webView.evaluateJavascript(
            "window.onScanResult(${JSONObject.quote(text)}, ${JSONObject.quote(error)})", null
        )
    }

    private fun applySystemBars(theme: String) {
        val color = Color.parseColor(
            when (theme) {
                "soft-bubble" -> "#F2F4FB"
                "bento-clean" -> "#F4F4F5"
                else -> "#0B1120"
            }
        )
        (webView.parent as View).setBackgroundColor(color)
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = theme != "glass-dark"
            isAppearanceLightNavigationBars = theme != "glass-dark"
        }
    }

    /**
     * Jika WebView punya riwayat halaman internal, tombol Back kembali ke halaman sebelumnya.
     * Jika tidak, tutup aplikasi seperti biasa.
     */
    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val callback = this
                webView.evaluateJavascript("!!(window.handleBack && window.handleBack())") { handled ->
                    if (handled != "true") {
                        callback.isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                        callback.isEnabled = true
                    }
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
