import { describe, expect, it } from "vitest";
import { findNextEnabledIndex } from "@/lib/select-utils";

describe("Task 5: Custom Select keyboard navigation helper", () => {
  const opts = [
    { value: "a", label: "Alpha" },
    { value: "b", label: "Beta", disabled: true },
    { value: "c", label: "Gamma" },
    { value: "d", label: "Delta" },
  ];

  it("wraps cleanly and skips disabled options in both directions", () => {
    expect(findNextEnabledIndex(opts, 0, 1)).toBe(2); // skips disabled index 1
    expect(findNextEnabledIndex(opts, 2, 1)).toBe(3);
    expect(findNextEnabledIndex(opts, 3, 1)).toBe(0); // wraps to start
    expect(findNextEnabledIndex(opts, 0, -1)).toBe(3); // wraps to end
    expect(findNextEnabledIndex(opts, 2, -1)).toBe(0); // skips disabled index 1 backwards
    expect(findNextEnabledIndex([{ value: "x", label: "X", disabled: true }], 0, 1)).toBe(-1);
  });
});
