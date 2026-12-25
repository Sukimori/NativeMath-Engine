(function () {
    "use strict";

    const STORAGE_KEYS = {
        theme: "nativemath_theme",
        history: "nativemath_history",
        autoHistory: "nativemath_auto_history",
        livePreview: "nativemath_live_preview"
    };

    const THEMES = ["glass-dark", "soft-bubble", "bento-clean"];
    const THEME_ICONS = {
        "glass-dark": "🌙",
        "soft-bubble": "🫧",
        "bento-clean": "☀️"
    };
    const MAX_HISTORY = 50;

    let lastResult = null;
    let toastTimer = null;
    let modalCallback = null;
    let historyItems = [];

    const el = {
        engineStatusDot: document.getElementById("engine-status-dot"),
        engineStatus: document.getElementById("engine-status"),
        settingsEngineInfo: document.getElementById("settings-engine-info"),
        btnQuickTheme: document.getElementById("btn-quick-theme"),
        themeIcon: document.getElementById("theme-icon"),

        mathInput: document.getElementById("math-input"),
        charCounter: document.getElementById("char-counter"),
        btnPaste: document.getElementById("btn-paste"),
        livePreviewBox: document.getElementById("live-preview-box"),
        livePreviewContent: document.getElementById("live-preview-content"),

        btnClear: document.getElementById("btn-clear"),
        btnSolve: document.getElementById("btn-solve"),
        solveSpinner: document.getElementById("solve-spinner"),
        solveBtnText: document.getElementById("solve-btn-text"),

        loadingCard: document.getElementById("loading-card"),
        errorCard: document.getElementById("error-card"),
        errorMessage: document.getElementById("error-message"),
        btnDismissError: document.getElementById("btn-dismiss-error"),

        resultCard: document.getElementById("result-card"),
        cacheBadge: document.getElementById("cache-badge"),
        execTime: document.getElementById("exec-time"),
        normalizedOutput: document.getElementById("normalized-output"),
        latexOutput: document.getElementById("latex-output"),
        plainOutput: document.getElementById("plain-output"),
        btnCopyResult: document.getElementById("btn-copy-result"),
        btnCopyLatex: document.getElementById("btn-copy-latex"),
        btnReuseResult: document.getElementById("btn-reuse-result"),

        stepsCard: document.getElementById("steps-card"),
        stepsCount: document.getElementById("steps-count"),
        stepsList: document.getElementById("steps-list"),

        historySearch: document.getElementById("history-search"),
        historyList: document.getElementById("history-list"),
        btnClearHistory: document.getElementById("btn-clear-history"),

        toggleAutoHistory: document.getElementById("toggle-auto-history"),
        toggleLivePreview: document.getElementById("toggle-live-preview"),
        btnClearCache: document.getElementById("btn-clear-cache"),

        toast: document.getElementById("toast"),
        confirmModal: document.getElementById("confirm-modal"),
        modalTitle: document.getElementById("modal-title"),
        modalDesc: document.getElementById("modal-desc"),
        modalCancel: document.getElementById("modal-cancel"),
        modalConfirm: document.getElementById("modal-confirm")
    };

    function hasBridge() {
        return typeof window.AndroidMath !== "undefined" && window.AndroidMath !== null;
    }

    function showToast(message) {
        if (!el.toast) return;
        el.toast.textContent = message;
        el.toast.classList.remove("hidden");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
            el.toast.classList.add("hidden");
        }, 2200);
    }

    function openConfirm(title, description, onConfirm) {
        if (!el.confirmModal) {
            if (typeof onConfirm === "function") onConfirm();
            return;
        }
        el.modalTitle.textContent = title;
        el.modalDesc.textContent = description;
        modalCallback = onConfirm;
        el.confirmModal.classList.remove("hidden");
    }

    function closeConfirm() {
        if (!el.confirmModal) return;
        el.confirmModal.classList.add("hidden");
        modalCallback = null;
    }

    function renderMathToElement(target, latexText, fallbackText) {
        if (!target) return;
        const safeLatex = (latexText || "").trim();
        const safeFallback = fallbackText || safeLatex;

        if (typeof window.katex !== "undefined" && safeLatex.length > 0) {
            try {
                window.katex.render(safeLatex, target, {
                    throwOnError: false,
                    displayMode: true
                });
                return;
            } catch (err) {
                target.textContent = safeFallback;
                return;
            }
        }
        target.textContent = safeFallback;
    }

    function applyTheme(themeName) {
        const validTheme = THEMES.indexOf(themeName) !== -1 ? themeName : THEMES[0];
        document.documentElement.setAttribute("data-theme", validTheme);
        if (hasBridge() && window.AndroidMath.setSystemTheme) {
            window.AndroidMath.setSystemTheme(validTheme);
        }
        try {
            localStorage.setItem(STORAGE_KEYS.theme, validTheme);
        } catch (err) {}

        if (el.themeIcon) {
            el.themeIcon.textContent = THEME_ICONS[validTheme] || "🌙";
        }

        const options = document.querySelectorAll(".theme-option");
        options.forEach(function (btn) {
            const isMatch = btn.getAttribute("data-set-theme") === validTheme;
            btn.classList.toggle("active", isMatch);
        });
    }

    function cycleTheme() {
        const current = document.documentElement.getAttribute("data-theme") || THEMES[0];
        const idx = THEMES.indexOf(current);
        const nextTheme = THEMES[(idx + 1) % THEMES.length];
        applyTheme(nextTheme);
        showToast("Theme: " + nextTheme);
    }

    // Teks ASCII SymEngine -> notasi Unicode yang rapi
    const SUP = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻" };
    function pretty(text) {
        return String(text || "")
            .replace(/\*\*/g, "^")
            .replace(/\^\((-?\d+)\)|\^(-?\d+)(?![\d.])/g, function (m, a, b) {
                return (a || b).split("").map(function (c) { return SUP[c]; }).join("");
            })
            .replace(/sqrt\(/g, "√(")
            .replace(/\bpi\b/g, "π")
            .replace(/\boo\b/g, "∞")
            .replace(/\bI\b/g, "i")
            .replace(/->/g, "→")
            .replace(/([\d)⁰¹²³⁴-⁹])\s*\*\s*(?=[A-Za-zπ√(])/g, "$1")
            .replace(/\*/g, "·");
    }

    // Notasi Unicode rapi -> sintaks ASCII SymEngine sebelum diproses
    const SUP_REV = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "-" };
    function toEngine(text) {
        return String(text || "")
            .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, function (m) {
                const exp = m.split("").map(function (c) { return SUP_REV[c]; }).join("");
                return exp.length > 1 || exp.charAt(0) === "-" ? "^(" + exp + ")" : "^" + exp;
            })
            .replace(/×|·/g, "*")
            .replace(/÷/g, "/")
            .replace(/−/g, "-")
            .replace(/√\(/g, "sqrt(")
            .replace(/√(\d+)/g, "sqrt($1)")
            .replace(/π/g, "pi")
            .replace(/∞/g, "oo");
    }

    // Bentuk yang bisa diketik ulang ke input
    function reusable(result) {
        const s = String(result).replace(/ \+ C$/, "").replace(/^≈ /, "");
        const raw = s.charAt(0) === "{" ? s.slice(1, -1).split(", ")[0] : s;
        return pretty(raw);
    }

    function currentTab() {
        return document.querySelector(".nav-btn.active").dataset.tab;
    }

    // Tap, geser, dan tahan-geser untuk pindah tab
    function bindGestures() {
        const nav = document.querySelector(".bottom-nav");
        const main = document.querySelector(".app-main");
        const tabs = ["solver", "history", "settings"];
        let navX = null, dragging = false;
        nav.addEventListener("pointerdown", function (e) { navX = e.clientX; dragging = false; });
        nav.addEventListener("pointermove", function (e) {
            if (navX === null) return;
            if (!dragging && Math.abs(e.clientX - navX) < 8) return;
            if (!dragging) { dragging = true; nav.setPointerCapture(e.pointerId); }
            const r = nav.getBoundingClientRect();
            const i = Math.max(0, Math.min(2, Math.floor((e.clientX - r.left) / r.width * 3)));
            if (tabs[i] !== currentTab()) switchTab(tabs[i]);
        });
        ["pointerup", "pointercancel"].forEach(function (n) {
            nav.addEventListener(n, function () { navX = null; });
        });

        let start = null, view = null, dx = 0;
        main.addEventListener("touchstart", function (e) {
            start = null;
            if (e.touches.length !== 1 || e.target.closest("textarea, input, label, .examples-row, .latex-display, .plain-result")) return;
            start = e.touches[0];
            view = document.querySelector(".tab-view.active");
            dx = 0;
        }, { passive: true });
        main.addEventListener("touchmove", function (e) {
            if (!start) return;
            const x = e.touches[0].clientX - start.clientX, y = e.touches[0].clientY - start.clientY;
            if (Math.abs(x) < Math.abs(y) * 1.5) return;
            dx = x;
            view.style.transform = "translateX(" + dx * 0.35 + "px)";
        }, { passive: true });
        ["touchend", "touchcancel"].forEach(function (n) {
            main.addEventListener(n, function () {
                if (!start) return;
                start = null;
                view.style.transform = "";
                const i = tabs.indexOf(currentTab()) + (dx < 0 ? 1 : -1);
                if (n === "touchend" && Math.abs(dx) > 70 && tabs[i]) switchTab(tabs[i]);
            });
        });
    }

    function switchTab(tabName) {
        const order = ["solver", "history", "settings"];
        const from = order.indexOf(currentTab()), to = order.indexOf(tabName);
        document.querySelector(".nav-pill").style.transform = "translateX(" + to * 100 + "%)";
        const navButtons = document.querySelectorAll(".nav-btn");
        closeKeyboard();
        navButtons.forEach(function (btn) {
            const isActive = btn.getAttribute("data-tab") === tabName;
            btn.classList.toggle("active", isActive);
            btn.setAttribute("aria-selected", isActive ? "true" : "false");
        });

        const views = document.querySelectorAll(".tab-view");
        views.forEach(function (view) {
            view.classList.toggle("active", view.id === "view-" + tabName);
        });

        const entering = document.getElementById("view-" + tabName);
        if (from !== to && entering.animate) {
            entering.animate([
                { opacity: 0, transform: "translateX(" + (to > from ? 36 : -36) + "px)", filter: "blur(8px)" },
                { opacity: 1, transform: "none", filter: "blur(0)" }
            ], { duration: 300, easing: "cubic-bezier(.22,1,.36,1)" });
        }

        if (tabName === "history") {
            renderHistory(el.historySearch ? el.historySearch.value : "");
        }
    }

    function insertAtCursor(text) {
        const input = el.mathInput;
        if (!input) return;
        const start = input.selectionStart || 0;
        const end = input.selectionEnd || 0;
        const value = input.value;
        input.value = value.substring(0, start) + text + value.substring(end);
        const nextPos = start + text.length;
        input.focus();
        input.setSelectionRange(nextPos, nextPos);
        openKeyboard();
        updateInputMeta();
    }

    function backspaceAtCursor() {
        const input = el.mathInput;
        if (!input) return;
        const start = input.selectionStart || 0;
        const end = input.selectionEnd || 0;
        const value = input.value;

        if (start !== end) {
            input.value = value.substring(0, start) + value.substring(end);
            input.setSelectionRange(start, start);
        } else if (start > 0) {
            input.value = value.substring(0, start - 1) + value.substring(end);
            input.setSelectionRange(start - 1, start - 1);
        }
        input.focus();
        updateInputMeta();
    }

    // Keyboard matematika: "label:sisipan", spasi memisahkan tombol
    const KEYS = {
        "123": "7 8 9 ÷ ( ) 4 5 6 × x y 1 2 3 − x²:² xⁿ:^( 0 . = + √:√( π",
        "f(x)": "f(x)= g(x)= x y = ; sin:sin( cos:cos( tan:tan( ln:ln( log:log( √:√( asin:asin( acos:acos( atan:atan( eˣ:exp( |x|:abs( e:E ( ) xⁿ:^( , π +",
        "∫ d/dx": "d/dx:diff( ∫:integrate( lim:limit( expand:expand( simplify:factor( xⁿ:^( x y ( ) , = + − × ÷ π ∞ 0 1 2 √:√( sin:sin( cos:cos(",
        "abc": "x y z t a b c d k m n p q r s u v w ( ) , ; = f(x)="
    };
    const kbd = document.getElementById("keyboard");

    function renderKeys(name) {
        const tabs = Object.keys(KEYS).map(function (t) {
            return '<button type="button" class="pad-tab' + (t === name ? " active" : "") + '" data-pad="' + t + '">' + t + "</button>";
        }).join("");
        const keys = KEYS[name].split(" ").map(function (k) {
            const p = k.length > 1 && k.indexOf(":") > 0 ? k.split(":") : [k, k];
            return '<button type="button" class="sym-btn" data-insert="' + p[1] + '">' + p[0] + "</button>";
        }).join("");
        kbd.innerHTML = '<div class="pad-tabs">' + tabs + '<button type="button" class="pad-tab" data-action="close" aria-label="Close keyboard">▼</button></div>' +
            '<div class="symbol-pad">' + keys + '</div><div class="kb-bottom">' +
            '<button type="button" class="sym-btn" data-action="left">◀</button><button type="button" class="sym-btn" data-action="right">▶</button>' +
            '<button type="button" class="sym-btn sym-danger" data-action="backspace">⌫</button><button type="button" class="sym-btn sym-go" data-action="solve">Solve</button></div>';
    }

    function openKeyboard() {
        kbd.classList.add("open");
        document.body.classList.add("kb-open");
    }

    function closeKeyboard() {
        kbd.classList.remove("open");
        document.body.classList.remove("kb-open");
        el.mathInput.blur();
    }

    // Dipanggil tombol Back Android
    window.handleBack = function () {
        if (!el.confirmModal.classList.contains("hidden")) { closeConfirm(); return true; }
        if (kbd.classList.contains("open")) { closeKeyboard(); return true; }
        return false;
    };

    function bindKeyboard() {
        renderKeys("123");
        // Cegah keyboard merebut fokus dari kotak input
        kbd.addEventListener("pointerdown", function (e) { e.preventDefault(); });
        kbd.addEventListener("click", function (e) {
            const b = e.target.closest("button");
            if (!b) return;
            const action = b.dataset.action, input = el.mathInput;
            if (b.dataset.pad) renderKeys(b.dataset.pad);
            else if (action === "close") closeKeyboard();
            else if (action === "backspace") backspaceAtCursor();
            else if (action === "solve") solveExpression();
            else if (action === "left" || action === "right") {
                const pos = Math.max(0, input.selectionStart + (action === "left" ? -1 : 1));
                input.focus();
                input.setSelectionRange(pos, pos);
            } else if (input.value.length + b.dataset.insert.length <= 512) insertAtCursor(b.dataset.insert);
        });
        el.mathInput.addEventListener("focus", openKeyboard);
        el.mathInput.addEventListener("click", openKeyboard);
    }

    function toLatex(text) {
        let s = toEngine(text).replace(/\^\(([^()]*)\)/g, "^{$1}")
            .replace(/\^(\d+)/g, "^{$1}")
            .replace(/\*/g, "\\cdot ")
            .replace(/;/g, ";\\quad ")
            .replace(/\bpi\b/g, "\\pi ")
            .replace(/\boo\b/g, "\\infty ")
            .replace(/sqrt/g, "\\surd ")
            .replace(/\b(sin|cos|tan|ln|log|exp)\b/g, "\\$1 ")
            .replace(/\b(asin|acos|atan|abs|diff|integrate|limit|expand|factor)\b/g, "\\operatorname{$1}");
        return s;
    }

    function updateInputMeta() {
        const value = el.mathInput ? el.mathInput.value : "";
        if (el.charCounter) {
            el.charCounter.textContent = value.length + "/512";
        }

        const previewEnabled = el.toggleLivePreview ? el.toggleLivePreview.checked : true;
        if (!previewEnabled || !value.trim()) {
            if (el.livePreviewBox) el.livePreviewBox.classList.add("hidden");
            return;
        }

        if (el.livePreviewBox && el.livePreviewContent) {
            el.livePreviewBox.classList.remove("hidden");
            renderMathToElement(el.livePreviewContent, toLatex(value), value);
        }
    }

    function setLoading(isLoading) {
        if (el.loadingCard) el.loadingCard.classList.toggle("hidden", !isLoading);
        if (el.solveSpinner) el.solveSpinner.classList.toggle("hidden", !isLoading);
        if (el.solveBtnText) el.solveBtnText.textContent = isLoading ? "Solving..." : "Solve";
        if (el.btnSolve) el.btnSolve.disabled = isLoading;
    }

    function hideError() {
        if (el.errorCard) el.errorCard.classList.add("hidden");
    }

    function showError(message) {
        setLoading(false);
        if (el.resultCard) el.resultCard.classList.add("hidden");
        if (el.stepsCard) el.stepsCard.classList.add("hidden");
        if (el.errorCard && el.errorMessage) {
            el.errorMessage.textContent = message || "An unknown error occurred.";
            el.errorCard.classList.remove("hidden");
        }
    }

    function loadHistory() {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.history);
            const parsed = raw ? JSON.parse(raw) : [];
            historyItems = Array.isArray(parsed) ? parsed : [];
        } catch (err) {
            historyItems = [];
        }
    }

    function saveHistory() {
        try {
            localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(historyItems.slice(0, MAX_HISTORY)));
        } catch (err) {}
    }

    function addToHistory(entry) {
        const autoSave = el.toggleAutoHistory ? el.toggleAutoHistory.checked : true;
        if (!autoSave) return;

        historyItems = historyItems.filter(function (item) {
            return item.input !== entry.input;
        });

        historyItems.unshift({
            input: entry.input,
            result: entry.result,
            latex: entry.latex,
            time: new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })
        });

        if (historyItems.length > MAX_HISTORY) {
            historyItems = historyItems.slice(0, MAX_HISTORY);
        }
        saveHistory();
    }

    function renderHistory(filterText) {
        if (!el.historyList) return;
        const query = (filterText || "").trim().toLowerCase();
        const filtered = historyItems.filter(function (item) {
            if (!query) return true;
            return (
                item.input.toLowerCase().indexOf(query) !== -1 ||
                item.result.toLowerCase().indexOf(query) !== -1
            );
        });

        el.historyList.innerHTML = "";
        if (filtered.length === 0) {
            const emptyLi = document.createElement("li");
            emptyLi.className = "history-empty";
            emptyLi.textContent = query ? "No matching history." : "No saved calculations yet.";
            el.historyList.appendChild(emptyLi);
            return;
        }

        filtered.forEach(function (item) {
            const li = document.createElement("li");
            li.className = "history-item";

            const exprDiv = document.createElement("div");
            exprDiv.style.fontWeight = "700";
            exprDiv.style.fontSize = "0.92rem";
            exprDiv.textContent = pretty(item.input);

            const resDiv = document.createElement("div");
            resDiv.style.fontSize = "0.82rem";
            resDiv.style.color = "var(--text-secondary)";
            resDiv.style.marginTop = "4px";
            resDiv.textContent = "= " + pretty(item.result) + " (" + item.time + ")";

            li.appendChild(exprDiv);
            li.appendChild(resDiv);

            li.addEventListener("click", function () {
                if (el.mathInput) {
                    el.mathInput.value = item.input;
                    updateInputMeta();
                }
                switchTab("solver");
                solveExpression();
            });

            el.historyList.appendChild(li);
        });
    }

    function copyText(text, successMsg) {
        if (!text) {
            showToast("Nothing to copy.");
            return;
        }
        if (hasBridge() && typeof window.AndroidMath.copyToClipboard === "function") {
            const ok = window.AndroidMath.copyToClipboard(text);
            showToast(ok ? successMsg : "Copy failed.");
            return;
        }
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            navigator.clipboard.writeText(text).then(function () {
                showToast(successMsg);
            }).catch(function () {
                showToast("Copy failed.");
            });
            return;
        }
        showToast("Clipboard unavailable.");
    }

    function checkEngineStatus() {
        if (!hasBridge()) {
            if (el.engineStatus) el.engineStatus.textContent = "Browser Preview";
            if (el.settingsEngineInfo) el.settingsEngineInfo.textContent = "Engine: Browser Preview (no Android bridge)";
            if (el.engineStatusDot) {
                el.engineStatusDot.className = "status-dot status-loading";
            }
            return;
        }

        try {
            const raw = window.AndroidMath.getEngineStatus();
            const data = JSON.parse(raw);
            if (el.engineStatus) el.engineStatus.textContent = data.status;
            if (el.settingsEngineInfo) el.settingsEngineInfo.textContent = "Engine: " + data.status;
            if (el.engineStatusDot) {
                el.engineStatusDot.className = data.loaded
                    ? "status-dot status-online"
                    : "status-dot status-error";
            }
        } catch (err) {
            if (el.engineStatus) el.engineStatus.textContent = "Status unavailable";
            if (el.engineStatusDot) el.engineStatusDot.className = "status-dot status-error";
        }
    }

    window.onMathResult = function (data) {
        setLoading(false);
        if (!data || !data.success) {
            showError(data && data.error ? data.error : "Could not solve the expression.");
            return;
        }

        lastResult = data;
        hideError();

        if (el.resultCard) el.resultCard.classList.remove("hidden");
        if (el.execTime) el.execTime.textContent = (data.executionTimeMs || 0) + " ms";
        if (el.cacheBadge) el.cacheBadge.classList.toggle("hidden", !data.fromCache);
        if (el.normalizedOutput) el.normalizedOutput.textContent = pretty(data.normalizedInput || data.originalInput);
        if (el.plainOutput) el.plainOutput.textContent = pretty(data.result);
        renderMathToElement(el.latexOutput, data.latex, data.result);

        if (Array.isArray(data.steps) && data.steps.length > 0 && el.stepsCard && el.stepsList) {
            el.stepsList.innerHTML = "";
            data.steps.forEach(function (stepText) {
                const li = document.createElement("li");
                li.textContent = pretty(stepText);
                el.stepsList.appendChild(li);
            });
            if (el.stepsCount) el.stepsCount.textContent = data.steps.length + " steps";
            el.stepsCard.classList.remove("hidden");
        } else if (el.stepsCard) {
            el.stepsCard.classList.add("hidden");
        }

        addToHistory({
            input: data.originalInput || "",
            result: data.result || "",
            latex: data.latex || ""
        });
    };

    function solveExpression() {
        const expr = el.mathInput ? toEngine(el.mathInput.value.trim()) : "";
        if (!expr) {
            showError("Enter a math expression first.");
            return;
        }

        closeKeyboard();
        hideError();
        setLoading(true);

        if (hasBridge() && typeof window.AndroidMath.solveAsync === "function") {
            window.AndroidMath.solveAsync(expr, "onMathResult");
            return;
        }

        setTimeout(function () {
            window.onMathResult({
                success: true,
                originalInput: expr,
                normalizedInput: expr.replace(/\s+/g, ""),
                result: expr,
                latex: expr.replace(/\*/g, "\\cdot "),
                error: "",
                executionTimeMs: 1,
                fromCache: false,
                steps: []
            });
        }, 200);
    }

    function loadPreferences() {
        try {
            const savedTheme = localStorage.getItem(STORAGE_KEYS.theme) || THEMES[0];
            applyTheme(savedTheme);

            const savedAutoHistory = localStorage.getItem(STORAGE_KEYS.autoHistory);
            if (el.toggleAutoHistory && savedAutoHistory !== null) {
                el.toggleAutoHistory.checked = savedAutoHistory === "true";
            }

            const savedLivePreview = localStorage.getItem(STORAGE_KEYS.livePreview);
            if (el.toggleLivePreview && savedLivePreview !== null) {
                el.toggleLivePreview.checked = savedLivePreview === "true";
            }
        } catch (err) {
            applyTheme(THEMES[0]);
        }
    }

    function bindEvents() {
        if (el.btnQuickTheme) {
            el.btnQuickTheme.addEventListener("click", cycleTheme);
        }

        document.querySelectorAll(".theme-option").forEach(function (btn) {
            btn.addEventListener("click", function () {
                const chosen = btn.getAttribute("data-set-theme");
                applyTheme(chosen);
                showToast("Theme: " + chosen);
            });
        });

        document.querySelectorAll(".nav-btn").forEach(function (btn) {
            btn.addEventListener("click", function () {
                switchTab(btn.getAttribute("data-tab"));
            });
        });

        document.querySelectorAll(".chip-btn").forEach(function (chip) {
            chip.addEventListener("click", function () {
                const example = chip.getAttribute("data-example");
                if (el.mathInput && example) {
                    el.mathInput.value = example;
                    updateInputMeta();
                    solveExpression();
                }
            });
        });

        if (el.mathInput) {
            el.mathInput.addEventListener("input", updateInputMeta);
            el.mathInput.addEventListener("keydown", function (e) {
                if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    solveExpression();
                }
            });
        }

        if (el.btnPaste) {
            el.btnPaste.addEventListener("click", function () {
                if (hasBridge() && window.AndroidMath.readClipboard) {
                    const txt = window.AndroidMath.readClipboard();
                    if (txt) { el.mathInput.value = txt.slice(0, 512); updateInputMeta(); }
                    showToast(txt ? "Pasted." : "Clipboard is empty.");
                    return;
                }
                if (navigator.clipboard && typeof navigator.clipboard.readText === "function") {
                    navigator.clipboard.readText().then(function (txt) {
                        if (el.mathInput && txt) {
                            el.mathInput.value = txt;
                            updateInputMeta();
                            showToast("Pasted.");
                        }
                    }).catch(function () {
                        showToast("Clipboard permission denied.");
                    });
                } else {
                    showToast("Long-press to paste.");
                }
            });
        }

        if (el.btnClear) {
            el.btnClear.addEventListener("click", function () {
                if (el.mathInput) {
                    el.mathInput.value = "";
                    el.mathInput.focus();
                }
                hideError();
                if (el.resultCard) el.resultCard.classList.add("hidden");
                if (el.stepsCard) el.stepsCard.classList.add("hidden");
                updateInputMeta();
            });
        }

        if (el.btnSolve) {
            el.btnSolve.addEventListener("click", solveExpression);
        }

        if (el.btnDismissError) {
            el.btnDismissError.addEventListener("click", hideError);
        }

        if (el.btnCopyResult) {
            el.btnCopyResult.addEventListener("click", function () {
                copyText(lastResult ? pretty(lastResult.result) : "", "Result copied.");
            });
        }

        if (el.btnCopyLatex) {
            el.btnCopyLatex.addEventListener("click", function () {
                copyText(lastResult ? lastResult.latex : "", "LaTeX copied.");
            });
        }

        if (el.btnReuseResult) {
            el.btnReuseResult.addEventListener("click", function () {
                if (lastResult && lastResult.result && el.mathInput) {
                    el.mathInput.value = reusable(lastResult.result);
                    updateInputMeta();
                    el.mathInput.focus();
                    showToast("Result added to input.");
                }
            });
        }

        if (el.historySearch) {
            el.historySearch.addEventListener("input", function () {
                renderHistory(el.historySearch.value);
            });
        }

        if (el.btnClearHistory) {
            el.btnClearHistory.addEventListener("click", function () {
                openConfirm(
                    "Clear History",
                    "All local history will be permanently deleted. Continue?",
                    function () {
                        historyItems = [];
                        saveHistory();
                        renderHistory("");
                        showToast("History cleared.");
                    }
                );
            });
        }

        if (el.toggleAutoHistory) {
            el.toggleAutoHistory.addEventListener("change", function () {
                try {
                    localStorage.setItem(STORAGE_KEYS.autoHistory, String(el.toggleAutoHistory.checked));
                } catch (err) {}
            });
        }

        if (el.toggleLivePreview) {
            el.toggleLivePreview.addEventListener("change", function () {
                try {
                    localStorage.setItem(STORAGE_KEYS.livePreview, String(el.toggleLivePreview.checked));
                } catch (err) {}
                updateInputMeta();
            });
        }

        if (el.btnClearCache) {
            el.btnClearCache.addEventListener("click", function () {
                if (hasBridge() && typeof window.AndroidMath.clearCache === "function") {
                    const ok = window.AndroidMath.clearCache();
                    showToast(ok ? "Engine cache cleared." : "Could not clear cache.");
                } else {
                    showToast("Cache cleared (browser mode).");
                }
            });
        }

        if (el.modalCancel) {
            el.modalCancel.addEventListener("click", closeConfirm);
        }

        if (el.modalConfirm) {
            el.modalConfirm.addEventListener("click", function () {
                const fn = modalCallback;
                closeConfirm();
                if (typeof fn === "function") fn();
            });
        }

        if (el.confirmModal) {
            el.confirmModal.addEventListener("click", function (e) {
                if (e.target === el.confirmModal) closeConfirm();
            });
        }
    }

    function init() {
        loadPreferences();
        loadHistory();
        bindEvents();
        bindKeyboard();
        bindGestures();
        updateInputMeta();
        checkEngineStatus();
        renderHistory("");
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();