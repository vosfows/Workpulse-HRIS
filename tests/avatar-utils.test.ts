import { describe, expect, it } from "vitest";
import { getInitials, getPastelAvatarClass } from "@/lib/avatar-utils";

describe("Task 1: Deterministic pastel avatar & initials helpers", () => {
  it("returns deterministic pastel classes for names and handles empty strings", () => {
    const maya1 = getPastelAvatarClass("Maya Santos");
    const maya2 = getPastelAvatarClass("Maya Santos");
    expect(maya1).toBe(maya2);
    expect(maya1.length).toBeGreaterThan(10);

    const names = [
      "Elena Vance",
      "Marcus Rivera",
      "Maya Santos",
      "Liam Tan",
      "Sofia Reyes",
      "Daniel Cruz",
      "Noah Lim",
    ];
    const distinct = new Set(names.map((n) => getPastelAvatarClass(n)));
    expect(distinct.size).toBeGreaterThanOrEqual(3);

    expect(getPastelAvatarClass("").length).toBeGreaterThan(10);
  });

  it("extracts up to two uppercase initials safely", () => {
    expect(getInitials("Maya Santos")).toBe("MS");
    expect(getInitials("Elena Maria Vance")).toBe("EM");
    expect(getInitials("Madonna")).toBe("M");
    expect(getInitials("   ")).toBe("?");
  });
});
