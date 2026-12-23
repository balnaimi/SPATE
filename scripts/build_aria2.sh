#!/usr/bin/env bash
# Prepare the bundled aria2c engine at ./resources/aria2c for the AppImage.
#
# Debian ships aria2c as a thin wrapper that dlopens libaria2.so.0, so we bundle
# the shared library alongside it AND every non-system shared library it needs.
# The app sets LD_LIBRARY_PATH to that folder at runtime, making the engine
# self-contained across distributions.
#
# If aria2c is missing, the script installs it with the distribution's package
# manager: apt, dnf, pacman, or zypper. The release workflow still builds on
# Ubuntu; the resulting bundle is what is attached to GitHub releases.
#
# Usage: ./scripts/build_aria2.sh [output-dir]
set -euo pipefail

OUT_DIR="${1:-$PWD/resources}"

echo "==> Preparing self-contained aria2c engine"
SUDO=""
if [ "$(id -u)" -ne 0 ]; then
  SUDO="sudo"
fi
install_aria2() {
  if command -v apt-get >/dev/null 2>&1; then
    export DEBIAN_FRONTEND=noninteractive
    $SUDO apt-get update
    $SUDO apt-get install -y --no-install-recommends aria2
  elif command -v dnf5 >/dev/null 2>&1; then
    $SUDO dnf5 install -y aria2
  elif command -v dnf >/dev/null 2>&1; then
    $SUDO dnf install -y aria2
  elif command -v pacman >/dev/null 2>&1; then
    $SUDO pacman -S --needed --noconfirm aria2
  elif command -v zypper >/dev/null 2>&1; then
    $SUDO zypper --non-interactive install aria2
  else
    echo "aria2c is missing and no supported package manager was found." >&2
    echo "Install aria2, then re-run this script." >&2
    exit 1
  fi
}

if ! command -v aria2c >/dev/null 2>&1; then
  install_aria2
fi

mkdir -p "$OUT_DIR"

BIN="$(command -v aria2c)"
cp "$BIN" "$OUT_DIR/aria2c"
chmod +x "$OUT_DIR/aria2c"

# Bundle the aria2 shared library the wrapper needs.
LIBARIA2="$(ldd "$BIN" | awk '/libaria2/{print $3; exit}')"
if [ -n "$LIBARIA2" ] && [ -f "$LIBARIA2" ]; then
  cp -L "$LIBARIA2" "$OUT_DIR/libaria2.so.0"
fi

# Copy every resolved shared library except glibc core, the dynamic loader and
# the GCC runtime (those must always come from the host system).
LD_LIBRARY_PATH="$OUT_DIR" ldd "$OUT_DIR/aria2c" 2>/dev/null \
  | awk '/=> \//{print $3}' | sort -u \
  | while read -r lib; do
      base="$(basename "$lib")"
      case "$base" in
        libc.so*|libm.so*|libpthread.so*|libdl.so*|librt.so*|libresolv.so*|libnsl.so*|libutil.so*|libcrypt.so*|libnss_*|ld-linux*|libgcc_s.so*|libstdc++.so*) continue ;;
      esac
      # Skip files already inside OUT_DIR (e.g. the libaria2 we just copied).
      [ "$lib" = "$OUT_DIR/$base" ] && continue
      cp -L "$lib" "$OUT_DIR/$base"
    done

echo "==> Bundled files:"
ls -la "$OUT_DIR"
echo "==> Smoke test (isolated LD_LIBRARY_PATH):"
LD_LIBRARY_PATH="$OUT_DIR" "$OUT_DIR/aria2c" --version | head -3
