let holders = 0;
let restore = () => {};

export function lockScroll(): () => void {
  if (holders++ === 0) {
    const root = document.documentElement;
    const { overflow } = root.style;
    const { paddingRight } = document.body.style;
    const bar = window.innerWidth - root.clientWidth;
    root.style.overflow = "hidden";
    if (bar > 0) document.body.style.paddingRight = `${bar}px`;
    restore = () => {
      root.style.overflow = overflow;
      document.body.style.paddingRight = paddingRight;
    };
  }
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    if (--holders === 0) restore();
  };
}
