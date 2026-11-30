# Monorepo with the Browser Extension — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move `media-mock-extension` into this repo as `packages/browser-extension` (history kept), next to the library in `packages/media-mock`, so that every release versions both packages together and the extension's GitHub Release with its zips is produced automatically.

**Architecture:** A pnpm workspace with the root as a private, unpublished package. Changesets versions both packages as one `fixed` group and tags the private extension too. The existing `release.yml` publishes the library to npm and JSR as today. Then new jobs in the same workflow build the extension at its release tag and attach the zips to the extension's GitHub Release.

**Tech Stack:** pnpm 11 workspaces, @changesets/cli + changesets/action, GitHub Actions, tsdown, Vitest, WXT 0.21, git-filter-repo.

**Spec:** `docs/superpowers/specs/2026-11-30-monorepo-extension-design.md`

## Global Constraints

- Directories: `packages/media-mock` (library), `packages/browser-extension` (extension).
- Package names unchanged: `@eatsjobs/media-mock` (published), `@eatsjobs/media-mock-browser-extension` (`"private": true`, never published).
- `.github/workflows/release.yml` keeps its filename (npm trusted publishing is bound to it).
- The `@eatsjobs/media-mock` npm tarball file list must be identical before and after.
- pnpm only, `packageManager: pnpm@11.3.0` at the root, a single root `pnpm-lock.yaml`.
- Changesets: `"fixed": [["@eatsjobs/media-mock", "@eatsjobs/media-mock-browser-extension"]]`, `"privatePackages": { "version": true, "tag": true }`.
- Extension tags: `@eatsjobs/media-mock-browser-extension@<version>`. No existing `v*` tag is changed or deleted.
- Extension licence: MIT (`"license": "MIT"` + `packages/browser-extension/LICENSE`).
- Zip names: `@eatsjobs-media-mock-browser-extension-{chrome,firefox,safari,safari-ios}-v<version>.zip`.
- Safari jobs `continue-on-error: true`. Chrome/Firefox failures fail the workflow.
- Branch `chore/monorepo-browser-extension` from `origin/main` (library 2.6.1). Local `main` is stale; don't base on it.
- Commit messages carry **no** `Co-Authored-By` or "Generated with Claude Code" lines (Pasquale's standing rule).
- Helper scripts are ES modules (`.mjs`), never `.cjs`/`require`.
- Pushing, opening the PR, pushing tags, changing repo settings and archiving the old repo each need Pasquale's explicit go-ahead.
- `$SCRATCH` below = the session scratchpad directory. Throwaway clones and tools go there, never into the repo.

## Review Focus

1. **Re-running a half-finished release.** npm already has the version, but tags or zips are missing. Re-running must finish the extension release without publishing to npm again. → Task 4, Step 6.
2. **Fresh clone, library not built yet.** Extension commands must fail with a clear message, not an `ENOENT` stack trace, and root `pnpm build` must build the library first. → Task 3, Steps 5–7 and 9.
3. **A zip bundling a different library than its tag.** The UMD inside the zip must be byte-identical to the library build of the same commit. → Task 3, Step 4. Release builds check out the tag → Task 6, Step 4.
4. **The Safari runner fails.** Chrome/Firefox zips are still attached and the release is still marked Latest. → Task 6, Step 6 (the `if:` expression; the reviewer checks it, since it can't be run locally).
5. **Publishing from a subdirectory.** The npm tarball and the JSR file set are unchanged. → Task 1, Steps 5–6.

---

### Task 1: Move the library into `packages/media-mock` and make the root a workspace

**Files:**
- Move (`git mv`, no edits): `lib/ tests/ src/ public/ index.html package.json tsconfig.json tsconfig.node.json tsdown.config.ts vitest.config.ts jsr.json README.md MIGRATION.md CHANGELOG.md LICENSE` → `packages/media-mock/`
- Create: `package.json` (root), `LICENSE` (root copy)
- Modify: `pnpm-workspace.yaml`, `.gitignore`, `biome.json`, `scripts/publish.mjs`, `packages/media-mock/package.json`, `pnpm-lock.yaml`
- Stay at root: `.changeset/`, `.github/`, `biome.json`, `docs/`, `scripts/`, `CLAUDE.md`, `.claude/`

**Interfaces:**
- Produces root scripts used by every later task:
  `build` = `pnpm -r build`, `build:lib` = `pnpm --filter @eatsjobs/media-mock build`, `dev`, `test`, `test-coverage`, `lint`, `lint:fix`, `check-types` (each `pnpm --filter @eatsjobs/media-mock <same script>`; `lint`/`lint:fix` run `biome check` at the root), `changeset` = `changeset`, `version-packages` = `changeset version`, `release` = `pnpm build:lib && node scripts/publish.mjs`.

- [ ] **Step 1: Create the worktree and branch** (superpowers:using-git-worktrees) from `origin/main` as `chore/monorepo-browser-extension`. Run `pnpm install --frozen-lockfile && pnpm build`. Expected: build passes, attw/publint clean.

- [ ] **Step 2: Record the baseline**

```bash
npm pack --dry-run --json | jq -r '.[0].files[].path' | sort > $SCRATCH/pack-before.txt
pnpm test 2>&1 | tail -5 > $SCRATCH/tests-before.txt
git tag -l 'v*' | wc -l > $SCRATCH/vtags-before.txt
```

- [ ] **Step 3: Pure move commit.** `git mv` the list above into `packages/media-mock/`. No content changes, so git sees 100% renames.

```bash
git commit -m "chore: move the library into packages/media-mock"
```

- [ ] **Step 4: Wire the workspace**
  - `pnpm-workspace.yaml`: add `packages: [packages/*]` and keep `allowBuilds`.
  - Root `package.json`: `"name": "media-mock-monorepo"`, `"private": true`, `"type": "module"`, `"packageManager": "pnpm@11.3.0"`, the library's `engines`, the scripts from Interfaces, and devDependencies `@biomejs/biome` and `@changesets/cli` at the versions the library has now.
  - `packages/media-mock/package.json`: remove `packageManager`, the `changeset`/`version-packages`/`release`/`lint`/`lint:fix` scripts and the `@biomejs/biome`/`@changesets/cli` devDependencies. Add `"directory": "packages/media-mock"` to `repository`.
  - `scripts/publish.mjs`: read `packages/media-mock/package.json` instead of `./package.json`.
  - `biome.json`: add `"includes": ["**", "!packages/browser-extension/**"]` under `files`.
  - `.gitignore`: `tests/__screenshots__/` → `**/tests/__screenshots__/`.
  - `cp packages/media-mock/LICENSE LICENSE`, then `pnpm install` to regenerate the lockfile.

- [ ] **Step 5: Verify that publishing is unchanged**

```bash
pnpm build
(cd packages/media-mock && npm pack --dry-run --json | jq -r '.[0].files[].path' | sort) > $SCRATCH/pack-after.txt
diff $SCRATCH/pack-before.txt $SCRATCH/pack-after.txt
```
Expected: build passes, and `diff` prints nothing.

- [ ] **Step 6: Verify JSR from the subdirectory**

Run: `cd packages/media-mock && pnpm dlx jsr publish --dry-run --allow-dirty`
Expected: success. The file list has `lib/**/*.ts`, `LICENSE`, `README.md` and `CHANGELOG.md`, same as at the repo root before.

- [ ] **Step 7: Verify tests, lint and dev from the root.** `pnpm test`: same pass counts as `$SCRATCH/tests-before.txt`. `pnpm lint`: clean. `pnpm dev`, then `curl -s localhost:5173 | grep -c '<script'` ≥ 1.

- [ ] **Step 8: Commit**

```bash
git add -A && git commit -m "chore: make the repo root a pnpm workspace"
```

---

### Task 2: Import the extension with its history

**Files:**
- Create (via merge): `packages/browser-extension/**`
- Delete: `packages/browser-extension/{package-lock.json,.changeset/,.github/,check/,.gitignore}`
- Create: `packages/browser-extension/LICENSE`
- Modify: `.gitignore`, `packages/browser-extension/package.json`

**Interfaces:**
- Produces: `packages/browser-extension/` with its original scripts (`build`, `build:firefox`, `build:safari`, `build:safari-ios`, `dev*`, `type-check`, `postbuild`), and tags `@eatsjobs/media-mock-browser-extension@1.0.0` … `@1.2.3`.

- [ ] **Step 1: Fresh clone in scratch** (never Pasquale's working copy, which has local Xcode changes)

```bash
git clone git@github.com:eatsjobs/media-mock-extension.git $SCRATCH/ext-import && cd $SCRATCH/ext-import
git filter-repo --path-glob '*/xcuserdata/*' --invert-paths
git filter-repo --force --to-subdirectory-filter packages/browser-extension \
  --tag-rename 'v:@eatsjobs/media-mock-browser-extension@'
```

- [ ] **Step 2: Verify the rewrite**

```bash
git log --all --name-only --format= | grep -c xcuserdata   # 0
git tag -l 'v*'                                              # empty
git tag                                                      # 7 tags, @eatsjobs/media-mock-browser-extension@1.0.0 … @1.2.3
git ls-files | grep -v '^packages/browser-extension/'        # empty
git rev-list --count HEAD                                    # 48
```

- [ ] **Step 3: Merge into the branch**

```bash
git remote add ext-import $SCRATCH/ext-import && git fetch ext-import --tags
git merge --allow-unrelated-histories ext-import/main \
  -m "chore: import media-mock-extension into packages/browser-extension"
git remote remove ext-import
```
Expected: `git tag -l 'v*' | wc -l` equals `$SCRATCH/vtags-before.txt`. `git log --follow --oneline packages/browser-extension/wxt.config.ts` shows commits from before the import.

- [ ] **Step 4: Clean up and license**
  - `git rm -r` the five deleted paths above.
  - Root `.gitignore`: add `.output`, `.wxt`, `packages/browser-extension/public/media-mock.umd.min.js` and `**/xcuserdata/`.
  - Copy the root MIT `LICENSE` to `packages/browser-extension/LICENSE`. Add `"license": "MIT"` to its `package.json`.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "chore: drop the extension's npm, changesets and CI files; license it MIT"
```

---

### Task 3: Build the extension with pnpm against the workspace library

**Files:**
- Modify: `packages/browser-extension/package.json`, `packages/browser-extension/wxt.config.ts`, `packages/browser-extension/entrypoints/popup/components/VersionInfo.tsx`, `package.json` (root), `pnpm-workspace.yaml`, `pnpm-lock.yaml`, possibly `packages/browser-extension/wxt-env.d.ts`

**Interfaces:**
- Consumes: root `build`/`build:lib` (Task 1).
- Produces: root script `dev:extension` = `pnpm build:lib && pnpm --filter @eatsjobs/media-mock-browser-extension dev`. Extension build outputs `packages/browser-extension/.output/{chrome-mv3,firefox-mv2,safari-mv2,safari-mv2-ios}` (used by Tasks 5–6).

- [ ] **Step 1: Switch dependencies.** In the extension's `package.json`: `"@eatsjobs/media-mock": "workspace:*"`; remove the `@changesets/cli` devDependency and the `changeset`, `changeset:version` and `changeset:publish` scripts. Run `pnpm install`. Add to `allowBuilds` only the packages pnpm reports as blocked that the WXT build actually needs.

- [ ] **Step 2: Type-check**

Run: `pnpm build:lib && pnpm --filter @eatsjobs/media-mock-browser-extension type-check`
Expected: PASS. Fix undeclared dependencies that pnpm's strict layout exposes by declaring them. The likely one is `/// <reference types="vite/client" />` in `wxt-env.d.ts`: drop it if `wxt/client-types` already covers it, otherwise add `vite` as a devDependency.

- [ ] **Step 3: Build all four targets.** Run `build`, `build:firefox`, `build:safari` and `build:safari-ios` with `pnpm --filter @eatsjobs/media-mock-browser-extension …`. Expected: the four `.output/*` directories exist.

- [ ] **Step 4: Same-commit bundle check**

Run: `cmp packages/media-mock/dist/main.umd.js packages/browser-extension/.output/chrome-mv3/media-mock.umd.min.js`
Expected: no output (identical).

- [ ] **Step 5: Fresh-clone failure, before the fix**

Run: `rm -rf packages/media-mock/dist && pnpm --filter @eatsjobs/media-mock-browser-extension build`
Expected now: an `ENOENT … main.umd.js` stack trace (the failure we're replacing).

- [ ] **Step 6: Add the guard in `wxt.config.ts`.** Before `copyFileSync(umdSrc, …)`, throw `new Error("@eatsjobs/media-mock is not built. Run `pnpm build:lib` from the repo root first.")` when `!existsSync(umdSrc)`.

- [ ] **Step 7: Re-run Step 5.** Expected: it fails with exactly that message. Then `pnpm build:lib`.

- [ ] **Step 8: Version from the manifest.** In `VersionInfo.tsx`, replace the `EXTENSION_VERSION = '1.2.3'` constant with `chrome.runtime.getManifest().version`; `chrome` is the global the popup already uses. Verify: `grep -rn "EXTENSION_VERSION = '" packages/browser-extension/entrypoints` → nothing. After a build, `jq -r .version packages/browser-extension/.output/chrome-mv3/manifest.json` equals `jq -r .version packages/browser-extension/package.json`.

- [ ] **Step 9: Root script and build order.** Add `dev:extension` to the root `package.json`. Run `rm -rf packages/media-mock/dist && pnpm build`. Expected: passes, and the log shows `@eatsjobs/media-mock` building before the extension.

- [ ] **Step 10: Commit**

```bash
git add -A && git commit -m "build(extension): build with pnpm against the workspace library"
```

---

### Task 4: One shared version through changesets

**Files:**
- Modify: `.changeset/config.json`, `scripts/publish.mjs`
- Create: `.changeset/monorepo-browser-extension.md`

**Interfaces:**
- Produces: `changeset publish`/`changeset tag` print `New tag:  <name>@<version>` lines. `changesets/action` turns these into `publishedPackages`, which Task 6 reads.

- [ ] **Step 1: Write the migration changeset** (`minor` for both packages). Text: the library moved to `packages/media-mock` and what's published is unchanged. The browser extension now lives in this repo, shares the library's version (jumping from 1.2.3 to 2.7.0) and is released automatically with every library release. Release tags are now `<package>@<version>`.

- [ ] **Step 2: See it fail**

Run: `pnpm changeset status --verbose --since=origin/main`
Expected now: the library goes to 2.7.0 and the extension to 1.3.0 (not shared yet).

- [ ] **Step 3: Configure.** Add `fixed` and `privatePackages` (exact values in Global Constraints) to `.changeset/config.json`. Leave everything else as is.

- [ ] **Step 4: See it pass.** Re-run Step 2. Expected: both packages go to **2.7.0**.

- [ ] **Step 5: Dry-run the version bump in a throwaway clone**

```bash
git clone -q . $SCRATCH/version-check && cd $SCRATCH/version-check && pnpm install --frozen-lockfile && pnpm changeset version
jq -r .version packages/*/package.json          # 2.7.0 twice
jq -r '.dependencies["@eatsjobs/media-mock"]' packages/browser-extension/package.json   # workspace:*
```

- [ ] **Step 6: Re-run fallback in `scripts/publish.mjs`, failing first.** In a fresh throwaway clone (`git clone -q . $SCRATCH/publish-check`, then `pnpm install --frozen-lockfile`), run `NPM_CONFIG_REGISTRY=http://127.0.0.1:9 node scripts/publish.mjs`. The dead registry is a safety net: the script's own check uses its hardcoded npmjs.org URL, but any accidental `npm publish` from this machine, where Pasquale may be logged in to npm, goes nowhere. 2.6.1 is already on npm, so today it prints `already on npm; nothing to publish.` and no `New tag:` line. Change the already-published branch: instead of exiting, log the same line and then run `pnpm exec changeset tag` (stdio inherited). Update the header comment: a re-run must still create missing tags, because `changesets/action` reads the `New tag:` lines to create the GitHub Releases and to report `published`. Re-run in a fresh clone. Expected: `New tag:  @eatsjobs/media-mock@2.6.1`, and **no** `New tag` line for the extension, whose `@1.2.3` tag came with the import. No npm publish happens.

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "chore(release): version both packages together"
```

---

### Task 5: Pull-request CI covers the extension

**Files:**
- Modify: `.github/workflows/test-with-coverage.yml`
- Create: `codecov.yml`

**Interfaces:**
- Produces: a PR job named exactly **`extension`**. That name becomes the required-check context added in Task 8.

- [ ] **Step 1: Add the `extension` job.** It runs on `ubuntu-24.04` with Node 22 and the same setup actions as `test`. Steps: `pnpm install --frozen-lockfile`, `pnpm build:lib`, then `pnpm --filter @eatsjobs/media-mock-browser-extension` `type-check`, `build` and `build:firefox`, then `ls -d .output/chrome-mv3 .output/firefox-mv2` in `packages/browser-extension`. Leave the `test` job unchanged; the root scripts delegate.

- [ ] **Step 2: Codecov paths.** Create `codecov.yml` with `fixes: ["::packages/media-mock/"]`, so lcov paths like `lib/main.ts` map to the moved files.

- [ ] **Step 3: Lint the workflows**

```bash
gh release download -R rhysd/actionlint -p '*darwin_arm64.tar.gz' -D $SCRATCH/actionlint && tar -xzf $SCRATCH/actionlint/*.tar.gz -C $SCRATCH/actionlint
$SCRATCH/actionlint/actionlint .github/workflows/*.yml
```
Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "ci: build and type-check the extension on pull requests"
```

---

### Task 6: Release the extension from `release.yml`

**Files:**
- Modify: `.github/workflows/release.yml`

**Interfaces:**
- Consumes: `New tag:` behaviour (Task 4), the `.output/*` directories (Task 3).
- Produces: job output `release.outputs.extension_version` (empty when the extension wasn't released).

- [ ] **Step 1: `extension-check` job.** Same steps as the PR `extension` job (Task 5). Then set `release` to `needs: [test, extension-check]`.

- [ ] **Step 2: Expose the extension version** from the `release` job: add `outputs: { extension_version: ${{ steps.ext.outputs.version }} }` and this step after the changesets step:

```yaml
- name: Find the released extension version
  id: ext
  if: steps.changesets.outputs.published == 'true'
  env:
    PUBLISHED: ${{ steps.changesets.outputs.publishedPackages }}
  run: echo "version=$(jq -r '.[] | select(.name == "@eatsjobs/media-mock-browser-extension") | .version' <<<"$PUBLISHED")" >> "$GITHUB_OUTPUT"
```

- [ ] **Step 3: JSR step.** Add `working-directory: packages/media-mock` and nothing else.

- [ ] **Step 4: `extension-build` job** (`ubuntu-24.04`). It `needs: release` and runs `if: needs.release.outputs.extension_version != ''`. Check out `ref: refs/tags/@eatsjobs/media-mock-browser-extension@${{ needs.release.outputs.extension_version }}`, install, `pnpm build:lib`, then extension `build` and `build:firefox`. Zip the *contents* of `.output/chrome-mv3` and `.output/firefox-mv2` into the Chrome/Firefox names from Global Constraints and upload them as artifact `linux-builds`.

- [ ] **Step 5: `extension-build-safari` job** (`macos-latest`, `continue-on-error: true`). Same `needs`, `if` and checkout as Step 4. Build `build:safari` and `build:safari-ios`, zip `.output/safari-mv2` and `.output/safari-mv2-ios` into the Safari names, and upload them as artifact `safari-build`.

- [ ] **Step 6: `extension-release-assets` job.** Settings: `needs: [release, extension-build, extension-build-safari]`, `if: ${{ !cancelled() && needs.extension-build.result == 'success' }}`, `permissions: { contents: write }`, and env `GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}` plus `TAG: "@eatsjobs/media-mock-browser-extension@${{ needs.release.outputs.extension_version }}"`.
  - Download `linux-builds`, then `safari-build` with step-level `continue-on-error: true`.
  - Run `gh release upload "$TAG" *.zip --clobber --repo "$GITHUB_REPOSITORY"`.
  - Run `gh release edit "$TAG" --latest --repo "$GITHUB_REPOSITORY"`.

- [ ] **Step 7: Check the zip layout locally.** After a local Chrome build, run the Step 4 zip command by hand. Expected: `unzip -l <chrome zip> | grep -c ' manifest.json$'` → 1 (manifest at the zip root).

- [ ] **Step 8: Lint the workflows** with `$SCRATCH/actionlint/actionlint .github/workflows/*.yml`. Expected: no output.

- [ ] **Step 9: Commit**

```bash
git add -A && git commit -m "ci(release): build and attach the extension on every release"
```

---

### Task 7: Docs for the monorepo

**Files:**
- Create: `packages/media-mock/CLAUDE.md` (the library guidance from today's root `CLAUDE.md`, unchanged; its `lib/…` and `tests/…` paths are relative to the package), `README.md` (root overview)
- Modify: `CLAUDE.md` (root, rewritten), `packages/browser-extension/CLAUDE.md`, `packages/browser-extension/README.md`, `packages/media-mock/README.md` (links only)

- [ ] **Step 1: Root `CLAUDE.md`** covers:
  - the layout;
  - running everything from the root (`build`, `build:lib`, `dev`, `dev:extension`, `test`, `test-coverage`, `lint`, `pnpm --filter <name> <script>`);
  - the shared version: one changeset covers both packages, and tags are `<name>@<version>`;
  - what a release does: npm + JSR for the library, then four zips on the extension's GitHub Release, marked Latest;
  - "Re-run failed jobs" to finish a partial release;
  - `MIGRATION.md` now at `packages/media-mock/MIGRATION.md`;
  - pointers to both package `CLAUDE.md` files.

- [ ] **Step 2: Extension docs.** Change the `CLAUDE.md` and `README.md` commands from npm to pnpm, run from the root, and say the library must be built first. Add an "Install from GitHub Releases" section that links `https://github.com/eatsjobs/media-mock/releases/latest` and carries over the old release body's Features and Installation text.

- [ ] **Step 3: Library README links.** Run `grep -nE '\]\((\./)?(docs/|\.\./)' packages/media-mock/README.md`. Rewrite any link that points outside the package (for example to root `docs/`) as an absolute `https://github.com/eatsjobs/media-mock/blob/main/...` URL, so it works on npm too.

- [ ] **Step 4: Root `README.md`.** One paragraph per package. Link to `packages/media-mock/README.md` with the npm badge, and to the extension download (releases/latest). Add contributing commands.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "docs: describe the monorepo"
```

---

### Task 8: Final verification and hand-off

- [ ] **Step 1: Clean-clone check**

```bash
git clone -q . $SCRATCH/final && cd $SCRATCH/final
pnpm install --frozen-lockfile && pnpm build && pnpm test && pnpm lint \
  && pnpm --filter @eatsjobs/media-mock-browser-extension type-check
```
Expected: all pass. Test counts match `$SCRATCH/tests-before.txt`.

- [ ] **Step 2: Invariants.** Re-run the Task 1 Step 5 pack diff: empty. `git tag -l 'v*' | wc -l` = baseline, and the 7 extension tags exist. `git log --follow --oneline packages/media-mock/lib/main.ts` reaches past the move commit.

- [ ] **Step 3: Review** the whole branch (superpowers:requesting-code-review), then superpowers:finishing-a-development-branch.

- [ ] **Step 4: Ask Pasquale before each outward step:**
  1. Push the branch and open the PR (no Claude attribution in the body).
  2. After merge, push the renamed extension tags: `git push origin 'refs/tags/@eatsjobs/media-mock-browser-extension@*'`.
  3. After the PR's `extension` check has run once, add `extension` to the "Protect main" ruleset's required checks.
  4. Archive `eatsjobs/media-mock-extension`, with its README pointing to `packages/browser-extension`.
  5. Merging the "chore: version bump" PR that changesets then opens (2.7.0 for both) is the end-to-end test. Watch that run.
