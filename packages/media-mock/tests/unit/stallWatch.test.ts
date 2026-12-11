import { describe, expect, it } from "vitest";
import {
  DEFAULT_STALL_TIMING,
  type StallAction,
  StallWatch,
  stallWindowMs,
} from "../../lib/stallWatch";

function at(
  now: number,
  frames: number,
  extra: { eligible?: boolean; frameRate?: number } = {},
) {
  return { now, frames, eligible: true, ...extra };
}

function observeAll(
  watch: StallWatch,
  observations: ReturnType<typeof at>[],
): StallAction[] {
  return observations.map((observation) => watch.observe(observation));
}

describe("stallWindowMs", () => {
  it("should use the default window when no frame rate is known", () => {
    expect(stallWindowMs(DEFAULT_STALL_TIMING)).toBe(1500);
  });

  it("should keep the default window at 30 fps", () => {
    expect(stallWindowMs(DEFAULT_STALL_TIMING, 30)).toBe(1500);
  });

  it("should stretch the window to five frame intervals at 2 fps", () => {
    expect(stallWindowMs(DEFAULT_STALL_TIMING, 2)).toBe(2500);
  });
});

describe("StallWatch", () => {
  it("should do nothing while frames stay flat for less than the window", () => {
    const watch = new StallWatch();

    expect(observeAll(watch, [at(0, 1), at(1499, 1)])).toEqual([
      "none",
      "none",
    ]);
  });

  it("should treat a video that never showed a frame as stalled", () => {
    const watch = new StallWatch();

    expect(observeAll(watch, [at(0, 0), at(1500, 0)])).toEqual([
      "none",
      "toggleEnabled",
    ]);
  });

  it("should escalate through the restart steps while frames stay flat", () => {
    const watch = new StallWatch();

    expect(
      observeAll(watch, [
        at(0, 1),
        at(1500, 1),
        at(2499, 1),
        at(2500, 1),
        at(3500, 1),
        at(4500, 1),
        at(60000, 1),
      ]),
    ).toEqual([
      "none",
      "toggleEnabled",
      "none",
      "reassignSrcObject",
      "load",
      "giveUp",
      "none",
    ]);
  });

  it("should report recovery once two new frames arrive after a step", () => {
    const watch = new StallWatch();
    watch.observe(at(0, 1));
    expect(watch.observe(at(1500, 1))).toBe("toggleEnabled");

    expect(observeAll(watch, [at(1600, 2), at(1633, 3)])).toEqual([
      "none",
      "recovered",
    ]);
  });

  it("should count frames from the reset a reload causes", () => {
    const watch = new StallWatch();
    watch.observe(at(0, 1));
    watch.observe(at(1500, 1));
    expect(watch.observe(at(2500, 1))).toBe("reassignSrcObject");

    expect(observeAll(watch, [at(2600, 0), at(2633, 1), at(2666, 2)])).toEqual([
      "none",
      "none",
      "recovered",
    ]);
  });

  it("should start the window again whenever frames advance", () => {
    const watch = new StallWatch();

    expect(
      observeAll(watch, [at(0, 1), at(1000, 5), at(2499, 5), at(2500, 5)]),
    ).toEqual(["none", "none", "none", "toggleEnabled"]);
  });

  it("should start the window again after the video stops being eligible", () => {
    const watch = new StallWatch();

    expect(
      observeAll(watch, [
        at(0, 1),
        at(1000, 1, { eligible: false }),
        at(2000, 1),
        at(3499, 1),
        at(3500, 1),
      ]),
    ).toEqual(["none", "none", "none", "none", "toggleEnabled"]);
  });

  it("should abandon a restart when the video stops being eligible", () => {
    const watch = new StallWatch();
    watch.observe(at(0, 1));
    expect(watch.observe(at(1500, 1))).toBe("toggleEnabled");

    expect(
      observeAll(watch, [
        at(1600, 1, { eligible: false }),
        at(1700, 1),
        at(3200, 1),
      ]),
    ).toEqual(["none", "none", "toggleEnabled"]);
  });

  it("should stretch the window at slow frame rates", () => {
    const watch = new StallWatch();

    expect(
      observeAll(watch, [
        at(0, 1, { frameRate: 2 }),
        at(2499, 1, { frameRate: 2 }),
        at(2500, 1, { frameRate: 2 }),
      ]),
    ).toEqual(["none", "none", "toggleEnabled"]);
  });

  it("should retire a video after three recoveries", () => {
    const watch = new StallWatch();
    let now = 0;
    let frames = 1;
    watch.observe(at(now, frames));

    for (let recovery = 0; recovery < 3; recovery++) {
      now += 1500;
      expect(watch.observe(at(now, frames))).toBe("toggleEnabled");
      now += 100;
      frames += 1;
      expect(watch.observe(at(now, frames))).toBe("none");
      now += 33;
      frames += 1;
      expect(watch.observe(at(now, frames))).toBe("recovered");
    }

    now += 1500;
    expect(watch.observe(at(now, frames))).toBe("retire");
    expect(
      observeAll(watch, [
        at(now + 10000, frames),
        at(now + 20000, frames + 50),
      ]),
    ).toEqual(["none", "none"]);
  });
});
