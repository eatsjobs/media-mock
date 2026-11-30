# Monorepo: bring media-mock-extension into media-mock

Status: draft, awaiting approval · 2026-11-30

## Intent

`media-mock-extension` (WXT browser extension, repo `eatsjobs/media-mock-extension`)
bundles the library's UMD build. Today it falls behind: it depends on
`@eatsjobs/media-mock` from npm (`^2.3.1` while the library is at 2.6.1), every
library release needs a hand-made "chore: update @eatsjobs/media-mock to X"
commit, and the extension is released by hand through a `workflow_dispatch`
workflow.

The goal is one repo where **every library release automatically produces an
extension release with the same version number, built from the same commit,
with no manual step.**

## Goals

- One repo, one pnpm workspace: `packages/media-mock` and `packages/browser-extension`.
- **One shared version** for both packages (changesets `fixed` group). Every
  release versions and tags both. *(Decided by Pasquale.)*
- The extension always builds against the library in the same commit
  (`workspace:*`), never against npm.
- The extension's GitHub Release (Chrome, Firefox, Safari, Safari‑iOS zips) is
  produced by the existing `release.yml` after changesets publishes. No manual
  trigger.
- The extension moves from npm to pnpm. *(Requested by Pasquale.)*
- The extension's git history (48 commits) is preserved.
- The extension becomes MIT-licensed, like the library. *(Decided by
  Pasquale.)*
- Pull-request CI covers the extension (type-check + Chrome/Firefox build), as
  its own repo's CI does today.

## Non-goals

- Store submission (Chrome Web Store, Firefox AMO, Mac/iOS App Store). Today the
  extension is only distributed as zips on GitHub Releases; that stays.
- The iOS Xcode project's own version (`MARKETING_VERSION = 1.0`) stays
  hand-managed.
- Adding a test runner to the extension.
- Any change to the library's public API or published tarball. No
  `MIGRATION.md` entry is needed.

## Anti-goals (failure even if it "works")

- Breaking npm trusted publishing (OIDC) or JSR publishing.
- Any difference in what `@eatsjobs/media-mock` publishes to npm (files,
  exports, types) caused by the move.
- An extension zip that bundles a different library build than the one tagged
  for that version.
- A library release whose extension release silently never appears. Chrome and
  Firefox build failures must fail the workflow visibly. Safari may stay
  best-effort (`continue-on-error`) as it is today.
- A partially failed release that can only be fixed by hand. Re-running the
  failed jobs must complete it.

## Accepted consequences

- Shared version: an extension-only change publishes a new library version to
  npm and JSR with no library changes in it. (Pasquale chose this knowingly.)
- The extension's version jumps from 1.2.3 to the library's line at the first
  release (e.g. 2.6.2 or 2.7.0). Browsers only need the version to increase,
  which it does.
- Release tags change format from `v2.6.1` to `@eatsjobs/media-mock@2.7.0` and
  `@eatsjobs/media-mock-browser-extension@2.7.0`, and there will be two GitHub
  Releases per version (one per package). That is what changesets does with
  more than one package. Old `v*` tags stay as they are.

## Constraints (verified)

- **Changesets never versions the workspace root.** `@manypkg/get-packages`
  only returns packages matched by `pnpm-workspace.yaml` globs once a
  `packages:` key exists. So the library cannot stay at the repo root: it must
  move to `packages/media-mock`.
- **`release.yml` keeps its filename.** npm's trusted-publisher entry is bound
  to repo + workflow filename.
- **Tags pushed with `GITHUB_TOKEN` don't trigger other workflows.** So the
  extension build must live in `release.yml`, not in a tag-triggered workflow
  (that would need a PAT).
- **Tag collision.** Both repos have `v1.0.0`, `v1.1.1`, `v1.2.0`, `v1.2.1`,
  `v1.2.2`. Imported extension tags must be renamed.
- **The extension's `wxt.config.ts` copies
  `node_modules/@eatsjobs/media-mock/dist/main.umd.js` when the config loads.**
  The library must be built before any extension command that loads the WXT
  config (`dev`, `build`, `prepare`).
- **Safari builds need a macOS runner.**
- **Local `main` is 21 commits behind `origin/main`.** Work starts from
  `origin/main` (library 2.6.1).
- Neither repo has open PRs or issues, so nothing gets stranded.

### Changesets behaviour, checked in a scratch workspace

With `fixed: [[lib, ext]]`, lib at 2.6.1, ext at 1.2.3 (private,
`workspace:*` dependency), `privatePackages: { version: true, tag: true }` and
one ext-only patch changeset:

- `changeset version` → **both packages at 2.6.2**.
- `changeset publish` → prints `New tag:  @x/ext@2.6.2` and
  `New tag:  @x/lib@2.6.2` and creates both git tags. `changesets/action` reads
  those `New tag:` lines to fill `publishedPackages` and create GitHub
  Releases, so the private extension gets its own release.

## Approaches considered

| Decision | Options | Chosen |
|---|---|---|
| Layout | (a) Library stays at root, extension in a subfolder. (b) Both under `packages/`. | **(b)**. (a) is impossible: changesets ignores the root package in a workspace. |
| Versioning | (a) Separate versions, every library release auto-patches the extension. (b) One shared version. | **(b)**, Pasquale's choice. (a) avoided empty library releases, but Pasquale prefers one number. |
| Importing the extension | (a) Rewrite its history into `packages/browser-extension/` with `git filter-repo` and merge it. (b) Copy files in as one commit. | **(a)**, my pick, not objected to. Keeps `git log`/`blame` once the old repo is archived. |
| Extension release wiring | (a) Extra jobs in `release.yml` after changesets publishes. (b) Separate workflow triggered by the extension's tag. | **(a)**. (b) needs a PAT because `GITHUB_TOKEN` tags don't trigger workflows. |

## Design

### Target layout

```
/                          workspace root, "private": true
├─ package.json            root scripts (delegate to packages), @changesets/cli
├─ pnpm-workspace.yaml     packages: [packages/*] + existing allowBuilds
├─ pnpm-lock.yaml          single lockfile for everything
├─ .changeset/             fixed group, privatePackages
├─ .github/workflows/      release.yml (same name), test-with-coverage.yml
├─ scripts/publish.mjs     moved here: changesets publish runs from the root
├─ README.md               short overview (see "Calls")
├─ CLAUDE.md               updated for the monorepo
├─ LICENSE                 copy, for GitHub's license detection
├─ docs/                   stays at root
└─ packages/
   ├─ media-mock/          lib/, tests/, src/, public/, index.html, package.json,
   │                       tsconfig*.json, tsdown.config.ts, vitest.config.ts,
   │                       biome.json, jsr.json, README.md, MIGRATION.md,
   │                       CHANGELOG.md, LICENSE
   └─ browser-extension/   the imported repo (minus npm/changesets/CI files),
                           plus an MIT LICENSE
```

### 1. Library move

- `git mv` everything library-specific into `packages/media-mock/` in one
  commit with no content changes, so `git log --follow` works.
- `packages/media-mock/package.json`: add
  `"repository": { …, "directory": "packages/media-mock" }`. The `changeset`,
  `version-packages` and `release` scripts and `@changesets/cli` move to the
  root `package.json`.
- `scripts/publish.mjs` moves to the root and reads
  `packages/media-mock/package.json` instead of `./package.json`.
- **The published tarball must not change.** Compare
  `npm pack --dry-run --json` file lists before and after the move.
- Delete the stray untracked `scripts/public/.DS_Store` directory.

### 2. Extension import (history-preserving)

Done on a fresh clone of `eatsjobs/media-mock-extension` in a scratch
directory, never on Pasquale's working copy (which has local Xcode state
changes):

1. `git filter-repo`:
   - `--to-subdirectory-filter packages/browser-extension`
   - drop every `xcuserdata/` path from all commits (per-user Xcode state)
   - `--tag-rename 'v:@eatsjobs/media-mock-browser-extension@'` (renames
     `v1.2.3` to `@eatsjobs/media-mock-browser-extension@1.2.3`, matching the
     tags changesets will make from now on)
2. In media-mock: add the rewritten clone as a temporary remote, fetch with
   tags, `git merge --allow-unrelated-histories`, remove the remote.
3. Follow-up commits (normal edits, not history rewrites):
   - delete `package-lock.json`, the extension's `.changeset/`, and its
     `.github/workflows/` (replaced by the root ones)
   - delete the stray generated `check/.wxt/tsconfig.json`
   - merge its `.gitignore` entries into the root `.gitignore`, plus
     `**/xcuserdata/`
   - **license the extension MIT, same as the library** *(decided by
     Pasquale)*: add `"license": "MIT"` to its `package.json` and a copy of
     the MIT `LICENSE` to `packages/browser-extension/`. Until now it had no licence
     at all, so this is a deliberate relicensing of the imported code.
   - keep its `CHANGELOG.md` (changesets keeps appending to it) and move its
     `CLAUDE.md` to `packages/browser-extension/CLAUDE.md` with npm commands updated to
     pnpm

### 3. Extension on pnpm

- `"@eatsjobs/media-mock": "workspace:*"` in the extension's `dependencies`.
- Drop `@changesets/cli` from the extension (it lives at the root now).
- Install from the root, so there is one `pnpm-lock.yaml`. pnpm's strict
  `node_modules` may expose undeclared ("phantom") dependencies. Declare
  whatever turns up.
- Build order: root `build` runs `pnpm -r build`, which goes in dependency
  order (library first). Extension commands run from the root build the library
  first (e.g. `dev:extension` = build library, then `wxt` in the extension).

### 4. Extension version display

`entrypoints/popup/components/VersionInfo.tsx` hardcodes
`EXTENSION_VERSION = '1.2.3'`, and the old workflow rewrote it with `sed`.
Replace it with `browser.runtime.getManifest().version`. WXT derives the
manifest version from `package.json`, so the popup can never show a stale
version and the `sed` step goes away. The popup's separate "media-mock version"
display (read from the library's `package.json`) stays as it is.

### 5. Changesets config (root `.changeset/config.json`)

Same as today, plus:

```json
"fixed": [["@eatsjobs/media-mock", "@eatsjobs/media-mock-browser-extension"]],
"privatePackages": { "version": true, "tag": true }
```

The extension package keeps its name and stays `"private": true`, so nothing
is ever published to npm for it.

The PR that does this migration includes one changeset (both packages,
`minor`). It explains the move, the extension's version jump and the new tag
format, so the first automated release documents itself.

### 6. Release workflow (`release.yml`, same filename)

Push to `main` and `workflow_dispatch`, as today. Jobs:

1. **`test`**: as today, run from the root against the library. In parallel,
   **`extension-check`**: install, build library, type-check extension, build
   Chrome + Firefox.
2. **`release`** (needs both): `changesets/action` as today, with
   `publish: pnpm release` (root script: build all, then `scripts/publish.mjs`).
   Exposes `published`, plus the extension's version taken from
   `publishedPackages`.
3. **JSR publish**: same step and same guard as today, run with
   `working-directory: packages/media-mock`.
4. **`extension-build`** (ubuntu, needs `release`, only if the extension was in
   `publishedPackages`): check out the extension's release tag, install, build
   library, build Chrome + Firefox, zip with today's file names
   (`@eatsjobs-media-mock-browser-extension-chrome-v<version>.zip`, …), upload
   as artifact. Fails the workflow on error.
5. **`extension-build-safari`** (macOS, same condition): Safari + Safari‑iOS
   zips. `continue-on-error: true` as today.
6. **`extension-release-assets`**: download the artifacts and run
   `gh release upload "@eatsjobs/media-mock-browser-extension@<version>" *.zip --clobber`
   onto the release `changesets/action` created. `--clobber` makes re-runs
   safe. Then mark the extension release as **Latest**
   (`gh release edit … --latest`). `changesets/action` creates both releases
   with no "latest" choice, so GitHub would otherwise flip between them. The
   extension's release is the one with downloads; the library ships through
   npm and JSR.

Re-running: if any extension job fails after npm has published, GitHub's
"Re-run failed jobs" repeats only the failed jobs, using the `release` job's
saved outputs.

### 7. Pull-request CI (`test-with-coverage.yml`)

- The existing library test matrix runs from the root against
  `packages/media-mock`.
- Codecov uploads must still find the coverage files at their new paths.
- New `extension` job: install, build library, type-check the extension, build
  Chrome + Firefox. No Safari on PRs (needs macOS, same as today).
- The `extension` job becomes a **required status check** in the "Protect main"
  ruleset (today only `test (22)` and `test (24)` are required). Otherwise a PR
  can merge a broken extension. `release` needs `extension-check`, so every
  npm/JSR release would then stay blocked until someone fixed it. Changing the
  ruleset is a repo setting, so it's listed under section 9.

### 8. Docs

- Root `CLAUDE.md`: monorepo layout, running everything from the root,
  `--filter` usage, the shared version, how an extension release happens. The
  library sections keep their content with updated paths (e.g.
  `packages/media-mock/lib/main.ts`).
- `packages/browser-extension/CLAUDE.md`: pnpm commands. Note that the library must be
  built first.
- Extension README: installation from GitHub Releases.

### 9. After merge (Pasquale, or me with explicit go-ahead)

- Archive `eatsjobs/media-mock-extension` on GitHub, with its README pointing to
  `packages/browser-extension` in this repo.
- Add the PR `extension` job to the "Protect main" ruleset's required checks.
- The first push to `main` after merge opens the release PR. Merging it is the
  end-to-end test of the new flow.

## Verification

- `pnpm install --frozen-lockfile` from a clean clone.
- `pnpm build` builds the library, then the extension.
- Every library Vitest project passes from the root (`unit`, both emulators,
  `browser`).
- `npm pack --dry-run` file list for `@eatsjobs/media-mock` is identical before
  and after.
- `pnpm changeset status` shows both packages going to the same version.
- The extension builds locally for chrome, firefox, safari and safari-ios.
- `git log --follow` works for `packages/media-mock/lib/main.ts` and
  `packages/browser-extension/wxt.config.ts`. Renamed extension tags exist. No `v*` tag
  was overwritten.
- `release.yml` and `test-with-coverage.yml` pass `actionlint` (run via
  `pnpm dlx` / a container, since it's not installed). The release jobs can only
  be fully exercised by the first real release. The re-run path covers a failure
  there.

## Calls I made (check these)

- Directory name `packages/browser-extension`. The package name stays
  `@eatsjobs/media-mock-browser-extension`.
- **Root README becomes a short overview** linking to both packages; the full
  library README moves to `packages/media-mock/README.md`, because npm shows the
  README from the package directory. Downside: the GitHub landing page is no
  longer the full library docs.
- Biome keeps its current scope (library only); the extension isn't linted
  today and this change doesn't start.
- Imported extension tags renamed to the changesets format rather than dropped.
- The migration changeset is `minor` for both packages.
- The extension's release notes are the changesets CHANGELOG entry. The old
  static "Features / Installation" body moves to the extension README.
- The PR `extension` job is a required check. A broken extension can't merge,
  and so can't block library releases.
- The extension's GitHub Release is marked "Latest" (it has the downloads).
- The tracked iOS `Resources/` files (build output copied in by every Safari
  build, including a copy of the UMD bundle) are imported as they are, not
  stripped from history. Stripping them later would need another rewrite, and
  this import can't be redone after merge.

## Left to the builder

- Extra `allowBuilds` entries pnpm 11 asks for (WXT's dependencies).
- Whether the extension type-check needs `wxt prepare` first in CI, and wiring
  it in.
- Codecov path configuration after the move.
- `publish.mjs` re-run edge case: if the library version is already on npm, the
  script skips `changeset publish` entirely, so the extension tag would not be
  created on that run. Make sure a re-run can still finish the extension
  release (e.g. still run publish for private-package tagging, or tag
  directly).
