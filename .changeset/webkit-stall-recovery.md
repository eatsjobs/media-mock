---
"@eatsjobs/media-mock": minor
---

With `emulateVideoFrameCallback` on, the mock now restarts a `<video>` that WebKit on Linux stops after the first frame of a mocked canvas stream, instead of leaving its frame callbacks pending until the test times out. It logs a `media-mock:` warning, then toggles `track.enabled`, sets `srcObject` again, and finally calls `load()`, restarting a video at most three times per stream. A video that has not shown its first frame yet is left to start. Streams captured from a canvas you render yourself (`setSource(canvas)`) are not watched, since a canvas left static on purpose looks the same as a stall; a custom `FrameSource` can return `false` from `drawInto` to say it left the canvas as it was.

Setting `srcObject` again re-runs the media load algorithm, so a restarted element fires its load events (`emptied`, `loadedmetadata`, `canplay`, `playing`) a second time, and a `play()` promise still pending then rejects with an `AbortError`. See [#91](https://github.com/eatsjobs/media-mock/issues/91) and the new README section for the measurements.

Emulated frame callbacks, and the emulated `readyState`, now also resume after the consumer reloads the element (`load()` or a new `srcObject`), which starts the decoded frame count over; before, they stayed silent until the new count passed the old one.
