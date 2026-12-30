import { describe, expect, it } from "vitest";
import { cappedDelayMs, shouldHideForReveal } from "../components/Reveal";

describe("reveal motion guards", () => {
  it("never hides content for reduced motion or without IntersectionObserver", () => {
    expect(
      shouldHideForReveal({ reducedMotion: true, hasIntersectionObserver: true }),
    ).toBe(false);
    expect(
      shouldHideForReveal({ reducedMotion: false, hasIntersectionObserver: false }),
    ).toBe(false);
    expect(
      shouldHideForReveal({ reducedMotion: false, hasIntersectionObserver: true }),
    ).toBe(true);
  });

  it("caps stagger delay for perf", () => {
    expect(cappedDelayMs(0)).toBe(0);
    expect(cappedDelayMs(120)).toBe(120);
    expect(cappedDelayMs(5000)).toBe(240);
    expect(cappedDelayMs(Number.NaN)).toBe(0);
  });
});
