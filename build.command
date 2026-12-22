#!/bin/zsh
# Builds dist/MacSomeSpace.app, a standalone app that needs neither Node nor Python
# to run. Double-click this file in Finder, or run ./build.command in Terminal.
#
# Needs, to build: Node.js 22.22+ and Python 3.9+ (Homebrew's are fine) and an
# internet connection the first time (npm packages and PyInstaller).
# Builds for this Mac's processor (Apple silicon or Intel) and signs ad hoc,
# which is enough to run it on this Mac.

set -euo pipefail

ROOT="${0:A:h}"
APP_SRC="$ROOT/app"
WORK="$APP_SRC/build"
OUT="$ROOT/dist"
PYINSTALLER_VERSION="6.22.3"

# Finder starts .command files with a short PATH; add the usual install places.
# Not on GitHub Actions, where the workflow picks Node and Python: Homebrew's Python
# there only runs on the runner's macOS version or newer, and it gets bundled.
if [[ -z "${CI:-}" ]]; then
  export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
fi

step() { print -P "\n%F{blue}==>%f %B$1%b" }
fail() { print -P "\n%F{red}Build failed:%f $1"; exit 1 }
trap 'code=$?; (( code )) && print -P "\n%F{red}Build failed%f (exit $code); see the messages above."' EXIT

command -v node >/dev/null || fail "Node.js not found. Install it with 'brew install node' or from nodejs.org."
PYTHON="${MSS_PYTHON:-$(command -v python3 || true)}"
[[ -n "$PYTHON" ]] || fail "Python 3 not found. Install it with 'brew install python'."
"$PYTHON" -c 'import sys; sys.exit(sys.version_info < (3, 9))' || fail "Python 3.9 or newer is needed ($PYTHON is older)."

case "$(uname -m)" in
  arm64) ARCH=arm64 ;;
  x86_64) ARCH=x64 ;;
  *) fail "Unsupported processor: $(uname -m)" ;;
esac

cd "$APP_SRC"

step "Installing JavaScript packages"
npm ci --no-audit --no-fund

step "Checking types and building the app"
npm run typecheck
npm run build

step "Building the scanner (Python, bundled with PyInstaller)"
VENV="$WORK/venv"
[[ -x "$VENV/bin/python" ]] || "$PYTHON" -m venv "$VENV"
"$VENV/bin/python" -m pip install --quiet --disable-pip-version-check "pyinstaller==$PYINSTALLER_VERSION"
"$VENV/bin/pyinstaller" --noconfirm --clean --log-level WARN --onedir --name scanner \
  --distpath "$WORK/pyi-dist" --workpath "$WORK/pyi-work" --specpath "$WORK" \
  "$APP_SRC/backend/scanner.py"
SCANNER="$WORK/pyi-dist/scanner"
"$SCANNER/scanner" scan "$APP_SRC/backend" | tail -n 1 | grep -q '"type":"result"' \
  || fail "The bundled scanner did not work."

step "Packaging MacSomeSpace.app"
rm -rf "$WORK/package"
npx electron-packager . MacSomeSpace \
  --platform=darwin --arch="$ARCH" \
  --out="$WORK/package" --overwrite \
  --app-bundle-id=com.macsomespace.app \
  --app-category-type=public.app-category.utilities \
  --icon="$APP_SRC/resources/icon.icns" \
  --ignore='^/(node_modules|src|backend|build|resources|scripts|README\.md|tsconfig\.json|electron\.vite\.config\.ts|\.gitignore)($|/)'

mkdir -p "$OUT"
rm -rf "$OUT/MacSomeSpace.app"
ditto "$WORK/package/MacSomeSpace-darwin-$ARCH/MacSomeSpace.app" "$OUT/MacSomeSpace.app"
# Copied with ditto, not the packager's --extra-resource, so the Python
# framework's relative symlinks stay relative (codesign rejects absolute ones).
ditto "$SCANNER" "$OUT/MacSomeSpace.app/Contents/Resources/scanner"
# The licenses that have to travel with the app: its own, Electron's and Chromium's.
LICENSES="$OUT/MacSomeSpace.app/Contents/Resources/licenses"
mkdir -p "$LICENSES"
cp "$ROOT/LICENSE" "$LICENSES/MacSomeSpace.txt"
cp "$WORK/package/MacSomeSpace-darwin-$ARCH/LICENSE" "$LICENSES/Electron.txt"
cp "$WORK/package/MacSomeSpace-darwin-$ARCH/LICENSES.chromium.html" "$LICENSES/Chromium.html"

step "Signing for this Mac (ad hoc)"
codesign --force --deep --sign - "$OUT/MacSomeSpace.app"
codesign --verify --deep --strict "$OUT/MacSomeSpace.app"

print -P "\n%F{green}Done:%f $OUT/MacSomeSpace.app ($(du -sh "$OUT/MacSomeSpace.app" | cut -f1))"
print "Drag it to Applications to install it."
[[ -z "${CI:-}" && -z "${NO_REVEAL:-}" ]] && open -R "$OUT/MacSomeSpace.app"
exit 0
