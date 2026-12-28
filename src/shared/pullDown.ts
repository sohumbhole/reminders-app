// Pull a panel down to put it away: from its head at any time, from its body when that is scrolled to the top.
// The panel stays under the finger, a flick or a third of the way lets it fall, anything less springs back.
export function pullDown(panel: HTMLElement, body: () => HTMLElement | null, gone: () => void) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let y0 = 0, x0 = 0, at = 0, seen = 0, speed = 0, ok = false, on = false, over = false;
  const put = (d: number) => { at = d; panel.style.translate = d ? `0 ${d}px` : ""; panel.style.setProperty("--dim", String(Math.max(0, 1 - d / innerHeight))); };
  const leave = () => {
    if (over) return; over = true; if (calm) return gone();
    panel.style.animation = "none"; panel.style.transition = "translate .26s cubic-bezier(.4,0,.9,.6)"; void panel.offsetHeight; put(innerHeight); setTimeout(gone, 250);
  };
  const down = (x: number, y: number, el: Element) => { const b = body(); ok = !over && !(b && b.contains(el) && b.scrollTop > 0); on = false; x0 = x; y0 = y; speed = 0; seen = performance.now(); };
  /** true when the panel took the movement */
  const move = (x: number, y: number) => {
    if (!ok) return false; const dy = y - y0, dx = x - x0;
    if (!on) { if (dy <= 0 || Math.abs(dx) > dy) { if (Math.hypot(dx, dy) > 6) ok = false; return false; } if (dy < 6) return true; on = true; y0 = y; panel.style.animation = panel.style.transition = "none"; return true; }
    const d = Math.max(0, dy), now = performance.now(); speed = 0.6 * speed + 0.4 * ((d - at) / Math.max(1, now - seen)); seen = now; put(d); return true;
  };
  const up = () => { if (!on) return; on = false; if (performance.now() - seen > 90) speed = 0;
    if (at > Math.min(150, panel.clientHeight / 3) || (speed > 0.5 && at > 16)) return leave();
    panel.style.transition = "translate .34s cubic-bezier(.22,1.2,.36,1)"; put(0); };
  const ts = (e: TouchEvent) => { if (e.touches.length === 1) down(e.touches[0].clientX, e.touches[0].clientY, e.target as Element); else ok = false; };
  const tm = (e: TouchEvent) => { if (move(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault(); };
  const mm = (e: MouseEvent) => { move(e.clientX, e.clientY); }, mu = () => { removeEventListener("mousemove", mm); removeEventListener("mouseup", mu); up(); };
  const md = (e: MouseEvent) => { if (e.button || body()?.contains(e.target as Node)) return; down(e.clientX, e.clientY, e.target as Element); addEventListener("mousemove", mm); addEventListener("mouseup", mu); };
  panel.addEventListener("touchstart", ts, { passive: true }); panel.addEventListener("touchmove", tm, { passive: false }); panel.addEventListener("touchend", up); panel.addEventListener("touchcancel", up); panel.addEventListener("mousedown", md);
  return { leave, stop: () => { mu(); panel.removeEventListener("touchstart", ts); panel.removeEventListener("touchmove", tm); panel.removeEventListener("touchend", up); panel.removeEventListener("touchcancel", up); panel.removeEventListener("mousedown", md); } };
}
