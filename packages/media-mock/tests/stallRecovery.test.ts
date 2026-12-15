import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";
import { createMediaMock, devices } from "../lib/main";
import { VideoFrameCallbackDriver } from "../lib/videoFrameCallback";
import {
  asPlaying,
  attach,
  recordEnabled,
  recordSrcObject,
  withFrameCounter,
} from "./videoHelpers";

/**
 * WebKit sometimes stops a `<video>` playing a canvas stream after its first
 * frame, and the emulated callback then waits forever. The driver warns and
 * restarts such a video. The frame count is driven by hand, so a stall is a
 * counter that stops moving.
 */
const README_URL =
  "https://github.com/eatsjobs/media-mock/tree/main/packages/media-mock#webkit-on-linux-sometimes-stops-a-canvas-stream-after-the-first-frame";

const WINDOW_MS = 200;
const STEP_MS = 200;
const LONGER_THAN_THE_WINDOW_MS = 500;
const PAST_THE_NEXT_RESTART_STEP_MS = 700;
const DEFAULT_WINDOW_PLUS_MARGIN_MS = 2500;
const DEFAULT_WINDOW_AND_STEPS_PLUS_MARGIN_MS = 5500;

const BLOCKED_LONGER_THAN_A_FEW_POLLS_MS = 150;
const BLOCKED_LONGER_THAN_THE_WINDOW_MS = 400;

function blockMainThread(ms: number): void {
  const until = performance.now() + ms;
  while (performance.now() < until) {
    // Busy-waits, as a long task or a starved runner would.
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function canvasStream(): MediaStream {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  canvas.getContext("2d")?.fillRect(0, 0, 64, 64);
  return canvas.captureStream(30);
}

describe("restarting a stalled video", () => {
  let driver: VideoFrameCallbackDriver;
  let owned: WeakSet<MediaStream>;
  let streams: MediaStream[];
  let videos: HTMLVideoElement[];
  let warn: MockInstance<typeof console.warn>;

  beforeEach(() => {
    owned = new WeakSet();
    streams = [];
    videos = [];
    warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    driver = new VideoFrameCallbackDriver({
      windowMs: WINDOW_MS,
      stepMs: STEP_MS,
    });
    driver.install(
      (stream) => owned.has(stream),
      () => true,
    );
  });

  afterEach(() => {
    driver.uninstall();
    for (const video of videos) {
      video.remove();
    }
    for (const stream of streams) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }
    vi.restoreAllMocks();
  });

  function ownedStream(): MediaStream {
    const stream = canvasStream();
    owned.add(stream);
    streams.push(stream);
    return stream;
  }

  function playingVideo() {
    const stream = ownedStream();
    const video = attach(stream);
    videos.push(video);
    const counter = withFrameCounter(video);
    counter.frames = 1;
    const { state, play } = asPlaying(video);
    const [track] = stream.getVideoTracks();
    return { stream, track, video, counter, state, play };
  }

  function expectWarningWith(...fragments: string[]) {
    expect(warn).toHaveBeenCalledWith(
      expect.toSatisfy(
        (message: unknown) =>
          typeof message === "string" &&
          fragments.every((fragment) => message.includes(fragment)),
      ),
    );
  }

  it("should toggle track.enabled once a video stalls", async () => {
    const { track, video } = playingVideo();
    const enabledWrites = recordEnabled(track);
    video.requestVideoFrameCallback(() => undefined);

    await vi.waitFor(() => expect(enabledWrites).toEqual([false, true]), {
      timeout: 3000,
    });
    expectWarningWith("media-mock:", README_URL, "track.enabled");
  });

  it("should deliver the pending callback once the restart brings frames", async () => {
    const { track, video, counter } = playingVideo();
    const enabledWrites = recordEnabled(track);
    const delivered = vi.fn();
    video.requestVideoFrameCallback(delivered);

    await vi.waitFor(() => expect(enabledWrites).toEqual([false, true]), {
      timeout: 3000,
    });
    expect(delivered).not.toHaveBeenCalled();
    counter.frames = 3;

    await vi.waitFor(() => expect(delivered).toHaveBeenCalledOnce());
    await vi.waitFor(() => expectWarningWith("recovered"));
  });

  it("should escalate to srcObject and then load() while frames stay flat", async () => {
    const { stream, video, play } = playingVideo();
    const steps: string[] = [];
    const srcObjectWrites = recordSrcObject(video, () =>
      steps.push("srcObject"),
    );
    play.mockImplementation(() => {
      steps.push("play");
      return Promise.resolve();
    });
    video.load = vi.fn(() => {
      steps.push("load");
    });
    video.requestVideoFrameCallback(() => undefined);

    await vi.waitFor(() => expectWarningWith("could not restart"), {
      timeout: 3000,
    });
    expectWarningWith("srcObject");
    expectWarningWith("load()");
    expect(warn).toHaveBeenLastCalledWith(
      expect.stringContaining("could not restart"),
    );
    expect(srcObjectWrites).toEqual([stream]);
    expect(steps).toEqual(["srcObject", "play", "load", "play"]);
  });

  it("should leave a video that has not shown its first frame alone", async () => {
    const { track, video, counter } = playingVideo();
    counter.frames = 0;
    Object.defineProperty(video, "readyState", {
      configurable: true,
      get: () => HTMLMediaElement.HAVE_METADATA,
    });
    const enabledWrites = recordEnabled(track);
    video.requestVideoFrameCallback(() => undefined);

    await wait(PAST_THE_NEXT_RESTART_STEP_MS);

    expect(enabledWrites).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("should carry a restart on through a main thread blocked mid-step", async () => {
    const { stream, track, video } = playingVideo();
    const enabledWrites = recordEnabled(track, (enabled) => {
      if (enabled) {
        blockMainThread(BLOCKED_LONGER_THAN_A_FEW_POLLS_MS);
      }
    });
    const srcObjectWrites = recordSrcObject(video);
    video.requestVideoFrameCallback(() => undefined);

    await vi.waitFor(() => expect(srcObjectWrites).toEqual([stream]), {
      timeout: 3000,
    });
    expect(enabledWrites).toEqual([false, true]);
  });

  it("should not count a blocked main thread toward the stall window", async () => {
    const { track, video } = playingVideo();
    const enabledWrites = recordEnabled(track);
    video.requestVideoFrameCallback(() => undefined);
    await wait(20);

    blockMainThread(BLOCKED_LONGER_THAN_THE_WINDOW_MS);
    await wait(30);

    expect(enabledWrites).toEqual([]);
  });

  it("should not take frames shown while the toggle holds the track for a recovery", async () => {
    const { stream, track, video, counter } = playingVideo();
    const enabledWrites = recordEnabled(track, (enabled) => {
      if (!enabled) {
        setTimeout(() => {
          counter.frames += 2;
        }, 10);
      }
    });
    const srcObjectWrites = recordSrcObject(video);
    const watchEveryFrame = () => {
      video.requestVideoFrameCallback(watchEveryFrame);
    };
    watchEveryFrame();

    await vi.waitFor(() => expect(srcObjectWrites).toEqual([stream]), {
      timeout: 3000,
    });
    expect(warn).not.toHaveBeenCalledWith(expect.stringContaining("recovered"));
    expect(enabledWrites).toEqual([false, true]);
  });

  it("should leave the track disabled when the consumer disables it while two videos toggle it", async () => {
    const { stream, track, video } = playingVideo();
    const second = attach(stream);
    videos.push(second);
    withFrameCounter(second).frames = 1;
    asPlaying(second);
    let consumerDisabled = false;
    const enabledWrites = recordEnabled(track, (enabled) => {
      if (!enabled && !consumerDisabled) {
        consumerDisabled = true;
        setTimeout(() => {
          track.enabled = false;
        }, 10);
      }
    });
    video.requestVideoFrameCallback(() => undefined);
    second.requestVideoFrameCallback(() => undefined);

    await vi.waitFor(() => expect(enabledWrites).toContain(false), {
      timeout: 3000,
    });
    await wait(PAST_THE_NEXT_RESTART_STEP_MS);

    expect(enabledWrites).not.toContain(true);
    expect(track.enabled).toBe(false);
  });

  it("should leave the track disabled when the consumer disables it during the toggle", async () => {
    const { track, video } = playingVideo();
    const enabledWrites = recordEnabled(track, (enabled) => {
      if (!enabled && enabledWrites.length === 1) {
        setTimeout(() => {
          track.enabled = false;
        }, 10);
      }
    });
    video.requestVideoFrameCallback(() => undefined);

    await vi.waitFor(() => expect(enabledWrites).toEqual([false, false]), {
      timeout: 3000,
    });
    await wait(PAST_THE_NEXT_RESTART_STEP_MS);

    expect(enabledWrites).toEqual([false, false]);
    expect(track.enabled).toBe(false);
  });

  it("should leave the track disabled when the consumer disables it just before uninstall", async () => {
    const { track, video } = playingVideo();
    const firstWrite = new Promise<void>((resolve) => {
      recordEnabled(track, () => resolve());
    });
    video.requestVideoFrameCallback(() => undefined);

    await firstWrite;
    track.enabled = false;
    driver.uninstall();

    expect(track.enabled).toBe(false);
  });

  it("should reach load() when setting srcObject again starts the element over", async () => {
    const { video, counter } = playingVideo();
    let reloaded = false;
    Object.defineProperty(video, "readyState", {
      configurable: true,
      get: () =>
        reloaded
          ? HTMLMediaElement.HAVE_NOTHING
          : HTMLMediaElement.HAVE_ENOUGH_DATA,
    });
    recordSrcObject(video, () => {
      reloaded = true;
      counter.frames = 0;
    });
    const load = vi.fn();
    video.load = load;
    video.requestVideoFrameCallback(() => undefined);

    await vi.waitFor(() => expect(load).toHaveBeenCalledOnce(), {
      timeout: 3000,
    });
  });

  it("should leave a paused video alone", async () => {
    const { track, video, state } = playingVideo();
    state.paused = true;
    const enabledWrites = recordEnabled(track);
    video.requestVideoFrameCallback(() => undefined);

    await wait(PAST_THE_NEXT_RESTART_STEP_MS);

    expect(enabledWrites).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("should leave a disabled track alone", async () => {
    const { track, video } = playingVideo();
    track.enabled = false;
    const enabledWrites = recordEnabled(track);
    video.requestVideoFrameCallback(() => undefined);

    await wait(PAST_THE_NEXT_RESTART_STEP_MS);

    expect(enabledWrites).toEqual([]);
  });

  it("should not unpause a video the consumer paused mid-recovery", async () => {
    const { track, video, state, play } = playingVideo();
    const enabledWrites = recordEnabled(track, (enabled) => {
      if (enabled) {
        state.paused = true;
      }
    });
    const srcObjectWrites = recordSrcObject(video);
    video.requestVideoFrameCallback(() => undefined);

    await vi.waitFor(() => expect(enabledWrites).toEqual([false, true]), {
      timeout: 3000,
    });
    await wait(PAST_THE_NEXT_RESTART_STEP_MS);

    expect(srcObjectWrites).toEqual([]);
    expect(play).not.toHaveBeenCalled();
  });

  it("should start a fresh window for a video that was not waiting on a frame", async () => {
    const { track, video, counter } = playingVideo();
    let firstToggleAt: number | undefined;
    const enabledWrites = recordEnabled(track, () => {
      firstToggleAt ??= performance.now();
    });
    const delivered = new Promise((resolve) => {
      video.requestVideoFrameCallback(resolve);
    });
    counter.frames = 2;
    await delivered;
    await wait(LONGER_THAN_THE_WINDOW_MS);

    const requestedAt = performance.now();
    video.requestVideoFrameCallback(() => undefined);

    await vi.waitFor(() => expect(enabledWrites).toEqual([false, true]), {
      timeout: 3000,
    });
    expect(firstToggleAt).toBeGreaterThanOrEqual(requestedAt + WINDOW_MS);
  });

  it("should not resume a restart after a time without a pending callback", async () => {
    const { track, video } = playingVideo();
    const firstRequest = video.requestVideoFrameCallback(() => undefined);
    const enabledWrites = recordEnabled(track, (enabled) => {
      if (enabled) {
        video.cancelVideoFrameCallback(firstRequest);
      }
    });
    const srcObjectWrites = recordSrcObject(video);

    await vi.waitFor(() => expect(enabledWrites).toEqual([false, true]), {
      timeout: 3000,
    });
    await wait(LONGER_THAN_THE_WINDOW_MS);
    video.requestVideoFrameCallback(() => undefined);

    await vi.waitFor(
      () => expect(enabledWrites).toEqual([false, true, false, true]),
      { timeout: 3000 },
    );
    expect(srcObjectWrites).toEqual([]);
  });

  it("should re-enable the track if uninstalled mid-toggle", async () => {
    const { track, video } = playingVideo();
    let enabledWrites: boolean[] = [];
    const firstWrite = new Promise<void>((resolve) => {
      enabledWrites = recordEnabled(track, () => resolve());
    });
    video.requestVideoFrameCallback(() => undefined);

    await firstWrite;
    driver.uninstall();

    expect(track.enabled).toBe(true);
    const writesAtUninstall = [...enabledWrites];
    await wait(300);
    expect(enabledWrites).toEqual(writesAtUninstall);
  });

  it("should watch a new stream from scratch after giving up", async () => {
    const { video } = playingVideo();
    video.load = vi.fn();
    video.requestVideoFrameCallback(() => undefined);

    await vi.waitFor(() => expectWarningWith("could not restart"), {
      timeout: 3000,
    });
    const next = ownedStream();
    const [nextTrack] = next.getVideoTracks();
    const enabledWrites = recordEnabled(nextTrack);
    video.srcObject = next;
    withFrameCounter(video).frames = 1;

    await vi.waitFor(() => expect(enabledWrites).toEqual([false, true]), {
      timeout: 3000,
    });
  });

  it("should ignore a pending callback whose video lost its stream", async () => {
    const errors: ErrorEvent[] = [];
    const onError = (event: ErrorEvent) => errors.push(event);
    window.addEventListener("error", onError);
    try {
      const { video } = playingVideo();
      video.requestVideoFrameCallback(() => undefined);
      video.srcObject = null;

      await wait(PAST_THE_NEXT_RESTART_STEP_MS);

      expect(warn).not.toHaveBeenCalled();
      expect(errors).toEqual([]);
    } finally {
      window.removeEventListener("error", onError);
    }
  });
});

describe("patching prototypes while installed", () => {
  const enabledDescriptor = Object.getOwnPropertyDescriptor(
    MediaStreamTrack.prototype,
    "enabled",
  ) as PropertyDescriptor;
  const nativeRequest = HTMLVideoElement.prototype.requestVideoFrameCallback;
  const nativeCancel = HTMLVideoElement.prototype.cancelVideoFrameCallback;

  afterEach(() => {
    Object.defineProperty(
      MediaStreamTrack.prototype,
      "enabled",
      enabledDescriptor,
    );
    HTMLVideoElement.prototype.requestVideoFrameCallback = nativeRequest;
    HTMLVideoElement.prototype.cancelVideoFrameCallback = nativeCancel;
  });

  it("should keep frame-callback patches made after install when uninstalled", () => {
    const driver = new VideoFrameCallbackDriver();
    driver.install(
      () => false,
      () => false,
    );
    const laterRequest = vi.fn(() => 0);
    const laterCancel = vi.fn();
    HTMLVideoElement.prototype.requestVideoFrameCallback = laterRequest;
    HTMLVideoElement.prototype.cancelVideoFrameCallback = laterCancel;

    driver.uninstall();

    expect(HTMLVideoElement.prototype.requestVideoFrameCallback).toBe(
      laterRequest,
    );
    expect(HTMLVideoElement.prototype.cancelVideoFrameCallback).toBe(
      laterCancel,
    );
  });

  it("should put the native frame callbacks back when nothing patched them since", () => {
    const driver = new VideoFrameCallbackDriver();
    driver.install(
      () => false,
      () => false,
    );

    driver.uninstall();

    expect(HTMLVideoElement.prototype.requestVideoFrameCallback).toBe(
      nativeRequest,
    );
    expect(HTMLVideoElement.prototype.cancelVideoFrameCallback).toBe(
      nativeCancel,
    );
  });

  it("should keep an enabled patch made after install when uninstalled", () => {
    const driver = new VideoFrameCallbackDriver();
    driver.install(
      () => false,
      () => false,
    );
    const installed = Object.getOwnPropertyDescriptor(
      MediaStreamTrack.prototype,
      "enabled",
    ) as PropertyDescriptor;
    const laterPatch = vi.fn(function (
      this: MediaStreamTrack,
      enabled: boolean,
    ) {
      installed.set?.call(this, enabled);
    });
    Object.defineProperty(MediaStreamTrack.prototype, "enabled", {
      ...installed,
      set: laterPatch,
    });

    driver.uninstall();

    expect(
      Object.getOwnPropertyDescriptor(MediaStreamTrack.prototype, "enabled")
        ?.set,
    ).toBe(laterPatch);
  });

  it("should install where MediaStreamTrack is missing", () => {
    const driver = new VideoFrameCallbackDriver();
    const nativeTrack = globalThis.MediaStreamTrack;
    Reflect.deleteProperty(globalThis, "MediaStreamTrack");
    try {
      expect(() =>
        driver.install(
          () => false,
          () => false,
        ),
      ).not.toThrow();
    } finally {
      globalThis.MediaStreamTrack = nativeTrack;
      driver.uninstall();
    }
  });
});

describe("restarting only streams the mock is still painting", () => {
  const mock = createMediaMock();
  const videos: HTMLVideoElement[] = [];
  const streams: MediaStream[] = [];
  let warn: MockInstance<typeof console.warn>;

  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    mock.mock(devices["iPhone 12"], { emulateVideoFrameCallback: true });
  });

  afterEach(() => {
    mock.unmock();
    for (const video of videos.splice(0)) {
      video.remove();
    }
    for (const stream of streams.splice(0)) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }
    vi.restoreAllMocks();
  });

  async function playingMockedVideo() {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    streams.push(stream);
    const video = attach(stream);
    videos.push(video);
    withFrameCounter(video).frames = 1;
    asPlaying(video);
    const [track] = stream.getVideoTracks();
    return { stream, track, video };
  }

  it("should restart a stalled video playing the mocked stream", async () => {
    const { track, video } = await playingMockedVideo();
    const enabledWrites = recordEnabled(track);
    video.requestVideoFrameCallback(() => undefined);

    await vi.waitFor(() => expect(enabledWrites).toEqual([false, true]), {
      timeout: 6000,
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("track.enabled"));
  });

  it("should leave a stream alone once a source swap left it on a dead canvas", async () => {
    const { track, video } = await playingMockedVideo();
    const consumerCanvas = document.createElement("canvas");
    consumerCanvas.width = 64;
    consumerCanvas.height = 64;
    await mock.setSource(consumerCanvas);
    const enabledWrites = recordEnabled(track);
    video.requestVideoFrameCallback(() => undefined);

    await wait(DEFAULT_WINDOW_PLUS_MARGIN_MS);

    expect(enabledWrites).toEqual([]);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("different canvas"),
    );
  });

  it("should leave a stream captured from a canvas the consumer renders alone", async () => {
    const consumerCanvas = document.createElement("canvas");
    consumerCanvas.width = 64;
    consumerCanvas.height = 64;
    consumerCanvas.getContext("2d")?.fillRect(0, 0, 64, 64);
    await mock.setSource(consumerCanvas);
    const { track, video } = await playingMockedVideo();
    const enabledWrites = recordEnabled(track);
    const srcObjectWrites = recordSrcObject(video);
    video.requestVideoFrameCallback(() => undefined);

    await wait(DEFAULT_WINDOW_AND_STEPS_PLUS_MARGIN_MS);

    expect(enabledWrites).toEqual([]);
    expect(srcObjectWrites).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("should leave a stream alone while its source leaves the canvas as it was", async () => {
    await mock.setSource({
      size: { width: 64, height: 64 },
      drawInto: () => false,
    });
    const { track, video } = await playingMockedVideo();
    const enabledWrites = recordEnabled(track);
    video.requestVideoFrameCallback(() => undefined);

    await wait(DEFAULT_WINDOW_PLUS_MARGIN_MS);

    expect(enabledWrites).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("should leave a video on an earlier stream alone after a new getUserMedia", async () => {
    const { track, video } = await playingMockedVideo();
    const enabledWrites = recordEnabled(track);
    const next = await navigator.mediaDevices.getUserMedia({ video: true });
    streams.push(next);
    expect(video.srcObject).not.toBe(next);
    video.requestVideoFrameCallback(() => undefined);

    await wait(DEFAULT_WINDOW_PLUS_MARGIN_MS);

    expect(enabledWrites).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });
});
