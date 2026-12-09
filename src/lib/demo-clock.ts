import crypto from "node:crypto";
import { cookies } from "next/headers";

export const DEMO_CLOCK_COOKIE = "hris_demo_time";

export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "true";
}

function getSigningSecret(): string {
  return (
    process.env.SESSION_SECRET ??
    "dev-hris-session-secret-change-in-production-32chars"
  );
}

export function signDemoTimestamp(iso: string): string {
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(iso)
    .digest("hex");
  return `${iso}|${sig}`;
}

export function parseDemoClockCookie(raw: string | undefined): Date | null {
  if (!isDemoMode() || !raw) return null;
  const idx = raw.lastIndexOf("|");
  if (idx <= 0) return null;
  const iso = raw.slice(0, idx);
  const sig = raw.slice(idx + 1);
  if (!iso || !sig) return null;

  const expected = crypto
    .createHmac("sha256", getSigningSecret())
    .update(iso)
    .digest("hex");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

export function resolveEffectiveNowFromCookie(cookieValue: string | undefined): {
  now: Date;
  isSimulated: boolean;
} {
  const simulated = parseDemoClockCookie(cookieValue);
  if (simulated) {
    return { now: simulated, isSimulated: true };
  }
  return { now: new Date(), isSimulated: false };
}

export async function getEffectiveNow(): Promise<{
  now: Date;
  isSimulated: boolean;
}> {
  if (!isDemoMode()) {
    return { now: new Date(), isSimulated: false };
  }
  const cookieStore = await cookies();
  const raw = cookieStore.get(DEMO_CLOCK_COOKIE)?.value;
  return resolveEffectiveNowFromCookie(raw);
}
