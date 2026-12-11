import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";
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

const LONGER_THAN_A_STALL_AND_ALL_STEPS_MS = 700;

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
    driver = new VideoFrameCallbackDriver({ windowMs: 200, stepMs: 200 });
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
    const srcObjectWrites = recordSrcObject(video);
    const load = vi.fn();
    video.load = load;
    video.requestVideoFrameCallback(() => undefined);

    await vi.waitFor(() => expect(srcObjectWrites).toEqual([stream]), {
      timeout: 3000,
    });
    expect(play).toHaveBeenCalledOnce();
    expect(load).not.toHaveBeenCalled();

    await vi.waitFor(() => expect(load).toHaveBeenCalledOnce(), {
      timeout: 3000,
    });
    expect(play).toHaveBeenCalledTimes(2);

    await vi.waitFor(() => expectWarningWith("could not restart"), {
      timeout: 3000,
    });
    expectWarningWith("srcObject");
    expectWarningWith("load()");
    expect(warn).toHaveBeenLastCalledWith(
      expect.stringContaining("could not restart"),
    );
  });

  it("should leave a paused video alone", async () => {
    const { track, video, state } = playingVideo();
    state.paused = true;
    const enabledWrites = recordEnabled(track);
    video.requestVideoFrameCallback(() => undefined);

    await wait(LONGER_THAN_A_STALL_AND_ALL_STEPS_MS);

    expect(enabledWrites).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("should leave a disabled track alone", async () => {
    const { track, video } = playingVideo();
    track.enabled = false;
    const enabledWrites = recordEnabled(track);
    video.requestVideoFrameCallback(() => undefined);

    await wait(LONGER_THAN_A_STALL_AND_ALL_STEPS_MS);

    expect(enabledWrites).toEqual([]);
  });

  it("should not unpause a video the consumer paused mid-recovery", async () => {
    const { track, video, state, play } = playingVideo();
    const enabledWrites = recordEnabled(track);
    const srcObjectWrites = recordSrcObject(video);
    video.requestVideoFrameCallback(() => undefined);

    await vi.waitFor(() => expect(enabledWrites).toEqual([false, true]), {
      timeout: 3000,
    });
    state.paused = true;
    await wait(LONGER_THAN_A_STALL_AND_ALL_STEPS_MS);

    expect(srcObjectWrites).toEqual([]);
    expect(play).not.toHaveBeenCalled();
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

      await wait(LONGER_THAN_A_STALL_AND_ALL_STEPS_MS);

      expect(warn).not.toHaveBeenCalled();
      expect(errors).toEqual([]);
    } finally {
      window.removeEventListener("error", onError);
    }
  });
});
