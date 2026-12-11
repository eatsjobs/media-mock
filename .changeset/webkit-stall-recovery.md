---
"@eatsjobs/media-mock": minor
---

With `emulateVideoFrameCallback` on, the mock now restarts a `<video>` that WebKit on Linux stops after the first frame of a mocked canvas stream, instead of leaving its frame callbacks pending until the test times out. It logs a `media-mock:` warning, then toggles `track.enabled`, sets `srcObject` again, and finally calls `load()`, giving up after three recoveries per video and stream.

Setting `srcObject` again re-runs the media load algorithm, so a restarted element fires its load events (`emptied`, `loadedmetadata`, `canplay`, `playing`) a second time. See [#91](https://github.com/eatsjobs/media-mock/issues/91) and the new README section for the measurements.
