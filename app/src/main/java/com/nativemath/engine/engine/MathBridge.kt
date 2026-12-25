package com.nativemath.engine.engine

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import com.nativemath.engine.BuildConfig
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebView
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Jembatan komunikasi dua arah antara JavaScript (WebView) dan Kotlin (MathEngine).
 *
 * Cara daftar di MainActivity.kt:
 * webView.addJavascriptInterface(MathBridge(this, webView, lifecycleScope), "AndroidMath")
 *
 * Cara panggil dari JavaScript (app.js):
 * - window.AndroidMath.solveAsync("2*x + 5 = 15", "onMathResult")
 * - window.AndroidMath.getEngineStatus()
 * - window.AndroidMath.clearCache()
 * - window.AndroidMath.copyToClipboard("x = 5")
 */
class MathBridge(
    private val context: Context,
    private val webView: WebView,
    private val scope: CoroutineScope,
    private val onTheme: (String) -> Unit = {},
    private val onScan: (Boolean) -> Unit = {}
) {

    companion object {
        private const val TAG = "MathBridge"
        const val JS_INTERFACE_NAME = "AndroidMath"
    }

    /**
     * Memproses ekspresi matematika secara asynchronous di background thread.
     * Setelah selesai, hasilnya otomatis dikirim kembali ke fungsi callback JavaScript.
     *
     * @param expression Soal matematika dari input HTML.
     * @param callbackName Nama fungsi global di JS (misal: "onMathResult").
     */
    @JavascriptInterface
    fun solveAsync(expression: String?, callbackName: String = "onMathResult") {
        val safeInput = expression ?: ""
        val safeCallback = sanitizeCallbackName(callbackName)

        scope.launch(Dispatchers.Default) {
            val result = MathEngine.evaluateAsync(safeInput)
            dispatchJsonToJs(safeCallback, result.toJsonString())
        }
    }

    /**
     * Alternatif synchronous (langsung mengembalikan JSON string ke JS).
     * Gunakan hanya untuk ekspresi sederhana agar UI WebView tidak terhambat.
     */
    @JavascriptInterface
    fun solveSync(expression: String?): String {
        val safeInput = expression ?: ""
        return MathEngine.evaluateSync(safeInput).toJsonString()
    }

    /**
     * Mengambil status mesin C++ (SymEngine Active / Stub Mode / Error)
     * dalam format JSON string.
     */
    @JavascriptInterface
    fun getEngineStatus(): String {
        val statusText = MathEngine.checkStatus()
        return JSONObject().apply {
            put("loaded", MathEngine.isNativeLoaded)
            put("status", statusText)
        }.toString()
    }

    /**
     * Membersihkan cache perhitungan di memori RAM.
     */
    @JavascriptInterface
    fun clearCache(): Boolean {
        return try {
            MathEngine.clearCache()
            true
        } catch (e: Exception) {
            Log.e(TAG, "Gagal membersihkan cache", e)
            false
        }
    }

    /**
     * Menyalin hasil jawaban atau kode LaTeX ke clipboard Android.
     */
    @JavascriptInterface
    fun copyToClipboard(text: String?): Boolean {
        if (text.isNullOrEmpty()) return false
        return try {
            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            val clip = ClipData.newPlainText("NativeMath Result", text)
            clipboard.setPrimaryClip(clip)
            true
        } catch (e: Exception) {
            Log.e(TAG, "Gagal menyalin ke clipboard", e)
            false
        }
    }

    @JavascriptInterface
    fun readClipboard(): String {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        return clipboard.primaryClip?.getItemAt(0)?.coerceToText(context)?.toString().orEmpty()
    }

    @JavascriptInterface
    fun scanText(useCamera: Boolean) {
        webView.post { onScan(useCamera) }
    }

    @JavascriptInterface
    fun getAppVersion(): String = BuildConfig.VERSION_NAME

    /** Cek rilis terbaru dari sisi native; WebView tetap tanpa akses jaringan. */
    @JavascriptInterface
    fun checkForUpdates() {
        scope.launch(Dispatchers.IO) {
            val result = JSONObject()
            try {
                val connection = URL("https://api.github.com/repos/Sukimori/NativeMath-Engine/releases/latest")
                    .openConnection() as HttpURLConnection
                connection.connectTimeout = 8000
                connection.readTimeout = 8000
                connection.setRequestProperty("Accept", "application/vnd.github+json")
                try {
                    val code = connection.responseCode
                    result.put("status", code)
                    if (code == 200) {
                        val json = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
                        result.put("tag", json.optString("tag_name"))
                        result.put("url", json.optString("html_url"))
                    }
                } finally {
                    connection.disconnect()
                }
            } catch (e: Exception) {
                Log.w(TAG, "Update check failed", e)
                result.put("status", 0)
            }
            webView.post { webView.evaluateJavascript("window.onUpdateResult($result)", null) }
        }
    }

    @JavascriptInterface
    fun openReleasePage(url: String) {
        if (!url.startsWith("https://github.com/Sukimori/NativeMath-Engine/")) return
        webView.post {
            try {
                context.startActivity(
                    Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            } catch (e: Exception) {
                Log.w(TAG, "No browser available", e)
            }
        }
    }

    @JavascriptInterface
    fun setSystemTheme(theme: String) {
        webView.post { onTheme(theme) }
    }

    // =========================================================================
    // UTILITAS INTERNAL
    // =========================================================================

    /**
     * Mengirim string JSON ke fungsi JavaScript di UI thread dengan aman.
     */
    private fun dispatchJsonToJs(callbackName: String, jsonString: String) {
        // JSONObject.quote() melindungi backslash (\) pada LaTeX agar tidak error di JS
        val escapedPayload = JSONObject.quote(jsonString)
        val jsCode = """
            if (typeof window.$callbackName === 'function') {
                window.$callbackName(JSON.parse($escapedPayload));
            }
        """.trimIndent()

        webView.post {
            try {
                webView.evaluateJavascript(jsCode, null)
            } catch (e: Exception) {
                Log.e(TAG, "Gagal menjalankan callback JS '$callbackName'", e)
            }
        }
    }

    /**
     * Memastikan nama fungsi callback hanya berisi karakter alfanumerik/underscore
     * untuk mencegah injeksi kode JavaScript.
     */
    private fun sanitizeCallbackName(name: String): String {
        val cleaned = name.replace(Regex("[^a-zA-Z0-9_]"), "")
        return cleaned.ifEmpty { "onMathResult" }
    }
}
