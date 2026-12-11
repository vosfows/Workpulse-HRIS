export function createScrollLockController(
  getStyle: () => { overflow: string } | null
) {
  let count = 0;
  let savedOverflow = "";

  return {
    lock(): () => void {
      const style = getStyle();
      if (style) {
        if (count === 0) {
          savedOverflow = style.overflow;
          style.overflow = "hidden";
        }
        count += 1;
      }

      let released = false;
      return () => {
        if (released) return;
        released = true;
        if (count === 0) return;
        count -= 1;
        if (count === 0) {
          const current = getStyle();
          if (current) {
            current.overflow = savedOverflow;
          }
        }
      };
    },
  };
}

const bodyScrollController = createScrollLockController(() =>
  typeof document !== "undefined" ? document.body.style : null
);

export function lockBodyScroll(): () => void {
  return bodyScrollController.lock();
}
