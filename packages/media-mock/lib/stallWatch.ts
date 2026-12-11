/**
 * Deciding when a video has stalled and which restart to try next.
 *
 * Under Playwright WebKit on Linux with xvfb, a `<video>` playing a canvas-capture
 * stream stops after its first frame in 4–10% of page loads. The frame count then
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
  /** How long to wait for frames to advance after each restart step. */
  stepMs: number;
  /** Recoveries allowed per video and stream before it is left alone. */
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
  frameRate?: number;
}

const RESTART_STEPS: readonly RestartStep[] = [
  "toggleEnabled",
  "reassignSrcObject",
  "load",
];

/** New frames, counted from the lowest count seen since a step, that prove a restart worked. */
const FRAMES_TO_CONFIRM_RECOVERY = 2;

type Phase = "watching" | "restarting" | "done";

export function stallWindowMs(timing: StallTiming, frameRate?: number): number {
  if (frameRate === undefined || !(frameRate > 0)) return timing.windowMs;
  return Math.max(timing.windowMs, (timing.windowFrames * 1000) / frameRate);
}

/** One per video and stream pair. */
export class StallWatch {
  private readonly timing: StallTiming;
  private phase: Phase = "watching";
  private recoveries = 0;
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

  private watch({ now, frames, frameRate }: StallObservation): StallAction {
    if (this.windowStart === undefined || frames !== this.windowStart.frames) {
      this.windowStart = { now, frames };
      return "none";
    }
    if (now - this.windowStart.now < stallWindowMs(this.timing, frameRate))
      return "none";
    if (this.recoveries >= this.timing.maxRecoveries) {
      this.phase = "done";
      return "retire";
    }
    this.phase = "restarting";
    this.stepIndex = 0;
    this.stepStart = now;
    this.lowestFrames = frames;
    return RESTART_STEPS[0];
  }

  private checkRestart({ now, frames }: StallObservation): StallAction {
    this.lowestFrames = Math.min(this.lowestFrames, frames);
    if (frames - this.lowestFrames >= FRAMES_TO_CONFIRM_RECOVERY) {
      this.recoveries++;
      this.phase = "watching";
      this.windowStart = { now, frames };
      return "recovered";
    }
    if (now - this.stepStart < this.timing.stepMs) return "none";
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
