---
"@eatsjobs/media-mock": minor
"@eatsjobs/media-mock-browser-extension": minor
---

The repository is now a monorepo. The library moved to `packages/media-mock`; what it publishes to npm and JSR is unchanged.

The MediaMock browser extension now lives here as `packages/media-mock-extension` and shares the library's version, so it jumps from 1.2.3 to this release's version. Every release now builds it from the same commit as the library and attaches the Chrome, Firefox, Safari and Safari‑iOS zips to its GitHub Release, with no manual step.

Release tags are now `<package>@<version>` (for example `@eatsjobs/media-mock@2.7.0`) instead of `v<version>`.
