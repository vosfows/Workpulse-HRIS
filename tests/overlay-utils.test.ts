import { describe, expect, it } from "vitest";
import { createScrollLockController } from "@/lib/overlay-utils";

describe("Overlay scroll lock controller (nested drawer + modal)", () => {
  it("keeps body locked across nested overlays, restores original overflow on last unlock, and ignores duplicate unlock calls", () => {
    const fakeStyle = { overflow: "auto" };
    const ctrl = createScrollLockController(() => fakeStyle);

    const releaseDrawer = ctrl.lock();
    expect(fakeStyle.overflow).toBe("hidden");

    const releaseModal = ctrl.lock();
    expect(fakeStyle.overflow).toBe("hidden");

    // Closing modal while drawer is still open must keep overflow locked
    releaseModal();
    expect(fakeStyle.overflow).toBe("hidden");

    // Duplicate call to already-released disposer must be a safe no-op
    releaseModal();
    expect(fakeStyle.overflow).toBe("hidden");

    // Closing drawer restores original overflow value
    releaseDrawer();
    expect(fakeStyle.overflow).toBe("auto");
  });
});
