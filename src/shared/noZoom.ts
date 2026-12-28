// An app does not zoom. iPhone ignores user-scalable=no for pinches, so the gesture itself is cancelled too.
// Pointer events still arrive, so the skill tree keeps its own pinch on the map.
const meta = document.querySelector<HTMLMetaElement>("meta[name=viewport]");
if (meta) meta.content = "width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover";
document.documentElement.style.touchAction = "pan-x pan-y"; // no double tap zoom either
for (const e of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(e, (x) => x.preventDefault(), { passive: false });
document.addEventListener("touchmove", (x) => { if (x.touches.length > 1 && x.cancelable) x.preventDefault(); }, { passive: false });
export {};
