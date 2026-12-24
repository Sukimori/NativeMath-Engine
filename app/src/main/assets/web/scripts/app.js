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
        showToast("Tema diubah: " + nextTheme);
    }

    function switchTab(tabName) {
        const navButtons = document.querySelectorAll(".nav-btn");
        navButtons.forEach(function (btn) {
            const isActive = btn.getAttribute("data-tab") === tabName;
            btn.classList.toggle("active", isActive);
            btn.setAttribute("aria-selected", isActive ? "true" : "false");
        });

        const views = document.querySelectorAll(".tab-view");
        views.forEach(function (view) {
            view.classList.toggle("active", view.id === "view-" + tabName);
        });

        if (tabName === "history") {
            renderHistory(el.historySearch ? el.historySearch.value : "");
        }
    }

    function switchPadTab(padName) {
        const tabs = document.querySelectorAll(".pad-tab");
        tabs.forEach(function (tab) {
            const isActive = tab.getAttribute("data-pad") === padName;
            tab.classList.toggle("active", isActive);
            tab.setAttribute("aria-selected", isActive ? "true" : "false");
        });

        const pads = document.querySelectorAll(".symbol-pad");
        pads.forEach(function (pad) {
            pad.classList.toggle("active", pad.id === "pad-" + padName);
        });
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
            const formatted = value
                .replace(/\*/g, "\\cdot ")
                .replace(/pi/g, "\\pi ")
                .replace(/sqrt\(/g, "\\sqrt{");
            renderMathToElement(el.livePreviewContent, formatted, value);
        }
    }

    function setLoading(isLoading) {
        if (el.loadingCard) el.loadingCard.classList.toggle("hidden", !isLoading);
        if (el.solveSpinner) el.solveSpinner.classList.toggle("hidden", !isLoading);
        if (el.solveBtnText) el.solveBtnText.textContent = isLoading ? "Memproses..." : "Selesaikan";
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
            el.errorMessage.textContent = message || "Terjadi kesalahan yang tidak diketahui.";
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
            time: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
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
            emptyLi.textContent = query ? "Riwayat tidak ditemukan." : "Belum ada perhitungan tersimpan.";
            el.historyList.appendChild(emptyLi);
            return;
        }

        filtered.forEach(function (item) {
            const li = document.createElement("li");
            li.className = "history-item";

            const exprDiv = document.createElement("div");
            exprDiv.style.fontWeight = "700";
            exprDiv.style.fontSize = "0.92rem";
            exprDiv.textContent = item.input;

            const resDiv = document.createElement("div");
            resDiv.style.fontSize = "0.82rem";
            resDiv.style.color = "var(--text-secondary)";
            resDiv.style.marginTop = "4px";
            resDiv.textContent = "= " + item.result + " (" + item.time + ")";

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
            showToast("Tidak ada teks untuk disalin.");
            return;
        }
        if (hasBridge() && typeof window.AndroidMath.copyToClipboard === "function") {
            const ok = window.AndroidMath.copyToClipboard(text);
            showToast(ok ? successMsg : "Gagal menyalin.");
            return;
        }
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            navigator.clipboard.writeText(text).then(function () {
                showToast(successMsg);
            }).catch(function () {
                showToast("Gagal menyalin.");
            });
            return;
        }
        showToast("Clipboard tidak tersedia.");
    }

    function checkEngineStatus() {
        if (!hasBridge()) {
            if (el.engineStatus) el.engineStatus.textContent = "Mode Preview Browser";
            if (el.settingsEngineInfo) el.settingsEngineInfo.textContent = "Engine: Browser Preview (tanpa bridge Android)";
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
            if (el.engineStatus) el.engineStatus.textContent = "Status tidak terbaca";
            if (el.engineStatusDot) el.engineStatusDot.className = "status-dot status-error";
        }
    }

    window.onMathResult = function (data) {
        setLoading(false);
        if (!data || !data.success) {
            showError(data && data.error ? data.error : "Gagal menyelesaikan ekspresi.");
            return;
        }

        lastResult = data;
        hideError();

        if (el.resultCard) el.resultCard.classList.remove("hidden");
        if (el.execTime) el.execTime.textContent = (data.executionTimeMs || 0) + " ms";
        if (el.cacheBadge) el.cacheBadge.classList.toggle("hidden", !data.fromCache);
        if (el.normalizedOutput) el.normalizedOutput.textContent = data.normalizedInput || data.originalInput;
        if (el.plainOutput) el.plainOutput.textContent = data.result || "";
        renderMathToElement(el.latexOutput, data.latex, data.result);

        if (Array.isArray(data.steps) && data.steps.length > 0 && el.stepsCard && el.stepsList) {
            el.stepsList.innerHTML = "";
            data.steps.forEach(function (stepText) {
                const li = document.createElement("li");
                li.textContent = stepText;
                el.stepsList.appendChild(li);
            });
            if (el.stepsCount) el.stepsCount.textContent = data.steps.length + " langkah";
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
        const expr = el.mathInput ? el.mathInput.value.trim() : "";
        if (!expr) {
            showError("Masukkan ekspresi matematika terlebih dahulu.");
            return;
        }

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
                showToast("Tema aktif: " + chosen);
            });
        });

        document.querySelectorAll(".nav-btn").forEach(function (btn) {
            btn.addEventListener("click", function () {
                switchTab(btn.getAttribute("data-tab"));
            });
        });

        document.querySelectorAll(".pad-tab").forEach(function (tab) {
            tab.addEventListener("click", function () {
                switchPadTab(tab.getAttribute("data-pad"));
            });
        });

        document.querySelectorAll(".sym-btn").forEach(function (btn) {
            btn.addEventListener("click", function () {
                const action = btn.getAttribute("data-action");
                if (action === "backspace") {
                    backspaceAtCursor();
                } else {
                    const insertVal = btn.getAttribute("data-insert");
                    if (insertVal !== null) insertAtCursor(insertVal);
                }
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
                if (navigator.clipboard && typeof navigator.clipboard.readText === "function") {
                    navigator.clipboard.readText().then(function (txt) {
                        if (el.mathInput && txt) {
                            el.mathInput.value = txt;
                            updateInputMeta();
                            showToast("Teks ditempel.");
                        }
                    }).catch(function () {
                        showToast("Izin clipboard ditolak.");
                    });
                } else {
                    showToast("Gunakan tekan lama untuk menempel.");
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
                copyText(lastResult ? lastResult.result : "", "Hasil disalin.");
            });
        }

        if (el.btnCopyLatex) {
            el.btnCopyLatex.addEventListener("click", function () {
                copyText(lastResult ? lastResult.latex : "", "LaTeX disalin.");
            });
        }

        if (el.btnReuseResult) {
            el.btnReuseResult.addEventListener("click", function () {
                if (lastResult && lastResult.result && el.mathInput) {
                    el.mathInput.value = lastResult.result;
                    updateInputMeta();
                    el.mathInput.focus();
                    showToast("Hasil dimasukkan ke input.");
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
                    "Hapus Riwayat",
                    "Semua riwayat soal lokal akan dihapus permanen. Lanjutkan?",
                    function () {
                        historyItems = [];
                        saveHistory();
                        renderHistory("");
                        showToast("Riwayat dihapus.");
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
                    showToast(ok ? "Cache engine dibersihkan." : "Gagal membersihkan cache.");
                } else {
                    showToast("Cache dibersihkan (mode browser).");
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