# SymEngine Native Integration (`NativeMath-Engine`)

This directory is reserved for the **source code** or **prebuilt static libraries** of [SymEngine](https://github.com/symengine/symengine), a fast C++ symbolic manipulation library integrated into the Android NDK build pipeline via `app/src/main/cpp/CMakeLists.txt`.

---

## Current Status: Stub Mode

When this directory contains only `README.md` (and no `CMakeLists.txt` or prebuilt `.a` artifacts), the root native build script (`app/src/main/cpp/CMakeLists.txt`) automatically falls back to **Stub Mode**.

- **Purpose:** Allows the Android project to compile cleanly without native symbolic dependencies so you can test the **Kotlin ↔ JNI ↔ WebView** bridge and UI layer independently.
- **Behavior:** Symbolic evaluation calls return placeholder/stub responses until SymEngine is populated and `HAS_SYMENGINE` evaluates to `1`.

---

## Prerequisites (Linux / Ubuntu / Debian)

Before building SymEngine from source or cross-compiling for Android ABIs, install the required build tools on your Linux environment:

```bash
sudo apt update
sudo apt install -y git cmake ninja-build build-essential
```

Ensure you also have the **Android NDK** installed (either via Android Studio SDK Manager or standalone command-line tools) and know its path (e.g., `$HOME/Android/Sdk/ndk/<version>`).

---

## Integration Options

Choose **Option A** for straightforward source-level builds (ideal for CI/CD pipelines like GitHub Actions), or **Option B** if you want faster incremental Android builds locally by compiling `.a` archives once.

### Option A — Build Directly from Source (Recommended for CI/CD)

Clone the official SymEngine repository directly into this directory from the root of `NativeMath-Engine` (remove or overwrite this placeholder folder first if cloning directly into the target path):

```bash
rm -rf app/src/main/cpp/symengine
git clone --depth 1 https://github.com/symengine/symengine.git app/src/main/cpp/symengine
```

Once `app/src/main/cpp/symengine/CMakeLists.txt` is present, the Android CMake configuration automatically enables:
- `HAS_SYMENGINE=1`
- `WITH_GMP=OFF` *(or `INTEGER_CLASS=boostmp` if Boost multiprecision is configured, avoiding heavy external GMP cross-compilation on Android)*
- `BUILD_TESTS=OFF` & `BUILD_BENCHMARKS=OFF` *(reduces build time and binary footprint)*

---

### Option B — Cross-Compile Prebuilt Static Libraries (`.a`)

If you prefer precompiling SymEngine for specific Android ABIs so Gradle does not rebuild the entire C++ library on every clean build:

#### 1. Clone SymEngine to a temporary build workspace
```bash
git clone --depth 1 https://github.com/symengine/symengine.git /tmp/symengine-src
```

#### 2. Set your Android NDK path
```bash
export ANDROID_NDK=/path/to/your/android-ndk
```

#### 3. Cross-compile for `arm64-v8a` (64-bit ARM — Modern Devices)
```bash
cmake -S /tmp/symengine-src -B /tmp/build-arm64 \
  -G Ninja \
  -DCMAKE_TOOLCHAIN_FILE="$ANDROID_NDK/build/cmake/android.toolchain.cmake" \
  -DANDROID_ABI=arm64-v8a \
  -DANDROID_PLATFORM=android-24 \
  -DCMAKE_BUILD_TYPE=Release \
  -DBUILD_SHARED_LIBS=OFF \
  -DBUILD_TESTS=OFF \
  -DBUILD_BENCHMARKS=OFF \
  -DWITH_GMP=OFF \
  -DWITH_SYMENGINE_THREAD_SAFE=ON

cmake --build /tmp/build-arm64 -j$(nproc)
```

*(Optional)* Repeat the step above with `-DANDROID_ABI=armeabi-v7a` and `-B /tmp/build-armv7` if you need 32-bit ARM support.

#### 4. Copy Headers and Static Libraries into This Directory
Stage the compiled `libsymengine.a` binaries and generated/public headers (`symengine/` and `symengine_config.h` from the build directory) into the following layout:

```text
app/src/main/cpp/symengine/
├── README.md
├── include/
│   └── symengine/
│       ├── symengine_config.h
│       └── ... (all public SymEngine headers)
└── libs/
    ├── arm64-v8a/
    │   └── libsymengine.a
    └── armeabi-v7a/
        └── libsymengine.a
```

---

## Recommended CMake Flags Reference for Android

When configuring SymEngine for mobile targets, these CMake options keep binary size small and avoid desktop-only dependencies:

| CMake Flag | Recommended Value | Reason |
| :--- | :--- | :--- |
| `BUILD_SHARED_LIBS` | `OFF` | Produces `libsymengine.a` to link cleanly into your single JNI `.so` library. |
| `BUILD_TESTS` | `OFF` | Skips building unit test executables. |
| `BUILD_BENCHMARKS` | `OFF` | Skips benchmark suites. |
| `WITH_BFD` | `OFF` | Avoids Linux `binutils-dev` dependency not available on Android. |
| `WITH_SYMENGINE_THREAD_SAFE` | `ON` | Ensures safe concurrent symbolic evaluations across Kotlin coroutines/threads. |
| `CMAKE_BUILD_TYPE` | `Release` | Enables `-O3` compiler optimizations and disables heavy debug assertions. |

---

## Repository & GitHub Workflow Notes

- **Do not upload SymEngine source files manually via the GitHub Web UI.** Uploading hundreds of C++ source files through the browser is error-prone and bloats commit history.
- **For GitHub Actions (`ubuntu-latest`):** Add a step in your `.github/workflows/*.yml` file before `./gradlew assembleDebug` (or `assembleRelease`) to clone SymEngine directly into `app/src/main/cpp/symengine`.
- **Git Submodule Alternative:** If you want version-pinned tracking without committing third-party source code directly, run:
  ```bash
  git submodule add https://github.com/symengine/symengine.git app/src/main/cpp/symengine
  ```
