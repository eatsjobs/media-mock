# CLAUDE.md — `@eatsjobs/media-mock-browser-extension`

This file provides guidance to Claude Code (claude.ai/code) when working on the browser extension in `packages/media-mock-extension`. Paths below are relative to this directory. The monorepo and the release process are described in the root `CLAUDE.md`.

## Commands

Run from the repo root. The extension bundles the library from this checkout, so build the library first (`pnpm build:lib`). Without it, any command that loads `wxt.config.ts` stops with "@eatsjobs/media-mock is not built".

```bash
# Development (hot reload)
pnpm dev:extension                                                  # Chrome (builds the library first)
pnpm --filter @eatsjobs/media-mock-browser-extension dev:firefox    # Firefox
pnpm --filter @eatsjobs/media-mock-browser-extension dev:safari     # Safari

# Build (output in .output/)
pnpm --filter @eatsjobs/media-mock-browser-extension build          # Chrome (also zips output)
pnpm --filter @eatsjobs/media-mock-browser-extension build:firefox
pnpm --filter @eatsjobs/media-mock-browser-extension build:safari
pnpm --filter @eatsjobs/media-mock-browser-extension build:safari-ios

# Type checking (no separate lint command; biome excludes this package)
pnpm --filter @eatsjobs/media-mock-browser-extension type-check
```

No test runner is configured. Use `type-check` to catch errors statically.

A Safari build rewrites the tracked files in `ios-media-mock-extension/ios-media-mock-extension Extension/Resources/`. Don't commit that churn unless you mean to update the Xcode project.

## Architecture

This is a browser extension built with [WXT](https://wxt.dev/) that injects the `@eatsjobs/media-mock` library into web pages to simulate camera/microphone devices.

`@eatsjobs/media-mock` is a `workspace:*` dependency. `wxt.config.ts` copies its `dist/main.umd.js` to `public/media-mock.umd.min.js` (git-ignored) when the config loads.

### Entry Points

- **`entrypoints/popup/`** — React UI. Handles device selection, file upload, and sends commands via `chrome.tabs.sendMessage`.
- **`entrypoints/background.ts`** — Minimal relay: forwards popup messages to the active tab's content script.
- **`entrypoints/content.ts`** — Runs in the **isolated world**. Bridges popup ↔ main world via `CustomEvent` (`mediamock:command` / `mediamock:response`).
- **`entrypoints/inject-mediamock.ts`** — Runs in the **main world** (page context). Directly accesses the `MediaMock` library and implements `startMock`, `stopMock`, `testCamera`.

WXT imports entrypoint modules at build time, where extension APIs don't exist. Call `chrome.*` inside functions or components, never at module top level.

### Communication Flow

```
Popup → (chrome.tabs.sendMessage) → Background → (chrome.tabs.sendMessage) → Content Script
Content Script → (CustomEvent: mediamock:command) → inject-mediamock (main world)
inject-mediamock → (CustomEvent: mediamock:response) → Content Script → Popup
```

The split between isolated world (content.ts) and main world (inject-mediamock.ts) is intentional — browser extensions cannot access page globals from isolated world scripts, so inject-mediamock.ts is declared as a `web_accessible_resource` and injected via `scripting.executeScript`.

### Versioning

The extension shares the library's version: a changesets `fixed` group at the repo root versions both together. Add changesets with `pnpm changeset` from the root. The popup reads its own version from the manifest, which WXT fills from `package.json`, so there is nothing to bump by hand.
