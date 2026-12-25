#include <jni.h>
#include <string>
#include <exception>
#include <android/log.h>

// Jika SymEngine sudah terhubung via CMakeLists.txt
#include "ExpressionSolver.h"

// Tag untuk Logcat di Android Studio (filter: "NativeMath")
#define LOG_TAG "NativeMath"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

// Fungsi bantu untuk meng-escape karakter khusus agar string JSON selalu valid
static std::string escapeJson(const std::string& input) {
    std::string output;
    output.reserve(input.size() + 8);
    for (char c : input) {
        switch (c) {
            case '\"': output += "\\\""; break;
            case '\\': output += "\\\\"; break;
            case '\n': output += "\\n";  break;
            case '\r': output += "\\r";  break;
            case '\t': output += "\\t";  break;
            default:   output += c;      break;
        }
    }
    return output;
}

// Fungsi bantu untuk membungkus hasil ke format JSON rapi
static std::string buildJsonResponse(
    bool success,
    const std::string& result,
    const std::string& latex,
    const std::string& errorMsg = ""
) {
    return std::string("{")
        + "\"success\":" + (success ? "true" : "false") + ","
        + "\"result\":\"" + escapeJson(result) + "\","
        + "\"latex\":\"" + escapeJson(latex) + "\","
        + "\"error\":\"" + escapeJson(errorMsg) + "\""
        + "}";
}

// =============================================================================
// FUNGSI JNI 1: Cek status engine (apakah SymEngine sudah aktif)
// Dipanggil dari Kotlin: MathEngine.getEngineStatus()
// =============================================================================
extern "C" JNIEXPORT jstring JNICALL
Java_com_nativemath_engine_engine_MathEngine_getEngineStatus(
    JNIEnv* env,
    jobject /* this */
) {
#ifdef HAS_SYMENGINE
    std::string status = "SymEngine Active (Offline Native)";
#else
    std::string status = "Stub Mode (SymEngine not installed)";
#endif
    LOGI("Status Engine: %s", status.c_str());
    return env->NewStringUTF(status.c_str());
}

// =============================================================================
// FUNGSI JNI 2: Proses & selesaikan ekspresi matematika
// Dipanggil dari Kotlin: MathEngine.evaluateExpression(expression: String)
// =============================================================================
extern "C" JNIEXPORT jstring JNICALL
Java_com_nativemath_engine_engine_MathEngine_evaluateExpression(
    JNIEnv* env,
    jobject /* this */,
    jstring jExpression
) {
    // 1. Validasi input null dari Kotlin
    if (jExpression == nullptr) {
        std::string json = buildJsonResponse(false, "", "", "Empty input (null)");
        return env->NewStringUTF(json.c_str());
    }

    // 2. Konversi jstring ke std::string dengan aman
    const char* rawChars = env->GetStringUTFChars(jExpression, nullptr);
    std::string exprStr(rawChars ? rawChars : "");
    env->ReleaseStringUTFChars(jExpression, rawChars);

    if (exprStr.empty()) {
        std::string json = buildJsonResponse(false, "", "", "The expression cannot be empty");
        return env->NewStringUTF(json.c_str());
    }

    LOGI("Memproses ekspresi: %s", exprStr.c_str());

    // 3. Teruskan ke solver (persamaan, turunan, integral, limit, langkah)
    const auto out = NativeMath::solveExpression(exprStr);
    std::string json = buildJsonResponse(out.success, out.result, out.latex, out.error);
    std::string steps;
    for (const auto& s : out.steps) {
        steps += (steps.empty() ? "\"" : ",\"") + escapeJson(s) + "\"";
    }
    std::string plots;
    for (const auto& p : out.plots) {
        plots += (plots.empty() ? "\"" : ",\"") + escapeJson(p) + "\"";
    }
    json.insert(json.size() - 1, ",\"steps\":[" + steps + "],\"plots\":[" + plots + "]");
    return env->NewStringUTF(json.c_str());
}
