import { CLOCK_BOTTOM, sideClock, type Inset } from "../shared/screen";
import { clock, dayGap, dayLabel, whenWords, type Item } from "./data";

// Where every tag hangs. The closer its time, the longer the string and the bigger the tag: on an upright screen what is
// due hangs lowest, at the thumb; on a wide one it hangs left and the coming days step up into the leaves to the right.
// The days to come always read left to right, one string per day. More days than fit: the next one is cut by the edge of
// the glass and the row slides.
export type Kind = "alarm" | "big" | "small" | "far";
export type Hung = { r: Item; x: number; y: number; w: number; h: number; fs: number; kind: Kind; ax: number; when: string };
export type Strip = { x: number; w: number; inner: number; h: number; slides: boolean; tags: Hung[]; labels: { text: string; x: number; y: number; w: number }[] };
export type Plan = { tags: Hung[]; strip: Strip | null; stage: number; by: number; k: number; wide: boolean; short: boolean; owl: { x: number; w: number }; head: number; right: number; clock: number; fromTop: boolean; quiet: { x: number; y: number; w: number } | null };

const pen = document.createElement("canvas").getContext("2d")!;
function lines(text: string, fs: number, big: boolean, w: number, weight = big ? 700 : 800) {
  pen.font = `${weight} ${fs}px ${big ? "Sora" : '"Plus Jakarta Sans"'}, sans-serif`;
  let n = 1, cur = "";
  for (const word of text.split(" ")) {
    const next = cur ? cur + " " + word : word;
    if (pen.measureText(next).width > w - 2 && cur) { n++; cur = word; } else cur = next;
    if (pen.measureText(cur).width > w) n += Math.floor(pen.measureText(cur).width / w);
  }
  return n;
}
const longest = (text: string, fs: number, big: boolean) => { pen.font = `${big ? 700 : 800} ${fs}px ${big ? "Sora" : '"Plus Jakarta Sans"'}, sans-serif`; return Math.max(1, ...text.split(" ").map((x) => pen.measureText(x).width)); };
export const MAXL: Record<Kind, number> = { alarm: 7, big: 7, small: 9, far: 9 };
export const SUB = (kind: Kind, k: number) => (kind === "alarm" || kind === "big" ? 15 : 13.5) * Math.min(k, k > 1.3 ? 9 : 1.2);

export function plan(items: Item[], W: number, H: number, ins: Inset, now: number): Plan {
  // sideways only when there is width for two parts, whatever height the phone claims
  const wide = W > H && W - ins.l - ins.r >= 560, short = wide && H < 520, side = sideClock(ins);
  const k = wide ? (W > 1200 ? Math.max(1.25, Math.min(2, W / 1720, H / 720)) : 1) : W > 600 ? 1.16 : 1;
  // upright the clock at the side ends above the branch, so everything under the branch may use the full width
  const right = !wide && side ? 0 : ins.r, w = W - ins.l - right;
  // open and upright: when the page runs under the clock the title goes beside it, otherwise right at the top of the page
  const page = !wide && W > 600, under = page && ins.t >= 60;
  const by = page ? (under ? 182 : ins.t + 164) : ins.t + (short ? 96 : wide ? 146 * k : 152), M = (wide ? 20 : 13) * k, g = 8 * k, X0 = ins.l + M;
  const owlW = short ? 56 : Math.min((wide ? 86 : 92) * k, by / 1.72); // room for its jump
  const base: Plan = { tags: [], strip: null, stage: H, by, k, wide, short, owl: { w: owlW, x: wide ? ins.l + w * (short ? 0.36 : 0.32) : W - (under ? 132 : ins.r) - owlW - (under ? 0 : 30 * k) },
    head: page ? (under ? 30 : ins.t + 12) : ins.t + (short ? 20 : wide ? 25 * k : 34), right, clock: side ? CLOCK_BOTTOM : 0, fromTop: wide, quiet: null };
  const kindOf = (r: Item): Kind => (!r.due ? "far" : r.priority === "critical" ? "alarm" : r.priority === "high" ? "big" : "small");
  const size = (kind: Kind) => ({ alarm: short ? 19 : 23, big: short ? 17 : 20, small: 15, far: 14.5 })[kind] * k;
  const make = (r: Item, tw: number): Hung => {
    const kind = kindOf(r), loud = kind === "alarm" || kind === "big"; let fs = size(kind);
    const inner = tw - (loud ? 26 : 20) - (r.due ? 50 : 0);
    fs = Math.max(11, fs * Math.min(1, (inner - 3) / longest(r.text, fs, loud))); // a word is never broken over two lines
    const n = Math.min(MAXL[kind], lines(r.text, fs, loud, inner)), sub = SUB(kind, k) * 1.32;
    const when = r.due ? whenWords(r, now) : (r.state === "snoozed" ? "Snoozed to " : "") + clock(r.at), small = (s: string) => lines(s, SUB(kind, k), false, inner, 600);
    const extra = small(when) + (loud && r.context ? small(r.context) : 0); // when, and the place on its own line
    return { r, x: 0, y: 0, w: tw, h: Math.max(r.due ? 70 : 62, (loud ? 21 : 20) + n * fs * 1.2 + extra * sub + (loud ? 13 : 9)), fs, kind, ax: 0, when };
  };
  const rowsOf = (list: Item[], cols: number, tw: number, fillLast = true) => {
    const rows: Hung[][] = [];
    // the short row is the one furthest away, up in the leaves
    const first = fillLast ? list.length % cols : 0;
    if (first) rows.push(list.slice(0, first).map((r) => make(r, tw)));
    for (let i = first; i < list.length; i += cols) { const row = list.slice(i, i + cols); rows.push(row.map((r) => make(r, row.length < cols && !fillLast ? tw * cols + g * (cols - 1) : tw))); }
    for (const row of rows) { const h = Math.max(...row.map((t) => t.h)); row.forEach((t) => (t.h = h)); }
    return rows;
  };
  const rank = (r: Item) => ["low", "normal", "high", "critical"].indexOf(r.priority);
  const due = items.filter((r) => r.due), later = items.filter((r) => !r.due);
  const alarms = due.filter((r) => rank(r) === 3), highs = due.filter((r) => rank(r) === 2), smalls = due.filter((r) => rank(r) < 2);
  const dueRows = (zone: number) => {
    const half = (zone - g) / 2, pair = half >= 205 && (short || highs.length > 2), two = half >= 165;
    return [...rowsOf(smalls, two ? 2 : 1, two ? half : zone, false), ...(pair ? rowsOf(highs, 2, half, false) : rowsOf(highs, 1, zone * 0.93)), ...rowsOf(alarms, 1, zone)];
  };
  const tall = (rows: Hung[][]) => rows.reduce((a, r) => a + r[0].h + g, 0);
  const hang = (rows: Hung[][], y: number, x0: number, zone: number) => {
    rows.forEach((row) => {
      const used = row.reduce((a, t) => a + t.w + g, -g); let x = x0 + (zone - used) / 2;
      row.forEach((t, j) => {
        t.x = x; t.y = y; x += t.w + g;
        t.ax = t.kind === "alarm" ? t.x + t.w * 0.3 : t.kind === "big" ? t.x + t.w * (row.length > 1 ? 0.45 : 0.66) : t.x + t.w / 2 + (j ? 6 : -6);
        base.tags.push(t);
      });
      y += row[0].h + g;
    });
    return y;
  };

  // the days to come: one column per day, soonest first
  const days = (x: number, minW: number, mostW: number) => {
    const groups: { gap: number; list: Item[] }[] = [];
    for (const r of later) { const gap = Math.max(0, dayGap(r.at, now)), last = groups[groups.length - 1]; if (last?.gap === gap) last.list.push(r); else groups.push({ gap, list: [r] }); }
    const G = groups.length, lead = wide ? 0 : X0, seen = W - x, fits = (seen - right - M - lead) / G, slides = fits < minW, n = Math.max(1, Math.round((seen - lead) / minW - 0.42));
    const cw = slides ? (seen - lead) / (n + 0.42) : Math.min(fits, mostW);
    const labels = groups.map((q, c) => ({ text: dayLabel(q.list[0].at, now), x: lead + c * cw, y: 0, w: cw - g }));
    const cols = groups.map((q, c) => { const tags = q.list.map((r) => make(r, cw - g)); tags.forEach((t) => { t.x = lead + c * cw; t.ax = t.x + (cw - g) / 2; }); return { gap: q.gap, tags, h: tags.reduce((a, t) => a + t.h + g, 0) }; });
    const S: Strip = { x, w: seen, inner: slides ? lead + G * cw + Math.max(ins.r, M) - g : seen, h: 0, slides, tags: cols.flatMap((q) => q.tags), labels };
    const drop = (c: number, y: number) => { labels[c].y = y - (short ? 23 : 27 * k); for (const t of cols[c].tags) { t.y = y; y += t.h + g; } return y; };
    return { S, cols, drop };
  };

  if (!wide) {
    const zone = w - 2 * M, bar = ins.b + 78 * k, near = dueRows(zone), top = by + 52 * k;
    const D = later.length ? days(0, 158 * k, 240 * k) : null, high = D ? Math.max(...D.cols.map((q) => q.h)) : 0;
    const need = (D ? top + high + 14 * k : by + 30 * k) + tall(near) + bar;
    base.stage = Math.max(H, need);
    // spare room: the sooner a day, the longer its string
    const spare = Math.min((base.stage - need) * 0.7, 96 * k), last = D ? Math.max(1, Math.min(D.cols.length - 1, 4)) : 1; let end = by + 30 * k;
    D?.cols.forEach((_, c) => { end = Math.max(end, D.drop(c, top + spare * Math.max(0, 1 - c / last))); });
    if (D) { D.S.h = base.stage - bar - tall(near); base.strip = D.S; }
    hang(near, base.stage - bar - tall(near), X0, zone);
    if (!due.length) base.quiet = { x: X0, y: end + 10 * k, w: zone };
    return base;
  }

  const Z = due.length ? (later.length ? w * (short ? 0.47 : 0.44) : Math.min(w * 0.7, 760 * k)) : 0, zone = Z - M;
  const foot = ins.b + (short ? 12 : 26);
  const near = due.length ? dueRows(zone) : [];
  const fits = by + 24 + tall(near) + foot <= H;
  if (!fits) near.reverse(); // too many to hang low: then the loudest comes first and the rest is a scroll away
  const nearTop = fits ? H - foot - tall(near) : by + 24;
  let end = near.length ? hang(near, nearTop, X0, zone) : 0;
  if (later.length) {
    const D = days(ins.l + Z + M * 0.8, short ? 140 : 152 * k, 230 * k);
    D.cols.forEach((q, c) => {
      const low = Math.max(0.05, 0.46 - Math.min(q.gap, 9) * 0.05 - (q.gap ? 0.03 : 0));
      end = Math.max(end, D.drop(c, Math.max(by + (short ? 40 : 52 * k), Math.min(by + 40 * k + low * (H - by), H - foot - q.h))));
    });
    base.strip = D.S;
  }
  base.stage = Math.max(H, end + foot); if (base.strip) base.strip.h = base.stage;
  if (!later.length && !due.length) base.quiet = { x: X0, y: by + 40 * k, w: w - 2 * M };
  return base;
}
