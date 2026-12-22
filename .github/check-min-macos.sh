#!/bin/bash
# Fails when anything in the bundled scanner needs a newer macOS than the app itself
# (LSMinimumSystemVersion). That happens when it's built with Homebrew's Python.
# Usage: .github/check-min-macos.sh dist/MacSomeSpace.app
set -euo pipefail
APP="$1/Contents"
MIN=$(/usr/libexec/PlistBuddy -c "Print LSMinimumSystemVersion" "$APP/Info.plist")
checked=0
bad=0
while IFS= read -r -d '' f; do
  needs=$(otool -l "$f" 2>/dev/null | awk '/minos|LC_VERSION_MIN_MACOSX/ { if ($1 == "minos") { print $2; exit } old = 1 } old && $1 == "version" { print $2; exit }') || true
  [[ -n "$needs" ]] || continue
  checked=$((checked + 1))
  if [[ "$(printf '%s\n' "$MIN" "$needs" | sort -V | tail -1)" != "$MIN" && "${needs%.0}" != "${MIN%.0}" ]]; then
    echo "::error::$(basename "$f") needs macOS $needs, but the app promises $MIN"
    bad=1
  fi
done < <(find "$APP/Resources/scanner" -type f \( -perm -100 -o -name '*.so' -o -name '*.dylib' \) -print0)
((checked > 0)) || { echo "::error::No binaries found in $APP/Resources/scanner"; exit 1; }
((bad == 0)) && echo "All $checked scanner binaries run on macOS $MIN or later."
exit $bad
