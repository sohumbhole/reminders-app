import { useEffect, useState } from "react";

// The one place that measures the screen. Size and reserved areas come from the SAME hidden box at the SAME moment.
// Just after opening, turning or unfolding, an iPhone can report an old height, or a reserved area of 0, and correct it
// later without a resize event. So the box itself is watched, and looked at again for a while whenever the app comes up.
export type Inset = { t: number; r: number; b: number; l: number };
export type Screen = { W: number; H: number; ins: Inset; fonts: number };
const HOW = "position:fixed;inset:0;visibility:hidden;pointer-events:none;box-sizing:border-box;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
const framed = () => { try { return window.self !== window.top && !!window.top!.document; } catch { return false; } };

export function watchScreen(fn: (s: Omit<Screen, "fonts">) => void) {
  // inside another app of ours only the outer page knows the reserved areas
  const docs = framed() ? [document, window.top!.document] : [document];
  const boxes = docs.map((d) => { const e = d.createElement("div"); e.style.cssText = HOW; d.body.append(e); return e; });
  const own = boxes[0], outer = boxes[boxes.length - 1];
  let was = "", timer = 0, looks: number[] = [];
  const read = () => {
    const r = own.getBoundingClientRect(), s = getComputedStyle(outer), n = (v: string) => Math.round(parseFloat(v) || 0);
    return { W: Math.round(r.width), H: Math.round(r.height), ins: { t: n(s.paddingTop), r: n(s.paddingRight), b: n(s.paddingBottom), l: n(s.paddingLeft) } };
  };
  const look = () => { const v = read(), key = JSON.stringify(v); if (key === was || !v.W || !v.H) return; was = key; fn(v); };
  const soon = () => { clearTimeout(timer); timer = window.setTimeout(look, 90); }; // a turn sends several sizes: wait until they hold still
  const again = () => { if (document.hidden) return; looks.forEach(clearTimeout); looks = [90, 250, 500, 1000, 2000, 3500].map((t) => window.setTimeout(look, t)); };
  const ro = new ResizeObserver(soon); boxes.forEach((b) => ro.observe(b)); // the reserved areas are its padding, so they wake it too
  const on: [EventTarget, string][] = [[window, "resize"], [window, "orientationchange"], [window, "pageshow"], [document, "visibilitychange"]];
  on.forEach(([t, e]) => t.addEventListener(e, again)); look(); again();
  return () => { ro.disconnect(); clearTimeout(timer); looks.forEach(clearTimeout); on.forEach(([t, e]) => t.removeEventListener(e, again)); boxes.forEach((b) => b.remove()); };
}
export function useScreen(fonts: string[]) {
  const [s, set] = useState<Screen>({ W: innerWidth, H: innerHeight, ins: { t: 0, r: 0, b: 0, l: 0 }, fonts: 0 });
  useEffect(() => {
    Promise.all(fonts.map((f) => document.fonts.load(f))).finally(() => set((o) => ({ ...o, fonts: 1 })));
    return watchScreen((v) => set((o) => ({ ...v, fonts: o.fonts })));
  }, []);
  return s;
}

/** The phone draws its clock on the side strip of a folding iPhone, but only on the upper part: 20 to 168 points down,
 * 20 to 75 from the edge (measured on screenshots). Below that the strip is free glass. */
export const CLOCK_BOTTOM = 176;
export const sideClock = (ins: Inset) => ins.r >= 60;
