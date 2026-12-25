// Langkah polinomial (faktorisasi, diskriminan) dan akar numerik. Di-include oleh ExpressionSolver.cpp
#ifdef HAS_SYMENGINE
namespace {
using Num = long long;

// Koefisien bulat c0..cn (n <= 6); false bila bukan polinomial rasional satu variabel
bool integerCoefficients(const SymEngine::RCP<const SymEngine::Basic>& f,
                         const SymEngine::RCP<const SymEngine::Symbol>& x, std::vector<Num>& c) {
    using namespace SymEngine;
    for (const auto& s : free_symbols(*f)) if (!eq(*s, *x)) return false;
    RCP<const Basic> d = expand(f);
    std::vector<double> v;
    double fact = 1;
    for (int n = 0; n <= 7; n++) {
        if (eq(*d, *zero)) break;
        if (n == 7) return false;
        const auto at0 = d->subs({{x, zero}});
        if (!is_a<Integer>(*at0) && !is_a<Rational>(*at0)) return false;
        v.push_back(eval_double(*at0) / fact);
        d = expand(d->diff(x));
        fact *= n + 1;
    }
    for (Num scale = 1; scale <= 5040; scale++) {
        bool whole = true;
        for (double k : v) whole &= std::fabs(k * scale - std::round(k * scale)) < 1e-9 && std::fabs(k * scale) < 1e7;
        if (!whole) continue;
        c.clear();
        for (double k : v) c.push_back(std::llround(k * scale));
        return c.size() >= 2;
    }
    return false;
}

std::string polyText(const std::vector<Num>& c, const std::string& x) {
    std::string s;
    for (int i = static_cast<int>(c.size()) - 1; i >= 0; i--) {
        if (!c[i]) continue;
        const Num a = std::llabs(c[i]);
        s += s.empty() ? (c[i] < 0 ? "-" : "") : (c[i] < 0 ? " - " : " + ");
        if (a != 1 || i == 0) s += std::to_string(a);
        if (i > 0) s += (a != 1 ? "*" : "") + x + (i > 1 ? "^" + std::to_string(i) : "");
    }
    return s.empty() ? "0" : s;
}

Num gcdOf(Num a, Num b) { a = std::llabs(a); b = std::llabs(b); while (b) { a %= b; std::swap(a, b); } return a; }

// Faktorkan lewat teorema akar rasional; tulis langkahnya, kembalikan bentuk faktor
std::string factorSteps(std::vector<Num> c, const std::string& x, std::vector<std::string>& steps) {
    steps.push_back("Standard form: " + polyText(c, x) + " = 0");
    Num g = 0;
    for (Num k : c) g = gcdOf(g, k);
    if (c.back() < 0) g = -g;
    for (Num& k : c) k /= g;
    if (g != 1) steps.push_back("Take out the common factor " + std::to_string(g) + ": " + polyText(c, x));
    if (c.size() == 3) {
        const Num a = c[2], b = c[1], k = c[0];
        steps.push_back("a = " + std::to_string(a) + ", b = " + std::to_string(b) + ", c = " + std::to_string(k));
        steps.push_back("Discriminant D = b^2 - 4ac = " + std::to_string(b * b - 4 * a * k));
    }
    std::string factors;
    bool found = true;
    while (found && c.size() > 1) {
        found = false;
        const Num low = std::llabs(c[0]), lead = std::llabs(c.back());
        for (Num q = 1; q <= std::min(lead, 1000LL) && !found; q++) {
            if (lead % q) continue;
            for (Num p = -std::min(low, 2000LL); p <= std::min(low, 2000LL) && !found; p++) {
                if (gcdOf(p, q) != 1) continue;
                // bagi c dengan (q*x - p)
                std::vector<Num> d(c.size() - 1);
                Num carry = c.back();
                bool ok = true;
                for (int i = static_cast<int>(c.size()) - 2; i >= 0 && ok; i--) {
                    ok = carry % q == 0 && std::llabs(carry) < 1000000000LL;
                    if (ok) { d[i] = carry / q; carry = c[i] + p * d[i]; }
                }
                if (!ok || carry != 0) continue;
                const std::string f = p == 0 ? x : "(" + polyText({-p, q}, x) + ")";
                factors += f;
                steps.push_back("Root " + x + " = " + std::to_string(p) + (q > 1 ? "/" + std::to_string(q) : "") +
                                ", so " + f + " is a factor");
                c = d;
                found = true;
            }
        }
    }
    if (c.size() > 1) {
        factors += "(" + polyText(c, x) + ")";
        if (c.size() == 3)
            steps.push_back("No rational roots: " + x + " = (-b ± sqrt(D)) / (2a)");
    } else if (c[0] != 1) {
        g *= c[0];
    }
    const std::string out = (g == 1 ? "" : g == -1 ? "-" : std::to_string(g)) + factors;
    steps.push_back("Factored form: " + out);
    return out;
}

// Akar real di [-100, 100] dengan perubahan tanda + bagi dua
std::vector<double> numericRoots(const SymEngine::RCP<const SymEngine::Basic>& f,
                                 const SymEngine::RCP<const SymEngine::Symbol>& x) {
    auto at = [&](double v) {
        try { return SymEngine::eval_double(*f->subs({{x, SymEngine::real_double(v)}})); }
        catch (...) { return static_cast<double>(NAN); }
    };
    std::vector<double> roots;
    double a = -100.0037, fa = at(a);
    for (int i = 1; i <= 4000; i++) {
        const double b = -100.0037 + i * 0.05, fb = at(b);
        if (std::isfinite(fa) && std::isfinite(fb) && fa * fb <= 0) {
            double lo = a, hi = b, flo = fa;
            for (int k = 0; k < 50; k++) {
                const double m = (lo + hi) / 2, fm = at(m);
                if (flo * fm <= 0) hi = m;
                else { lo = m; flo = fm; }
            }
            if (std::fabs(at(lo)) < 1e-6 && (roots.empty() || std::fabs(roots.back() - lo) > 1e-6)) roots.push_back(lo);
        }
        a = b;
        fa = fb;
    }
    // Simpan 10 akar yang paling dekat dengan nol
    std::sort(roots.begin(), roots.end(), [](double p, double q) { return std::fabs(p) < std::fabs(q); });
    if (roots.size() > 10) roots.resize(10);
    std::sort(roots.begin(), roots.end());
    return roots;
}
} // namespace
#endif
