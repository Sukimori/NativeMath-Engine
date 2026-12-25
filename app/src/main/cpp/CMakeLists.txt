# Versi minimum CMake yang mendukung CONFIGURE_DEPENDS dan Android NDK modern
cmake_minimum_required(VERSION 3.22.1)

# Nama project native
project("nativemath_engine" LANGUAGES CXX)

# Gunakan standar C++17 (stabil untuk Android NDK & SymEngine)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

# ==============================================================================
# 1. DETEKSI OTOMATIS FILE C++ (.cpp)
# CONFIGURE_DEPENDS membuat CMake otomatis membaca file .cpp baru yang kamu
# tambahkan tanpa harus mengedit file CMakeLists.txt ini lagi.
# ==============================================================================
file(GLOB_RECURSE SOLVER_SOURCES CONFIGURE_DEPENDS
    "${CMAKE_CURRENT_SOURCE_DIR}/solver/*.cpp"
    "${CMAKE_CURRENT_SOURCE_DIR}/utils/*.cpp"
)

# ==============================================================================
# 2. LIBRARY UTAMA (SHARED LIBRARY UNTUK JNI KOTLIN)
# Nama "nativemath_engine" nanti dipanggil di Kotlin dengan:
# System.loadLibrary("nativemath_engine")
# ==============================================================================
add_library(${PROJECT_NAME} SHARED
    native-lib.cpp
    ${SOLVER_SOURCES}
)

# ==============================================================================
# 3. INCLUDE HEADERS (.h / .hpp)
# Agar #include "ExpressionSolver.h" atau header lain langsung terbaca
# ==============================================================================
target_include_directories(${PROJECT_NAME} PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}
    ${CMAKE_CURRENT_SOURCE_DIR}/solver
    ${CMAKE_CURRENT_SOURCE_DIR}/utils
)

# ==============================================================================
# 4. INTEGRASI SYMENGINE (OFFLINE)
# Mendukung dua skenario:
# - Skenario A: Source code SymEngine ada di folder cpp/symengine/
# - Skenario B: Prebuilt library (.a / .so) ada di cpp/symengine/libs/<ABI>/
# Jika belum ada, build tetap jalan (mode stub) tanpa langsung error fatal.
# ==============================================================================
set(SYMENGINE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/symengine")

if(EXISTS "${SYMENGINE_DIR}/CMakeLists.txt")
    # Opsi A: Build langsung dari source code SymEngine
    set(BUILD_TESTS OFF CACHE BOOL "" FORCE)
    set(BUILD_BENCHMARKS OFF CACHE BOOL "" FORCE)
    set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)
    set(WITH_GMP OFF CACHE BOOL "" FORCE)
    set(INTEGER_CLASS "boostmp" CACHE STRING "" FORCE)

    # Boost (header-only) untuk integer_class boostmp
    if(DEFINED ENV{BOOST_INCLUDE})
        set(Boost_INCLUDE_DIR "$ENV{BOOST_INCLUDE}" CACHE PATH "" FORCE)
        set(Boost_NO_BOOST_CMAKE ON)
        include_directories(SYSTEM "$ENV{BOOST_INCLUDE}")
        include_directories("${CMAKE_CURRENT_BINARY_DIR}/symengine_build/symengine/utilities/teuchos")
        include_directories("${CMAKE_CURRENT_BINARY_DIR}/symengine_build/symengine/utilities/teuchos")
        include_directories(SYSTEM "$ENV{BOOST_INCLUDE}")
        include_directories("${CMAKE_CURRENT_BINARY_DIR}/symengine_build/symengine/utilities/teuchos")
        include_directories("${CMAKE_CURRENT_BINARY_DIR}/symengine_build/symengine/utilities/teuchos")
        list(APPEND CMAKE_FIND_ROOT_PATH "$ENV{BOOST_INCLUDE}")
    endif()

    add_subdirectory(${SYMENGINE_DIR} ${CMAKE_CURRENT_BINARY_DIR}/symengine_build)

    target_include_directories(${PROJECT_NAME} PRIVATE
        "${SYMENGINE_DIR}"
        "${CMAKE_CURRENT_BINARY_DIR}/symengine_build"
    )
    target_link_libraries(${PROJECT_NAME} PRIVATE symengine)
    target_compile_definitions(${PROJECT_NAME} PRIVATE HAS_SYMENGINE=1)
    message(STATUS "[NativeMath] SymEngine ditemukan (build dari source).")

elseif(EXISTS "${SYMENGINE_DIR}/libs/${ANDROID_ABI}/libsymengine.a")
    # Opsi B: Menggunakan prebuilt static library (.a) sesuai arsitektur HP (arm64-v8a, dll.)
    add_library(symengine_prebuilt STATIC IMPORTED)
    set_target_properties(symengine_prebuilt PROPERTIES
        IMPORTED_LOCATION "${SYMENGINE_DIR}/libs/${ANDROID_ABI}/libsymengine.a"
    )
    target_include_directories(${PROJECT_NAME} PRIVATE "${SYMENGINE_DIR}/include")
    target_link_libraries(${PROJECT_NAME} PRIVATE symengine_prebuilt)
    target_compile_definitions(${PROJECT_NAME} PRIVATE HAS_SYMENGINE=1)
    message(STATUS "[NativeMath] SymEngine ditemukan (prebuilt untuk ${ANDROID_ABI}).")

else()
    # Belum ada SymEngine: build JNI tetap sukses supaya bisa tes koneksi Kotlin <-> C++
    message(WARNING "[NativeMath] SymEngine belum ditemukan di ${SYMENGINE_DIR}. Build berjalan dalam mode tanpa SymEngine.")
endif()

# ==============================================================================
# 5. COMPILER FLAGS (Stabil & minim bug di Android)
# ==============================================================================
target_compile_options(${PROJECT_NAME} PRIVATE
    -Wall
    -Wextra
    -fexceptions
    -frtti
)

# ==============================================================================
# 6. LINK LIBRARY BAWAAN ANDROID NDK
# "log" dipakai untuk menampilkan log C++ di Logcat Android Studio
# ==============================================================================
find_library(log-lib log)
target_link_libraries(${PROJECT_NAME} PRIVATE
    ${log-lib}
)
