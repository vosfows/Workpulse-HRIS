import { describe, expect, it } from "vitest";
import {
  clampSlideIndex,
  getMaxSlideIndex,
  getSlidesPerView,
  stepSlideIndex,
} from "@/lib/slider-utils";

describe("Announcements slider responsive helpers", () => {
  it("returns 1 slide on mobile (<768), 2 on tablet (768-1023), and 3 on laptop/desktop (>=1024)", () => {
    expect(getSlidesPerView(375)).toBe(1);
    expect(getSlidesPerView(767)).toBe(1);
    expect(getSlidesPerView(768)).toBe(2);
    expect(getSlidesPerView(1023)).toBe(2);
    expect(getSlidesPerView(1024)).toBe(3);
    expect(getSlidesPerView(1440)).toBe(3);
  });

  it("computes max index, clamps on resize/delete, and steps cleanly within bounds", () => {
    expect(getMaxSlideIndex(5, 3)).toBe(2);
    expect(getMaxSlideIndex(3, 3)).toBe(0);
    expect(getMaxSlideIndex(0, 3)).toBe(0);
    expect(getMaxSlideIndex(5, 2)).toBe(3);
    expect(getMaxSlideIndex(5, 1)).toBe(4);

    // Resizing from mobile (index 4 of 5) to desktop (3 per view) clamps to 2
    expect(clampSlideIndex(4, 5, 3)).toBe(2);
    expect(clampSlideIndex(-2, 5, 3)).toBe(0);

    // Stepping prev/next respects bounds
    expect(stepSlideIndex(0, 1, 5, 3)).toBe(1);
    expect(stepSlideIndex(2, 1, 5, 3)).toBe(2);
    expect(stepSlideIndex(2, -1, 5, 3)).toBe(1);
    expect(stepSlideIndex(0, -1, 5, 3)).toBe(0);
  });
});
