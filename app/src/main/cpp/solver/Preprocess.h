// Ubah notasi bebas (2x, x^2x+5, sin x, |x|, 5!, 30°) menjadi sintaks SymEngine
#pragma once
#include <cctype>
#include <stdexcept>
#include <string>
#include <vector>

namespace NativeMath {

class Normalizer {
public:
    explicit Normalizer(const std::string& text) { lex(text); }

    std::string run() {
        std::string out = expr();
        while (peek() == "=" || peek() == "," || peek() == "->") {
            const std::string op = next();
            out += op + expr();
        }
        if (!peek().empty()) fail("Unexpected '" + peek() + "'");
        return out;
    }

private:
    std::vector<std::string> t;
    size_t pos = 0;
    int bars = 0, depth = 0;

    static const std::vector<std::string>& names() {
        static const std::vector<std::string> n = {
            "integrate", "factorial", "expand", "factor", "limit", "floor", "asinh", "acosh", "atanh",
            "diff", "asin", "acos", "atan", "sinh", "cosh", "tanh", "sqrt", "cbrt", "ceil",
            "sin", "cos", "tan", "cot", "sec", "csc", "abs", "exp", "log", "nCr", "nPr", "ln", "pi", "oo"};
        return n;
    }
    static void fail(const std::string& why) { throw std::runtime_error("Syntax error: " + why); }

    void lex(const std::string& s) {
        for (size_t i = 0; i < s.size();) {
            const unsigned char c = s[i];
            if (std::isspace(c)) { i++; continue; }
            if (std::isdigit(c) || c == '.') {
                size_t j = i;
                while (j < s.size() && (std::isdigit(static_cast<unsigned char>(s[j])) || s[j] == '.')) j++;
                t.push_back(s.substr(i, j - i));
                i = j;
                continue;
            }
            if (std::isalpha(c)) {
                std::string hit(1, s[i]);
                for (const auto& n : names())
                    if (s.compare(i, n.size(), n) == 0) { hit = n; break; }
                t.push_back(hit);
                i += hit.size();
                continue;
            }
            if (s.compare(i, 2, "->") == 0 || s.compare(i, 2, "**") == 0) {
                t.push_back(s[i] == '-' ? "->" : "^");
                i += 2;
                continue;
            }
            if (s.compare(i, 2, "\xC2\xB0") == 0) { t.push_back("deg"); i += 2; continue; }
            if (std::string("+-*/^()|!,=").find(s[i]) == std::string::npos) fail("unsupported symbol");
            t.push_back(std::string(1, s[i++]));
        }
        if (t.size() > 400) fail("expression too long");
    }

    std::string peek() const { return pos < t.size() ? t[pos] : ""; }
    std::string next() { std::string v = peek(); pos++; return v; }
    void expect(const std::string& v) { if (next() != v) fail("missing '" + v + "'"); }

    bool startsAtom() const {
        const std::string p = peek();
        if (p.empty() || p == "deg") return false;
        if (p == "|") return bars == 0;
        return p == "(" || p == "." || std::isalnum(static_cast<unsigned char>(p[0]));
    }

    std::string expr() {
        if (++depth > 60) fail("nested too deeply");
        std::string out = term();
        while (peek() == "+" || peek() == "-") {
            const std::string op = next();
            out += op + term();
        }
        depth--;
        return out;
    }

    std::string term() {
        std::string out = unary();
        while (true) {
            if (peek() == "*" || peek() == "/") {
                const std::string op = next();
                out += op + unary();
            } else if (startsAtom()) {
                out += "*" + power();  // perkalian implisit
            } else {
                return out;
            }
        }
    }

    std::string unary() {
        if (peek() == "-") { next(); return "-" + unary(); }
        if (peek() == "+") { next(); return unary(); }
        return power();
    }

    std::string power() {
        std::string base = atom();
        while (peek() == "!" || peek() == "deg") {
            base = next() == "!" ? "gamma(" + base + "+1)" : "(" + base + "*pi/180)";
        }
        if (peek() == "^") {
            next();
            if (++depth > 60) fail("nested too deeply");
            base += "^" + unary();
            depth--;
        }
        return base;
    }

    std::string atom() {
        const std::string v = next();
        if (v.empty()) fail("the expression is incomplete");
        if (v == "(") {
            const std::string in = expr();
            expect(")");
            return "(" + in + ")";
        }
        if (v == "|") {
            bars++;
            const std::string in = expr();
            bars--;
            expect("|");
            return "abs(" + in + ")";
        }
        if (std::isdigit(static_cast<unsigned char>(v[0])) || v[0] == '.') return v;
        if (!std::isalpha(static_cast<unsigned char>(v[0]))) fail("unexpected '" + v + "'");
        if (v.size() == 1 || v == "pi" || v == "oo") return v;
        return call(v);
    }

    std::string call(const std::string& name) {
        std::string exponent;
        if (peek() == "^") { next(); exponent = atom(); }  // sin^2(x)
        std::vector<std::string> a;
        if (peek() == "(") {
            next();
            do {
                std::string one = expr();
                if (peek() == "->") { next(); one += "->" + expr(); }
                a.push_back(one);
            } while (peek() == "," && !next().empty());
            expect(")");
        } else {  // sin x, sin 2x
            std::string one = unary();
            while (startsAtom() && peek() != "(") one += "*" + power();
            a.push_back(one);
        }
        std::string out;
        if (name == "ln") out = "log(" + a[0] + ")";
        else if (name == "log") out = a.size() > 1 ? "(log(" + a[0] + ")/log(" + a[1] + "))" : "(log(" + a[0] + ")/log(10))";
        else if (name == "cbrt") out = "(" + a[0] + ")^(1/3)";
        else if (name == "factorial") out = "gamma((" + a[0] + ")+1)";
        else if (name == "ceil") out = "ceiling(" + a[0] + ")";
        else if (name == "nCr" || name == "nPr") {
            if (a.size() != 2) fail(name + " needs two arguments");
            out = "(gamma((" + a[0] + ")+1)/gamma((" + a[0] + ")-(" + a[1] + ")+1)";
            out += name == "nCr" ? "/gamma((" + a[1] + ")+1))" : ")";
        } else {
            out = name + "(";
            for (size_t i = 0; i < a.size(); i++) out += (i ? "," : "") + a[i];
            out += ")";
        }
        return exponent.empty() ? out : "(" + out + ")^" + exponent;
    }
};

inline std::string normalizeMath(const std::string& s) { return Normalizer(s).run(); }

} // namespace NativeMath
