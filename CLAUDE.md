Project knowledge lives in the wiki at `docs/` — read `docs/AGENTS.md` before working with it.

Versioning: the app version is `app/package.json` (semver, shown in the app footer and the .app bundle). The pre-commit hook in `.githooks/` raises the patch number on every commit that changes the app, so a fix needs nothing extra. For a new feature, run `npm version minor --no-git-tag-version` in `app/` before committing. Each clone turns the hook on with `git config core.hooksPath .githooks`.
