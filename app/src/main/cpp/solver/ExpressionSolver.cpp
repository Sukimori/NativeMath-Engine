#include "ExpressionSolver.h"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdio>
#include <regex>
#include <exception>
#include <set>

#ifdef HAS_SYMENGINE
#include <symengine/add.h>
#include <symengine/derivative.h>
#include <symengine/eval_double.h>
#include <symengine/expression.h>
#include <symengine/parser.h>
#include <symengine/printers.h>
#include <symengine/functions.h>
#include <symengine/pow.h>
#include <symengine/mul.h>
#include <symengine/constants.h>
#include <symengine/printers/latex.h>
#include <symengine/simplify.h>
#include <symengine/solve.h>
#include <symengine/visitor.h>
#include <symengine/symbol.h>
#include <symengine/basic.h>
#endif

namespace NativeMath {

#ifdef HAS_SYMENGINE
namespace {
// Perbaiki LaTeX SymEngine agar valid di KaTeX
std::string texOf(const SymEngine::Basic& b) {
    std::string s = SymEngine::latex(b);
    s = std::regex_replace(s, std::regex(R"(\\left\{)"), "\\left\\{");
    s = std::regex_replace(s, std::regex(R"(\\right\})"), "\\right\\}");
    s = std::regex_replace(s, std::regex(R"(\boo\b)"), "\\infty");
    return std::regex_replace(s, std::regex(R"(\bj\b)"), "i");
}
} // namespace
#endif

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
        case OperationType::SIMPLIFY:       return "Simplification";
        case OperationType::SOLVE_EQUATION: return "Algebraic Equation";
        case OperationType::DIFFERENTIATE:  return "Derivative";
        case OperationType::EXPAND:         return "Expansion";
        case OperationType::FACTOR:         return "Factorization";
        case OperationType::INTEGRATE:      return "Integral";
        case OperationType::LIMIT:          return "Limit";
        default:                            return "Unknown";
    }
}

std::string ExpressionSolver::detectPrimaryVariable(const std::string& expr) {
    // Prioritaskan variabel matematika yang paling umum
    const std::vector<std::string> preferred = {"x", "y", "z", "t", "n", "a", "b"};
    const std::set<std::string> reserved = {
        "sin", "cos", "tan", "cot", "sec", "csc",
        "asin", "acos", "atan", "sinh", "cosh", "tanh",
        "log", "ln", "exp", "sqrt", "abs", "pi", "E", "oo",
        "diff", "expand", "factor", "integrate", "factorial", "limit"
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
        out.error = "Incomplete equation around '='.";
        return out;
    }

    // Cek apakah ada lebih dari satu tanda '='
    if (expr.find('=', eqPos + 1) != std::string::npos) {
        out.success = false;
        out.error = "Only one '=' per equation. Use ';' to separate equations.";
        return out;
    }

    out.detectedVariable = detectPrimaryVariable(lhsStr + " " + rhsStr);

#ifdef HAS_SYMENGINE
    auto lhs = SymEngine::parse(lhsStr);
    auto rhs = SymEngine::parse(rhsStr);
    auto diffExpr = SymEngine::sub(lhs, rhs);
    auto varSym = SymEngine::symbol(out.detectedVariable);

    out.steps.push_back("Solve the equation for variable " + out.detectedVariable);
    out.steps.push_back("Original equation: " + lhsStr + " = " + rhsStr);
    out.steps.push_back("Move all terms to the left side: " + SymEngine::str(*diffExpr) + " = 0");

    auto solutionSet = SymEngine::solve(diffExpr, varSym);
    out.success = true;
    out.result = SymEngine::str(*solutionSet);
    out.latex = out.detectedVariable + " \\in " + texOf(*solutionSet);
    out.steps.push_back("Solutions for " + out.detectedVariable + ": " + out.result);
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
    out.latex = texOf(*simplified);
    out.steps.push_back("Function: f(" + varName + ") = " + targetExpr);
    out.steps.push_back("Differentiate with respect to " + varName);
    out.steps.push_back("Derivative: " + out.result);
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
    out.latex = texOf(*expanded);
    out.steps.push_back("Expression: " + inside);
    out.steps.push_back("Expand products and powers.");
    out.steps.push_back("Expanded form: " + out.result);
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
    out.latex = texOf(*simplified);
    out.steps.push_back("Expression: " + inside);
    out.steps.push_back("Simplified: " + out.result);
#else
    out.success = true;
    out.result = "[Stub Factor] " + inside;
    out.latex = inside;
    out.steps.push_back("Mode Stub aktif (SymEngine belum terpasang).");
    out.steps.push_back("Terdeteksi sebagai perintah faktorisasi.");
#endif
    return out;
}

#ifdef HAS_SYMENGINE
namespace {
using SymEngine::Basic;
using SymEngine::RCP;
using SymEngine::Symbol;
using Ex = RCP<const Basic>;

bool isConst(const Ex& f, const RCP<const Symbol>& x) {
    return !SymEngine::has_symbol(*f, *x);
}

double valueAt(const Ex& f, const RCP<const Symbol>& x, double v) {
    try {
        return SymEngine::eval_double(*f->subs({{x, SymEngine::real_double(v)}}));
    } catch (...) {
        return NAN;
    }
}

// Turunan dari u harus konstan (u = a*x + b)
Ex slope(const Ex& u, const RCP<const Symbol>& x) {
    Ex a = SymEngine::expand(u->diff(x));
    if (!isConst(a, x) || SymEngine::eq(*a, *SymEngine::zero))
        throw std::runtime_error("This integral form is not supported yet.");
    return a;
}

// Integral dasar: jumlah, kelipatan konstanta, pangkat, sin, cos, exp
Ex antiderivative(const Ex& f, const RCP<const Symbol>& x, std::vector<std::string>& steps,
                  std::vector<std::pair<Ex, Ex>>& poles) {
    using namespace SymEngine;
    if (isConst(f, x)) return mul(f, x);
    if (is_a<Symbol>(*f)) return div(pow(x, integer(2)), integer(2));
    if (is_a<Add>(*f)) {
        Ex sum = zero;
        for (const auto& t : f->get_args()) sum = add(sum, antiderivative(t, x, steps, poles));
        return sum;
    }
    if (is_a<Mul>(*f)) {
        Ex c = one, rest = one;
        for (const auto& t : f->get_args()) {
            if (isConst(t, x)) c = mul(c, t);
            else rest = mul(rest, t);
        }
        if (!eq(*c, *one)) {
            steps.push_back("Factor out the constant " + str(*c));
            return mul(c, antiderivative(rest, x, steps, poles));
        }
    }
    if (is_a<Pow>(*f)) {
        const auto& p = down_cast<const Pow&>(*f);
        Ex b = p.get_base(), e = p.get_exp();
        if (eq(*b, *E)) return div(f, slope(e, x));
        if (isConst(e, x)) {
            Ex a = slope(b, x);
            if (eval_double(*e) < 0) poles.push_back({b, a});
            if (eq(*e, *minus_one)) {
                steps.push_back("Use the rule: integral of 1/u = ln|u|");
                return div(log(abs(b)), a);
            }
            steps.push_back("Power rule for " + str(*f));
            Ex n = add(e, one);
            return div(pow(b, n), mul(a, n));
        }
    }
    if (is_a<Sin>(*f) || is_a<Cos>(*f)) {
        Ex u = f->get_args()[0];
        Ex a = slope(u, x);
        steps.push_back("Trigonometric integral of " + str(*f));
        return is_a<Sin>(*f) ? div(neg(cos(u)), a) : div(sin(u), a);
    }
    throw std::runtime_error("This integral form is not supported yet.");
}

std::string number(double v) {
    if (std::fabs(v) < 1e-7) v = 0;
    char buf[40];
    std::snprintf(buf, sizeof buf, "%.7g", v);
    return buf;
}
} // namespace
#endif

// integrate(f), integrate(f,x), integrate(f,a,b), integrate(f,x,a,b)
SolveOutput ExpressionSolver::handleIntegrate(const std::string& inside) {
    SolveOutput out;
    out.operation = OperationType::INTEGRATE;
    std::vector<std::string> args;
    splitTopLevelArgs(inside, args);
    const bool definite = args.size() >= 3;
    out.detectedVariable = (args.size() == 2 || args.size() == 4) ? args[1] : detectPrimaryVariable(args[0]);
#ifdef HAS_SYMENGINE
    auto x = SymEngine::symbol(out.detectedVariable);
    std::vector<std::pair<Ex, Ex>> poles;
    out.steps.push_back("Integrate " + args[0] + " with respect to " + out.detectedVariable);
    Ex F = antiderivative(SymEngine::parse(args[0]), x, out.steps, poles);
    if (definite) {
        Ex lo = SymEngine::parse(args[args.size() - 2]), hi = SymEngine::parse(args.back());
        const double a = SymEngine::eval_double(*lo), b = SymEngine::eval_double(*hi);
        for (const auto& p : poles) {
            const double root = -valueAt(p.first, x, 0) / SymEngine::eval_double(*p.second);
            if (root >= std::min(a, b) && root <= std::max(a, b))
                throw std::runtime_error("Improper integral: undefined inside the bounds.");
        }
        out.steps.push_back("Antiderivative F = " + SymEngine::str(*F));
        F = SymEngine::sub(F->subs({{x, hi}}), F->subs({{x, lo}}));
        out.steps.push_back("Evaluate F(upper) - F(lower)");
    }
    out.result = SymEngine::str(*F) + (definite ? "" : " + C");
    out.latex = texOf(*F) + (definite ? "" : " + C");
    out.success = true;
#else
    out.error = "Integration requires SymEngine.";
#endif
    return out;
}

// limit(f,a) atau limit(f,x,a); a boleh oo / -oo
SolveOutput ExpressionSolver::handleLimit(const std::string& inside) {
    SolveOutput out;
    out.operation = OperationType::LIMIT;
    std::vector<std::string> args;
    splitTopLevelArgs(inside, args);
    if (args.size() < 2) {
        out.error = "Format: limit(f, point), e.g. limit(sin(x)/x, 0)";
        return out;
    }
    out.detectedVariable = args.size() >= 3 ? args[1] : detectPrimaryVariable(args[0]);
#ifdef HAS_SYMENGINE
    auto x = SymEngine::symbol(out.detectedVariable);
    Ex f = SymEngine::parse(args[0]);
    const std::string point = args.back();
    double left, right;
    if (point == "oo" || point == "-oo") {
        const double s = point[0] == '-' ? -1 : 1;
        // ekstrapolasi Richardson di dua titik jauh
        left = 2 * valueAt(f, x, s * 2e5) - valueAt(f, x, s * 1e5);
        right = 2 * valueAt(f, x, s * 2e6) - valueAt(f, x, s * 1e6);
    } else {
        const double a = SymEngine::eval_double(*SymEngine::parse(point)), h = 1e-4;
        left = 2 * valueAt(f, x, a - h / 2) - valueAt(f, x, a - h);
        right = 2 * valueAt(f, x, a + h / 2) - valueAt(f, x, a + h);
    }
    out.steps.push_back("Approach " + out.detectedVariable + " -> " + point + " numerically");
    if (!std::isfinite(left) || !std::isfinite(right) ||
        std::fabs(left - right) > 1e-4 * std::max(1.0, std::fabs(left))) {
        out.error = "The limit is infinite, does not exist, or cannot be determined.";
        return out;
    }
    out.result = "≈ " + number((left + right) / 2);
    out.latex = "\\approx " + number((left + right) / 2);
    out.steps.push_back("Both sides agree: " + out.result);
    out.success = true;
#else
    out.error = "Limits require SymEngine.";
#endif
    return out;
}

// Fungsi bernama f(x)=..., dan beberapa bagian dipisah ';'
SolveOutput ExpressionSolver::handleMulti(const std::vector<std::string>& parts) {
    SolveOutput out;
#ifdef HAS_SYMENGINE
    const std::regex def(R"(^\s*([fgh])\s*\(\s*([a-z])\s*\)\s*=([^=]+)$)");
    std::vector<std::string> names, vars, bodies;
    for (const auto& part : parts) {
        std::smatch m;
        if (std::regex_match(part, m, def)) {
            names.push_back(m[1]); vars.push_back(m[2]); bodies.push_back(trim(m[3]));
        }
    }
    auto finish = [&out](const std::string& r, const std::string& l) {
        out.result = r; out.latex = l; out.success = true;
    };
    if (names.size() == parts.size() && names.size() <= 2) {
        const auto x = SymEngine::symbol(vars[0]);
        const auto f = SymEngine::parse(bodies[0]);
        out.steps.push_back(names[0] + "(" + vars[0] + ") = " + SymEngine::str(*f));
        if (names.size() == 1) {
            const auto d = f->diff(x);
            out.steps.push_back("Derivative: " + names[0] + "'(" + vars[0] + ") = " + SymEngine::str(*d));
            const auto roots = SymEngine::solve(f, x);
            out.steps.push_back("Roots of " + names[0] + " = 0: " + SymEngine::str(*roots));
            finish(SymEngine::str(*roots), vars[0] + " \\in " + texOf(*roots));
        } else {
            if (vars[0] != vars[1]) throw std::runtime_error("Both functions must use the same variable.");
            const auto g = SymEngine::parse(bodies[1]);
            out.steps.push_back(names[1] + "(" + vars[0] + ") = " + SymEngine::str(*g));
            const auto h = SymEngine::sub(f, g);
            out.steps.push_back("Intersection: set " + SymEngine::str(*h) + " = 0");
            const auto roots = SymEngine::solve(h, x);
            finish(SymEngine::str(*roots), vars[0] + " \\in " + texOf(*roots));
            out.steps.push_back("Intersection at " + vars[0] + " in " + out.result);
        }
        return out;
    }
    if (!names.empty()) throw std::runtime_error("Use either up to two functions, or a system of equations.");

    // Sistem persamaan linear
    SymEngine::vec_basic eqs;
    std::set<std::string> found;
    for (const auto& part : parts) {
        const auto pos = part.find('=');
        if (pos == std::string::npos || part.find('=', pos + 1) != std::string::npos)
            throw std::runtime_error("Each part needs exactly one '='.");
        eqs.push_back(SymEngine::sub(SymEngine::parse(part.substr(0, pos)), SymEngine::parse(part.substr(pos + 1))));
        for (const auto& s : SymEngine::free_symbols(*eqs.back())) found.insert(SymEngine::str(*s));
        out.steps.push_back("Equation: " + trim(part));
    }
    if (found.size() != eqs.size() || eqs.size() > 3)
        throw std::runtime_error("The system needs 2 or 3 equations with the same number of variables.");
    SymEngine::vec_sym syms;
    for (const auto& n : found) syms.push_back(SymEngine::symbol(n));
    // Harus linear: semua turunan parsial konstan, determinan tidak nol
    std::vector<SymEngine::vec_basic> J(eqs.size());
    for (size_t i = 0; i < eqs.size(); i++) {
        for (const auto& s : syms) {
            const auto d = SymEngine::expand(eqs[i]->diff(s));
            if (!SymEngine::free_symbols(*d).empty()) throw std::runtime_error("Only linear systems are supported.");
            J[i].push_back(d);
        }
    }
    std::vector<std::vector<double>> a(J.size());
    for (size_t i = 0; i < J.size(); i++)
        for (const auto& v : J[i]) a[i].push_back(SymEngine::eval_double(*v));
    const double det = a.size() == 2
        ? a[0][0] * a[1][1] - a[0][1] * a[1][0]
        : a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0])
              + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
    if (std::fabs(det) < 1e-12) throw std::runtime_error("The system has no unique solution.");
    const auto sol = SymEngine::linsolve(eqs, syms);
    std::string r, l;
    for (size_t i = 0; i < syms.size(); i++) {
        r += (i ? ", " : "") + SymEngine::str(*syms[i]) + " = " + SymEngine::str(*sol[i]);
        l += (i ? ",\\quad " : "") + texOf(*syms[i]) + " = " + texOf(*sol[i]);
    }
    out.steps.push_back("Solve the linear system: " + r);
    finish(r, l);
#else
    out.error = "This requires SymEngine.";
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
    out.latex = texOf(*simplified);
    out.steps.push_back("Expression: " + expr);
    out.steps.push_back("Simplified form: " + out.result);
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
        out.error = "The expression cannot be empty.";
        return out;
    }

    if (!areParenthesesBalanced(expr)) {
        out.success = false;
        out.error = "Unbalanced parentheses.";
        return out;
    }

    try {
        std::string inside;

        std::vector<std::string> parts;
        std::string piece;
        for (char c : expr + ";") {
            if (c != ';') piece += c;
            else {
                if (!trim(piece).empty()) parts.push_back(trim(piece));
                piece.clear();
            }
        }
        if (parts.empty()) throw std::runtime_error("Nothing to solve.");
        if (parts.size() == 1) expr = parts[0];

        if (parts.size() > 1 || std::regex_search(expr, std::regex(R"(^[fgh]\s*\(\s*[a-z]\s*\)\s*=)"))) {
            out = handleMulti(parts);
            out.normalizedInput = expr;
        } else if (expr.find('=') != std::string::npos) {
            out = handleEquation(expr);
        } else if (startsWithCommand(expr, "diff", inside)) {
            out = handleDifferentiate(inside);
        } else if (startsWithCommand(expr, "integrate", inside)) {
            out = handleIntegrate(inside);
        } else if (startsWithCommand(expr, "limit", inside)) {
            out = handleLimit(inside);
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
        out.error = std::string("SymEngine error: ") + e.what();
        return out;
    } catch (...) {
        out.success = false;
        out.error = "Unknown error in the C++ solver.";
        return out;
    }
}

SolveOutput solveExpression(const std::string& rawExpr) {
    return ExpressionSolver::solve(rawExpr);
}

} // namespace NativeMath
