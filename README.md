# NativeMath-Engine

![Platform](https://img.shields.io/badge/Platform-Android-3DDC84?style=flat-square&logo=android&logoColor=white)
![Language](https://img.shields.io/badge/Language-Kotlin%20%7C%20C%2B%2B17-7F52FF?style=flat-square&logo=kotlin&logoColor=white)
![Offline](https://img.shields.io/badge/Mode-100%25%20Offline-0F172A?style=flat-square)
![KaTeX](https://img.shields.io/badge/Renderer-KaTeX%20Local-06B6D4?style=flat-square)

**NativeMath-Engine** is a 100% offline Android symbolic math solver built with **Kotlin**, **C++ (SymEngine via JNI)**, and a local **WebView + KaTeX** interface. Zero cloud requests, zero `INTERNET` permission, pure on-device math.

---

## Highlights

- **100% Offline Architecture** — Runs completely on-device with no network permission required.
- **Native C++ Math Core** — Modular `ExpressionSolver` powered by SymEngine (with automatic stub-mode fallback before SymEngine is attached).
- **Rich Local UI** — Multi-tab WebView interface with real-time formula preview, layered math keypad, local history, and 3 modern themes (`glass-dark`, `soft-bubble`, `bento-clean`).
- **Crisp LaTeX Rendering** — Bundled local KaTeX assets and fonts for instant mathematical typesetting.
- **Async JNI Bridge** — Non-blocking coroutine execution via `MathBridge` with result caching and safe JSON responses.

---

## Project Structure

```text
NativeMath-Engine/
├── app/
│   ├── src/main/
│   │   ├── AndroidManifest.xml
│   │   ├── assets/web/
│   │   │   ├── index.html
│   │   │   ├── styles/
│   │   │   │   ├── themes.css
│   │   │   │   └── main.css
│   │   │   ├── scripts/app.js
│   │   │   └── katex/
│   │   ├── cpp/
│   │   │   ├── CMakeLists.txt
│   │   │   ├── native-lib.cpp
│   │   │   ├── solver/
│   │   │   │   ├── ExpressionSolver.h
│   │   │   │   └── ExpressionSolver.cpp
│   │   │   └── symengine/
│   │   ├── java/com/nativemath/engine/
│   │   │   ├── MainActivity.kt
│   │   │   └── engine/
│   │   │       ├── MathEngine.kt
│   │   │       └── MathBridge.kt
│   │   └── res/values/strings.xml
│   └── build.gradle.kts
├── build.gradle.kts
├── gradle.properties
├── settings.gradle.kts
├── .gitignore
└── README.md
```

---

## Quick Start

### 1. Clone the repository

```bash
git clone [https://github.com/](https://github.com/)<your-username>/NativeMath-Engine.git
cd NativeMath-Engine
```

### 2. Enable SymEngine (Optional)

By default, CMake compiles cleanly in **Stub Mode** so you can test the Kotlin, JNI, and WebView pipeline right away. To activate the full symbolic engine:

```bash
git clone --depth 1 [https://github.com/symengine/symengine.git](https://github.com/symengine/symengine.git) app/src/main/cpp/symengine
```

Once `app/src/main/cpp/symengine/CMakeLists.txt` is detected, CMake automatically enables `HAS_SYMENGINE=1` with `WITH_GMP=OFF`.

### 3. Build with Gradle

```bash
./gradlew assembleDebug
```

---

## Supported Expressions

```text
2*x + 5 = 15        # Algebraic equation solving
diff(x^3 + 2*x, x)  # Symbolic differentiation
expand((x + 3)^2)   # Algebraic expansion
factor(x^2 - 9)     # Factorization / simplification
sqrt(144) + 5^2     # Arithmetic & function evaluation
```

---

## Tech Stack

- **Android / App Shell** — Kotlin, Coroutines, AppCompat, AndroidX WebKit
- **Native Engine** — C++17, CMake 3.22.1, Android NDK, JNI, SymEngine
- **Frontend UI** — Vanilla HTML5, CSS3 (Glassmorphism + CSS Variables), Vanilla JS, Local KaTeX

---

## Roadmap

- [x] Core Kotlin ↔ JNI ↔ C++ bridge
- [x] Modular `ExpressionSolver` with auto-operation detection
- [x] Offline WebView UI with 3 themes & local KaTeX
- [x] Gradle & Manifest configuration
- [ ] GitHub Actions workflow for automated APK builds
- [ ] Extended step-by-step symbolic explanations
- [ ] Integral & limit solver integration

---

## License

Built for learning and offline mobile symbolic computation.
