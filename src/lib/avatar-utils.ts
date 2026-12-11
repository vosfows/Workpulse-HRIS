const PASTEL_AVATAR_PALETTE = [
  "bg-indigo-100 text-indigo-700 ring-indigo-200/80",
  "bg-emerald-100 text-emerald-700 ring-emerald-200/80",
  "bg-amber-100 text-amber-800 ring-amber-200/80",
  "bg-sky-100 text-sky-700 ring-sky-200/80",
  "bg-rose-100 text-rose-700 ring-rose-200/80",
  "bg-violet-100 text-violet-700 ring-violet-200/80",
] as const;

export function getPastelAvatarClass(seed: string): string {
  const normalized = seed.trim();
  if (!normalized) return PASTEL_AVATAR_PALETTE[0];
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return PASTEL_AVATAR_PALETTE[hash % PASTEL_AVATAR_PALETTE.length];
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}
