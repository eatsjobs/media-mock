import { vi } from "vitest";

/**
 * Drives the video's decoded frame count by hand.
 *
 * Playwright's WebKit on macOS never starts playback for a canvas stream — the
 * element stays paused and decodes nothing — so a test that waits for real
 * frames there passes only vacuously. The driver decides when to fire from the
 * frame count alone, so supplying it directly tests the same logic in every
 * engine.
 *
 * The rest of the metadata — size, media time — it reads from the element at
 * the moment it fires. A faked frame can land before the element has loaded
 * its metadata (a real one cannot), so compare against the element as it was
 * at delivery, never as it is once the test resumes.
 */
export function withFrameCounter(video: HTMLVideoElement) {
  const counter = { frames: 0 };
  Object.defineProperty(video, "getVideoPlaybackQuality", {
    configurable: true,
    value: () => ({ totalVideoFrames: counter.frames }),
  });
  return counter;
}

export function attach(stream: MediaStream): HTMLVideoElement {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  document.body.append(video);
  video.srcObject = stream;
  return video;
}

/** Resolves with the first callback's metadata, or null if none arrives. */
export function nextFrame(
  video: HTMLVideoElement,
  timeoutMs = 3000,
): Promise<VideoFrameCallbackMetadata | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    video.requestVideoFrameCallback((_now, metadata) => {
      clearTimeout(timer);
      resolve(metadata);
    });
  });
}

/**
 * Makes the video report itself as playing, whatever the engine does with a
 * canvas stream, and lets the test pause it by flipping `state.paused`.
 */
export function asPlaying(video: HTMLVideoElement) {
  const state = { paused: false };
  Object.defineProperty(video, "paused", {
    configurable: true,
    get: () => state.paused,
  });
  const play = vi.fn(() => Promise.resolve());
  video.play = play;
  return { state, play };
}

/**
 * Records every value written to `track.enabled`, still applying it. Pass
 * `onWrite` to act on a write as it happens.
 */
export function recordEnabled(
  track: MediaStreamTrack,
  onWrite?: (enabled: boolean) => void,
): boolean[] {
  return recordWrites(track, MediaStreamTrack.prototype, "enabled", onWrite);
}

/**
 * Records every value written to `video.srcObject`, still applying it. Pass
 * `onWrite` to act on a write as it happens.
 */
export function recordSrcObject(
  video: HTMLVideoElement,
  onWrite?: (source: MediaProvider | null) => void,
): (MediaProvider | null)[] {
  return recordWrites(video, HTMLMediaElement.prototype, "srcObject", onWrite);
}

/**
 * WebKit collects a track's JS wrapper once script stops referencing it, and
 * `getVideoTracks()` then hands out a fresh wrapper without the recording
 * accessor. Each record keeps its target's wrapper alive for as long as the
 * test holds the record.
 */
const recordedTargets = new WeakMap<unknown[], object>();

function recordWrites<T>(
  target: object,
  prototype: object,
  property: string,
  onWrite?: (value: T) => void,
): T[] {
  const native = Object.getOwnPropertyDescriptor(prototype, property);
  if (!native?.get || !native.set) {
    throw new Error(`${property} is not an accessor on the prototype`);
  }
  const { get, set } = native;
  const writes: T[] = [];
  recordedTargets.set(writes, target);
  Object.defineProperty(target, property, {
    configurable: true,
    get() {
      return get.call(this);
    },
    set(value: T) {
      writes.push(value);
      set.call(this, value);
      onWrite?.(value);
    },
  });
  return writes;
}
