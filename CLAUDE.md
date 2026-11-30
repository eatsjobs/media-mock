# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Layout

A pnpm workspace with two packages. The root `package.json` is private and never published.

- **`packages/media-mock`**: `@eatsjobs/media-mock`, the library published to npm and JSR. Guidance: `packages/media-mock/CLAUDE.md`.
- **`packages/media-mock-extension`**: `@eatsjobs/media-mock-browser-extension`, a WXT extension for Chrome, Firefox, Safari and Safari iOS that injects the library's UMD build into pages. It is private: it ships as zips on GitHub Releases, never to npm. Guidance: `packages/media-mock-extension/CLAUDE.md`.

The extension depends on the library as `workspace:*` and copies `dist/main.umd.js` from it at build time, so it always bundles the library from the same commit. Build the library first; the extension's build stops with a message if you haven't.

At the root: `.changeset/`, `.github/workflows/`, `scripts/publish.mjs`, `biome.json` (lints the library and root files; the extension isn't linted), `codecov.yml`, `docs/`.

## Commands

This project uses **Node 26** (pinned in `.nvmrc`, which CI also reads; `nvm use`) and **pnpm** (pinned via `packageManager`; enable with `corepack enable`). Run everything from the root:

```bash
pnpm install          # one lockfile for both packages
pnpm build            # both packages, library first
pnpm build:lib        # library only
pnpm dev              # library demo (index.html + src/main.ts)
pnpm dev:extension    # builds the library, then runs the extension in WXT dev mode
pnpm test             # library tests (all Vitest projects)
pnpm test-coverage
pnpm lint             # biome
pnpm check-types      # attw on the built library

pnpm --filter @eatsjobs/media-mock-browser-extension <script>   # build:firefox, build:safari, type-check, ...
```

## Releases

Both packages share **one version** (a changesets `fixed` group). A changeset naming either package bumps both, and every release versions, tags and releases both. An extension-only change therefore also publishes a library release with no library changes.

```bash
pnpm changeset        # describe the change; commit the file with it
```

On every push to `main`, `.github/workflows/release.yml` runs changesets. With changesets pending, it opens or updates the "chore: version bump" PR. When that PR is merged, the workflow:

1. Publishes `@eatsjobs/media-mock` to npm (OIDC trusted publishing, bound to the `release.yml` filename, so keep that name) and then to JSR.
2. Tags both packages as `<name>@<version>` (for example `@eatsjobs/media-mock@2.7.0` and `@eatsjobs/media-mock-browser-extension@2.7.0`) and creates a GitHub Release for each.
3. Checks out the extension's tag and builds it, then attaches the Chrome, Firefox, Safari and Safari‑iOS zips to the extension's release and marks that release Latest. Safari runs on macOS and is best-effort. Chrome and Firefox failures fail the run.

If a release half-fails, use "Re-run failed jobs" on that run:

- **JSR or extension jobs failed:** they reuse the `release` job's saved outputs, so a re-run finishes them.
- **The `release` job failed before its tags reached GitHub:** a re-run goes through `scripts/publish.mjs`. That script never republishes a version npm already has, but it still creates the missing tags, so the rest of the release follows.
- **The changesets step failed after pushing tags** (for example, a GitHub Release couldn't be created): a re-run reports nothing published. Create the missing release with `gh release create <tag> --verify-tag`. For the extension, build the zips locally (see `packages/media-mock-extension/README.md`) and attach them with `gh release upload <tag>`.

Releases before the monorepo are tagged `v<version>`. The extension's earlier releases came from `eatsjobs/media-mock-extension` and keep their history here, with tags renamed to `@eatsjobs/media-mock-browser-extension@<version>`.

Breaking changes to the library's public API go in `packages/media-mock/MIGRATION.md`.
