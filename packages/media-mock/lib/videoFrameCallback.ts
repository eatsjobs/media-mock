/**
 * Delivering `requestVideoFrameCallback` where the browser will not.
 *
 * WebKit on Linux under a virtual monitor decodes frames and advances
 * `currentTime`, but never presents any — and `requestVideoFrameCallback` fires
 * on presentation, so it is never invoked. Measured over three seconds against
 * a canvas stream there: 0 callbacks against 84 decoded frames, while the same
 * browser run headless delivered 83. The frames are real and reachable the
 * whole time; `drawImage(video, ...)` returns fresh content throughout.
 *
 * This stands in for the callback, driven by evidence rather than a timer: a
 * callback fires only once `getVideoPlaybackQuality().totalVideoFrames` has
 * actually advanced. If frames stall, it goes quiet, exactly as the real one
 * would. It cannot manufacture readiness that is not there.
 *
 * Only videos playing a stream this library produced are driven; everything
 * else is handed to the browser's own implementation.
 *
 * WebKit also sometimes stops a canvas-capture stream after its first frame,
 * and the callback then waits forever. While a callback is pending, the same
 * poll feeds each video's frame count to a {@link StallWatch} and carries out
 * the restarts it orders, warning at each step. A restart only brings frames
 * back; the callback still fires on a frame, never on the restart itself.
 */

import {
  DEFAULT_STALL_TIMING,
  type StallAction,
  type StallTiming,
  StallWatch,
} from "./stallWatch";

/**
 * How often to look for a new frame. Comfortably below a 60fps frame interval,
 * so the callback is not the thing adding latency.
 */
const POLL_INTERVAL_MS = 8;

/**
 * Handles start high so they cannot collide with the browser's own, which are
 * handed out from a separate sequence and passed to the same `cancel`.
 */
const HANDLE_ORIGIN = 1_000_000;

/**
 * The most time one gap between polls adds to a watch's clock. A longer gap is
 * a blocked main thread, which stops the mock painting too, so it is not
 * evidence of a stall.
 */
const MAX_COUNTED_POLL_GAP_MS = 100;

/** How long the `track.enabled` restart holds the track disabled. */
const TOGGLE_HOLD_MS = 50;

const STALL_README_URL =
  "https://github.com/eatsjobs/media-mock/tree/main/packages/media-mock#webkit-on-linux-sometimes-stops-a-canvas-stream-after-the-first-frame";

type StreamPredicate = (stream: MediaStream) => boolean;

interface Pending {
  video: HTMLVideoElement;
  callback: VideoFrameRequestCallback;
}

interface Watched {
  stream: MediaStream;
  watch: StallWatch;
  /**
   * The poll that last saw the video waiting. Counted in polls, not time, so a
   * blocked main thread does not look like a stretch with nobody waiting.
   */
  lastWaitingPoll: number;
  /** Time watched, with each gap between polls counted up to a cap. */
  clock: number;
  lastPollAt: number;
}

interface Toggle {
  track: MediaStreamTrack;
  timer: ReturnType<typeof setTimeout>;
  /** Set once the consumer writes `enabled` during the hold. */
  consumerWrote: boolean;
}

/**
 * Replaces `requestVideoFrameCallback` on `HTMLVideoElement.prototype` while
 * installed.
 */
export class VideoFrameCallbackDriver {
  private restore: VoidFunction | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private nextHandle = HANDLE_ORIGIN;
  private poll = 0;
  private writingEnabled = false;
  private ownsStream: StreamPredicate = () => false;
  private isProducing: StreamPredicate = () => false;

  private readonly timing: StallTiming;
  private readonly pending = new Map<number, Pending>();
  private readonly delivered = new WeakMap<HTMLVideoElement, number>();
  private readonly toggles = new Map<HTMLVideoElement, Toggle>();
  private watches = new WeakMap<HTMLVideoElement, Watched>();

  /** @param timing shortens the stall window and restart steps, for tests. */
  constructor(timing: Partial<StallTiming> = {}) {
    this.timing = { ...DEFAULT_STALL_TIMING, ...timing };
  }

  /** Whether the environment has the callback to stand in for. */
  static isSupported(): boolean {
    return (
      typeof HTMLVideoElement !== "undefined" &&
      typeof HTMLVideoElement.prototype.requestVideoFrameCallback === "function"
    );
  }

  /**
   * @param ownsStream tells whether a stream came from this library, so the
   * browser keeps answering for everyone else's video.
   * @param isProducing tells whether the library is still producing frames
   * for a stream; one it stopped feeding is meant to be frozen, not restarted.
   */
  install(ownsStream: StreamPredicate, isProducing: StreamPredicate): void {
    if (this.restore || !VideoFrameCallbackDriver.isSupported()) {
      return;
    }
    this.ownsStream = ownsStream;
    this.isProducing = isProducing;

    const prototype = HTMLVideoElement.prototype;
    const nativeRequest = prototype.requestVideoFrameCallback;
    const nativeCancel = prototype.cancelVideoFrameCallback;
    const driver = this;

    const request = function (
      this: HTMLVideoElement,
      callback: VideoFrameRequestCallback,
    ): number {
      return driver.ownedStream(this)
        ? driver.schedule(this, callback)
        : nativeRequest.call(this, callback);
    };
    const cancel = function (this: HTMLVideoElement, handle: number): void {
      if (!driver.pending.delete(handle)) {
        nativeCancel.call(this, handle);
      }
    };
    prototype.requestVideoFrameCallback = request;
    prototype.cancelVideoFrameCallback = cancel;

    const restoreEnabled = this.noticeConsumerEnabledWrites();

    this.timer = setInterval(() => {
      this.poll++;
      // Taken before delivery, so a watch also sees the frame that answers
      // its video's last callback: that frame may be what ends a stall.
      const waiting = new Set([...this.pending.values()].map((p) => p.video));
      this.deliver();
      this.watchForStalls(waiting);
    }, POLL_INTERVAL_MS);

    this.restore = () => {
      if (prototype.requestVideoFrameCallback === request) {
        prototype.requestVideoFrameCallback = nativeRequest;
      }
      if (prototype.cancelVideoFrameCallback === cancel) {
        prototype.cancelVideoFrameCallback = nativeCancel;
      }
      restoreEnabled();
    };
  }

  /**
   * Notes the consumer's writes to `track.enabled` while a toggle holds the
   * track disabled, so the toggle never overrides the consumer's choice.
   * Returns what puts the native accessor back.
   */
  private noticeConsumerEnabledWrites(): VoidFunction {
    if (typeof MediaStreamTrack === "undefined") {
      return () => undefined;
    }
    const prototype = MediaStreamTrack.prototype;
    const native = Object.getOwnPropertyDescriptor(prototype, "enabled");
    if (!native?.get || !native.set || !native.configurable) {
      return () => undefined;
    }
    const nativeSet = native.set;
    const driver = this;
    const patched: PropertyDescriptor = {
      ...native,
      set(this: MediaStreamTrack, enabled: boolean) {
        const toggle = driver.writingEnabled
          ? undefined
          : driver.toggleOf(this);
        if (toggle) {
          toggle.consumerWrote = true;
        }
        nativeSet.call(this, enabled);
      },
    };
    Object.defineProperty(prototype, "enabled", patched);
    return () => {
      const current = Object.getOwnPropertyDescriptor(prototype, "enabled");
      if (current?.set === patched.set) {
        Object.defineProperty(prototype, "enabled", native);
      }
    };
  }

  private toggleOf(track: MediaStreamTrack): Toggle | undefined {
    for (const toggle of this.toggles.values()) {
      if (toggle.track === track) {
        return toggle;
      }
    }
    return undefined;
  }

  /**
   * Puts the browser's own implementation back where nothing patched it since,
   * drops any pending work and re-enables a track a restart left disabled.
   */
  uninstall(): void {
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    this.pending.clear();
    for (const toggle of this.toggles.values()) {
      clearTimeout(toggle.timer);
      this.endToggle(toggle);
    }
    this.toggles.clear();
    this.watches = new WeakMap();
    this.restore?.();
    this.restore = undefined;
  }

  /**
   * Registers `callback` for the video's next frame. The frame count is noted
   * now, so the callback waits for a frame that has yet to arrive — as the
   * browser's own does.
   */
  private schedule(
    video: HTMLVideoElement,
    callback: VideoFrameRequestCallback,
  ): number {
    if (!this.delivered.has(video)) {
      this.delivered.set(video, presentedFrames(video));
    }

    const handle = this.nextHandle++;
    this.pending.set(handle, { video, callback });
    return handle;
  }

  /**
   * Fires every callback whose video has produced a frame since it was
   * registered.
   */
  private deliver(): void {
    // Which videos advanced, resolved before anything fires: several callbacks
    // may be waiting on the same video, and all of them belong to that frame.
    const advanced = new Map<HTMLVideoElement, number>();
    for (const { video } of this.pending.values()) {
      if (advanced.has(video)) {
        continue;
      }
      const presented = presentedFrames(video);
      const delivered = this.delivered.get(video) ?? 0;
      if (presented < delivered) {
        // The element loaded again, so its count started over.
        this.delivered.set(video, presented);
      } else if (presented > delivered) {
        advanced.set(video, presented);
      }
    }

    if (advanced.size === 0) {
      return;
    }
    for (const [video, presented] of advanced) {
      this.delivered.set(video, presented);
    }

    const now = performance.now();
    for (const [handle, { video, callback }] of [...this.pending]) {
      const presented = advanced.get(video);
      if (presented === undefined) {
        continue;
      }

      this.pending.delete(handle);
      callback(now, {
        presentationTime: now,
        expectedDisplayTime: now,
        width: video.videoWidth,
        height: video.videoHeight,
        mediaTime: video.currentTime,
        presentedFrames: presented,
        processingDuration: 0,
      });
    }
  }

  /** The stream the video is playing, if this library produced it. */
  private ownedStream(video: HTMLVideoElement): MediaStream | undefined {
    const source = video.srcObject;
    return source !== null &&
      typeof source === "object" &&
      "getVideoTracks" in source &&
      this.ownsStream(source)
      ? source
      : undefined;
  }

  /**
   * Feeds each video that was waiting for a frame to its stall watch, and
   * carries out what the watch orders.
   */
  private watchForStalls(waiting: Iterable<HTMLVideoElement>): void {
    const now = performance.now();
    for (const video of waiting) {
      if (this.toggles.has(video)) {
        const toggled = this.watches.get(video);
        if (toggled) {
          toggled.lastWaitingPoll = this.poll;
          toggled.watch.rebaseStep({
            now: advanceClock(toggled, now),
            frames: presentedFrames(video),
          });
        }
        continue;
      }
      const stream = this.ownedStream(video);
      if (!stream) {
        continue;
      }
      const watched = this.watchedFor(video, stream, now);
      const watchedTime = advanceClock(watched, now);
      const missedAPoll = watched.lastWaitingPoll < this.poll - 1;
      if (missedAPoll) {
        watched.watch.observe({ now: watchedTime, frames: 0, eligible: false });
      }
      watched.lastWaitingPoll = this.poll;

      const [track] = stream.getVideoTracks();
      const action = watched.watch.observe({
        now: watchedTime,
        frames: presentedFrames(video),
        eligible: this.isMeantToPlay(video, stream, track),
        started: hasShownAFrame(video),
        frameRate: track?.getSettings().frameRate,
      });
      this.carryOut(action, video, stream, track);
    }
  }

  /** The watch for this video and stream, started afresh for a new stream. */
  private watchedFor(
    video: HTMLVideoElement,
    stream: MediaStream,
    now: number,
  ): Watched {
    const watched = this.watches.get(video);
    if (watched?.stream === stream) {
      return watched;
    }
    const fresh = {
      stream,
      watch: new StallWatch(this.timing),
      lastWaitingPoll: this.poll,
      clock: 0,
      lastPollAt: now,
    };
    this.watches.set(video, fresh);
    return fresh;
  }

  /** False while flat frames are expected rather than a stall. */
  private isMeantToPlay(
    video: HTMLVideoElement,
    stream: MediaStream,
    track: MediaStreamTrack | undefined,
  ): boolean {
    return (
      this.isProducing(stream) &&
      !video.paused &&
      track?.readyState === "live" &&
      track.enabled &&
      !track.muted &&
      document.visibilityState === "visible"
    );
  }

  private carryOut(
    action: StallAction,
    video: HTMLVideoElement,
    stream: MediaStream,
    track: MediaStreamTrack | undefined,
  ): void {
    if (action === "none") {
      return;
    }
    console.warn(warnFor(action, this.timing));

    switch (action) {
      case "toggleEnabled":
        if (track) {
          this.toggleEnabled(video, track);
        }
        break;
      case "reassignSrcObject":
        video.srcObject = stream;
        playIgnoringRefusal(video);
        break;
      case "load":
        video.load();
        playIgnoringRefusal(video);
        break;
    }
  }

  private toggleEnabled(video: HTMLVideoElement, track: MediaStreamTrack) {
    this.writeEnabled(track, false);
    const toggle: Toggle = {
      track,
      consumerWrote: false,
      timer: setTimeout(() => {
        this.toggles.delete(video);
        this.endToggle(toggle);
      }, TOGGLE_HOLD_MS),
    };
    this.toggles.set(video, toggle);
  }

  /** Re-enables the track, unless the consumer has set `enabled` since. */
  private endToggle({ track, consumerWrote }: Toggle): void {
    if (!consumerWrote) {
      this.writeEnabled(track, true);
    }
  }

  private writeEnabled(track: MediaStreamTrack, enabled: boolean): void {
    this.writingEnabled = true;
    try {
      track.enabled = enabled;
    } finally {
      this.writingEnabled = false;
    }
  }
}

/** Advances the watch's clock to `now` and returns it. */
function advanceClock(watched: Watched, now: number): number {
  watched.clock += Math.min(now - watched.lastPollAt, MAX_COUNTED_POLL_GAP_MS);
  watched.lastPollAt = now;
  return watched.clock;
}

/**
 * Whether the video got as far as a frame. Until then flat frames can be a
 * slow start rather than a stall.
 */
function hasShownAFrame(video: HTMLVideoElement): boolean {
  return (
    presentedFrames(video) > 0 ||
    video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
  );
}

/** Frames the video has decoded so far, or 0 where it cannot say. */
function presentedFrames(video: HTMLVideoElement): number {
  return video.getVideoPlaybackQuality?.().totalVideoFrames ?? 0;
}

/**
 * `play()` is never awaited: in the WebKit build that stalls it can stay
 * pending forever, and a refusal leaves nothing to do.
 */
function playIgnoringRefusal(video: HTMLVideoElement): void {
  void video.play().catch(() => undefined);
}

function warnFor(
  action: Exclude<StallAction, "none">,
  timing: StallTiming,
): string {
  switch (action) {
    case "toggleEnabled":
      return (
        "media-mock: a <video> playing a mocked stream has stopped showing new " +
        "frames while its track is live. WebKit sometimes stops a canvas-capture " +
        `stream after its first frame (see ${STALL_README_URL}). Restarting it ` +
        "by toggling track.enabled."
      );
    case "reassignSrcObject":
      return (
        "media-mock: the stalled <video> is still showing no new frames. " +
        "Restarting it by setting srcObject to the same stream again; the " +
        "element fires its load events again."
      );
    case "load":
      return (
        "media-mock: the stalled <video> is still showing no new frames. " +
        "Restarting it with load() and play()."
      );
    case "recovered":
      return "media-mock: the stalled <video> recovered and shows new frames again.";
    case "giveUp":
      return (
        "media-mock: could not restart the stalled <video>; its frame callbacks " +
        "will not fire until frames arrive."
      );
    case "retire":
      return (
        `media-mock: the <video> stalled again after the mock had already restarted it ${timing.maxRecoveries} ` +
        "times, whether or not those restarts brought frames back; leaving it alone while it plays this stream."
      );
  }
}
