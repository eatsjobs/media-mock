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
  extra: { eligible?: boolean; started?: boolean; frameRate?: number } = {},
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

  it("should not open a window before the video has started", () => {
    const watch = new StallWatch();

    expect(
      observeAll(watch, [
        at(0, 0, { started: false }),
        at(1500, 0, { started: false }),
        at(1600, 0),
        at(3099, 0),
        at(3100, 0),
      ]),
    ).toEqual(["none", "none", "none", "none", "toggleEnabled"]);
  });

  it("should keep a restart going while the reload it caused has not started", () => {
    const watch = new StallWatch();

    expect(
      observeAll(watch, [
        at(0, 1),
        at(1500, 1),
        at(2500, 1),
        at(2510, 0, { started: false }),
        at(3510, 0, { started: false }),
      ]),
    ).toEqual(["none", "toggleEnabled", "reassignSrcObject", "none", "load"]);
  });

  it("should count recovery frames from where a step was rebased", () => {
    const watch = new StallWatch();

    expect(observeAll(watch, [at(0, 1), at(1500, 1)])).toEqual([
      "none",
      "toggleEnabled",
    ]);
    watch.rebaseStep({ now: 1550, frames: 3 });
    expect(observeAll(watch, [at(1560, 3), at(2549, 3), at(2550, 3)])).toEqual([
      "none",
      "none",
      "reassignSrcObject",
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

  it("should give a restart three frame intervals to bring frames back at slow frame rates", () => {
    const watch = new StallWatch();
    const oneFps = { frameRate: 1 };
    watch.observe(at(0, 1, oneFps));
    expect(watch.observe(at(5000, 1, oneFps))).toBe("toggleEnabled");

    expect(
      observeAll(watch, [
        at(6000, 1, oneFps),
        at(7000, 2, oneFps),
        at(7999, 3, oneFps),
      ]),
    ).toEqual(["none", "none", "recovered"]);
  });

  it("should escalate at slow frame rates once three frame intervals pass flat", () => {
    const watch = new StallWatch();
    const oneFps = { frameRate: 1 };
    watch.observe(at(0, 1, oneFps));
    expect(watch.observe(at(5000, 1, oneFps))).toBe("toggleEnabled");

    expect(
      observeAll(watch, [at(7999, 1, oneFps), at(8000, 1, oneFps)]),
    ).toEqual(["none", "reassignSrcObject"]);
  });

  it("should retire a video after three restarts that recovered", () => {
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

  it("should retire a video after three restarts that were interrupted", () => {
    const watch = new StallWatch();
    let now = 0;
    watch.observe(at(now, 1));

    for (let restart = 0; restart < 3; restart++) {
      now += 1500;
      expect(watch.observe(at(now, 1))).toBe("toggleEnabled");
      now += 100;
      expect(watch.observe(at(now, 1, { eligible: false }))).toBe("none");
      expect(watch.observe(at(now, 1))).toBe("none");
    }

    now += 1500;
    expect(watch.observe(at(now, 1))).toBe("retire");
    expect(
      observeAll(watch, [
        at(now + 10000, 1),
        at(now + 20000, 1, { eligible: false }),
        at(now + 30000, 1),
        at(now + 40000, 1),
      ]),
    ).toEqual(["none", "none", "none", "none"]);
  });
});
