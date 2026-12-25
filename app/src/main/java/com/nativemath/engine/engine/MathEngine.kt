package com.nativemath.engine.engine

import android.util.Log
import android.util.LruCache
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * Representasi hasil perhitungan yang dikembalikan dari mesin C++ (SymEngine)
 * dan siap dikirim ke WebView (HTML/CSS/KaTeX).
 */
data class MathResult(
    val success: Boolean,
    val originalInput: String,
    val normalizedInput: String,
    val result: String,
    val latex: String,
    val error: String = "",
    val executionTimeMs: Long = 0L,
    val fromCache: Boolean = false,
    val steps: List<String> = emptyList(),
    val plots: List<String> = emptyList()
) {
    /** Mengubah objek kembali ke format JSON string untuk JavascriptInterface */
    fun toJsonString(): String {
        return JSONObject().apply {
            put("success", success)
            put("originalInput", originalInput)
            put("normalizedInput", normalizedInput)
            put("result", result)
            put("latex", latex)
            put("error", error)
            put("executionTimeMs", executionTimeMs)
            put("fromCache", fromCache)
            put("steps", org.json.JSONArray(steps))
            put("plots", org.json.JSONArray(plots))
        }.toString()
    }
}

/**
 * Singleton engine yang menjembatani Kotlin dengan C++ (native-lib.cpp via JNI).
 * Menangani pemuatan library, sanitasi input, validasi kurung, caching, dan eksekusi async.
 */
object MathEngine {

    private const val TAG = "NativeMathEngine"
    private const val LIBRARY_NAME = "nativemath_engine"
    private const val MAX_CACHE_SIZE = 100
    private const val MAX_INPUT_LENGTH = 512

    // Status pemuatan native library (.so)
    @Volatile
    var isNativeLoaded: Boolean = false
        private set

    // Pesan error jika library gagal dimuat
    var loadError: String? = null
        private set

    // Cache lokal di memori agar ekspresi yang sama tidak perlu dihitung ulang
    private val resultCache = LruCache<String, MathResult>(MAX_CACHE_SIZE)

    init {
        try {
            System.loadLibrary(LIBRARY_NAME)
            isNativeLoaded = true
            Log.i(TAG, "Native library '$LIBRARY_NAME' berhasil dimuat.")
        } catch (e: UnsatisfiedLinkError) {
            isNativeLoaded = false
            loadError = "Failed to load native library: ${e.message}"
            Log.e(TAG, loadError!!, e)
        } catch (e: Exception) {
            isNativeLoaded = false
            loadError = "Unknown error while loading native library: ${e.message}"
            Log.e(TAG, loadError!!, e)
        }
    }

    // =========================================================================
    // DEKLARASI FUNGSI EXTERNAL (JNI -> native-lib.cpp)
    // Nama package dan fungsi HARUS sama persis dengan yang di native-lib.cpp
    // =========================================================================
    private external fun getEngineStatus(): String
    private external fun evaluateExpression(expression: String): String

    // =========================================================================
    // API PUBLIK
    // =========================================================================

    /** Mengambil status engine C++ (misal: "SymEngine Active" atau "Stub Mode") */
    fun checkStatus(): String {
        if (!isNativeLoaded) {
            return "Native Error: ${loadError ?: "Library unavailable"}"
        }
        return try {
            getEngineStatus()
        } catch (e: Throwable) {
            Log.e(TAG, "Gagal memanggil getEngineStatus()", e)
            "JNI Error: ${e.message}"
        }
    }

    /**
     * Mengevaluasi ekspresi matematika secara asynchronous (tidak memblokir UI thread).
     * Cocok dipanggil dari CoroutineScope di MainActivity atau ViewModel.
     */
    suspend fun evaluateAsync(rawInput: String): MathResult = withContext(Dispatchers.Default) {
        evaluateSync(rawInput)
    }

    /**
     * Mengevaluasi ekspresi matematika secara synchronous.
     * Digunakan oleh evaluateAsync() atau jika sudah berada di background thread.
     */
    fun evaluateSync(rawInput: String): MathResult {
        val startTime = System.nanoTime()

        // 1. Cek apakah library native berhasil dimuat
        if (!isNativeLoaded) {
            return MathResult(
                success = false,
                originalInput = rawInput,
                normalizedInput = "",
                result = "",
                latex = "",
                error = loadError ?: "The native C++ engine is not ready."
            )
        }

        // 2. Normalisasi simbol dari keyboard/UI ke syntax standar SymEngine
        val normalized = normalizeExpression(rawInput)

        // 3. Validasi dasar sebelum dikirim ke C++
        val validationError = validateExpression(normalized)
        if (validationError != null) {
            return MathResult(
                success = false,
                originalInput = rawInput,
                normalizedInput = normalized,
                result = "",
                latex = "",
                error = validationError
            )
        }

        // 4. Cek cache terlebih dahulu
        resultCache.get(normalized)?.let { cached ->
            val elapsedMs = (System.nanoTime() - startTime) / 1_000_000L
            return cached.copy(
                originalInput = rawInput,
                executionTimeMs = elapsedMs,
                fromCache = true
            )
        }

        // 5. Panggil fungsi C++ via JNI dengan pengamanan penuh
        return try {
            val rawJson = evaluateExpression(normalized)
            val parsedResult = parseNativeJson(rawInput, normalized, rawJson, startTime)

            // Simpan ke cache hanya jika perhitungan berhasil
            if (parsedResult.success) {
                resultCache.put(normalized, parsedResult)
            }
            parsedResult
        } catch (e: Throwable) {
            Log.e(TAG, "Error JNI saat mengevaluasi '$normalized'", e)
            val elapsedMs = (System.nanoTime() - startTime) / 1_000_000L
            MathResult(
                success = false,
                originalInput = rawInput,
                normalizedInput = normalized,
                result = "",
                latex = "",
                error = "Native error: ${e.message ?: "Unknown error"}",
                executionTimeMs = elapsedMs
            )
        }
    }

    /** Menghapus seluruh cache perhitungan di memori */
    fun clearCache() {
        resultCache.evictAll()
        Log.i(TAG, "Cache MathEngine dibersihkan.")
    }

    // =========================================================================
    // UTILITAS INTERNAL (NORMALISASI, VALIDASI, DAN PARSER JSON)
    // =========================================================================

    /**
     * Membersihkan spasi berlebih dan mengubah simbol unicode yang umum
     * dari UI matematika menjadi format yang dipahami SymEngine.
     */
    private fun normalizeExpression(input: String): String {
        return input
            .trim()
            .replace("×", "*")
            .replace("⋅", "*")
            .replace("÷", "/")
            .replace("−", "-")
            .replace("–", "-")
            .replace("π", "pi")
            .replace("√", "sqrt")
            .replace(" ", "")
    }

    /**
     * Validasi awal di sisi Kotlin agar input yang jelas salah tidak membebani JNI.
     * Mengembalikan pesan error String jika tidak valid, atau null jika aman.
     */
    private fun validateExpression(expr: String): String? {
        if (expr.isEmpty()) {
            return "Enter a math expression first."
        }
        if (expr.length > MAX_INPUT_LENGTH) {
            return "Expression too long (max $MAX_INPUT_LENGTH characters)."
        }
        if (!areParenthesesBalanced(expr)) {
            return "Unbalanced parentheses."
        }
        return null
    }

    /** Memeriksa apakah setiap '(' memiliki pasangan ')' yang benar */
    private fun areParenthesesBalanced(expr: String): Boolean {
        var balance = 0
        for (ch in expr) {
            when (ch) {
                '(' -> balance++
                ')' -> {
                    balance--
                    if (balance < 0) return false
                }
            }
        }
        return balance == 0
    }

    /** Mem-parsing string JSON yang dikembalikan oleh native-lib.cpp */
    private fun parseNativeJson(
        originalInput: String,
        normalizedInput: String,
        jsonString: String,
        startTimeNano: Long
    ): MathResult {
        val elapsedMs = (System.nanoTime() - startTimeNano) / 1_000_000L
        return try {
            val json = JSONObject(jsonString)
            MathResult(
                success = json.optBoolean("success", false),
                originalInput = originalInput,
                normalizedInput = normalizedInput,
                result = json.optString("result", ""),
                latex = json.optString("latex", ""),
                error = json.optString("error", ""),
                executionTimeMs = elapsedMs,
                fromCache = false,
                steps = json.optJSONArray("steps")?.let { a -> List(a.length()) { a.getString(it) } }.orEmpty(),
                plots = json.optJSONArray("plots")?.let { a -> List(a.length()) { a.getString(it) } }.orEmpty()
            )
        } catch (e: Exception) {
            Log.e(TAG, "Gagal mem-parsing JSON dari C++: $jsonString", e)
            MathResult(
                success = false,
                originalInput = originalInput,
                normalizedInput = normalizedInput,
                result = "",
                latex = "",
                error = "Invalid response from the native engine.",
                executionTimeMs = elapsedMs
            )
        }
    }
}
