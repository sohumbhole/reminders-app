import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as PE } from "react";
import { PRIORITIES, TZ, wall, fromWall } from "../../shared/reminders-core.js";
import { useScreen } from "../shared/screen";
import { useReminders, whenWords, type Item, type Shown } from "./data";
import { MAXL, SUB, plan, type Hung, type Plan } from "./layout";
import { Owl, type OwlHandle } from "./Owl";
import { Detail, Editor, History, Pings, usePings } from "./Sheets";

// The Perch screen: every reminder hangs from Hoothoot's branch by a string. Swing a tag
// right and its string snaps: done. Swing it left and it winds back up for an hour. Tap it to open it.
const framed = window.self !== window.top;

const rnd = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647;

type Sheet = { k: "open"; id: string } | { k: "new" } | { k: "edit"; r: Item } | { k: "history" } | { k: "pings" } | null;
type Undo = { text: string; r: Shown } | null;

export function Perch() {
  const R = useReminders(), screen = useScreen(['700 20px "Sora"', '800 15px "Plus Jakarta Sans"']), pings = usePings();
  const [sheet, setSheet] = useState<Sheet>(null), [undo, setUndo] = useState<Undo>(null), [leaving, setLeaving] = useState<Record<string, "done" | "snooze" | "drop">>({});
  const owl = useRef<OwlHandle | null>(null), [flying, setFlying] = useState(false), scroller = useRef<HTMLDivElement>(null), strip = useRef<HTMLElement>(null);
  const P = useMemo(() => plan(R.items, screen.W, screen.H, screen.ins, R.now), [R.items.map((r) => r.id + r.updated_at + r.at + r.due + r.priority + r.text + r.context).join("|"), screen, Math.floor(R.now / 60000)]);
  const due = R.items.filter((r) => r.due).length, next = R.items.find((r) => !r.due);
  const mood = Math.max(0, ...R.items.filter((r) => r.due).map((r) => PRIORITIES.indexOf(r.priority) + 1));

  // a notification opens its own reminder
  useEffect(() => {
    const go = () => { const id = location.hash.slice(1); if (/^r_/.test(id)) { setSheet({ k: "open", id }); history.replaceState(null, "", location.pathname + location.search); } };
    go(); addEventListener("hashchange", go); return () => removeEventListener("hashchange", go);
  }, []);
  useEffect(() => { if (!framed && R.loaded) (navigator as any)[due ? "setAppBadge" : "clearAppBadge"]?.(due || undefined)?.catch?.(() => {}); }, [due, R.loaded]);
  // upright, what is due hangs lowest: start there when the list is longer than the screen
  const placed = useRef(""), atEnd = useRef(true);
  useLayoutEffect(() => {
    const key = `${P.fromTop}${screen.W}`; if (!R.loaded) return;
    if (placed.current === key) { if (!P.fromTop && atEnd.current && scroller.current) scroller.current.scrollTop = P.stage; return; }
    placed.current = key; if (scroller.current) scroller.current.scrollTop = P.fromTop ? 0 : P.stage;
  }, [P, R.loaded, screen.W]);
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 7000); return () => clearTimeout(t); }, [undo]);

  // upright with a lot due, the coming days hang above the edge: a button under the title leads there
  const [above, setAbove] = useState(false), seeDays = (s: HTMLElement) => setAbove(!P.wide && !!P.strip && Math.max(...P.strip.tags.map((t) => t.y + t.h)) - s.scrollTop < P.by + 110 * P.k);
  useEffect(() => { if (scroller.current) seeDays(scroller.current); }, [P, R.loaded]);
  // a mouse wheel turns the row of days when the page itself has nowhere to go
  useEffect(() => {
    const s = strip.current; if (!s || !P.strip?.slides) return;
    const on = (e: WheelEvent) => { const v = scroller.current!; if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || v.scrollHeight > v.clientHeight + 1) return; e.preventDefault(); s.scrollLeft += e.deltaY; };
    s.addEventListener("wheel", on, { passive: false }); return () => s.removeEventListener("wheel", on);
  }, [P.strip?.slides]);

  const close = () => setSheet((s) => (s === sheet ? null : s)); // a panel still falling must not take the next one with it
  const act = (r: Item, how: "done" | "snooze" | "drop", until?: string, words?: string) => {
    if (leaving[r.id]) return;
    setSheet(null); setUndo(null); setLeaving((l) => ({ ...l, [r.id]: how }));
    if (how === "done") { owl.current?.flutter(); setFlying(true); setTimeout(() => setFlying(false), 1000); }
    const wait = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : how === "done" ? 700 : 480;
    const { due: _d, at: _a, ...was } = r, u = how === "snooze" ? new Date(untilMs(until!)).toISOString() : null;
    R.patch(r.id, { action: how, ...(until ? { until } : {}) }, how === "snooze" ? { state: "snoozed", snoozed_until: u } : { state: how === "done" ? "done" : "dropped" }, wait).catch(() => setUndo(null));
    setTimeout(() => {
      setUndo({ text: how === "done" ? (r.repeat ? "Done, next one hung up" : "Done") : how === "drop" ? "Dropped" : `Snoozed ${words}`, r: was });
      setLeaving((l) => { const n = { ...l }; delete n[r.id]; return n; });
    }, wait);
  };
  // inside another app the pings come from the Reminders app, so any signed up device counts
  const pingsOn = pings.on || (framed && !!pings.info?.devices.length);
  const shown = sheet?.k === "open" ? R.items.find((r) => r.id === sheet.id) : undefined;
  const v = { "--k": P.k, "--by": P.by + "px", "--up": P.wide ? 0 : 1, "--head": P.head + "px", "--right": P.right + "px", "--clock": (P.wide ? 0 : P.clock) + "px", "--it": screen.ins.t + "px", "--ir": screen.ins.r + "px", "--ib": screen.ins.b + "px", "--il": screen.ins.l + "px" } as CSSProperties;
  const todayWords = new Date(R.now).toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });

  const line = (t: Hung) => <path key={t.r.id} id={"s" + t.r.id} d={string(t, P.by)} className={`p-${t.r.priority} ${leaving[t.r.id] ? "cut" : ""}`} strokeWidth={t.kind === "alarm" ? 2.4 : t.kind === "big" ? 2 : 1.3} />;
  const tag = (t: Hung, slides = false) => <Tag key={t.r.id} t={t} P={P} slides={slides} leaving={leaving[t.r.id]} open={() => setSheet({ k: "open", id: t.r.id })}
    done={() => act(t.r, "done")} snooze={() => act(t.r, "snooze", "in 1h", "for 1 hour")} />;

  return (
    <div className={`perch ${P.wide ? "wide" : "up"} ${P.short ? "short" : ""}`} style={v}>
      <div className="scroller" ref={scroller} onScroll={(e) => { const s = e.currentTarget; atEnd.current = s.scrollTop + s.clientHeight > s.scrollHeight - 30; seeDays(s); }}>
        <main className="stage" style={{ height: P.stage }}>
          <svg className="strings" width="100%" height={P.stage} aria-hidden="true">
            {P.tags.map(line)}
          </svg>
          {P.tags.map((t) => tag(t))}
          {P.strip && (
            <section ref={strip} className={`days ${P.strip.slides ? "slides" : ""} ${P.strip.tags.some((t) => leaving[t.r.id]) ? "falling" : ""}`} aria-label="The days to come"
              style={{ left: P.strip.x, width: P.strip.w, height: P.strip.h }}>
              <div className="days-in" style={{ width: P.strip.inner }}>
                <svg className="strings" width={P.strip.inner} height="100%" aria-hidden="true">{P.strip.tags.map(line)}</svg>
                {P.strip.labels.map((l) => <h2 key={l.text} className="day" style={{ left: l.x, top: l.y, width: l.w }}><span>{l.text}</span></h2>)}
                {P.strip.tags.map((t) => tag(t, P.strip!.slides))}
              </div>
            </section>)}
          {R.loaded && !due && P.quiet && (
            <p className="quiet" style={{ left: P.quiet.x, top: P.quiet.y, width: P.quiet.w }}>
              <b>{next ? "Nothing is due" : "Nothing to remember"}</b>{next ? `Next: ${next.text}, ${whenWords(next, R.now)}` : "Add one, or tell Claude or Muse."}</p>)}
          {!R.loaded && <p className="quiet" style={{ left: 0, top: P.by + 60, width: "100%", textAlign: "center" }}><b>{R.error ? "" : "Fetching your reminders"}</b></p>}
        </main>
      </div>

      <header className="top">
        <div className="sky" />
        <div className="head"><h1>Reminders</h1><p>{todayWords} · {due ? `${due} due now` : "nothing due"}</p>
          {above && <button className="up-there" onClick={() => scroller.current!.scrollTo({ top: 0, behavior: "smooth" })}><Icon d="M6 14l6-6 6 6" />Coming days</button>}</div>
        <Branch W={screen.W} P={P} />
        <div className={`owlspot ${flying ? "fly" : ""}`} style={{ left: P.owl.x, top: P.by, width: P.owl.w }}><Owl width={P.owl.w} mood={mood} api={owl} /></div>
        <Leaves W={screen.W} P={P} />
      </header>

      <nav className="bar">
        {framed && <button className="round" aria-label="Home" onClick={() => window.top!.postMessage("home", location.origin)}><img src="/mon/idle-94.gif" alt="" /></button>}
        <button className="add" onClick={() => setSheet({ k: "new" })}>Add a reminder</button>
        <button className="round" aria-label="Done and dropped" onClick={() => setSheet({ k: "history" })}><Icon d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5M12 8v4.5l3 2" /></button>
        <button className={`round ${pingsOn ? "" : "off"}`} aria-label={pingsOn ? "Notifications, on" : "Notifications, off on this device"} onClick={() => setSheet({ k: "pings" })}><Icon d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21h4" /></button>
      </nav>

      <div className="say" aria-live="polite">
        {R.error ? <button className="toast bad" onClick={() => R.setError("")}>{R.error}</button>
          : undo && <div className="toast"><span>{undo.text}</span><button onClick={() => { const u = undo; setUndo(null); R.putBack(u.r).catch(() => {}); }}>Undo</button></div>}
      </div>

      {shown && <Detail key={shown.id} r={shown} now={R.now} close={close} act={(how, until, words) => act(shown, how, until, words)} edit={() => setSheet({ k: "edit", r: shown })} />}
      {(sheet?.k === "new" || sheet?.k === "edit") && <Editor r={sheet.k === "edit" ? sheet.r : null} close={close}
        save={async (body) => { if (sheet.k === "edit") await R.patch(sheet.r.id, body); else await R.add(body); setSheet(null); }} />}
      {sheet?.k === "history" && <History close={close} back={(r) => R.putBack({ ...r, repeat: null, state: "open", snoozed_until: null })} />}
      {sheet?.k === "pings" && <Pings p={pings} framed={framed} close={close} />}
    </div>
  );
}

/** the same words the API takes, as a moment, so the screen can show a snooze before the server answers */
function untilMs(s: string) {
  const m = /^in (\d+)h$/.exec(s); if (m) return Date.now() + Number(m[1]) * 3600000;
  const d = /^(\d+)-(\d+)-(\d+)[ T](\d+):(\d+)/.exec(s)!; return fromWall(+d[1], +d[2], +d[3], +d[4] * 60 + +d[5]);
}
export function snoozeChoices(now: number) {
  const w = wall(now), z = (n: number) => String(n).padStart(2, "0"), day = (add: number, h: string) => { const t = wall(fromWall(w.y, w.m, w.d + add, 720)); return `${t.y}-${z(t.m)}-${z(t.d)} ${h}`; };
  const out: [string, string, string][] = [["1 hour", "in 1h", "for 1 hour"], ["3 hours", "in 3h", "for 3 hours"]];
  if (w.min < 19 * 60) out.push(["Tonight, 8 PM", day(0, "20:00"), "to tonight"]);
  out.push(["Tomorrow, 9 AM", day(1, "09:00"), "to tomorrow"], ["Monday, 9 AM", day(((8 - w.wd) % 7) || 7, "09:00"), "to Monday"]);
  return w.wd === 0 ? out.slice(0, -1) : out; // on a Sunday, tomorrow is Monday
}

const string = (t: Hung, by: number, dx = 0) => { const ex = t.x + t.w / 2 + dx, ey = t.y + 11; return `M${t.ax} ${by - 2} Q${t.ax + (ex - t.ax) * 0.2} ${(by + ey) / 2} ${ex} ${ey}`; };
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

/** In a row that slides, a finger moving sideways turns the row; hold a tag for a moment first and it comes loose to swing. */
function Tag({ t, P, slides, leaving, open, done, snooze }: { t: Hung; P: Plan; slides: boolean; leaving?: string; open: () => void; done: () => void; snooze: () => void }) {
  const el = useRef<HTMLDivElement>(null), hint = useRef<HTMLDivElement>(null), d = useRef<{ x: number; y: number; dx: number; on: boolean; free: boolean; hold: number } | null>(null), moved = useRef(false);
  const loud = t.kind === "alarm" || t.kind === "big", far = Math.min(110, t.w * 0.42);
  // it swings on its string: sideways, a little up at the ends, turning with the pull
  const pull = (dx: number, free = false) => {
    const e = el.current!; e.classList.toggle("free", free);
    const len = Math.max(120, t.y - P.by), lift = -(dx * dx) / (len * 3.2);
    e.style.transform = dx ? `translate(${dx}px, ${lift}px) rotate(${-dx / 22}deg)` : "";
    document.getElementById("s" + t.r.id)?.setAttribute("d", string(t, P.by, dx));
    const h = hint.current!; h.dataset.side = dx > 6 ? "done" : dx < -6 ? "snooze" : ""; h.classList.toggle("ready", Math.abs(dx) >= far);
  };
  const down = (e: PE) => { if (e.button || leaving) return; moved.current = false; 
    const s = { x: e.clientX, y: e.clientY, dx: 0, on: false, free: !slides || e.pointerType === "mouse", hold: 0 }; d.current = s;
    if (!s.free) s.hold = window.setTimeout(() => { if (d.current !== s) return; s.free = true; el.current!.classList.add("held"); }, 260); };
  const move = (e: PE) => {
    const s = d.current; if (!s) return;
    const dx = e.clientX - s.x;
    if (!s.free) { if (Math.hypot(dx, e.clientY - s.y) > 9) { clearTimeout(s.hold); d.current = null; } return; }
    if (!s.on) { if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(e.clientY - s.y) * 1.2) return; s.on = moved.current = true; el.current!.setPointerCapture(e.pointerId); }
    s.dx = Math.sign(dx) * Math.min(Math.abs(dx), far + Math.max(0, Math.abs(dx) - far) * 0.35); pull(s.dx, true);
  };
  const up = (e: PE) => {
    const s = d.current; d.current = null; el.current!.classList.remove("held"); if (s) clearTimeout(s.hold); if (!s?.on) return;
    if (e.type === "pointerup" && Math.abs(s.dx) >= far) { hint.current!.dataset.side = ""; (s.dx > 0 ? done : snooze)(); } else pull(0);
  };
  useEffect(() => { // a loose tag keeps the finger, the row stays where it is
    const e = el.current!, stay = (x: TouchEvent) => { if (d.current?.free && slides && x.cancelable) x.preventDefault(); };
    e.addEventListener("touchmove", stay, { passive: false }); return () => e.removeEventListener("touchmove", stay);
  }, [slides]);
  useEffect(() => { if (!leaving && el.current) pull(0); }, [leaving, t.y, t.x]);
  const place = { left: t.x, top: t.y, width: t.w, height: t.h };
  return (
    <>
      <div ref={hint} className="hint" style={place} aria-hidden="true"><b>Done</b><b>1 hour</b></div>
      <div ref={el} className={`tag p-${t.r.priority} ${t.kind} ${t.r.due ? "due" : ""} ${leaving ? "go-" + leaving : ""}`} data-id={t.r.id}
        style={{ ...place, "--c": Math.min(15, t.h * 0.2) + "px", "--fs": t.fs + "px", "--sub": SUB(t.kind, P.k) + "px", "--n": MAXL[t.kind], "--wait": `${-(parseInt(t.r.id.slice(-3), 16) || 0) % 5000}ms` } as CSSProperties}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="paper-tag" />
        <button className="face" onClick={() => { if (!moved.current) open(); }}>
          <b>{t.r.text}</b><small>{t.when}</small>{loud && t.r.context && <small>{t.r.context}</small>}
        </button>
        {t.r.due && <button className="tick" aria-label={`Done: ${t.r.text}`} onClick={() => { if (!moved.current) done(); }}><Icon d="M5 12.5l4.5 4.5L19 7.5" /></button>}
      </div>
    </>
  );
}

function Branch({ W, P }: { W: number; P: Plan }) {
  const { by, k } = P, s = P.short ? 0.7 : 1, pts = Array.from({ length: 9 }, (_, i) => [(W * i) / 8, by + Math.sin(i * 1.3) * 5 * k * s]);
  return <svg className="branch" width={W} height={by + 40} aria-hidden="true">
    <path d={`M-5 ${by - 9 * k * s} ${pts.map((p, i) => `L${p[0]} ${p[1] - (9 - i * 0.6) * k * s}`).join(" ")} L${W + 5} ${by + 2} ${pts.slice().reverse().map((p, i) => `L${p[0]} ${p[1] + (3 + i * 0.7) * k * s}`).join(" ")}Z`} fill="#5b4632" />
    <path d={`M0 ${by - 2}Q${W / 2} ${by + 6} ${W} ${by - 3}`} stroke="#7d6446" strokeWidth="2" fill="none" /></svg>;
}
function Leaves({ W, P }: { W: number; P: Plan }) {
  const { by, k, owl } = P;
  const list = useMemo(() => {
    const r = rnd(7), out: { x: number; y: number; a: number; s: number; c: string }[] = [];
    for (let i = 0; i < W / 11; i++) {
      const x = r() * W * 1.02, y = by - 6 * k + (r() - 0.62) * (P.short ? 26 : 46) * k, a = r() * 360, s = (9 + r() * 10) * k * (P.short ? 0.8 : 1);
      if (x > owl.x - 24 * k && x < owl.x + owl.w + 20 * k && y < by + 8) continue; // clear of the owl
      if (P.wide && !P.short ? false : x < 230 * k && y < by - 16 * k) continue;         // and of the title
      out.push({ x, y, a, s, c: ["#4f7a4c", "#6c9a57", "#3c6344", "#8bb067"][i % 4] });
    }
    return out;
  }, [W, by, k, owl.x, owl.w]);
  return <svg className="leaves" width={W} height={by + 40} aria-hidden="true">{list.map((l, i) => <g key={i} transform={`translate(${l.x} ${l.y}) rotate(${l.a}) scale(${l.s / 10})`}><path d="M0 0Q5-6 12 0Q5 6 0 0" fill={l.c} style={{ animationDelay: `${-i * 0.37}s` }} /></g>)}</svg>;
}
