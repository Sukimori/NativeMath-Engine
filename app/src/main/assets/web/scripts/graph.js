// Grafik fungsi: evaluator kecil (tanpa eval) + canvas dengan geser & cubit
(function () {
    "use strict";
    const FN = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
        sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
        cot: function (v) { return 1 / Math.tan(v); }, sec: function (v) { return 1 / Math.cos(v); }, csc: function (v) { return 1 / Math.sin(v); },
        sqrt: Math.sqrt, abs: Math.abs, log: Math.log, exp: Math.exp, floor: Math.floor, ceiling: Math.ceil };

    // Menyusun output SymEngine menjadi fungsi x -> y; melempar error bila tak dikenal
    function compile(text) {
        const t = text.match(/\*\*|\d+\.?\d*(e-?\d+)?|[A-Za-z]+|\S/g) || [];
        let i = 0, variable = null;
        function bin(a, op, b) {
            return function (x) {
                const p = a(x), q = b(x);
                if (op === "+") return p + q;
                if (op === "-") return p - q;
                if (op === "*") return p * q;
                if (op === "/") return p / q;
                if (p < 0 && Math.abs(q % 1) > 1e-9) return Math.cbrt(p) === p ? p : NaN;
                return Math.pow(p, q);
            };
        }
        function sum() { let a = product(); while (t[i] === "+" || t[i] === "-") a = bin(a, t[i++], product()); return a; }
        function product() { let a = unary(); while (t[i] === "*" || t[i] === "/") a = bin(a, t[i++], unary()); return a; }
        function unary() {
            if (t[i] === "-") { i++; const a = unary(); return function (x) { return -a(x); }; }
            let a = atom();
            if (t[i] === "**") { i++; a = bin(a, "^", unary()); }
            return a;
        }
        function atom() {
            const v = t[i++];
            if (v === "(") { const a = sum(); i++; return a; }
            if (/^\d/.test(v)) { const n = Number(v); return function () { return n; }; }
            if (FN[v]) { const a = atom(); return function (x) { return FN[v](a(x)); }; }
            if (v === "pi") return function () { return Math.PI; };
            if (v === "E") return function () { return Math.E; };
            if (/^[a-z]$/.test(v) && (!variable || variable === v)) { variable = v; return function (x) { return x; }; }
            throw new Error("unsupported");
        }
        const f = sum();
        if (i !== t.length) throw new Error("unsupported");
        return f;
    }

    const COLORS = [null, "#F43F5E", "#10B981"];
    let curves = [], cx = 0, cy = 0, unit = 30, frame = 0, shown = 1;
    function canvas() { return document.getElementById("graph"); }

    function step(size) {
        const raw = 60 / size, base = Math.pow(10, Math.floor(Math.log10(raw)));
        return base * (raw / base > 5 ? 10 : raw / base > 2 ? 5 : raw / base > 1 ? 2 : 1);
    }
    function draw() {
        frame = 0;
        const c = canvas(), w = c.clientWidth, h = c.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
        if (!w) return;
        if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
        const g = c.getContext("2d"), css = getComputedStyle(document.documentElement);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, w, h);
        const X = function (x) { return w / 2 + (x - cx) * unit; }, Y = function (y) { return h / 2 - (y - cy) * unit; };
        const s = step(unit);
        g.font = "10px sans-serif";
        g.fillStyle = g.strokeStyle = css.getPropertyValue("--text-muted");
        function line(x1, y1, x2, y2, alpha) { g.globalAlpha = alpha; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.globalAlpha = 1; }
        for (let x = Math.ceil((cx - w / 2 / unit) / s) * s; X(x) < w; x += s) {
            line(X(x), 0, X(x), h, Math.abs(x) < s / 2 ? 0.9 : 0.2);
            g.fillText(String(+x.toPrecision(6)), X(x) + 2, Math.max(10, Math.min(h - 3, Y(0) + 11)));
        }
        for (let y = Math.ceil((cy - h / 2 / unit) / s) * s; Y(y) > 0; y += s) {
            line(0, Y(y), w, Y(y), Math.abs(y) < s / 2 ? 0.9 : 0.2);
            if (Math.abs(y) > s / 2) g.fillText(String(+y.toPrecision(6)), Math.max(2, Math.min(w - 28, X(0) + 3)), Y(y) - 2);
        }
        g.lineWidth = 2;
        curves.forEach(function (f, n) {
            g.strokeStyle = COLORS[n % 3] || css.getPropertyValue("--accent");
            g.beginPath();
            let pen = false, last = 0;
            for (let px = 0; px <= w * shown; px++) {
                const py = Y(f(cx + (px - w / 2) / unit));
                // putuskan garis pada asimtot
                if (!isFinite(py) || (pen && Math.abs(py - last) > h)) { pen = false; continue; }
                if (pen) g.lineTo(px, py); else g.moveTo(px, py);
                pen = true;
                last = py;
            }
            g.stroke();
        });
        g.lineWidth = 1;
    }
    function redraw() { if (!frame) frame = requestAnimationFrame(draw); }
    function reset() { cx = 0; cy = 0; unit = 30; redraw(); }

    window.showGraph = function (plots) {
        curves = [];
        const names = [];
        plots.forEach(function (p) {
            try { curves.push(compile(p)); names.push(p.replace(/\*\*/g, "^")); } catch (e) {}
        });
        document.getElementById("graph-card").classList.toggle("hidden", !curves.length);
        document.getElementById("graph-legend").textContent = names.join("   |   ");
        if (curves.length) {
            const start = performance.now();
            shown = 0;
            reset();
            requestAnimationFrame(function grow(t) {
                shown = Math.min(1, Math.max(0, (t - start) / 800));
                draw();
                if (shown < 1) requestAnimationFrame(grow);
            });
        }
    };

    document.addEventListener("DOMContentLoaded", function () {
        const c = canvas(), points = new Map();
        document.getElementById("graph-reset").addEventListener("click", reset);
        // gestur di grafik tidak boleh memindah tab
        c.addEventListener("touchstart", function (e) { e.stopPropagation(); }, { passive: true });
        c.addEventListener("pointerdown", function (e) { c.setPointerCapture(e.pointerId); points.set(e.pointerId, [e.clientX, e.clientY]); });
        c.addEventListener("pointermove", function (e) {
            const old = points.get(e.pointerId);
            if (!old) return;
            const other = Array.from(points.entries()).find(function (p) { return p[0] !== e.pointerId; });
            if (other) {
                const o = other[1], before = Math.hypot(old[0] - o[0], old[1] - o[1]), after = Math.hypot(e.clientX - o[0], e.clientY - o[1]);
                if (before > 10) unit = Math.max(2, Math.min(2000, unit * after / before));
            } else {
                cx -= (e.clientX - old[0]) / unit;
                cy += (e.clientY - old[1]) / unit;
            }
            points.set(e.pointerId, [e.clientX, e.clientY]);
            redraw();
        });
        ["pointerup", "pointercancel"].forEach(function (n) { c.addEventListener(n, function (e) { points.delete(e.pointerId); }); });
    });
})();
