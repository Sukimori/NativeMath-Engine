// Settings, tema, navigation bar, popup, update, dan partikel
document.addEventListener("DOMContentLoaded", function () {
    "use strict";
    const root = document.documentElement;
    const $ = function (s) { return document.querySelector(s); };
    const all = function (s) { return Array.from(document.querySelectorAll(s)); };
    const bridge = window.AndroidMath || null;
    const OPTIONS = {
        theme: [["default", "Default"], ["glass-dark", "Glass"], ["soft-bubble", "Soft Bubble"], ["bento-clean", "Bento Clean"]],
        mode: [["light", "Light"], ["dark", "Dark"], ["system", "System"]],
        particle: [["bubbles", "Rising bubbles"], ["waterfall", "Button waterfall"], ["snow", "Drifting snow"]],
        nav: [["md", "Classic MD"], ["liquid", "Liquid glass · Classic"], ["liquid-lens", "Liquid glass · Lens"], ["fab", "Floating button"]]
    };
    const ACCENTS = ["#307DEF", "#6366F1", "#10B981", "#F59E0B", "#F43F5E"];
    const DEFAULTS = { theme: "default", mode: "light", accent: "#307DEF", radius: 22, particles: true, particle: "snow", nav: "liquid-lens" };
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    let prefs = Object.assign({}, DEFAULTS);
    try {
        Object.assign(prefs, JSON.parse(localStorage.getItem("nativemath_ui2") || "{}"));
    } catch (e) {}

    function apply() {
        const mode = prefs.mode === "system" ? (dark.matches ? "dark" : "light") : prefs.mode;
        root.dataset.theme = prefs.theme;
        root.dataset.mode = mode;
        root.dataset.nav = prefs.nav;
        const st = root.style, a = prefs.accent, r = Number(prefs.radius);
        ["--accent", "--accent-hover", "--accent-secondary", "--border-focus"].forEach(function (v) { st.setProperty(v, a); });
        st.setProperty("--accent-soft", a + "2e");
        st.setProperty("--accent-glow", "0 8px 24px " + a + "4d");
        st.setProperty("--radius-card", r + "px");
        st.setProperty("--radius-btn", Math.round(r * 0.7) + "px");
        st.setProperty("--radius-input", Math.round(r * 0.7) + "px");
        // Warna status bar: pakai pemetaan tema yang sudah ada di Kotlin
        if (bridge && bridge.setSystemTheme) bridge.setSystemTheme(mode === "dark" ? "glass-dark" : "soft-bubble");
        all("[data-pick]").forEach(function (row) {
            const key = row.dataset.pick, hit = OPTIONS[key].find(function (o) { return o[0] === prefs[key]; });
            row.querySelector(".set-val").textContent = hit ? hit[1] : "";
        });
        $("#theme-icon").innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="' + (mode === "dark"
            ? "M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z"
            : "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5") + '"/></svg>';
        $("#radius").value = r;
        $("#radius-val").textContent = r + "px";
        $("#toggle-particles").checked = prefs.particles;
        all("#accents button").forEach(function (b) { b.classList.toggle("on", b.dataset.c === a); });
    }
    function set(key, value) {
        prefs[key] = value;
        try { localStorage.setItem("nativemath_ui2", JSON.stringify(prefs)); } catch (e) {}
        apply();
        if (key.indexOf("particle") === 0) particles();
        if (key === "nav") closeFab();
    }

    // ---------- Popup dari titik tap ----------
    let tap = { x: innerWidth / 2, y: innerHeight / 2 };
    document.addEventListener("pointerdown", function (e) { tap = { x: e.clientX, y: e.clientY }; }, true);
    let pop = null;
    function closePop() { if (pop) { pop.remove(); pop = null; } }
    function grow(box) {
        const r = box.getBoundingClientRect();
        box.style.transformOrigin = (tap.x - r.left) + "px " + (tap.y - r.top) + "px";
        box.animate([{ opacity: 0, transform: "scale(.3)" }, { opacity: 1, transform: "scale(1)" }],
            { duration: 320, easing: "cubic-bezier(.22,1.35,.36,1)" });
    }
    function popup(message, items, centered) {
        closePop();
        pop = document.createElement("div");
        pop.className = "pop-back";
        const box = document.createElement("div");
        box.className = "pop";
        if (message) { const p = document.createElement("p"); p.textContent = message; box.appendChild(p); }
        items.forEach(function (it) {
            const b = document.createElement("button");
            b.type = "button";
            b.textContent = it.label;
            b.className = it.on ? "on" : "";
            b.addEventListener("click", function () { closePop(); if (it.run) it.run(); });
            box.appendChild(b);
        });
        pop.appendChild(box);
        pop.addEventListener("click", function (e) { if (e.target === pop) closePop(); });
        document.body.appendChild(pop);
        const w = box.offsetWidth, h = box.offsetHeight;
        box.style.left = Math.max(12, Math.min(centered ? (innerWidth - w) / 2 : tap.x - w / 2, innerWidth - w - 12)) + "px";
        box.style.top = Math.max(12, Math.min(centered ? (innerHeight - h) / 2 : tap.y + 12, innerHeight - h - 12)) + "px";
        grow(box);
    }
    // Modal konfirmasi lama ikut mengembang dari titik tap
    const modal = $("#confirm-modal");
    new MutationObserver(function () {
        if (!modal.classList.contains("hidden")) grow(modal.querySelector(".modal-box"));
    }).observe(modal, { attributes: true, attributeFilter: ["class"] });

    // ---------- Sub-halaman settings ----------
    let page = "main";
    function go(name) {
        page = name;
        all(".page").forEach(function (p) { p.classList.toggle("active", p.dataset.page === name); });
        $('.page[data-page="' + name + '"]').animate(
            [{ opacity: 0, transform: "translateX(" + (name === "main" ? -30 : 30) + "px)" }, { opacity: 1, transform: "none" }],
            { duration: 300, easing: "cubic-bezier(.22,1,.36,1)" });
        window.scrollTo(0, 0);
    }
    all("[data-go]").forEach(function (b) { b.addEventListener("click", function () { go(b.dataset.go); }); });
    all("[data-pick]").forEach(function (row) {
        row.addEventListener("click", function () {
            const key = row.dataset.pick;
            popup("", OPTIONS[key].map(function (o) {
                return { label: o[1], on: prefs[key] === o[0], run: function () { set(key, o[0]); } };
            }));
        });
    });
    ACCENTS.forEach(function (c) {
        const b = document.createElement("button");
        b.type = "button"; b.dataset.c = c; b.style.background = c; b.setAttribute("aria-label", "Accent " + c);
        b.addEventListener("click", function () { set("accent", c); });
        $("#accents").appendChild(b);
    });
    $("#radius").addEventListener("input", function (e) { set("radius", Number(e.target.value)); });
    $("#toggle-particles").addEventListener("change", function (e) { set("particles", e.target.checked); });
    $("#btn-quick-theme").addEventListener("click", function () { set("mode", root.dataset.mode === "dark" ? "light" : "dark"); });
    dark.addEventListener("change", apply);

    // ---------- Cek update ----------
    const version = bridge && bridge.getAppVersion ? bridge.getAppVersion() : "preview";
    $("#app-version").textContent = version;
    $("#row-update .set-val").textContent = "v" + version;
    let waiting = false;
    function newer(tag) {
        const a = String(tag).replace(/^v/i, "").split(/[.\-+]/), b = version.split(/[.\-+]/);
        for (let i = 0; i < 3; i++) {
            const d = (parseInt(a[i], 10) || 0) - (parseInt(b[i], 10) || 0);
            if (d) return d > 0;
        }
        return false;
    }
    window.onUpdateResult = function (r) {
        if (!waiting) return;
        waiting = false;
        const close = { label: "Close" };
        if (r.status === 200 && newer(r.tag)) {
            popup("New version " + r.tag + " is available.", [{ label: "Download", on: true, run: function () { bridge.openReleasePage(r.url); } }, close], true);
        } else {
            const text = r.status === 200 ? "You are up to date (v" + version + ")."
                : r.status === 404 ? "No releases have been published yet."
                : r.status === 0 ? "You appear to be offline. Check your connection and try again."
                : "GitHub could not be reached right now (HTTP " + r.status + ").";
            popup(text, [close], true);
        }
    };
    $("#row-update").addEventListener("click", function () {
        if (!bridge || !bridge.checkForUpdates) return popup("Update checks work in the Android app.", [{ label: "Close" }], true);
        waiting = true;
        popup("Checking GitHub Releases...", [{ label: "Cancel", run: function () { waiting = false; } }], true);
        bridge.checkForUpdates();
    });

    // ---------- Hold & drag lens ----------
    const nav = $(".bottom-nav"), pill = $(".nav-pill"), fab = $(".nav-fab"), buttons = all(".nav-btn");
    let drag = null, frame = 0;
    const lens = document.createElement("div"), mirror = document.createElement("div");
    lens.className = "magnifier";
    lens.setAttribute("aria-hidden", "true");
    mirror.className = "lens-mirror";
    buttons.forEach(function (b) {
        const icon = document.createElement("span");
        icon.innerHTML = b.querySelector(".nav-icon").innerHTML;
        mirror.appendChild(icon);
    });
    lens.appendChild(mirror);
    nav.appendChild(lens);
    let size = null, hideTimer = 0;
    function measure() { size = { w: nav.clientWidth, h: nav.clientHeight }; }
    // cx = pusat lensa dalam koordinat navbar; isi cermin diperbesar di titik yang sama
    function lensAt(cx) {
        const w = size.w / 3 + 18, d = size.h + 20, s = 1.28;
        lens.style.width = w + "px";
        lens.style.height = d + "px";
        lens.style.transform = "translate(" + (cx - w / 2) + "px," + (size.h - d) / 2 + "px)";
        mirror.style.width = size.w + "px";
        mirror.style.height = size.h + "px";
        mirror.style.transform = "translate(" + (w / 2 - cx * s) + "px," + (d / 2 - size.h / 2 * s) + "px) scale(" + s + ")";
    }
    function centre(i) { return 6 + (size.w - 12) / 3 * (i + 0.5); }
    let current = 0;
    document.addEventListener("tabchange", function () {
        const to = ["solver", "history", "settings"].indexOf(document.body.dataset.tab);
        if (to === current || prefs.nav !== "liquid-lens") { current = to; return; }
        measure();
        if (!nav.classList.contains("lensing")) lensAt(centre(current));
        lens.getBoundingClientRect();
        nav.classList.add("lensing");
        lensAt(centre(to));
        current = to;
        clearTimeout(hideTimer);
        hideTimer = setTimeout(function () { nav.classList.remove("lensing"); }, 420);
    });
    function closeFab() { nav.classList.remove("open"); fab.setAttribute("aria-expanded", "false"); }
    fab.addEventListener("click", function () { fab.setAttribute("aria-expanded", String(nav.classList.toggle("open"))); });
    buttons.forEach(function (b) { b.addEventListener("click", closeFab); });
    function draw() {
        frame = 0;
        if (!drag || !drag.active) return;
        const x = Math.max(0, Math.min(drag.x - drag.left - drag.w / 2, drag.w * 2));
        pill.style.transform = "translateX(" + x + "px)";
        if (prefs.nav === "liquid-lens") lensAt(6 + x + drag.w / 2);
        drag.index = Math.round(x / drag.w);
        
    }
    function hold() {
        if (!drag || drag.active) return;
        drag.active = true;
        nav.classList.add("holding");
        clearTimeout(hideTimer);
        if (prefs.nav === "liquid-lens") { measure(); nav.classList.add("lensing"); }
        nav.setPointerCapture(drag.id);
        draw();
    }
    nav.addEventListener("pointerdown", function (e) {
        if (prefs.nav === "fab" || drag) return;
        const r = nav.getBoundingClientRect(); // dibaca sekali saja, tidak saat drag
        drag = { id: e.pointerId, x: e.clientX, start: e.clientX, left: r.left + 6, w: (r.width - 12) / 3, active: false };
        drag.timer = setTimeout(hold, 180);
    });
    nav.addEventListener("pointermove", function (e) {
        if (!drag || e.pointerId !== drag.id) return;
        drag.x = e.clientX;
        if (!drag.active && Math.abs(drag.x - drag.start) > 6) hold();
        if (!frame) frame = requestAnimationFrame(draw);
    });
    function release(e) {
        if (!drag || e.pointerId !== drag.id) return;
        clearTimeout(drag.timer);
        const d = drag;
        if (d.active) { d.x = e.clientX || d.x; draw(); }
        drag = null;
        if (!d.active) return; // tap biasa ditangani event click
        nav.classList.remove("holding");

        window.NM.switchTab(buttons[d.index].dataset.tab);
        if (size) lensAt(centre(d.index));
        clearTimeout(hideTimer);
        hideTimer = setTimeout(function () { nav.classList.remove("lensing"); }, 420);
    }
    nav.addEventListener("pointerup", release);
    nav.addEventListener("pointercancel", release);

    const back = window.handleBack;
    window.handleBack = function () {
        if (pop) { waiting = false; closePop(); return true; }
        if (nav.classList.contains("open")) { closeFab(); return true; }
        if (back && back()) return true;
        if (page !== "main" && $("#view-settings").classList.contains("active")) { go("main"); return true; }
        return false;
    };

    // ---------- Partikel: satu canvas, maksimal 30fps ----------
    const canvas = $("#particles"), ctx = canvas.getContext("2d");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let dots = [], raf = 0, last = 0;
    function particles() {
        cancelAnimationFrame(raf); raf = 0;
        canvas.width = innerWidth; canvas.height = innerHeight; // resolusi 1x agar ringan
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (!prefs.particles || still.matches || document.hidden || document.body.dataset.tab === "history") return;
        const count = Math.min(40, Math.round(innerWidth * innerHeight / 14000));
        dots = Array.from({ length: count }, function () {
            return { x: Math.random() * canvas.width, y: Math.random() * canvas.height, r: 2 + Math.random() * 5, v: 0.4 + Math.random() * 0.8 };
        });
        last = 0;
        raf = requestAnimationFrame(tick);
    }
    function tick(t) {
        raf = requestAnimationFrame(tick);
        if (last && t - last < 32) return;
        const k = last ? Math.min((t - last) / 16.7, 4) : 1;
        last = t;
        const W = canvas.width, H = canvas.height, type = prefs.particle;
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = ctx.strokeStyle = prefs.accent;
        dots.forEach(function (d) {
            if (type === "bubbles") {
                d.y -= d.v * k; if (d.y < -10) d.y = H + 10;
                ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.arc(d.x, d.y, d.r * 1.4, 0, 7); ctx.stroke();
            } else if (type === "waterfall") {
                d.y += d.v * 4 * k; if (d.y > H) { d.y = -30; d.x = Math.random() * W; }
                ctx.globalAlpha = 0.28; ctx.fillRect(d.x, d.y, 2, d.r * 4);
            } else {
                d.y += d.v * 0.7 * k; d.x += d.v * 0.25 * k;
                if (d.y > H) d.y = -10;
                if (d.x > W) d.x = 0;
                // keping salju enam lengan
                const r = d.r * 1.5;
                ctx.globalAlpha = 0.3; ctx.strokeStyle = "#5b7fb5"; ctx.lineWidth = 1.5;
                ctx.beginPath();
                for (let i = 0; i < 3; i++) {
                    const a = i * Math.PI / 3 + d.y / 90, x = Math.cos(a) * r, y = Math.sin(a) * r;
                    ctx.moveTo(d.x - x, d.y - y); ctx.lineTo(d.x + x, d.y + y);
                }
                ctx.stroke();
            }
        });
    }
    document.addEventListener("visibilitychange", particles);
    addEventListener("resize", particles);
    let onHistory = false;
    document.addEventListener("tabchange", function () {
        const now = document.body.dataset.tab === "history";
        if (now !== onHistory) { onHistory = now; particles(); }
    });

    // ---------- Scan teks matematika ----------
    $("#btn-scan").addEventListener("click", function () {
        if (!bridge || !bridge.scanText) return popup("Scanning works in the Android app.", [{ label: "Close" }], true);
        popup("Scan one line of printed math", [
            { label: "Take a photo", run: function () { bridge.scanText(true); } },
            { label: "Choose from gallery", run: function () { bridge.scanText(false); } },
            { label: "Cancel" }
        ]);
    });
    window.onScanResult = function (text, error) {
        const lines = String(text).split("\n").map(function (l) {
            return l.trim().replace(/[—–−]/g, "-").replace(/[×✕]/g, "*").replace(/÷/g, "/")
                .replace(/([a-z)])\s?([2-9])(?![\d.])/g, "$1^$2");  // "x2" hasil OCR = x²
        }).filter(Boolean);
        if (!lines.length) return popup(error || "No text found. Try a closer, sharper photo.", [{ label: "Close" }], true);
        const input = $("#math-input");
        input.value = lines.join("; ").slice(0, 512);
        input.dispatchEvent(new Event("input"));
        window.NM.showToast("Check the scanned text, then tap Solve.");
    };

    // Animasi masuk sekali saat aplikasi dibuka
    document.body.classList.add("boot");
    setTimeout(function () { document.body.classList.remove("boot"); }, 900);

    // Kartu settings seperti referensi: opsi tampilan dalam satu kartu, menu lain terpisah
    const list = $('.page[data-page="main"] .set-list');
    const first = document.createElement("div");
    first.className = "card set-list";
    first.append($("#row-theme"), $("#radius").closest("label"), $("#row-mode"));
    list.before(first);
    ["#row-app", "#row-update", "#row-about"].forEach(function (id) {
        const card = document.createElement("div");
        card.className = "card set-list";
        card.appendChild($(id));
        list.before(card);
    });
    list.remove();
    $("#row-theme .set-chev").textContent = "⇕";
    const range = $("#radius"), fill = function () { range.style.setProperty("--p", range.value / range.max * 100 + "%"); };
    range.addEventListener("input", fill);
    document.addEventListener("tabchange", function () {
        const t = document.body.dataset.tab;
        $(".app-title").textContent = t === "solver" ? "NativeMath" : t === "history" ? "History" : "Settings";
    });

    // Tombol "Show steps"
    const steps = $("#steps-list"), toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "btn btn-primary steps-toggle";
    steps.before(toggle);
    function showSteps(open) {
        steps.classList.toggle("hidden", !open);
        toggle.textContent = open ? "Hide steps" : "Show steps";
    }
    toggle.addEventListener("click", function () { showSteps(steps.classList.contains("hidden")); });
    new MutationObserver(function () { showSteps(false); }).observe(steps, { childList: true });
    showSteps(false);

    apply();
    fill();
    window.NM.switchTab("solver");
    particles();
});
