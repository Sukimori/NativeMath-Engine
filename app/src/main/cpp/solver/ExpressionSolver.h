#pragma once

#include <string>
#include <vector>

namespace NativeMath {

    /**
     * Jenis operasi matematika yang terdeteksi dari input pengguna.
     */
    enum class OperationType {
        SIMPLIFY,
        SOLVE_EQUATION,
        DIFFERENTIATE,
        EXPAND,
        FACTOR,
        INTEGRATE,
        LIMIT,
        UNKNOWN
    };

    /**
     * Struktur hasil lengkap dari solver C++ sebelum diubah ke JSON di native-lib.cpp.
     */
    struct SolveOutput {
        bool success = false;
        OperationType operation = OperationType::UNKNOWN;
        std::string operationName;
        std::string originalInput;
        std::string normalizedInput;
        std::string detectedVariable;
        std::string result;
        std::string latex;
        std::string error;
        std::vector<std::string> steps;
        std::vector<std::string> plots;
    };

    /**
     * Kelas utama pemroses ekspresi matematika berbasis SymEngine.
     * Dirancang thread-safe (stateless) agar aman dipanggil dari Coroutine Kotlin.
     */
    class ExpressionSolver {
    public:
        static SolveOutput solve(const std::string& rawExpr);

    private:
        // Utilitas string & validasi
        static std::string trim(const std::string& str);
        static std::string normalizeInput(const std::string& str);
        static bool areParenthesesBalanced(const std::string& str);
        static std::string detectPrimaryVariable(const std::string& expr);
        static std::string operationToString(OperationType op);

        // Deteksi & parsing perintah fungsi seperti diff(x^2, x)
        static bool startsWithCommand(const std::string& expr, const std::string& cmd, std::string& insideOut);
        static void splitTopLevelArgs(const std::string& inside, std::vector<std::string>& argsOut);

        // Handler tiap jenis operasi
        static SolveOutput handleEquation(const std::string& expr);
        static SolveOutput handleDifferentiate(const std::string& inside);
        static SolveOutput handleExpand(const std::string& inside);
        static SolveOutput handleFactor(const std::string& inside);
        static SolveOutput handleIntegrate(const std::string& inside);
        static SolveOutput handleLimit(const std::string& inside);
        static SolveOutput handleMulti(const std::vector<std::string>& parts);
        static SolveOutput handleSimplify(const std::string& expr);
    };

    // Fungsi pembungkus (helper) agar pemanggilan singkat tetap kompatibel
    SolveOutput solveExpression(const std::string& rawExpr);

} // namespace NativeMath
