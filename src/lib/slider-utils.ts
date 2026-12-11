export type SlidesPerView = 1 | 2 | 3;

export function getSlidesPerView(viewportWidth: number): SlidesPerView {
  if (viewportWidth >= 1024) return 3; // Laptop & Desktop (lg+)
  if (viewportWidth >= 768) return 2; // Tablet (md)
  return 1; // Mobile (<md)
}

export function getMaxSlideIndex(
  totalItems: number,
  slidesPerView: number
): number {
  const safePerView = Math.max(1, Math.floor(slidesPerView));
  return Math.max(0, totalItems - safePerView);
}

export function clampSlideIndex(
  index: number,
  totalItems: number,
  slidesPerView: number
): number {
  const maxIdx = getMaxSlideIndex(totalItems, slidesPerView);
  if (index < 0) return 0;
  if (index > maxIdx) return maxIdx;
  return index;
}

export function stepSlideIndex(
  current: number,
  delta: -1 | 1,
  totalItems: number,
  slidesPerView: number
): number {
  return clampSlideIndex(current + delta, totalItems, slidesPerView);
}
