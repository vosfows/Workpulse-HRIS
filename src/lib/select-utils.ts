export type SelectOption = {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
};

export function findNextEnabledIndex(
  options: SelectOption[],
  currentIndex: number,
  direction: 1 | -1
): number {
  const n = options.length;
  if (n === 0) return -1;
  let start = currentIndex;
  if (start < 0 || start >= n) {
    start = direction === 1 ? -1 : 0;
  }
  for (let step = 1; step <= n; step++) {
    const idx = (start + direction * step + n * 2) % n;
    if (!options[idx]?.disabled) {
      return idx;
    }
  }
  return -1;
}
