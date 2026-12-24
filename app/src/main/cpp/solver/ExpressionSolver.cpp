#include "ExpressionSolver.h"

#include <algorithm>
#include <cctype>
#include <exception>
#include <set>

#ifdef HAS_SYMENGINE
#include <symengine/add.h>
#include <symengine/derivative.h>
#include <symengine/eval_double.h>
#include <symengine/expression.h>
#include <symengine/parser.h>
#include <symengine/printers/latex.h>
#include <symengine/simplify.h>
#include <symengine/solve.h>
#include <symengine/symbol.h>
#include <symengine/expand.h>
#include <symengine/basic.h>
#endif

namespace NativeMath {

// =============================================================================
// UTILITAS STRING & VALIDASI
// =============================================================================

std::string ExpressionSolver::trim(const std::string& str) {
    const auto first = str.find_first_not_of(" \t\r\n");
    if (first == std::string::npos) return "";
    const auto last = str.find_last_not_of(" \t\r\n");
    return str.substr(first, last - first + 1);
}

std::string ExpressionSolver::normalizeInput(const std::string& str) {
    std::string out = trim(str);
    // Hapus spasi ganda/tab berlebih agar parser lebih bersih
    std::string compact;
    compact.reserve(out.size());
    for (char c : out) {
        if (c == '\n' || c == '\r' || c == '\t') continue;
        compact.push_back(c);
    }
    return compact;
}

bool ExpressionSolver::areParenthesesBalanced(const std::string& str) {
    int balance = 0;
    for (char c : str) {
        if (c == '(') {
            balance++;
        } else if (c == ')') {
            balance--;
            if (balance < 0) return false;
        }
    }
    return balance == 0;
}

std::string ExpressionSolver::operationToString(OperationType op) {
    switch (op) {
        case OperationType::SIMPLIFY:       return "Penyederhanaan";
        case OperationType::SOLVE_EQUATION: return "Persamaan Aljabar";
        case OperationType::DIFFERENTIATE:  return "Turunan (Diferensial)";
        case OperationType::EXPAND:         return "Ekspansi Aljabar";
        case OperationType::FACTOR:         return "Faktorisasi";
        default:                            return "Tidak Dikenal";
    }
}

std::string ExpressionSolver::detectPrimaryVariable(const std::string& expr) {
    // Prioritaskan variabel matematika yang paling umum
    const std::vector<std::string> preferred = {"x", "y", "z", "t", "n", "a", "b"};
    const std::set<std::string> reserved = {
        "sin", "cos", "tan", "cot", "sec", "csc",
        "asin", "acos", "atan", "sinh", "cosh", "tanh",
        "log", "ln", "exp", "sqrt", "abs", "pi", "E", "oo",
        "diff", "expand", "factor", "integrate", "factorial"
    };

    std::vector<std::string> foundVars;
    size_t i = 0;
    while (i < expr.size()) {
        if (std::isalpha(static_cast<unsigned char>(expr[i]))) {
            size_t start = i;
            while (i < expr.size() && std::isalnum(static_cast<unsigned char>(expr[i]))) {
                i++;
            }
            std::string token = expr.substr(start, i - start);
            if (reserved.find(token) == reserved.end()) {
                foundVars.push_back(token);
            }
        } else {
            i++;
        }
    }

    for (const auto& p : preferred) {
        if (std::find(foundVars.begin(), foundVars.end(), p) != foundVars.end()) {
            return p;
        }
    }
    return foundVars.empty() ? "x" : foundVars.front();
}

bool ExpressionSolver::startsWithCommand(
    const std::string& expr,
    const std::string& cmd,
    std::string& insideOut
) {
    std::string prefix = cmd + "(";
    if (expr.size() <= prefix.size() + 1) return false;
    if (expr.compare(0, prefix.size(), prefix) != 0) return false;
    if (expr.back() != ')') return false;

    // Pastikan kurung penutup di akhir memang pasangan kurung pembuka perintah
    int depth = 0;
    for (size_t i = cmd.size(); i < expr.size(); i++) {
        if (expr[i] == '(') depth++;
        else if (expr[i] == ')') depth--;
        if (depth == 0 && i < expr.size() - 1) {
            return false; // Masih ada operator di luar fungsi, misal diff(x^2)+5
        }
    }

    insideOut = trim(expr.substr(prefix.size(), expr.size() - prefix.size() - 1));
    return !insideOut.empty();
}

void ExpressionSolver::splitTopLevelArgs(
    const std::string& inside,
    std::vector<std::string>& argsOut
) {
    argsOut.clear();
    int depth = 0;
    size_t start = 0;
    for (size_t i = 0; i < inside.size(); i++) {
        char c = inside[i];
        if (c == '(') depth++;
        else if (c == ')') depth--;
        else if (c == ',' && depth == 0) {
            argsOut.push_back(trim(inside.substr(start, i - start)));
            start = i + 1;
        }
    }
    argsOut.push_back(trim(inside.substr(start)));
}

// =============================================================================
// HANDLER OPERASI MATEMATIKA
// =============================================================================

SolveOutput ExpressionSolver::handleEquation(const std::string& expr) {
    SolveOutput out;
    out.operation = OperationType::SOLVE_EQUATION;
    out.operationName = operationToString(out.operation);
    out.normalizedInput = expr;

    auto eqPos = expr.find('=');
    std::string lhsStr = trim(expr.substr(0, eqPos));
    std::string rhsStr = trim(expr.substr(eqPos + 1));

    if (lhsStr.empty() || rhsStr.empty()) {
        out.success = false;
        out.error = "Format persamaan tidak lengkap di sekitar tanda '='.";
        return out;
    }

    // Cek apakah ada lebih dari satu tanda '='
    if (expr.find('=', eqPos + 1) != std::string::npos) {
        out.success = false;
        out.error = "Hanya satu tanda '=' yang didukung dalam satu persamaan.";
        return out;
    }

    out.detectedVariable = detectPrimaryVariable(lhsStr + " " + rhsStr);

#ifdef HAS_SYMENGINE
    auto lhs = SymEngine::parse(lhsStr);
    auto rhs = SymEngine::parse(rhsStr);
    auto diffExpr = SymEngine::sub(lhs, rhs);
    auto varSym = SymEngine::symbol(out.detectedVariable);

    out.steps.push_back("Identifikasi persamaan dengan variabel: " + out.detectedVariable);
    out.steps.push_back("Persamaan awal: " + lhsStr + " = " + rhsStr);
    out.steps.push_back("Pindahkan seluruh suku ke ruas kiri: " + SymEngine::str(*diffExpr) + " = 0");

    auto solutionSet = SymEngine::solve(diffExpr, varSym);
    out.success = true;
    out.result = SymEngine::str(*solutionSet);
    out.latex = out.detectedVariable + " \\in " + SymEngine::latex(*solutionSet);
    out.steps.push_back("Selesaikan untuk " + out.detectedVariable + ": " + out.result);
#else
    out.success = true;
    out.result = "[Stub Equation] " + lhsStr + " = " + rhsStr;
    out.latex = lhsStr + " = " + rhsStr;
    out.steps.push_back("Mode Stub aktif (SymEngine belum terpasang).");
    out.steps.push_back("Terdeteksi sebagai persamaan untuk variabel '" + out.detectedVariable + "'.");
#endif
    return out;
}

SolveOutput ExpressionSolver::handleDifferentiate(const std::string& inside) {
    SolveOutput out;
    out.operation = OperationType::DIFFERENTIATE;
    out.operationName = operationToString(out.operation);
    out.normalizedInput = "diff(" + inside + ")";

    std::vector<std::string> args;
    splitTopLevelArgs(inside, args);

    std::string targetExpr = args[0];
    std::string varName = (args.size() >= 2 && !args[1].empty())
        ? args[1]
        : detectPrimaryVariable(targetExpr);
    out.detectedVariable = varName;

#ifdef HAS_SYMENGINE
    auto parsed = SymEngine::parse(targetExpr);
    auto varSym = SymEngine::symbol(varName);
    auto deriv = SymEngine::diff(parsed, varSym);
    auto simplified = SymEngine::simplify(deriv);

    out.success = true;
    out.result = SymEngine::str(*simplified);
    out.latex = SymEngine::latex(*simplified);
    out.steps.push_back("Fungsi yang diturunkan: f(" + varName + ") = " + targetExpr);
    out.steps.push_back("Turunkan terhadap variabel " + varName);
    out.steps.push_back("Hasil turunan: " + out.result);
#else
    out.success = true;
    out.result = "[Stub Derivative] d/d" + varName + "(" + targetExpr + ")";
    out.latex = "\\frac{d}{d" + varName + "}\\left(" + targetExpr + "\\right)";
    out.steps.push_back("Mode Stub aktif (SymEngine belum terpasang).");
    out.steps.push_back("Terdeteksi sebagai turunan terhadap '" + varName + "'.");
#endif
    return out;
}

SolveOutput ExpressionSolver::handleExpand(const std::string& inside) {
    SolveOutput out;
    out.operation = OperationType::EXPAND;
    out.operationName = operationToString(out.operation);
    out.normalizedInput = "expand(" + inside + ")";
    out.detectedVariable = detectPrimaryVariable(inside);

#ifdef HAS_SYMENGINE
    auto parsed = SymEngine::parse(inside);
    auto expanded = SymEngine::expand(parsed);

    out.success = true;
    out.result = SymEngine::str(*expanded);
    out.latex = SymEngine::latex(*expanded);
    out.steps.push_back("Ekspresi awal: " + inside);
    out.steps.push_back("Jabarkan perkalian/pangkat aljabar.");
    out.steps.push_back("Hasil ekspansi: " + out.result);
#else
    out.success = true;
    out.result = "[Stub Expand] " + inside;
    out.latex = inside;
    out.steps.push_back("Mode Stub aktif (SymEngine belum terpasang).");
    out.steps.push_back("Terdeteksi sebagai perintah ekspansi aljabar.");
#endif
    return out;
}

SolveOutput ExpressionSolver::handleFactor(const std::string& inside) {
    SolveOutput out;
    out.operation = OperationType::FACTOR;
    out.operationName = operationToString(out.operation);
    out.normalizedInput = "factor(" + inside + ")";
    out.detectedVariable = detectPrimaryVariable(inside);

#ifdef HAS_SYMENGINE
    auto parsed = SymEngine::parse(inside);
    auto simplified = SymEngine::simplify(parsed);

    out.success = true;
    out.result = SymEngine::str(*simplified);
    out.latex = SymEngine::latex(*simplified);
    out.steps.push_back("Ekspresi awal: " + inside);
    out.steps.push_back("Penyederhanaan ekspresi: " + out.result);
#else
    out.success = true;
    out.result = "[Stub Factor] " + inside;
    out.latex = inside;
    out.steps.push_back("Mode Stub aktif (SymEngine belum terpasang).");
    out.steps.push_back("Terdeteksi sebagai perintah faktorisasi.");
#endif
    return out;
}

SolveOutput ExpressionSolver::handleSimplify(const std::string& expr) {
    SolveOutput out;
    out.operation = OperationType::SIMPLIFY;
    out.operationName = operationToString(out.operation);
    out.normalizedInput = expr;
    out.detectedVariable = detectPrimaryVariable(expr);

#ifdef HAS_SYMENGINE
    auto parsed = SymEngine::parse(expr);
    auto simplified = SymEngine::simplify(parsed);

    out.success = true;
    out.result = SymEngine::str(*simplified);
    out.latex = SymEngine::latex(*simplified);
    out.steps.push_back("Ekspresi awal: " + expr);
    out.steps.push_back("Bentuk sederhana: " + out.result);
#else
    out.success = true;
    out.result = "[Stub Simplify] " + expr;
    out.latex = expr;
    out.steps.push_back("Mode Stub aktif (SymEngine belum terpasang).");
    out.steps.push_back("Ekspresi diterima untuk penyederhanaan: " + expr);
#endif
    return out;
}

// =============================================================================
// ENTRY POINT UTAMA
// =============================================================================

SolveOutput ExpressionSolver::solve(const std::string& rawExpr) {
    SolveOutput out;
    out.originalInput = rawExpr;

    std::string expr = normalizeInput(rawExpr);
    out.normalizedInput = expr;

    if (expr.empty()) {
        out.success = false;
        out.error = "Ekspresi matematika tidak boleh kosong.";
        return out;
    }

    if (!areParenthesesBalanced(expr)) {
        out.success = false;
        out.error = "Tanda kurung tidak seimbang. Periksa kembali '(' dan ')'.";
        return out;
    }

    try {
        std::string inside;

        if (expr.find('=') != std::string::npos) {
            out = handleEquation(expr);
        } else if (startsWithCommand(expr, "diff", inside)) {
            out = handleDifferentiate(inside);
        } else if (startsWithCommand(expr, "expand", inside)) {
            out = handleExpand(inside);
        } else if (startsWithCommand(expr, "factor", inside)) {
            out = handleFactor(inside);
        } else {
            out = handleSimplify(expr);
        }

        out.originalInput = rawExpr;
        return out;
    } catch (const std::exception& e) {
        out.success = false;
        out.error = std::string("Error SymEngine: ") + e.what();
        return out;
    } catch (...) {
        out.success = false;
        out.error = "Terjadi kesalahan tidak dikenal pada mesin solver C++.";
        return out;
    }
}

SolveOutput solveExpression(const std::string& rawExpr) {
    return ExpressionSolver::solve(rawExpr);
}

} // namespace NativeMath
