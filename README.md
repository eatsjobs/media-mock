# media-mock

Fake webcams and microphones for testing web apps: mock `navigator.mediaDevices`, device capabilities, constraints, permission prompts and `getUserMedia` errors, in Playwright, Vitest and DOM emulators, or by hand in your browser.

[![npm version](https://img.shields.io/npm/v/@eatsjobs/media-mock)](https://www.npmjs.com/package/@eatsjobs/media-mock)
![build](https://img.shields.io/github/actions/workflow/status/eatsjobs/media-mock/release.yml?branch=main)
![license](https://img.shields.io/github/license/eatsjobs/media-mock)
[![codecov](https://codecov.io/gh/eatsjobs/media-mock/graph/badge.svg?token=K6INB2LZ8W)](https://codecov.io/gh/eatsjobs/media-mock)

This repository holds two packages, released together with one shared version:

## [`@eatsjobs/media-mock`](packages/media-mock) — the library

```bash
npm install --save-dev @eatsjobs/media-mock
```

Use it in automated tests to give the page under test a camera that shows an image, a video or your own canvas, on a device profile of your choice. **[Read the library docs →](packages/media-mock/README.md)** · [Migration guide](packages/media-mock/MIGRATION.md) · [Changelog](packages/media-mock/CHANGELOG.md)

## [`packages/media-mock-extension`](packages/media-mock-extension) — the browser extension

The same mock, driven from a popup in Chrome, Firefox or Safari, for manual testing on any site. Each release builds it from the same commit as the library.

**[Download it from the latest release →](https://github.com/eatsjobs/media-mock/releases/latest)** (pick the zip for your browser and load it unpacked) · [Extension docs](packages/media-mock-extension/README.md)

## Contributing

The repository is a pnpm workspace on Node 26 (`nvm use`, then `corepack enable`):

```bash
pnpm install
pnpm build           # library, then extension
pnpm test            # library tests
pnpm lint
pnpm dev             # library demo
pnpm dev:extension   # extension in WXT dev mode
pnpm changeset       # describe your change for the next release
```

Pushing to `main` releases both packages automatically; see `CLAUDE.md` for how.

## License

[MIT](LICENSE)
