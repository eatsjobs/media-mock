# @eatsjobs/media-mock

Media-Mock is a JavaScript library that simulates media devices (like webcams) in web applications, allowing developers to test and debug media constraints, device configurations, and stream functionality without needing physical devices. This is particularly useful in scenarios where hardware or user permissions aren't available or desired, such as in automated testing environments.

It also comes as a browser extension for Chrome, Firefox and Safari, released alongside the library with the same version: download it from the [latest release](https://github.com/eatsjobs/media-mock/releases/latest), or see [`packages/media-mock-extension`](https://github.com/eatsjobs/media-mock/tree/main/packages/media-mock-extension).

---

![npm version](https://img.shields.io/npm/v/@eatsjobs/media-mock)
![build](https://img.shields.io/github/actions/workflow/status/eatsjobs/media-mock/release.yml?branch=main)
![license](https://img.shields.io/github/license/eatsjobs/media-mock)
![issues](https://img.shields.io/github/issues/eatsjobs/media-mock)
![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)
![TypeScript](https://img.shields.io/badge/types-TypeScript-blue)
![Node Version](https://img.shields.io/node/v/@eatsjobs/media-mock)
[![codecov](https://codecov.io/gh/eatsjobs/media-mock/graph/badge.svg?token=K6INB2LZ8W)](https://codecov.io/gh/eatsjobs/media-mock)

## Table of Contents

- [Installation](#installation)
  - [CDN](#cdn)
- [Usage](#usage)
  - [Configuring a Custom Device and Constraints](#configuring-a-custom-device-and-constraints)
  - [Configuring Media Load Timeout](#configuring-media-load-timeout)
  - [Controlling the Drawing Timer (headless/CI)](#controlling-the-drawing-timer-headlessci)
  - [Delivering YUV frames like a real camera](#delivering-yuv-frames-like-a-real-camera)
  - [Streaming Your Own Canvas (3D scenes)](#streaming-your-own-canvas-3d-scenes)
  - [Audio](#audio)
  - [Constraints the device cannot meet](#constraints-the-device-cannot-meet)
  - [Tuning a live track (zoom, torch, focus, exposure)](#tuning-a-live-track-zoom-torch-focus-exposure)
  - [Simulating Errors](#simulating-errors)
  - [Simulating the Permission Prompt](#simulating-the-permission-prompt)
    - [Permission scenarios](#permission-scenarios)
  - [Creating Custom Mock Devices](#creating-custom-mock-devices)
- [Migrating to 2.0](#migrating-to-20) · [full guide](./MIGRATION.md)
- [API Documentation](#api-documentation)
  - [MediaMock](#mediamock)
  - [createMediaMock](#createmediamock)
  - [TimerMode](#timermode)
  - [FrameOutput](#frameoutput)
  - [GetUserMediaErrorName](#getusermediaerrorname)
  - [Permission types](#permission-types)
  - [createMediaDeviceInfo](#createmediadeviceinfo)
  - [Settings and ConfigurableSettings](#settings)
  - [MockOptions](#mockoptions)
  - [DeviceConfig](#deviceconfig)
- [Testing with Playwright](#testing-with-playwright)
- [Unit testing without a browser](#unit-testing-without-a-browser)
- [Debugging](#debugging)

---

## Key Features

- **Device Simulation**: Simulate configurations for various devices like iPhone, desktop, or custom configurations.
- **Constraint Support**: Set custom video constraints such as resolution, frame rate, and more.
- **Canvas-based Mock Stream**: Use an image as a video input source and capture it as a canvas stream.
- **Debug Mode**: Visualize the mock stream by displaying the canvas and image in the DOM.
- **Easy Integration with Testing**: Ideal for testing media applications with tools like Vitest, Jest or Playwright.
- **Headless-Friendly Timer Modes**: Choose how frames are pushed to the stream (`requestAnimationFrame`, `setInterval`, or automatic) for reliable capture under headless / virtual displays (e.g. `xvfb`).
- **Custom Mock Devices**: Build your own `MediaDeviceInfo` entries (with capabilities like `torch`, `zoom`, etc.) via `createMediaDeviceInfo`.
- **Microphones**: Every preset exposes an `audioinput` (and, where the real device has one, an `audiooutput`). `getUserMedia({ audio: true })` returns a live, silent audio track carrying the emulated microphone's identity.
- **Real Refusals**: Mandatory constraints (`exact`, `min`, `max`) the emulated device cannot meet are rejected with `OverconstrainedError`, naming the offending constraint — as a real camera does — instead of being quietly snapped to something else.
- **Error Simulation**: Make `getUserMedia` reject with realistic errors (`NotAllowedError`, `NotFoundError`, `OverconstrainedError`, ...) to test permission-denied and no-camera paths.
- **Permission Prompt**: Hold `getUserMedia` on a simulated camera/microphone prompt and answer it from the test — allow, deny or dismiss — with `navigator.permissions.query` reporting the state.
- **Bring Your Own Canvas**: Stream a canvas you render into — a WebGL/Three.js 3D scene, or procedural frames via a custom `FrameSource`.
- **Isolated Instances**: `createMediaMock()` gives each test file its own instance, so configuration and device state cannot leak between them.

---

## Installation

Install with npm:

[NPM](https://www.npmjs.com/package/@eatsjobs/media-mock) or
[JSR](https://jsr.io/@eatsjobs/media-mock)

```bash
npm install @eatsjobs/media-mock
```

Install with jsr:

```bash
npx jsr add @eatsjobs/media-mock
```

### CDN

Include directly in your HTML via [jsDelivr](https://www.jsdelivr.com/) or [unpkg](https://unpkg.com/):

**jsDelivr** (recommended):

```html
<!-- Latest version -->
<script src="https://cdn.jsdelivr.net/npm/@eatsjobs/media-mock"></script>

<!-- Specific version -->
<script src="https://cdn.jsdelivr.net/npm/@eatsjobs/media-mock@2.0.0"></script>
```

**unpkg**:

```html
<!-- Latest version -->
<script src="https://unpkg.com/@eatsjobs/media-mock"></script>

<!-- Specific version -->
<script src="https://unpkg.com/@eatsjobs/media-mock@2.0.0"></script>
```

When loaded via CDN, `MediaMock` and `devices` are available on the global `window.MediaMock` object:

```html
<script src="https://cdn.jsdelivr.net/npm/@eatsjobs/media-mock"></script>
<script>
  const { MediaMock, devices } = window.MediaMock;

  MediaMock.mock(devices["iPhone 12"]);
  await MediaMock.setSource("./assets/640x480-sample.png");
</script>
```

## Usage

Basic Usage

To start using MediaMock, initialize the library, configure a mock media stream, and then request a stream from navigator.mediaDevices.

```typescript
import { MediaMock, devices } from "@eatsjobs/media-mock";

// Configure and initialize MediaMock with default settings
MediaMock.mock(devices["iPhone 12"]); // or devices["Samsung Galaxy M53"] for Android, "Mac Desktop" for desktop mediaDevice emulation
await MediaMock.setSource("./assets/640x480-sample.png");

// Set up a video element to display the stream
const videoElement = document.createElement("video");
document.body.appendChild(videoElement);

videoElement.srcObject = await navigator.mediaDevices.getUserMedia({ video: true });
videoElement.play();

const enumeratedDevices = await navigator.mediaDevices.enumerateDevices();
const supportedConstraints = navigator.mediaDevices.getSupportedConstraints();
console.log(enumeratedDevices, supportedConstraints);
```

## Configuring a Custom Device and Constraints

You can set a specific device and define video constraints such as resolution and frame rate.

```typescript
MediaMock.mock(devices["Mac Desktop"]);
await MediaMock.setSource("./assets/640x480-sample.png");
```

## Configuring Media Load Timeout

You can adjust the timeout for media loading based on your network conditions or test requirements. The default timeout is 60 seconds for both images and videos.

```typescript
import { MediaMock, devices } from "@eatsjobs/media-mock";

MediaMock.mock(devices["iPhone 12"]);

// Set a custom timeout of 30 seconds (useful for faster tests)
MediaMock.setMediaTimeout(30 * 1000);
await MediaMock.setSource("./assets/640x480-sample.png");

// Or set a longer timeout for slow networks
MediaMock.setMediaTimeout(5 * 60 * 1000); // 5 minutes
await MediaMock.setSource("./assets/video.mp4");

// Or set several options at once
MediaMock.configure({
  mediaTimeout: 45 * 1000,
  canvasScaleFactor: 0.8,
});
```

## Controlling the Drawing Timer (headless/CI)

The mock stream is produced by drawing the source image/video onto a canvas in a loop and capturing it with `captureStream()`. The `TimerMode` setting controls which timer drives that loop:

- `TimerMode.Auto` — uses `setInterval` when `requestAnimationFrame` may be throttled (detected via `document.hidden`), otherwise uses `requestAnimationFrame`.
- `TimerMode.Raf` — always uses `requestAnimationFrame`.
- `TimerMode.SetInterval` — always uses `setInterval`. This is the **default**, and the most reliable choice in headless / virtual-display environments (e.g. `xvfb`), where some browsers throttle `requestAnimationFrame` for inactive pages and `captureStream` stops emitting frames.

```typescript
import { MediaMock, TimerMode, devices } from "@eatsjobs/media-mock";

MediaMock
  .setTimerMode(TimerMode.SetInterval) // default — robust in headless CI
  .mock(devices["iPhone 12"]);

await MediaMock.setSource("./assets/640x480-sample.png");
```

## Delivering YUV frames like a real camera

A real camera delivers YUV frames (NV12 or I420); a canvas captured with `captureStream()` delivers BGRA. Code that reads frames through WebCodecs — `new VideoFrame(video)`, then `copyTo()` — therefore takes a different, slower path under the mock than with a real camera, and a benchmark run against the mock measures the wrong thing. Opt in to NV12 output to close that gap:

```typescript
import { FrameOutput, MediaMock, devices } from "@eatsjobs/media-mock";

MediaMock
  .configure({ frameOutput: FrameOutput.VideoFrameNV12 })
  .mock(devices["Samsung Galaxy M53"]);

await MediaMock.setSource("./assets/barcode.png");
const stream = await navigator.mediaDevices.getUserMedia({ video: true });
// new VideoFrame(video).format === "NV12"
```

The source is still painted onto MediaMock's canvas, then converted to NV12 (BT.601, limited range, as most cameras deliver) and written to a `MediaStreamTrackGenerator`. A still image is converted once and the same frame emitted at the requested rate; a video or a custom `FrameSource` is converted on every frame, on the main thread, which gets costly at large resolutions.

Which output a stream gets:

- **Chrome and Edge** — NV12.
- **Safari and Firefox** — canvas capture, as before. Safari's `VideoTrackGenerator` is deliberately not used: in Safari 27.2 a `<video>` playing its track keeps presenting the first frame to `drawImage` and `new VideoFrame(video)`, whatever is written after it.
- **A canvas you render yourself** (`setSource(canvas)`) — always captured, since there is no paint step to convert.
- **Odd frame sizes** — canvas capture: NV12 needs an even width and height.

The setting is read by the next `getUserMedia` call. Debug mode shows which output a stream actually got — see [Debugging](#debugging).

## Streaming Your Own Canvas (3D scenes)

Pass a canvas you render into and MediaMock captures it directly, so a WebGL/Three.js scene — or any animation you draw yourself — becomes the camera feed:

```typescript
import { MediaMock, devices } from "@eatsjobs/media-mock";
import * as THREE from "three";

const renderer = new THREE.WebGLRenderer();
renderer.setSize(1280, 720);

MediaMock.mock(devices["Mac Desktop"]);
await MediaMock.setSource(renderer.domElement);

// Your render loop drives the stream
function animate() {
  requestAnimationFrame(animate);
  cube.rotation.y += 0.01;
  renderer.render(scene, camera);
}
animate();

const stream = await navigator.mediaDevices.getUserMedia({ video: true });
// every frame is your live 3D scene
```

Your canvas is captured as-is. MediaMock creates no canvas of its own, acquires **no rendering context** (a WebGL canvas has no 2D context to give), and runs no drawing loop — your render loop is the frame source.

Four guarantees for a canvas you supply:

- **It is never resized.** Assigning `width`/`height` would clear the WebGL drawing buffer and desynchronise a renderer's internal size bookkeeping. Resolution constraints are therefore *not* applied to it.
- **The track reports the canvas's real size.** `getSettings()` returns its actual pixel dimensions rather than a constraint-matched value. Request 1920×1080 from an 800×600 canvas and you get 800×600 — with a warning in debug mode, not a resize.
- **`frameRate` constraints still apply**, because capture rate is independent of your render loop.
- **Nothing else is touched** — not restyled (including by `enableDebugMode()`), not moved in the DOM, not removed by `unmock()`.

### Swapping sources while a stream is live

`setSource()` can be called at any time, but a stream already handed out by `getUserMedia()` only follows the change while the underlying canvas stays the same:

| Swap on a live stream | Follows? |
| --- | --- |
| image → image, image → video, video → image | **yes** — both are drawn onto the canvas MediaMock owns |
| image/video → your canvas | no |
| your canvas → image/video | no |
| your canvas → a *different* canvas | no |

A track from `captureStream()` is bound for life to the canvas it was captured from, and no API can re-point it — so crossing that boundary needs a fresh stream:

```typescript
await MediaMock.setSource(renderer.domElement);
const stream = await navigator.mediaDevices.getUserMedia({ video: true });
```

MediaMock logs a warning when a swap cannot reach the live stream, rather than letting its frames quietly freeze.

### Any source: `setSource`

`setSource` is the single entry point for every kind of source:

```typescript
await MediaMock.setSource("./assets/barcode.png");   // image
await MediaMock.setSource("./assets/clip.webm");     // video
await MediaMock.setSource(renderer.domElement);      // canvas
```

For anything else, implement `FrameSource` yourself — useful for procedural frames such as synthetic test patterns:

```typescript
import { MediaMock, type FrameSource } from "@eatsjobs/media-mock";

const noise: FrameSource = {
  size: { width: 640, height: 480 },
  drawInto(ctx, width, height) {
    ctx.fillStyle = `hsl(${(Date.now() / 10) % 360}, 100%, 50%)`;
    ctx.fillRect(0, 0, width, height);
  },
};

await MediaMock.setSource(noise);
```

A source provides **either** `drawInto` (MediaMock owns the canvas and drives the timer) **or** `captureCanvas` (MediaMock captures your canvas and runs no timer). Note that a `drawInto` source does not dictate resolution — MediaMock sizes its canvas from the constraints and the emulated device, as it does for an image.

## Audio

Every preset exposes a microphone alongside its cameras, so a request for audio behaves like it would on the real device:

```typescript
MediaMock.mock(devices["iPhone 12"]);

const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
stream.getVideoTracks();  // [MediaStreamTrack] — the canvas capture
stream.getAudioTracks();  // [MediaStreamTrack] — a live, silent track

const [microphone] = stream.getAudioTracks();
microphone.label;                  // "iPhone Microphone"
microphone.getSettings().deviceId; // the audioinput's deviceId
microphone.getCapabilities();      // echoCancellation, channelCount, sampleRate, ...
```

The track is produced by a Web Audio `MediaStreamAudioDestinationNode` with nothing connected to it: it is live and readable, it simply carries silence. That is enough for code that records, meters, or just checks a microphone is present; it will not produce a waveform to analyse.

`getUserMedia({ audio: true })` on its own returns an audio-only stream and builds no capture canvas. Which preset has what:

| Preset | `audioinput` | `audiooutput` |
| --- | --- | --- |
| `iPhone 12` | `iPhone Microphone` | *(none — iOS Safari exposes no outputs)* |
| `Samsung Galaxy M53` | `Default - Microphone (Built-in)` | `Default - Speaker` |
| `Mac Desktop` | `MacBook Pro Microphone (Built-in)` | `MacBook Pro Speakers (Built-in)` |

Requesting a kind the emulated device does not have fails the whole call with `NotFoundError`, exactly as `getUserMedia` does on real hardware — it is all-or-nothing, never a partial stream. The same applies in a runtime with no Web Audio: no audio track can be produced there, so the call fails rather than returning video only.

## Constraints the device cannot meet

`exact`, `min` and `max` are mandatory: a real camera refuses a request it cannot serve rather than substituting something else. The mock does the same, rejecting with an `OverconstrainedError` whose `constraint` names what failed.

```typescript
MediaMock.mock(devices["iPhone 12"]);

await navigator.mediaDevices.getUserMedia({
  video: { width: { exact: 99999 } },
});
// OverconstrainedError, constraint: "width"

await navigator.mediaDevices.getUserMedia({
  video: { deviceId: { exact: "not-a-real-camera" } },
});
// OverconstrainedError, constraint: "deviceId"
```

`ideal` and bare values stay advisory — the mock gets as close as it can and never rejects over them:

```typescript
await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 99999 } } });
// resolves, snapped to the closest resolution the device supports
```

Checked against the selected device's `getCapabilities()`: `width`, `height` (in either orientation, since a sensor held sideways produces the transpose), `frameRate`, `aspectRatio`, and for audio `channelCount`, `sampleRate`, `sampleSize`. A capability the device does not declare is not checked, and neither is a constraint the device reports as unsupported through `getSupportedConstraints()` — a UA ignores a constraint it does not implement. Requesting neither `video` nor `audio` rejects with a `TypeError`, as browsers do.

## Tuning a live track (zoom, torch, focus, exposure)

`track.applyConstraints()` works against the capabilities the selected device declares, the way a real camera does:

```typescript
MediaMock.mock(devices["iPhone 12"]);
const back = (await navigator.mediaDevices.enumerateDevices()).find((d) => d.label === "Back Camera")!;
const stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: back.deviceId } } });
const [track] = stream.getVideoTracks();

await track.applyConstraints({ advanced: [{ zoom: 2 }] });
track.getSettings().zoom;   // 2

await track.applyConstraints({ advanced: [{ torch: true }] });
track.getSettings().torch;  // true

await track.applyConstraints({ advanced: [{ focusMode: "manual", focusDistance: 0.3 }] });
track.getSettings().focusMode;  // "manual"

track.getConstraints();  // { advanced: [{ focusMode: "manual", focusDistance: 0.3 }] }
```

- **Checked against `getCapabilities()`.** A value inside the declared range (or list) is accepted and reported by `getSettings()`.
- **Basic constraints follow the `getUserMedia` rules.** `exact`, `min` and `max` are mandatory: against a device whose zoom tops out at 4, `applyConstraints({ zoom: { exact: 99 } })` or `{ zoom: { min: 5 } }` rejects with an `OverconstrainedError` whose `constraint` is `"zoom"`. `ideal` and bare values are preferences: `{ zoom: 99 }` settles on 4 and never rejects. A range with no `ideal` settles on its `min` (or its `max` if only that is given), and a list such as `focusMode: ["single-shot", "manual"]` settles on its first entry the device supports.
- **`advanced` is best effort.** Inside `advanced` a bare value means `exact`. An entry naming a constraint the device does not declare, or a value it cannot meet, is ignored: it never rejects and never reaches `getSettings()`.
- **Each call replaces the last.** `getSettings()` reports what the latest call settled, so a setting it no longer asks for is dropped. `getConstraints()` returns what the most recent *successful* `applyConstraints()` was given. A rejected call leaves both unchanged, and calls settle in the order they were made.
- **Built-in presets.** The iPhone 12 and Galaxy M53 back cameras declare `torch`, `zoom`, `focusMode`, `exposureMode`, `exposureTime` and `exposureCompensation`; the iPhone back cameras also declare `focusDistance`. Front cameras and the Mac Desktop camera declare no focus or exposure controls.
- **Custom devices.** A device built with `createMediaDeviceInfo` accepts exactly the constraints its `mockCapabilities` declare, so declare `focusMode`, `exposureTime` and the rest to test code that uses them.

## Simulating Errors

Real apps have to handle a user denying camera permission, a machine with no camera, or a camera already in use by another application. `simulateGetUserMediaError` makes `getUserMedia` reject so those paths can be tested:

```typescript
import { MediaMock, devices } from "@eatsjobs/media-mock";

MediaMock.mock(devices["iPhone 12"]);
MediaMock.simulateGetUserMediaError("NotAllowedError");

try {
  await navigator.mediaDevices.getUserMedia({ video: true });
} catch (error) {
  console.log(error.name);    // "NotAllowedError"
  console.log(error.message); // "Permission denied"
}

// Back to normal streaming
MediaMock.clearGetUserMediaError();
```

The error stays in effect for every `getUserMedia` call until you clear it (`unmock()` clears it too). Each rejection is a fresh error instance, as in real browsers.

Supported names, with the message each one defaults to:

| Name | Default message | Typical cause | Fires |
| --- | --- | --- | --- |
| `NotAllowedError` | `Permission denied` | Access blocked (site, OS or policy) | up front |
| `SecurityError` | `MediaDevices access is not allowed in this context` | Blocked (e.g. insecure context) | up front |
| `NotFoundError` | `Requested device not found` | No device matches the constraints | at device selection |
| `OverconstrainedError` | *(empty)* | Constraints cannot be satisfied | at device selection |
| `NotReadableError` | `Could not start video source` | Camera busy or hardware/OS error | after permission is granted |
| `AbortError` | `Starting videoinput failed` | Device failed to start | after permission is granted |

The last column is the step of the browser's `getUserMedia` algorithm where each one happens, and it matters once the [permission prompt](#simulating-the-permission-prompt) is involved. "Up front" and "at device selection" fail without a prompt. "After permission is granted" opens the prompt first: only once it is answered `"allow"` does the call fail — and the permission stays granted, as when a user allows the camera but another app is holding it. A denied or dismissed prompt fails with `NotAllowedError` instead. While a requested permission is `"denied"`, a device-selection error is reported as `NotAllowedError`, and until a permission is granted `OverconstrainedError.constraint` is `""` — a page without access learns nothing about the hardware.

To model a user denying permission, prefer [`setPermissionState`](#simulating-the-permission-prompt): it is per camera/microphone, and revoking ends live tracks. A simulated `"NotAllowedError"` is the blunt version, for blocks the permission state does not explain.

Override the message, or name the offending constraint for `OverconstrainedError`:

```typescript
MediaMock.simulateGetUserMediaError("NotReadableError", {
  message: "Camera is already in use by another app",
});

MediaMock.simulateGetUserMediaError("OverconstrainedError", {
  constraint: "width",
});
```

### enumerateDevices while permission is denied

Real browsers do **not** reject `enumerateDevices()` when permission is missing — they resolve with redacted entries. The mock does the same: `kind` is preserved and `label`, `deviceId`, and `groupId` are empty strings. Each kind follows its own permission — cameras follow `camera`, microphones and speakers follow `microphone` — and is redacted while that permission is not `"granted"` (see [Simulating the Permission Prompt](#simulating-the-permission-prompt)) or while a `NotAllowedError` is simulated. Like Chromium, the mock shows labels as soon as permission is granted, without waiting for a stream.

```typescript
MediaMock.simulateGetUserMediaError("NotAllowedError");

await navigator.mediaDevices.enumerateDevices();
// [{ kind: "videoinput", label: "", deviceId: "", groupId: "" }, ...]

MediaMock.clearGetUserMediaError();
// labels and ids visible again
```

Other error names leave `enumerateDevices()` untouched.

## Simulating the Permission Prompt

A real user meets a browser prompt the first time a page asks for the camera, and the app has to handle the moment while it is open as well as each answer. Set a permission to `"prompt"` and `getUserMedia` waits, just as it would in front of a person, until the test answers:

```typescript
import { MediaMock, devices } from "@eatsjobs/media-mock";

MediaMock.mock(devices["iPhone 12"]).setPermissionState("camera", "prompt");

const pending = navigator.mediaDevices.getUserMedia({ video: true });

await MediaMock.waitForPermissionPrompt(); // { camera: true, microphone: false }
// assert the app's "please allow camera access" UI here

MediaMock.answerPermissionPrompt("allow"); // or "deny" / "dismiss"
const stream = await pending;
```

| Answer | Prompted permissions become | The waiting `getUserMedia` |
| --- | --- | --- |
| `"allow"` | `"granted"` | resolves with the stream |
| `"deny"` | `"denied"` | rejects with `NotAllowedError` ("Permission denied") |
| `"dismiss"` | unchanged (`"prompt"`) | rejects with `NotAllowedError` ("Permission dismissed") |

`navigator.permissions.query({ name: "camera" })` (and `"microphone"`) reports the mocked state, and every `PermissionStatus` it handed out fires `change` when the state moves — whether through `setPermissionState` or an answer. Other permission names reach the browser's own implementation.

### With Playwright

The test talks to the page through `page.evaluate`, which can only carry plain data — so waiting and answering are separate calls, and the app can be checked in between. The chainable methods return the mock itself, so give those callbacks a block body (`() => { ...; }`) rather than sending the whole instance back to the test. Reach the mock the same way as for anything else, for example the [UMD global](#cdn) installed with `page.addInitScript`:

```typescript
await page.evaluate(() => { window.MediaMock.MediaMock.setPermissionState("camera", "prompt"); });
await page.getByRole("button", { name: "Scan" }).click();

await page.evaluate(() => window.MediaMock.MediaMock.waitForPermissionPrompt());
await expect(page.getByText("Please allow camera access")).toBeVisible();

await page.evaluate(() => { window.MediaMock.MediaMock.answerPermissionPrompt("deny"); });
await expect(page.getByText("Camera blocked")).toBeVisible();
```

### The rules

- **Default `"granted"`.** Without `setPermissionState`, nothing changes: `getUserMedia` streams straight away. `unmock()` puts both permissions back to `"granted"`.
- **One prompt per request.** Camera and microphone requested together share one prompt, which asks only for the permissions still at `"prompt"`.
- **One prompt at a time.** Calls made while a prompt is open wait in line and are re-checked once it is answered — after `"allow"`, a second camera request (React StrictMode's double effect, say) streams without prompting again.
- **No answer without a prompt.** `answerPermissionPrompt` throws if no prompt is open, so a test cannot pass by answering a prompt the app never triggered.
- **`"denied"` fails fast.** A request needing a denied permission rejects with `NotAllowedError` and no prompt. It also hides why a device could not be used: what would have been `NotFoundError` or `OverconstrainedError` is reported as `NotAllowedError`, as the specification requires.
- **Device problems come first.** A request no device can serve is refused (`NotFoundError`, `OverconstrainedError`) before any prompt opens. Until a permission is granted, `OverconstrainedError.constraint` is `""`.
- **Revoking ends tracks.** Moving a permission away from `"granted"` ends the live tracks that needed it, each firing one `ended` event — what browsers do when a site's camera access is withdrawn.
- **`unmock()` settles everything.** A `getUserMedia` still waiting on a prompt rejects with `AbortError`, so nothing hangs into the next test.
- **Simulated errors fire where the browser raises them.** A [`simulateGetUserMediaError`](#simulating-errors) of `NotReadableError` or `AbortError` fails only after the prompt is allowed; the others fail without one (see the table there). With `"NotAllowedError"`, `query` reports `"denied"` for both permissions until it is cleared.

> **Changed in 2.6:** while mocked, `navigator.permissions.query` reports the mock's state for `camera` and `microphone` — `"granted"` by default — instead of the browser's. Pass `{ permissions: false }` to `mock()` to keep the native behaviour.

### Permission scenarios

Recipes for the flows a camera app has to handle. Each runs as-is in Vitest browser mode (with `MediaMock` and `devices` imported from `@eatsjobs/media-mock`); they are kept in [`tests/permissionScenarios.test.ts`](./tests/permissionScenarios.test.ts), so they stay in step with the library.

#### First visit: the app explains, then asks

Many apps check the permission before calling `getUserMedia`, to show their own explanation first. The status they hold hears the answer as a `change` event — listen before answering, as it can arrive before the stream does.

```typescript
MediaMock.mock(devices["iPhone 12"]).setPermissionState("camera", "prompt");

// The app checks first, to show its own explainer before the browser prompt.
const status = await navigator.permissions.query({
  name: "camera" as PermissionName,
});
expect(status.state).toBe("prompt");

const pending = navigator.mediaDevices.getUserMedia({ video: true });
await MediaMock.waitForPermissionPrompt();

const changed = new Promise((resolve) =>
  status.addEventListener("change", resolve, { once: true }),
);
MediaMock.answerPermissionPrompt("allow");

await expect(pending).resolves.toBeInstanceOf(MediaStream);
await changed;
expect(status.state).toBe("granted");
```

#### The user denies the prompt

`getUserMedia` rejects, and the denial sticks: later requests fail at once, without a prompt.

```typescript
MediaMock.mock(devices["iPhone 12"]).setPermissionState("camera", "prompt");

const pending = navigator.mediaDevices.getUserMedia({ video: true });
await MediaMock.waitForPermissionPrompt();
MediaMock.answerPermissionPrompt("deny");

await expect(pending).rejects.toMatchObject({
  name: "NotAllowedError",
  message: "Permission denied",
});

// The browser remembers: asking again fails at once, with no prompt.
await expect(
  navigator.mediaDevices.getUserMedia({ video: true }),
).rejects.toMatchObject({ name: "NotAllowedError" });
```

#### The user closes the prompt without choosing

A dismissed prompt rejects too, but decides nothing, so the app can ask again.

```typescript
MediaMock.mock(devices["iPhone 12"]).setPermissionState("camera", "prompt");

const pending = navigator.mediaDevices.getUserMedia({ video: true });
await MediaMock.waitForPermissionPrompt();
MediaMock.answerPermissionPrompt("dismiss");

await expect(pending).rejects.toMatchObject({
  name: "NotAllowedError",
  message: "Permission dismissed",
});

// Nothing was decided, so a retry prompts again.
const retry = navigator.mediaDevices.getUserMedia({ video: true });
await MediaMock.waitForPermissionPrompt();
MediaMock.answerPermissionPrompt("allow");
await expect(retry).resolves.toBeInstanceOf(MediaStream);
```

#### A returning user who blocked the camera

Start in `"denied"` to test the screen that tells users how to unblock the camera in their browser settings.

```typescript
MediaMock.mock(devices["iPhone 12"]).setPermissionState("camera", "denied");

const status = await navigator.permissions.query({
  name: "camera" as PermissionName,
});
expect(status.state).toBe("denied");

// Cameras are listed, but without labels or ids.
const [camera] = await navigator.mediaDevices.enumerateDevices();
expect(camera.kind).toBe("videoinput");
expect(camera.label).toBe("");

await expect(
  navigator.mediaDevices.getUserMedia({ video: true }),
).rejects.toMatchObject({ name: "NotAllowedError" });
```

#### The user allows, but another app holds the camera

A simulated `NotReadableError` fires only after the prompt is allowed — the order a real browser follows — and the permission stays granted.

```typescript
MediaMock.mock(devices["iPhone 12"])
  .setPermissionState("camera", "prompt")
  .simulateGetUserMediaError("NotReadableError", {
    message: "Camera is in use by another app",
  });

const pending = navigator.mediaDevices.getUserMedia({ video: true });
await MediaMock.waitForPermissionPrompt();
MediaMock.answerPermissionPrompt("allow");

await expect(pending).rejects.toMatchObject({
  name: "NotReadableError",
  message: "Camera is in use by another app",
});

// Access was granted; only the hardware failed.
const status = await navigator.permissions.query({
  name: "camera" as PermissionName,
});
expect(status.state).toBe("granted");
```

#### Camera and microphone together, microphone already allowed

One request, one prompt, asking only for what is still undecided.

```typescript
// The microphone keeps its default, "granted".
MediaMock.mock(devices["iPhone 12"]).setPermissionState("camera", "prompt");

const pending = navigator.mediaDevices.getUserMedia({
  video: true,
  audio: true,
});

// One prompt, asking only for what is still undecided.
expect(await MediaMock.waitForPermissionPrompt()).toEqual({
  camera: true,
  microphone: false,
});
MediaMock.answerPermissionPrompt("allow");

const stream = await pending;
expect(stream.getVideoTracks()).toHaveLength(1);
expect(stream.getAudioTracks()).toHaveLength(1);
```

#### Access is revoked while the camera is live

Revoking a granted permission ends the live tracks that needed it, each firing `ended`.

```typescript
MediaMock.mock(devices["iPhone 12"]);
const [track] = (
  await navigator.mediaDevices.getUserMedia({ video: true })
).getVideoTracks();

const ended = new Promise((resolve) =>
  track.addEventListener("ended", resolve, { once: true }),
);

// The user blocks the camera from the browser's site settings.
MediaMock.setPermissionState("camera", "denied");

await ended;
expect(track.readyState).toBe("ended");
```

#### The app asks twice at once (React StrictMode)

Requests made while a prompt is open wait for it. After "allow", both resolve without a second prompt.

```typescript
MediaMock.mock(devices["iPhone 12"]).setPermissionState("camera", "prompt");

const first = navigator.mediaDevices.getUserMedia({ video: true });
const second = navigator.mediaDevices.getUserMedia({ video: true });

// One prompt; the answer covers both requests.
await MediaMock.waitForPermissionPrompt();
MediaMock.answerPermissionPrompt("allow");

await expect(Promise.all([first, second])).resolves.toHaveLength(2);
```

#### A test ends while the prompt is still open

`unmock()` rejects the waiting call with `AbortError`, so nothing carries over into the next test.

```typescript
MediaMock.mock(devices["iPhone 12"]).setPermissionState("camera", "prompt");

const pending = navigator.mediaDevices.getUserMedia({ video: true });
await MediaMock.waitForPermissionPrompt();

// In afterEach: the waiting call settles, so nothing leaks into the next test.
MediaMock.unmock();

await expect(pending).rejects.toMatchObject({ name: "AbortError" });
```

#### End to end with Playwright

The same flow against a real page. The UMD build is installed before the app's own scripts, so its very first `getUserMedia` meets the prompt; each step is its own `page.evaluate`, and the page is checked in between.

```typescript
import { expect, test } from "@playwright/test";

declare global {
  interface Window {
    MediaMock: typeof import("@eatsjobs/media-mock");
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript({
    path: "node_modules/@eatsjobs/media-mock/dist/main.umd.js",
  });
  await page.addInitScript(() => {
    const { MediaMock, devices } = window.MediaMock;
    MediaMock.mock(devices["iPhone 12"]).setPermissionState("camera", "prompt");
  });
});

test("explains while the prompt is open, then shows the blocked state", async ({ page }) => {
  await page.goto("/scan");
  await page.getByRole("button", { name: "Start camera" }).click();

  await page.evaluate(() => window.MediaMock.MediaMock.waitForPermissionPrompt());
  await expect(page.getByText("Allow camera access to scan")).toBeVisible();

  await page.evaluate(() => {
    window.MediaMock.MediaMock.answerPermissionPrompt("deny");
  });
  await expect(page.getByText("Camera access is blocked")).toBeVisible();
});
```

`path` is resolved from the directory Playwright runs in; adjust it if your tests run from elsewhere.

## Creating Custom Mock Devices

Beyond the built-in presets (`iPhone 12`, `Samsung Galaxy M53`, `Mac Desktop`), you can build your own `MediaDeviceInfo` entries with `createMediaDeviceInfo` and add them at runtime with `addMockDevice`. This is useful for simulating specific capabilities such as `torch` or `zoom`.

```typescript
import { MediaMock, createMediaDeviceInfo, devices } from "@eatsjobs/media-mock";

MediaMock.mock(devices["iPhone 12"]);

const extraCamera = createMediaDeviceInfo({
  deviceId: "my-custom-camera",
  groupId: "my-group",
  kind: "videoinput",
  label: "Custom Telephoto Camera",
  mockCapabilities: {
    width: { min: 1, max: 4032 },
    height: { min: 1, max: 3024 },
    torch: true,
    zoom: { min: 1, max: 10 },
  },
});

MediaMock.addMockDevice(extraCamera); // fires a `devicechange` event
```

## Migrating to 2.0

Two breaking changes, both mechanical:

```diff
-await MediaMock.setMediaURL("./assets/frame.png");
+await MediaMock.setSource("./assets/frame.png");

-MediaMock.settings.canvasScaleFactor = 0.8;
+MediaMock.configure({ canvasScaleFactor: 0.8 });
```

TypeScript flags both, so a clean type-check means the upgrade is complete. Everything else is unchanged. See **[MIGRATION.md](./MIGRATION.md)** for the full guide, including why each change was made and the optional move to isolated instances via `createMediaMock()`.

---

## API Documentation

### `MediaMock`
  
The main class of the library, used to configure, initialize, and manage the mock media devices.

#### `async setSource(source: string | HTMLCanvasElement | FrameSource): Promise<MediaMock>`

Sets what the mocked camera streams, and returns the instance for chaining. See [Streaming Your Own Canvas](#streaming-your-own-canvas-3d-scenes).

- **source**: a media URL (image or video, chosen by extension), an `HTMLCanvasElement` you render into, or your own `FrameSource`.

A failed load leaves the previous source and any running stream untouched.

#### `FrameSource`

```typescript
interface FrameSource {
  /** Intrinsic size of the media, in pixels. */
  readonly size: { width: number; height: number };
  /** DOM element behind the source, if any — exposed so debug mode can show it. */
  readonly element?: HTMLElement;
  /** Load whatever is needed before capture starts; may reject. */
  prepare?(): Promise<void>;
  /** Paint one frame. Provide this OR captureCanvas. */
  drawInto?(ctx: CanvasRenderingContext2D, width: number, height: number): void;
  /** A canvas you already render into; captured as-is, with no drawing loop. */
  readonly captureCanvas?: HTMLCanvasElement;
  /** Release only what this source created. */
  dispose?(): void;
}
```

#### `enableDebugMode(): MediaMock`

Enables debug mode, appending the mock canvas and image elements to the DOM for visualization. This allows you to see what's being used as a video feed during tests.

#### `disableDebugMode(): MediaMock`

Disables debug mode, hiding the mock canvas and image again. Both stay attached to the DOM offscreen — the canvas so `captureStream()` keeps producing frames, the image so webkit doesn't evict its decoded pixel data.

#### `setCanvasScaleFactor(factor: number): MediaMock`

Sets the scale factor for the image in the canvas. Lower values create more margin, higher values fill more of the canvas.

- **factor**: `number` - Scale factor between 0.1 and 1.0.

#### `setMediaTimeout(timeoutMs: number): MediaMock`

Sets the timeout for media loading (both images and videos) in milliseconds. This allows you to adjust the timeout based on network conditions or test requirements.

- **timeoutMs**: `number` - Timeout in milliseconds. Must be a positive number. Default is 60000 (60 seconds).

#### `setTimerMode(mode: TimerMode): MediaMock`

Sets the timer strategy used for the canvas drawing loop that feeds `captureStream`. See [TimerMode](#timermode) for the available modes and when to use each. Defaults to `TimerMode.SetInterval`.

- **mode**: `TimerMode` - One of `TimerMode.Auto`, `TimerMode.Raf`, or `TimerMode.SetInterval`.

#### `simulateGetUserMediaError(name: GetUserMediaErrorName, options?): MediaMock`

Makes every subsequent `getUserMedia` call reject with the given error instead of returning a stream, until [`clearGetUserMediaError`](#cleargetusermediaerror-mediamock) or `unmock()` is called. While `"NotAllowedError"` is simulated, `enumerateDevices()` also returns redacted entries — see [Simulating Errors](#simulating-errors).

- **name**: `GetUserMediaErrorName` - The error to reject with, e.g. `"NotAllowedError"`.
- **options.message**: `string` *(optional)* - Overrides the realistic default message for that error name.
- **options.constraint**: `string` *(optional)* - `"OverconstrainedError"` only: the name of the constraint that could not be satisfied, e.g. `"width"`.

#### `clearGetUserMediaError(): MediaMock`

Stops simulating a `getUserMedia` failure, so subsequent calls return a mock stream again and `enumerateDevices()` reports full device info.

#### `setPermissionState(name: MediaPermissionName, state: PermissionState): MediaMock`

Sets the `"camera"` or `"microphone"` permission to `"granted"`, `"denied"` or `"prompt"`. `navigator.permissions.query` reports it and live `PermissionStatus` objects fire `change`. Moving away from `"granted"` ends the live tracks that needed the permission. Throws `TypeError` on an unknown name or state. `unmock()` restores `"granted"` for both. See [Simulating the Permission Prompt](#simulating-the-permission-prompt).

#### `waitForPermissionPrompt(): Promise<PermissionPrompt>`

Resolves when a permission prompt is open — immediately if one already is — with which permissions it asks for, e.g. `{ camera: true, microphone: false }`. Plain data, so it can be returned from Playwright's `page.evaluate`. Rejects if `unmock()` is called while waiting.

#### `answerPermissionPrompt(answer: PermissionPromptAnswer): MediaMock`

Answers the open prompt as the user would: `"allow"`, `"deny"` or `"dismiss"`. Throws if no prompt is open — an answer is never saved for a later prompt — and `TypeError` on an unknown answer.

#### `configure(options: ConfigurableSettings): MediaMock`

Updates configuration; omitted options keep their current value. Returns the instance for chaining.

```typescript
MediaMock.configure({
  canvasScaleFactor: 0.8,          // clamped to a minimum of 0.1
  mediaTimeout: 30_000,            // must be positive
  timerMode: TimerMode.SetInterval,
  frameOutput: FrameOutput.Canvas, // or FrameOutput.VideoFrameNV12
});
```

`setCanvasScaleFactor`, `setMediaTimeout` and `setTimerMode` remain as shorthands for a single option each.

#### `settings: Readonly<Settings>`

The current configuration, as a frozen snapshot. Readable as before; assigning to it throws. The snapshot is frozen all the way down and its nested values are copies, so it is never a way into the mock's own state — use `configure()`, `addMockDevice()` and `removeMockDevice()` to make changes.

```typescript
MediaMock.settings.mediaURL;                       // "./assets/frame.png"
MediaMock.settings.canvasScaleFactor = 0.5;        // TypeError
MediaMock.settings.constraints.width = false;      // TypeError
MediaMock.settings.device.mediaDeviceInfo.push(d); // TypeError

MediaMock.configure({ canvasScaleFactor: 0.5 });   // do this instead
MediaMock.addMockDevice(d);                        // and this
```

#### `addMockDevice(device: MockMediaDeviceInfo): MediaMock`

Adds a new mock device to the current device configuration and triggers a `devicechange` event.

- **device**: `MockMediaDeviceInfo` - The mock device to add.

#### `removeMockDevice(deviceId: string): MediaMock`

Removes a mock device by its device ID and triggers a `devicechange` event.

- **deviceId**: `string` - The ID of the device to remove.

#### `setMockedVideoTracksHandler(handler: (tracks: MediaStreamTrack[]) => MediaStreamTrack[]): MediaMock`

Sets a custom handler for the video tracks. The handler is called when the video tracks are created and can be used to modify the tracks programmatically.

- **handler**: `(tracks: MediaStreamTrack[]) => MediaStreamTrack[]` - A function that receives the video tracks and returns the modified tracks.

#### `mock(device: DeviceConfig, options?: MockOptions): MediaMock`

Initializes the mock with a specific device configuration and enables specified media device methods for testing.

- **device**: `DeviceConfig` - The device configuration preset to use (e.g., `devices["iPhone 12"]`).
- **options**: `MockOptions` - An optional configuration to enable specific `navigator.mediaDevices` methods, such as `getUserMedia` and `enumerateDevices`.

#### `unmock(): MediaMock`

Restores original `navigator.mediaDevices` methods by removing the mock properties and stops any ongoing mock stream. Useful for cleanup after testing.

---

### `createMediaMock()`

Creates an independent instance. Two instances share no configuration, device list, source or simulated error, so state cannot leak between test files through the shared singleton.

```typescript
import { createMediaMock, devices } from "@eatsjobs/media-mock";

const mock = createMediaMock();

beforeEach(() => {
  mock.mock(devices["iPhone 12"]);
});

afterEach(() => {
  mock.unmock();
});
```

`navigator.mediaDevices` is itself global, so only one instance should be mocking it at a time.

---

### `TimerMode`

Enum controlling which timer drives the canvas drawing loop behind `captureStream`. Set it via [`setTimerMode`](#settimermodemode-timermode-mediamock).

```typescript
enum TimerMode {
  Auto = "auto",
  Raf = "raf",
  SetInterval = "setInterval",
}
```

- **`Auto`** - Uses `setInterval` when `requestAnimationFrame` may be throttled (detected via `document.hidden`), otherwise `requestAnimationFrame`.
- **`Raf`** - Always uses `requestAnimationFrame`.
- **`SetInterval`** - Always uses `setInterval`. **Default.** Most reliable in headless / virtual-display environments (e.g. `xvfb`), where `requestAnimationFrame` may be throttled and `captureStream` stops emitting frames.

---

### `FrameOutput`

Enum choosing how the mocked camera's frames reach the page. Set it via [`configure()`](#configureoptions-configurablesettings-mediamock).

```typescript
enum FrameOutput {
  Canvas = "canvas",
  VideoFrameNV12 = "videoFrameNV12",
}
```

- **`Canvas`** - Paints a canvas and captures it with `captureStream()`. Frames arrive as BGRA. **Default.**
- **`VideoFrameNV12`** - Writes NV12 `VideoFrame`s into a `MediaStreamTrackGenerator`, as a real camera delivers them. Chrome and Edge; falls back to `Canvas` elsewhere. See [Delivering YUV frames like a real camera](#delivering-yuv-frames-like-a-real-camera).

---

### `GetUserMediaErrorName`

The error names accepted by [`simulateGetUserMediaError`](#simulategetusermediaerrorname-getusermediaerrorname-options-mediamock). See [Simulating Errors](#simulating-errors) for the default message of each.

```typescript
type GetUserMediaErrorName =
  | "NotAllowedError"
  | "NotFoundError"
  | "NotReadableError"
  | "OverconstrainedError"
  | "AbortError"
  | "SecurityError";

interface SimulatedErrorOptions {
  message?: string;
  constraint?: string;
}
```

Rejections are `DOMException` instances carrying the requested `name`. `"OverconstrainedError"` uses the native `OverconstrainedError` constructor where the browser provides one (Chromium) and otherwise a `DOMException` with a `constraint` property, so `error.name` and `error.constraint` can be asserted on either.

---

### Permission types

Used by [`setPermissionState`](#setpermissionstatename-mediapermissionname-state-permissionstate-mediamock), [`waitForPermissionPrompt`](#waitforpermissionprompt-promisepermissionprompt) and [`answerPermissionPrompt`](#answerpermissionpromptanswer-permissionpromptanswer-mediamock). `PermissionState` is the DOM's own `"granted" | "denied" | "prompt"`.

```typescript
type MediaPermissionName = "camera" | "microphone";
type PermissionPromptAnswer = "allow" | "deny" | "dismiss";

interface PermissionPrompt {
  camera: boolean;
  microphone: boolean;
}
```

---

### `createMediaDeviceInfo`

Factory for building a custom `MockMediaDeviceInfo`, suitable for `addMockDevice` or for assembling a custom [`DeviceConfig`](#deviceconfig).

```typescript
function createMediaDeviceInfo(options: {
  deviceId: string;
  groupId: string;
  kind: MediaDeviceKind;
  label: string;
  mockCapabilities?: EnhancedMediaTrackCapabilities;
}): MockMediaDeviceInfo;
```

- **deviceId**: `string` - Unique device identifier.
- **groupId**: `string` - Group identifier (devices sharing physical hardware share a group).
- **kind**: `MediaDeviceKind` - e.g. `"videoinput"`, `"audioinput"`, `"audiooutput"`.
- **label**: `string` - Human-readable device label.
- **mockCapabilities**: `EnhancedMediaTrackCapabilities` *(optional)* - Capabilities returned by the device's `getCapabilities()`. Defaults to `{ width: { min: 1, max: 1280 }, height: { min: 1, max: 720 } }`.

`EnhancedMediaTrackCapabilities` extends the standard `MediaTrackCapabilities` with commonly mocked extras:

```typescript
interface EnhancedMediaTrackCapabilities extends MediaTrackCapabilities {
  whiteBalanceMode?: string[];
  focusDistance?: { min: number };
  focusMode?: string[];
  exposureMode?: string[];
  exposureTime?: { max: number; min: number; step: number };
  exposureCompensation?: { max: number; min: number; step: number };
  zoom?: { max: number; min: number };
  torch?: boolean;
  backgroundBlur?: boolean[];
  resizeMode?: string[];
}
```

---

### `MockOptions`

Which `navigator.mediaDevices` methods to replace, and what `getUserMedia` should produce. Every member is optional; omit the object entirely to get all of the defaults.

```typescript
interface MockOptions {
  mediaDevices?: {
    getUserMedia?: boolean;
    getSupportedConstraints?: boolean;
    enumerateDevices?: boolean;
  };
  frames?: boolean;
  audio?: boolean;
  emulateVideoFrameCallback?: boolean;
  permissions?: boolean;
}
```

- **mediaDevices.getUserMedia**: `boolean` (default `true`) - Enables `navigator.mediaDevices.getUserMedia`.
- **mediaDevices.getSupportedConstraints**: `boolean` (default `true`) - Enables `navigator.mediaDevices.getSupportedConstraints`.
- **mediaDevices.enumerateDevices**: `boolean` (default `true`) - Enables `navigator.mediaDevices.enumerateDevices`.
- **frames**: `boolean` (default `true`) - Whether to paint real video frames. Needs a canvas with a 2D context and `captureStream()`, so set `false` in a DOM emulator. See [Unit testing without a browser](#unit-testing-without-a-browser).
- **audio**: `boolean` (default `true`) - Whether to produce an audio track. Needs Web Audio; with `false`, a request for audio is refused with `NotFoundError`.
- **emulateVideoFrameCallback**: `boolean` (default `false`) - Answer `requestVideoFrameCallback` and `readyState` for a `<video>` playing a mocked stream, which WebKit on Linux never does. Both are driven by frames that actually arrived, and both fall silent on a stalled stream. See [emulateVideoFrameCallback](#emulatevideoframecallback).
- **permissions**: `boolean` (default `true`) - Replace `navigator.permissions.query` for `"camera"` and `"microphone"` so it reports the mock's state. With `false`, `query` is left native; `getUserMedia` still follows [`setPermissionState`](#setpermissionstatename-mediapermissionname-state-permissionstate-mediamock).

### `Settings`

The shape of `MediaMock.settings`, which is a **read-only** snapshot — see [`settings`](#settings-readonlysettings). Write with [`configure()`](#configureoptions-configurablesettings-mediamock).

- **mediaURL**: `string` *(read-only)* - The URL of the image or video used as the media source. Set by `setSource()`; empty of meaning when the source is a canvas or custom `FrameSource`.
- **device**: `DeviceConfig` - Specifies the configuration for the mock device, such as resolution and media information.
- **constraints**: `SupportedConstraints` - The constraint names reported by the mocked `getSupportedConstraints()`. Kept in sync with the mocked device by `mock()`.
- **canvasScaleFactor**: `number` - Scale factor for the image in the canvas, clamped to a minimum of 0.1. Configurable.
- **mediaTimeout**: `number` - Timeout for media loading in milliseconds (default: 60000 = 60 seconds). Applied to both images and videos. Must be positive. Configurable.
- **timerMode**: `TimerMode` - Timer strategy for the canvas drawing loop (default: `TimerMode.SetInterval`). See [TimerMode](#timermode). Configurable.
- **frameOutput**: `FrameOutput` - How frames reach the page (default: `FrameOutput.Canvas`). Read by the next `getUserMedia` call. See [FrameOutput](#frameoutput). Configurable.

The four marked *configurable* are the members of `ConfigurableSettings`, the argument to `configure()`:

```typescript
interface ConfigurableSettings {
  canvasScaleFactor?: number;
  mediaTimeout?: number;
  timerMode?: TimerMode;
  frameOutput?: FrameOutput;
}
```

---

### `DeviceConfig`

Represents configuration settings for mock devices, including available video resolutions and media device information like device ID and group ID. Used in `MediaMock.mock()` to apply device-specific settings.

```typescript
interface DeviceConfig {
  videoResolutions: { width: number; height: number }[];
  mediaDeviceInfo: MockMediaDeviceInfo[];
  supportedConstraints: SupportedConstraints;
}

type SupportedConstraints = Partial<
  Record<
    | keyof MediaTrackSupportedConstraints
    | "torch"
    | "volume"
    | "whiteBalanceMode"
    | "zoom",
    boolean
  >
>;

interface MockMediaDeviceInfo extends MediaDeviceInfo {
  getCapabilities: () => EnhancedMediaTrackCapabilities;
}

```

---

## Unit testing without a browser

A DOM emulator has no rasteriser and no codecs, so it can never produce real frames. It can still answer every question about *which devices exist and what they can do* — and that is what most unit tests actually ask. Pass `frames: false` and `audio: false` to get that half:

```typescript
import { MediaMock, devices } from "@eatsjobs/media-mock";

MediaMock.mock(devices["iPhone 12"], { frames: false, audio: false });

await navigator.mediaDevices.enumerateDevices();      // the emulated device list
navigator.mediaDevices.getSupportedConstraints();     // the device's constraints

const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
const [track] = stream.getVideoTracks();
track.label;                    // "Back Camera"
track.getSettings().deviceId;   // the selected camera's id
track.getCapabilities().torch;  // true
```

`navigator.mediaDevices` does not exist in these environments, so `mock()` installs one and `unmock()` removes it again — including the `navigator` object itself on Node below v21, which has none. The stream and its tracks satisfy `instanceof MediaStream` / `instanceof MediaStreamTrack` wherever the environment defines those interfaces. The track is live and fully described but carries no pixels; put a `<video>` in front of it and nothing will paint.

**What works:** `enumerateDevices`, `getSupportedConstraints`, `getCapabilities`, device selection by `deviceId`/`facingMode`, constraint refusal (`OverconstrainedError`, `NotFoundError`, `TypeError`), error simulation, the permission prompt and `navigator.permissions.query` (a minimal `navigator.permissions` is installed under jsdom, which has none), redaction while permission is denied, and `devicechange` events.

**What does not:** frames of any kind, audio tracks, and anything that loads media from a URL — an emulator has no server to fetch `./assets/frame.png` from. Use `setSource()` only in a real browser.

| | node | happy-dom | jsdom |
| --- | --- | --- | --- |
| Device emulation (`frames: false`) | yes | yes | yes |
| Real frames | no | no | no |
| Audio tracks | no | no | no |

happy-dom and jsdom are equally usable for the device half — the library's own emulator suite runs green on both. Neither can paint, and they fail differently if you try (happy-dom returns a null canvas context; jsdom's `<img>` never settles at all), so leaving `frames` at its default in either raises an error naming the option before any media is loaded, rather than hanging until the media timeout.

Adding `canvas` or a canvas mock to jsdom does not change this: node-canvas has no `captureStream`, and jsdom's `<img>` still will not load a data URI. Frames need a real browser.

## Testing with Playwright

The mock replaces methods on `MediaDevices.prototype`, so it takes effect from the moment the module runs — but only in the realm it runs in. Two consequences worth knowing:

- **Install it before the page's own scripts.** If your app calls `getUserMedia` during startup, set the mock up in `page.addInitScript()` rather than after `page.goto()`.
- **It does not reach into iframes.** Each frame is its own realm with its own `MediaDevices.prototype`. A page under test that runs your camera code inside an iframe will see the real (or missing) camera there.

### WebKitGTK never reports `readyState === 4`

A `<video>` fed a `MediaStream` stays at `HAVE_FUTURE_DATA` (3) forever under **WebKitGTK** — WebKit on Linux, which is the build Playwright ships and CI containers run. WebKit on macOS and on real machines reaches 4, as does Chromium everywhere, so this is a limitation of that one port rather than of WebKit generally.

It is not specific to this library either: a bare `canvas.captureStream()` behaves the same way there, while a plain video file in the same browser reaches 4.

`emulateVideoFrameCallback` corrects this along with the callback — see [below](#emulatevideoframecallback). Where you control the waiting code, an event is still the better thing to wait on: see [What to wait on instead](#what-to-wait-on-instead).

Playback is healthy regardless — `currentTime` advances, frames arrive at the requested rate — so wait on an event rather than polling the property:

```typescript
const video = document.createElement("video");
video.srcObject = await navigator.mediaDevices.getUserMedia({ video: true });
await video.play();

// Portable: fires on Chromium and WebKit alike
await new Promise((resolve) => video.addEventListener("playing", resolve, { once: true }));

// Or wait for an actual frame
await new Promise((resolve) => video.requestVideoFrameCallback(resolve));
```

`canplay`, `canplaythrough`, `loadeddata` and `playing` all fire on both engines. Only `readyState === 4` is unreliable.

### Under xvfb, WebKit never fires `requestVideoFrameCallback`

A second, independent defect, and the one that bites hardest. Measured with Playwright 1.60 in `mcr.microsoft.com/playwright:v1.60.0-noble`, six seconds per cell:

| Engine | Mode | `readyState` | rVFC calls | frames decoded |
| --- | --- | --- | --- | --- |
| Chromium | headless | 4 | 170 | 172 |
| Chromium | xvfb | 4 | 177 | 179 |
| WebKit | headless | **3** | 163 | 163 |
| WebKit | **xvfb** | **3** | **0** | 180 |

It is not a visibility problem. With the page reporting `document.hidden=false`, `visibilityState=visible` and `hasFocus=true`, and `requestAnimationFrame` ticking 1175 times, rVFC stays at zero for every arrangement:

| Arrangement under xvfb | rVFC | frames decoded | `drawImage` sees |
| --- | --- | --- | --- |
| canvas and video both visible, in the viewport | 0 | 89 | changing frames |
| canvas `display: none` | 0 | 90 | changing frames |
| canvas positioned offscreen | 0 | 90 | changing frames |
| video `display: none` | 0 | 91 | changing frames |
| video below the fold | 0 | 91 | changing frames |
| video sized `0x0` | 0 | 91 | changing frames |

So the frames are decoded, and they are reachable — `drawImage(video, ...)` returns fresh, alternating content throughout. Only the callback is never invoked. Hiding the canvas (which this library does) is not the cause, and neither is the video's size, position or `display`.

### What to wait on instead

Both symptoms have one cause — frames are never presented — and both readiness signals are derived from presentation:

- **rVFC silent** happens only under a virtual monitor. **Running WebKit headless restores it**, and where CI allows that it is the cleanest fix.
- **`readyState` stuck at 3** happens in WebKit on Linux either way. Headless does *not* fix it; nothing does.

Waiting on `playing` or `canplay` sidesteps both, and those fire correctly in every case above. Where the waiting code is yours, prefer that. Where it is not, `emulateVideoFrameCallback` answers both.

#### `emulateVideoFrameCallback`

Makes the mock stand in for both presentation-derived signals, for consumers that cannot be changed:

```typescript
MediaMock.mock(devices["iPhone 12"], { emulateVideoFrameCallback: true });
```

Measured through the built bundle in the same container, five seconds per row:

| WebKit on Linux | rVFC calls | `readyState` reached 4 | after frames stop |
| --- | --- | --- | --- |
| xvfb, default | 0 | never | 2 |
| xvfb, with the option | 139 | 501ms | 2 |
| headless, default | 136 | never | 2 |
| headless, with the option | 139 | 502ms | 2 |

Both answers come from the same evidence — the video's decoded frame count advancing — so neither speaks before a frame has arrived. The last column is the point: once frames stop, both fall silent again and `readyState` drops back to the browser's own value. **A stalled stream still looks stalled**, which is the one thing a readiness signal must not get wrong.

Scoped narrowly: only videos playing a stream this library produced are affected, so other media on the page is untouched, and `unmock()` restores both the callback and the property.

Off by default. Every other engine reports these correctly on its own, and standing in for a working browser is not something to do unasked.

The signals below need no option at all and hold everywhere:

```typescript
const before = video.getVideoPlaybackQuality().totalVideoFrames;
await new Promise((resolve) => setTimeout(resolve, 200));
const flowing = video.getVideoPlaybackQuality().totalVideoFrames > before;
```

And if you need the pixels rather than just a readiness signal, `drawImage` works under xvfb even though rVFC does not:

```typescript
const scratch = document.createElement("canvas");
scratch.width = video.videoWidth;
scratch.height = video.videoHeight;
scratch.getContext("2d").drawImage(video, 0, 0);
```

### WebKit on Linux sometimes stops a canvas stream after the first frame

A third defect, separate from [`readyState` stuck at 3](#webkitgtk-never-reports-readystate--4) and from [the silent `requestVideoFrameCallback`](#under-xvfb-webkit-never-fires-requestvideoframecallback), and intermittent. In WebKit on Linux, a `<video>` playing a canvas-capture stream occasionally stops after its first frame and never starts again. It happens both headed under xvfb and headless. The measurements below were taken headed under xvfb, with Playwright WebKit on iPhone emulation.

What a stalled video looks like:

- `getVideoPlaybackQuality().totalVideoFrames` stays at 0 or 1.
- `readyState` is 3 or 4, so nothing looks wrong from the outside.
- The stream's video track is `live`, `enabled` and not `muted` throughout.

Roughly 4–10% of page loads stalled in a run, in clusters over time. A stall never cleared by itself: waiting 2 s brought no new frames in any of them. A consumer waiting for a frame, with `requestVideoFrameCallback` or any other signal derived from presentation, waits until its own timeout.

It is not caused by this library. In 194 loads, 4 of 98 stalled with `emulateVideoFrameCallback` on and 6 of 96 with it off, and a bare `canvas.captureStream(30)` stalls the same way ([#91](https://github.com/eatsjobs/media-mock/issues/91)). A downstream camera e2e suite running headed WebKit under xvfb saw it on a few percent of camera starts.

Five ways to restart a stalled video were tried. A restart counted as working only if the video then held at least 15 fps for 1.5 s:

| Method | Recovered |
| --- | --- |
| Toggle `track.enabled` | 8 of 9 |
| Set `srcObject` to the same stream again | 6 of 8 |
| `pause()` then `play()` | 3 of 6 |
| `load()` then `play()` | 3 of 7 |
| `requestFrame()` | 0 of 7 |

No single method always works, but trying them in turn recovered every stall seen (20 of 20).

With `emulateVideoFrameCallback` on, the mock now does that for the videos it is driving. When a video that is playing a stream this library produced and has a `requestVideoFrameCallback` waiting shows no new frame for 1.5 s (or five frame intervals, if that is longer), it logs a warning and restarts the video, one step at a time, waiting 1 s (or three frame intervals, if that is longer) after each for frames to resume:

1. Toggle `track.enabled` off for 50 ms, then back on.
2. Set `srcObject` to the same stream again and call `play()`.
3. Call `load()` and `play()`.
4. If frames still have not come back after step 3, log that the video could not be restarted. The video is then left alone for good, with no further warning.

The first warning is the one you will see in your test log:

```text
media-mock: a <video> playing a mocked stream has stopped showing new frames while its track is live. WebKit sometimes stops a canvas-capture stream after its first frame (see https://github.com/eatsjobs/media-mock/tree/main/packages/media-mock#webkit-on-linux-sometimes-stops-a-canvas-stream-after-the-first-frame). Restarting it by toggling track.enabled.
```

Later steps log `the stalled <video> is still showing no new frames` with the step being tried, and a successful restart logs `the stalled <video> recovered and shows new frames again`.

The recovery is deliberately cautious:

- It only acts on a video that has a `requestVideoFrameCallback` waiting, has shown or loaded its first frame, is playing in a visible tab, and has a live, enabled, unmuted track. A video still starting up is not a stall, however slow the machine. A suite that only polls `totalVideoFrames` or calls `drawImage`, and never asks for a frame callback, gets no warning and no restart: use the manual workaround below. A paused element, a hidden tab, a stopped or disabled track, and a video whose source was swapped to a canvas the mock is no longer painting are all left alone.
- It only watches streams captured from the canvas the mock paints. A stream captured from a canvas you render yourself (`setSource(canvas)`) is not watched: the mock cannot tell a canvas you left static or paused on purpose from a stall. Use the manual workaround below if your canvas stream stalls. A custom `FrameSource` whose `drawInto` leaves the canvas as it was should return `false`, so a video it froze on purpose is left alone.
- A video is restarted at most 3 times per stream, counting every restart that began, whether it brought frames back, could not, or was cut short because the video was paused or its callback cancelled. If it stalls again after three restarts, it logs one last warning and is left alone while it plays that stream.
- Time the main thread spends blocked does not count toward the 1.5 s: a long task stops the mock painting too, so it is not taken for a stall. Frames shown while a toggle holds the track disabled do not count as a recovery either.
- It never overrides your `track.enabled`: if you set it while a toggle holds the track disabled, the toggle leaves your value in place.
- It never fires a callback without a frame. A restart only starts the stream again; the pending `requestVideoFrameCallback` runs once a real frame arrives.

Setting `srcObject` again (step 2) and `load()` (step 3) both re-run the browser's media load algorithm, so after either the element fires `abort`, `emptied`, `loadstart`, `loadedmetadata`, `loadeddata`, `canplay` and `playing` again. Toggling `track.enabled` fires no events on the element. Code that reacts to `loadedmetadata` should expect to see it again for a video that was restarted. A `play()` promise still pending at that moment rejects with an `AbortError`, as the load algorithm requires; a catch handler that reports a camera error will see it even though the mock then plays the video again. This only happens where the video would otherwise have hung.

Without `emulateVideoFrameCallback` there is neither a warning nor a recovery, although the stall happens just the same. Where you control the test, watch the frame count yourself and toggle the track when it stops moving:

```typescript
async function restartIfStalled(video: HTMLVideoElement) {
  const frames = () => video.getVideoPlaybackQuality().totalVideoFrames;
  const before = frames();
  await new Promise((resolve) => setTimeout(resolve, 1500));
  if (video.paused || frames() !== before) return;
  if (!(video.srcObject instanceof MediaStream)) return;

  const [track] = video.srcObject.getVideoTracks();
  if (track?.readyState !== "live") return;
  track.enabled = false;
  await new Promise((resolve) => setTimeout(resolve, 50));
  track.enabled = true;
}
```

If the toggle does not bring frames back, setting `srcObject` again and calling `play()` is the next thing to try, as above. Do not `await` that `play()`: in the WebKit builds that stall, it can stay pending forever.

### Debugging

`enableDebugMode()` appends the canvas and the loaded image used by the canvas to the document.body. Once a stream is live, a thumbnail in the bottom-right corner plays it and shows the format and rate of the frames it delivers, read the way a consumer reads them — `NV12 · 30 fps` with [NV12 output](#delivering-yuv-frames-like-a-real-camera), `BGRA · 30 fps` with canvas capture.

```typescript

import { MediaMock, devices } from "@eatsjobs/media-mock";

// Configure and initialize MediaMock with default settings
MediaMock
  .enableDebugMode()
  .mock(devices["iPhone 12"]); // or devices["Samsung Galaxy M53"] for Android, "Mac Desktop" for desktop mediaDevice emulation

await MediaMock.setSource("./assets/640x480-sample.png");

// Set up a video element to display the stream
const videoElement = document.createElement("video");
document.body.appendChild(videoElement);

videoElement.srcObject = await navigator.mediaDevices.getUserMedia({ video: true });
videoElement.play();

```

### Similar libraries

- [https://github.com/theopenwebjp/get-user-media-mock](https://github.com/theopenwebjp/get-user-media-mock)
