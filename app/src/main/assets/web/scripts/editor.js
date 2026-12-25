// Editor rumus: diketik langsung dalam bentuk matematika, dengan kotak yang bisa diketuk
(function () {
    "use strict";
    const NAMES = ["asinh", "acosh", "atanh", "asin", "acos", "atan", "sinh", "cosh", "tanh", "sin", "cos", "tan", "cot", "sec", "csc", "log", "exp", "ln", "cbrt", "nCr", "nPr", "floor", "ceil", "factorial", "expand", "factor", "pi", "oo", "->"];
    const TEX = { "*": "\\times ", "×": "\\times ", "-": "-", "−": "-", "pi": "\\pi ", "π": "\\pi ", "oo": "\\infty ", "∞": "\\infty ", "->": "\\to ", "→": "\\to ", ";": ";\\;", "°": "{}^\\circ ", "{": "\\{", "}": "\\}", "±": "\\pm ", "≈": "\\approx ", "%": "\\%", "|": "\\vert " };
    const node = function (t, s) { return { t: t, s: s }; };

    function close(s, i) {
        for (let d = 0, j = i; j < s.length; j++) {
            if (s[j] === "(") d++;
            else if (s[j] === ")" && --d === 0) return j;
        }
        return -1;
    }
    function args(s) {
        const out = [""];
        let d = 0;
        for (const c of s) {
            if (c === "(") d++;
            if (c === ")") d--;
            if (c === "," && !d) out.push("");
            else out[out.length - 1] += c;
        }
        return out;
    }

    // teks mesin -> daftar node
    function parse(s) {
        const row = [];
        for (let i = 0; i < s.length;) {
            const rest = s.slice(i);
            const call = /^(sqrt|√|abs|diff|integrate|limit)\(/.exec(rest);
            if (call) {
                const open = i + call[0].length - 1, end = close(s, open);
                if (end > 0) {
                    const a = args(s.slice(open + 1, end)), name = call[1];
                    if (name === "integrate" && a.length > 2) row.push(node("dint", [parse(a[a.length - 2]), parse(a[a.length - 1]), parse(a[0])]));
                    else if (name === "integrate") row.push(node("int", [parse(a[0])]));
                    else if (name === "limit") row.push(node("lim", [parse((a[a.length - 1] || "0").replace(/^[a-z]->/, "")), parse(a[0])]));
                    else row.push(node(name === "√" ? "sqrt" : name, [parse(a.join(","))]));
                    i = end + 1;
                    continue;
                }
            }
            if (s[i] === "(") {
                const end = close(s, i), inner = s.slice(i + 1, end);
                if (end > 0 && inner[0] === "(") {
                    const mid = close(inner, 0);
                    if (inner.slice(mid + 1, mid + 3) === "/(" && close(inner, mid + 2) === inner.length - 1) {
                        row.push(node("frac", [parse(inner.slice(1, mid)), parse(inner.slice(mid + 3, -1))]));
                        i = end + 1;
                        continue;
                    }
                }
            }
            const power = /^(\^|\*\*)/.exec(rest);
            if (power) {
                i += power[0].length;
                const end = s[i] === "(" ? close(s, i) : -1;
                if (end > 0) {
                    row.push(node("sup", [parse(s.slice(i + 1, end))]));
                    i = end + 1;
                } else {
                    const m = /^(-?\d+(\.\d+)?|[a-z])?/.exec(s.slice(i))[0];
                    row.push(node("sup", [parse(m)]));
                    i += m.length;
                }
                continue;
            }
            if (s[i] === "²" || s[i] === "³") { row.push(node("sup", [[s[i] === "²" ? "2" : "3"]])); i++; continue; }
            const name = NAMES.find(function (n) { return rest.indexOf(n) === 0; });
            if (name) { row.push(name); i += name.length; continue; }
            if (s[i] !== " ") row.push(s[i]);
            i++;
        }
        return row;
    }

    function text(row) {
        return row.map(function (n) {
            if (typeof n === "string") return n;
            const a = n.s.map(text);
            if (n.t === "frac") return "((" + a[0] + ")/(" + a[1] + "))";
            if (n.t === "sup") return /^\d+$/.test(a[0]) ? "^" + a[0] : "^(" + a[0] + ")";
            if (n.t === "int") return "integrate(" + a[0] + ")";
            if (n.t === "dint") return "integrate(" + a[2] + "," + a[0] + "," + a[1] + ")";
            if (n.t === "lim") return "limit(" + a[1] + "," + a[0] + ")";
            return n.t + "(" + a[0] + ")";
        }).join("");
    }

    // ctx berisi kursor bila sedang diedit; tanpa ctx hanya untuk tampilan
    function tex(row, ctx) {
        let id = 0;
        const cur = "\\htmlClass{mcur}{\\rule[-0.2em]{0.05em}{1em}}";
        if (ctx) { id = ctx.rows.length; ctx.rows.push(row); ctx.stops.push([row, 0]); }
        const on = function (i) { return ctx && ctx.row === row && ctx.i === i; };
        if (!row.length) {
            if (!ctx) return "\\square ";
            return "\\htmlData{r=" + id + ",i=0}{\\htmlClass{mbox" + (on(0) ? " on" : "") + "}{\\square}}";
        }
        let out = on(0) ? cur : "";
        row.forEach(function (n, i) {
            let body, type = "";
            if (typeof n === "string") {
                body = TEX[n] || (NAMES.indexOf(n) >= 0 ? "\\operatorname{" + n + "}" : n);
                if ("+-−*×".indexOf(n) >= 0 && i) type = "\\mathbin";
                if (n === "=" || n === "->") type = "\\mathrel";
            } else {
                const a = n.s.map(function (r) { return tex(r, ctx); });
                if (n.t === "frac") body = "\\dfrac{" + a[0] + "}{" + a[1] + "}";
                else if (n.t === "sup") body = "{}^{" + a[0] + "}";
                else if (n.t === "sqrt") body = "\\sqrt{" + a[0] + "}";
                else if (n.t === "abs") body = "\\left|" + a[0] + "\\right|";
                else if (n.t === "diff") body = "\\dfrac{d}{dx}\\left(" + a[0] + "\\right)";
                else if (n.t === "int") body = "\\int " + a[0] + "\\,dx";
                else if (n.t === "dint") body = "\\int_{" + a[0] + "}^{" + a[1] + "}" + a[2] + "\\,dx";
                else body = "\\lim_{x\\to " + a[0] + "}\\left(" + a[1] + "\\right)";
            }
            if (ctx) { body = "\\htmlData{r=" + id + ",i=" + i + "}{" + body + "}"; ctx.stops.push([row, i + 1]); }
            out += (type ? type + "{" + body + "}" : body) + (on(i + 1) ? cur : "");
        });
        return out;
    }

    const el = document.getElementById("math-input");
    let root = [], row = root, pos = 0, ctx;

    function draw() {
        ctx = { row: el.classList.contains("editing") ? row : null, i: pos, rows: [], stops: [] };
        const latex = tex(root, ctx);
        if (!root.length && !ctx.row) { el.innerHTML = '<span class="mhint">Tap to type a problem</span>'; return; }
        window.katex.render(latex, el, { displayMode: true, throwOnError: false, strict: false, trust: true });
        const c = el.querySelector(".mcur, .mbox.on");
        if (c) c.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    function changed() { draw(); el.dispatchEvent(new Event("input")); }

    el.insert = function (key) {
        if (text(root).length + key.length > 500) return;
        const boxed = { "^(": "sup", "√(": "sqrt", "sqrt(": "sqrt", "abs(": "abs", "diff(‸)": "diff", "integrate(‸)": "int", "integrate(‸,0,1)": "dint", "limit(‸,x->0)": "lim" }[key];
        if (key === "÷" || key === "/" || key === "frac") {
            // angka/variabel di kiri kursor menjadi pembilang
            let from = pos;
            while (from > 0 && typeof row[from - 1] === "string" && /^[\w.]$|^pi$/.test(row[from - 1])) from--;
            const n = node("frac", [row.slice(from, pos), []]);
            row.splice(from, pos - from, n);
            row = n.s[n.s[0].length ? 1 : 0];
            pos = 0;
        } else if (boxed) {
            const boxes = boxed === "dint" ? [["0"], ["1"], []] : boxed === "lim" ? [["0"], []] : [[]];
            row.splice(pos, 0, node(boxed, boxes));
            row = boxes[boxes.length - 1];
            pos = 0;
        } else if (key === ")" && pos === row.length && row !== root && row.filter(function (n) { return n === "("; }).length <= row.filter(function (n) { return n === ")"; }).length) {
            el.move(1);  // keluar dari kotak
            return;
        } else {
            const add = parse(key);
            row.splice.apply(row, [pos, 0].concat(add));
            pos += add.length;
        }
        changed();
    };
    el.move = function (d) {
        draw();
        const i = ctx.stops.findIndex(function (s) { return s[0] === row && s[1] === pos; });
        const next = ctx.stops[i + d];
        if (next) { row = next[0]; pos = next[1]; draw(); }
    };
    el.backspace = function () {
        if (pos > 0) {
            const n = row[pos - 1];
            if (typeof n !== "string" && n.s.some(function (r) { return r.length; })) return el.move(-1);
            row.splice(--pos, 1);
        } else if (row !== root) {
            if (row.length) return el.move(-1);
            // kotak kosong: hapus seluruh struktur bila semua kotaknya kosong
            const find = function (r) {
                for (let i = 0; i < r.length; i++) {
                    if (typeof r[i] === "string") continue;
                    if (r[i].s.indexOf(row) >= 0) return [r, i];
                    for (const c of r[i].s) { const hit = find(c); if (hit) return hit; }
                }
                return null;
            };
            const hit = find(root);
            if (!hit || hit[0][hit[1]].s.some(function (r) { return r.length; })) return el.move(-1);
            row = hit[0];
            pos = hit[1];
            row.splice(pos, 1);
        }
        changed();
    };
    Object.defineProperty(el, "value", {
        get: function () { return text(root); },
        set: function (v) { root = parse(String(v || "")); row = root; pos = root.length; draw(); }
    });

    el.addEventListener("click", function (e) {
        el.classList.add("editing");
        let hit = e.target.closest("[data-r]");
        if (!hit) {
            // ketukan dekat kotak kosong tetap mengenai kotaknya
            el.querySelectorAll(".mbox").forEach(function (b) {
                const r = b.getBoundingClientRect();
                if (Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) < 36) hit = b.closest("[data-r]");
            });
        }
        if (hit && ctx.rows[hit.dataset.r]) {
            const r = hit.getBoundingClientRect();
            row = ctx.rows[hit.dataset.r];
            pos = row.length ? Number(hit.dataset.i) + (e.clientX > r.left + r.width / 2 ? 1 : 0) : 0;
        } else {
            row = root;
            pos = root.length;
        }
        draw();
    });
    el.addEventListener("focus", function () { el.classList.add("editing"); draw(); });
    el.addEventListener("blur", function () { el.classList.remove("editing"); draw(); });

    window.MathTex = function (s) { return tex(parse(String(s).replace(/sqrt\s*\(/g, "sqrt(")), null); };
    draw();
})();
