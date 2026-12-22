#!/bin/bash
# Prints the GitHub release notes for a version: its section of CHANGELOG.md plus
# how to install. Fails when the changelog has no section for it.
# Usage: .github/release-notes.sh 1.0.5
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="$1"

# From "## X.Y.Z …" to the next "## ", without the heading.
NOTES=$(awk -v v="$VERSION" '
  /^## / { inside = (index($0, "## " v " ") == 1 || $0 == "## " v); next }
  inside { print }
' CHANGELOG.md)
if [[ -z "${NOTES//[[:space:]]/}" ]]; then
  echo "::error::No section for $VERSION in CHANGELOG.md" >&2
  exit 1
fi

cat <<END
$NOTES

---
**Install:** download the zip below, unpack it and drag MacSomeSpace to your Applications folder. You need macOS 13 or later on a Mac with Apple silicon (M1 or newer).

The app isn't notarized by Apple, so macOS refuses to open it the first time. Go to System Settings → Privacy & Security and click **Open Anyway**.
END
