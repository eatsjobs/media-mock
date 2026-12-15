/**
 * Deciding when a video has stalled and which restart to try next.
 *
 * In WebKit on Linux, headed under xvfb or headless, a `<video>` playing a
 * canvas-capture stream sometimes stops after its first frame: in 4–10% of page
 * loads, measured with Playwright WebKit headed under xvfb. The frame count then
 * stays at 0 or 1 while the track remains live, enabled and unmuted, and it never
 * clears by itself: waiting 2 s brought no new frames in any measured stall. It
 * happens with and without the frame-callback emulation (4 of 98 loads with it on,
 * 6 of 96 with it off).
 *
 * Restarting recovered every stall seen (20 of 20) when the methods were tried in
 * turn: toggling `track.enabled` worked 8 of 9 times, setting `srcObject` to the
 * same stream again 6 of 8, `load()` 3 of 7. This module orders those steps and
 * decides when each is due; the caller carries them out.
 *
 * No DOM access — time, frame counts and eligibility are passed in as
 * observations, so this module is unit-tested in node.
 */

export interface StallTiming {
  /** Minimum time frames must stay flat before the video counts as stalled. */
  windowMs: number;
  /** The window is also stretched to this many frame intervals at slow frame rates. */
  windowFrames: number;
  /**
   * How long to wait for frames to advance after each restart step, stretched
   * at slow frame rates to the intervals that confirming a recovery needs.
   */
  stepMs: number;
  /**
   * Restart sequences allowed per video and stream before it is left alone,
   * however each one ended.
   */
  maxRecoveries: number;
}

export const DEFAULT_STALL_TIMING: StallTiming = {
  windowMs: 1500,
  windowFrames: 5,
  stepMs: 1000,
  maxRecoveries: 3,
};

export type RestartStep = "toggleEnabled" | "reassignSrcObject" | "load";

export type StallAction =
  | "none"
  | RestartStep
  | "recovered"
  | "giveUp"
  | "retire";

export interface StallObservation {
  now: number;
  frames: number;
  /** False while the video is meant to be frozen (paused, hidden, track off, ...). */
  eligible: boolean;
  /**
   * False until the video has shown or loaded a frame. Only opening a stall
   * window waits for it: a restart that reloads the element starts it over.
   */
  started?: boolean;
  frameRate?: number;
}

const RESTART_STEPS: readonly RestartStep[] = [
  "toggleEnabled",
  "reassignSrcObject",
  "load",
];

/** New frames, counted from the lowest count seen since a step, that prove a restart worked. */
const FRAMES_TO_CONFIRM_RECOVERY = 2;

/** Frame intervals a restart step gets: the confirming frames, plus one of slack. */
const STEP_FRAMES = FRAMES_TO_CONFIRM_RECOVERY + 1;

type Phase = "watching" | "restarting" | "done";

export function stallWindowMs(timing: StallTiming, frameRate?: number): number {
  return stretchToFrames(timing.windowMs, timing.windowFrames, frameRate);
}

export function restartStepMs(timing: StallTiming, frameRate?: number): number {
  return stretchToFrames(timing.stepMs, STEP_FRAMES, frameRate);
}

function stretchToFrames(
  ms: number,
  frames: number,
  frameRate: number | undefined,
): number {
  if (frameRate === undefined || !(frameRate > 0)) return ms;
  return Math.max(ms, (frames * 1000) / frameRate);
}

/** One per video and stream pair. */
export class StallWatch {
  private readonly timing: StallTiming;
  private phase: Phase = "watching";
  private restartsStarted = 0;
  private windowStart?: { now: number; frames: number };
  private stepIndex = 0;
  private stepStart = 0;
  private lowestFrames = 0;

  constructor(timing: Partial<StallTiming> = {}) {
    this.timing = { ...DEFAULT_STALL_TIMING, ...timing };
  }

  observe(observation: StallObservation): StallAction {
    if (this.phase === "done") return "none";
    if (!observation.eligible) {
      this.phase = "watching";
      this.windowStart = undefined;
      return "none";
    }
    return this.phase === "watching"
      ? this.watch(observation)
      : this.checkRestart(observation);
  }

  /**
   * Starts the current restart step's wait over from here, so frames that
   * arrived while the step was still being carried out do not count as a
   * recovery.
   */
  rebaseStep({ now, frames }: Pick<StallObservation, "now" | "frames">): void {
    if (this.phase !== "restarting") return;
    this.stepStart = now;
    this.lowestFrames = frames;
  }

  private watch({
    now,
    frames,
    started = true,
    frameRate,
  }: StallObservation): StallAction {
    if (!started) {
      this.windowStart = undefined;
      return "none";
    }
    if (this.windowStart === undefined || frames !== this.windowStart.frames) {
      this.windowStart = { now, frames };
      return "none";
    }
    if (now - this.windowStart.now < stallWindowMs(this.timing, frameRate))
      return "none";
    if (this.restartsStarted >= this.timing.maxRecoveries) {
      this.phase = "done";
      return "retire";
    }
    this.restartsStarted++;
    this.phase = "restarting";
    this.stepIndex = 0;
    this.stepStart = now;
    this.lowestFrames = frames;
    return RESTART_STEPS[0];
  }

  private checkRestart({
    now,
    frames,
    frameRate,
  }: StallObservation): StallAction {
    this.lowestFrames = Math.min(this.lowestFrames, frames);
    if (frames - this.lowestFrames >= FRAMES_TO_CONFIRM_RECOVERY) {
      this.phase = "watching";
      this.windowStart = { now, frames };
      return "recovered";
    }
    if (now - this.stepStart < restartStepMs(this.timing, frameRate))
      return "none";
    this.stepIndex++;
    if (this.stepIndex === RESTART_STEPS.length) {
      this.phase = "done";
      return "giveUp";
    }
    this.stepStart = now;
    this.lowestFrames = frames;
    return RESTART_STEPS[this.stepIndex];
  }
}
