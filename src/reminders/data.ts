import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_PING, TZ, wall, type Shown } from "../../shared/reminders-core.js";
export type { Shown };
export type Item = Shown & { at: number; due: boolean };

export async function call<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, { method, credentials: "same-origin", keepalive: method !== "GET", headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status === 401 ? "Signed out. Close the app, open it again and sign in." : j.error || `The server answered ${r.status}`);
  return j;
}
const R = "/api/reminders", KEEP = "reminders.last";
const active = (r: Shown) => r.state === "open" || r.state === "snoozed";

/** The list, shown at once from the last visit, then fresh from the server; changes show first and save behind. */
export function useReminders() {
  const [list, setList] = useState<Shown[] | null>(() => { try { return JSON.parse(localStorage.getItem(KEEP) || "null"); } catch { return null; } });
  const [error, setError] = useState(""), [now, setNow] = useState(Date.now());
  const busy = useRef(0), turn = useRef(0), chain = useRef<Promise<unknown>>(Promise.resolve());
  // GitHub can hand out the copy from before a save for a while; for two minutes the answer to our own save wins over it
  const sure = useRef(new Map<string, { r: Shown; t: number }>());
  const know = (r: Shown) => { sure.current.set(r.id, { r, t: Date.now() }); return r; };
  const settle = (l: Shown[]) => {
    const by = new Map(l.map((r) => [r.id, r]));
    for (const [id, { r, t }] of sure.current) {
      if (Date.now() - t > 120000) sure.current.delete(id);
      else if (!by.has(id) || by.get(id)!.updated_at < r.updated_at) by.set(id, r);
    }
    return [...by.values()].filter(active);
  };
  const keep = (l: Shown[]) => { try { localStorage.setItem(KEEP, JSON.stringify(l)); } catch { /* private mode */ } };

  const refresh = useCallback(async () => {
    if (busy.current) return;
    const mine = ++turn.current;
    try {
      const j = await call<{ reminders: Shown[] }>("GET", R);
      if (mine !== turn.current || busy.current) return; // something changed here meanwhile, the next read has it
      const l = settle(j.reminders); setList(l); keep(l); setError("");
    } catch (e: any) { if (mine === turn.current) setError(e instanceof TypeError ? "No connection. This is the list from your last visit." : e.message); }
  }, []);
  useEffect(() => {
    const see = () => { if (!document.hidden) { setNow(Date.now()); refresh(); } };
    see(); const a = setInterval(see, 60000), b = setInterval(() => setNow(Date.now()), 10000);
    document.addEventListener("visibilitychange", see); addEventListener("focus", see);
    return () => { clearInterval(a); clearInterval(b); document.removeEventListener("visibilitychange", see); removeEventListener("focus", see); };
  }, [refresh]);

  /** one after another, so two quick ticks never race; a failure puts the true list back and says so */
  const save = useCallback(<T,>(work: () => Promise<T>, guess?: (l: Shown[]) => Shown[], after = 0): Promise<T> => {
    busy.current++; turn.current++;
    const show = () => guess && setList((l) => { const n = guess(l || []); keep(n); return n; });
    if (after) setTimeout(show, after); else show(); // the save goes out at once, the list waits for the tag to fall
    const run = chain.current.then(work);
    chain.current = run.catch(() => {});
    const end = () => { busy.current--; };
    run.then(end, end);
    run.then(() => { if (!busy.current) refresh(); }, (e) => { refresh(); setTimeout(() => setError(`Not saved: ${e.message}`), 1500); });
    return run;
  }, [refresh]);

  const patch = useCallback((id: string, body: Record<string, unknown>, guess?: Partial<Shown>, after = 0) =>
    save(async () => know(await call<Shown>("PATCH", R, { id, ...body })), (l) => l.map((r) => (r.id === id ? { ...r, ...guess } : r)).filter(active), after), [save]);
  const add = useCallback((body: Record<string, unknown>) =>
    save(async () => { const r = know(await call<Shown>("POST", R, body)); setList((l) => { const n = [...(l || []), r]; keep(n); return n; }); return r; }), [save]);
  const putBack = useCallback(async (r: Shown) => {
    const wake = r.state === "snoozed" && r.snoozed_until && Date.parse(r.snoozed_until) > Date.now() ? r.snoozed_until : null;
    await save(async () => {
      if (!r.repeat) return void know(await call("PATCH", R, { id: r.id, action: "reopen", ...(wake ? { until: wake } : {}) }));
      know(await call("PATCH", R, { id: r.id, when: r.when, ...(wake ? { action: "snooze", until: wake } : {}) }));
    }, (l) => [...l.filter((x) => x.id !== r.id), r]);
  }, [save]);

  const items: Item[] = (list || []).filter(active).map((r) => {
    const at = Date.parse(r.snoozed_until && Date.parse(r.snoozed_until) > now ? r.snoozed_until : r.when);
    return { ...r, at, due: at <= now };
  }).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  return { items, loaded: !!list, error, setError, now, patch, add, putBack, refresh };
}

// ---- words ----
// each part is asked for by itself: how a browser joins a date and a time differs (Safari writes "Dec 28 at 9:00 AM")
export const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).replace(/\u202f/g, " ");
const DAY = 86400000;
export function dayGap(ms: number, now: number) {
  const a = wall(now), b = wall(ms);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / DAY);
}
const names = (ms: number, o: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleDateString("en-US", { timeZone: TZ, ...o });
export function dayLabel(ms: number, now: number) {
  const g = dayGap(ms, now);
  return g === 0 ? "Today" : g === 1 ? "Tomorrow" : `${names(ms, { weekday: "short" })} ${names(ms, { month: "short", day: "numeric" })}`;
}
export function whenWords(r: Item, now: number) {
  const g = dayGap(r.at, now), t = clock(r.at);
  if (r.due) return "Since " + (g === 0 ? t : g > -7 ? `${names(r.at, { weekday: "short" })} ${t}` : names(r.at, { month: "short", day: "numeric" }));
  const d = g === 0 ? "Today" : g === 1 ? "Tomorrow" : g < 7 ? names(r.at, { weekday: "short" }) : names(r.at, { month: "short", day: "numeric" });
  return `${r.state === "snoozed" ? "Snoozed to " + d.toLowerCase().replace(/^[a-z]/, (c) => (g < 2 ? c : c.toUpperCase())) : d} ${t}`;
}
export const LEVELS = [
  { p: "low", name: "Soft", what: "One line, asks for no sound, once" },
  { p: "normal", name: "Normal", what: "One banner, then daily at 8 PM" },
  { p: "high", name: "Important", what: "Shows the notes, every 3 hours" },
  { p: "critical", name: "Alarm", what: "Rings 3 times in 10 minutes, then every hour" },
] as const;
const span = (p: string) => { const n = parseInt(p); return p.endsWith("m") ? (n === 60 ? "every hour" : `every ${n} minutes`) : n === 1 ? "every hour" : `every ${n} hours`; };
export function paceWords(r: { priority: string; ping: string }) {
  if (r.ping === DEFAULT_PING[r.priority]) return LEVELS.find((l) => l.p === r.priority)!.what;
  return r.ping === "once" ? "Rings once" : r.ping === "daily" ? "Rings, then daily at 8 PM" : `Rings ${span(r.ping)} until done`;
}
const WDN: Record<string, string> = { sun: "Sun", mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat" };
export const repeatWords = (r: string | null) => !r ? "" : r === "mon,tue,wed,thu,fri" ? "Every weekday" : WDN[r.split(",")[0]] ? "Every " + r.split(",").map((d) => WDN[d]).join(", ") : { daily: "Every day", weekly: "Every week", monthly: "Every month" }[r] || r;
/** a moment as the datetime box wants it, in Central time */
export function boxTime(ms: number) { const w = wall(ms), z = (n: number) => String(n).padStart(2, "0"); return `${w.y}-${z(w.m)}-${z(w.d)}T${z(Math.floor(w.min / 60))}:${z(w.min % 60)}`; }
