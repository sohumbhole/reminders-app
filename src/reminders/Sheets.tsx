import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { DEFAULT_PING, MARK, say } from "../../shared/reminders-core.js";
import { LEVELS, boxTime, call, paceWords, repeatWords, whenWords, type Item, type Shown } from "./data";
import { snoozeChoices } from "./Perch";
import { pullDown } from "../shared/pullDown";

/** every panel is one more tag, hung big in front of the rest. Its head never scrolls: the X sits top left, away from the
 * phone's clock, and the words beside the clock stay clear of it; what scrolls passes below. Pull it down to put it away. */
function Sheet({ title, lead, label, tone = "", close, children }: { title: string; lead?: string | false; label?: string; tone?: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), head = useRef<HTMLElement>(null), body = useRef<HTMLDivElement>(null), pull = useRef<ReturnType<typeof pullDown> | null>(null), shut = useRef(close);
  shut.current = close;
  useEffect(() => {
    const d = ref.current!; if (!d.open) d.showModal(); if (d.querySelector(":focus") === d.querySelector(".x")) d.focus(); // no ring on the X before anyone touched it
    pull.current = pullDown(d, () => body.current, () => shut.current()); return () => { pull.current!.stop(); d.close(); };
  }, []);
  // a panel as tall as the screen: its head reaches down past the clock, so nothing to tap can end up under it
  useEffect(() => {
    const fit = () => { const d = ref.current; if (!d || !body.current) return; const clock = parseFloat(getComputedStyle(d).getPropertyValue("--clock")) || 0, top = parseFloat(getComputedStyle(d.firstElementChild!).minHeight) || 0;
      head.current!.style.minHeight = clock && d.clientHeight - body.current!.scrollHeight < clock ? `${clock - top + 14}px` : ""; };
    fit(); const ro = new ResizeObserver(fit); ro.observe(ref.current!); ro.observe(body.current!.firstElementChild!); return () => ro.disconnect();
  }, []);
  const leave = () => pull.current?.leave();
  return (
    <dialog ref={ref} tabIndex={-1} className={`sheet ${tone}`} aria-label={label || title} onCancel={(e) => { e.preventDefault(); leave(); }} onClick={(e) => { if (e.target === ref.current) leave(); }}>
      <div className="sheet-string" />
      <div className="sheet-in">
        <header ref={head} className="sheet-head"><i className="grab" /><i className="eyelet" /><button className="x" aria-label="Close" onClick={leave}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
          <div className="words"><h2 className={title.length > 60 ? "long" : ""}>{title}</h2>{lead && <p className="lead">{lead}</p>}</div></header>
        <div ref={body} className="sheet-body"><div>{children}</div></div>
      </div>
    </dialog>
  );
}

const WHO: Record<string, string> = { claude: "Claude", muse: "Muse", me: "you" };
export function Detail({ r, now, close, act, edit }: { r: Item; now: number; close: () => void; act: (how: "done" | "snooze" | "drop", until?: string, words?: string) => void; edit: () => void }) {
  const rows: [string, string][] = [["When", say(Date.parse(r.when))]];
  if (r.state === "snoozed" && !r.due) rows.push(["Snoozed to", say(r.at)]);
  if (r.context) rows.push(["Where", r.context]);
  if (r.repeat) rows.push(["Repeats", repeatWords(r.repeat)]);
  rows.push(["Pings", paceWords(r)]);
  if (r.escalate) rows.push(["Gets louder", `After ${r.escalate.after}, ${paceWords({ priority: "", ping: r.escalate.ping }).replace("Rings ", "").replace(" until done", "")}`]);
  if (r.last_ping) rows.push(["Last rang", say(Date.parse(r.last_ping))]);
  rows.push(["Added by", `${WHO[r.created_by] || r.created_by}, ${say(Date.parse(r.created_at)).split(",").slice(0, 2).join(",")}`]);
  return (
    <Sheet title={r.text} lead={r.due && whenWords(r, now)} tone={`p-${r.priority}`} close={close}>
      {r.notes && <p className="notes">{r.notes}</p>}
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <button className="main" onClick={() => act("done")}>{r.repeat ? "Done for this time" : "Done"}</button>
      <h3>Snooze</h3>
      <div className="chips">{snoozeChoices(now).map(([n, u, w]) => <button key={n} onClick={() => act("snooze", u, w)}>{n}</button>)}</div>
      <div className="two"><button onClick={edit}>Change it</button><button onClick={() => act("drop")}>{r.repeat ? "Drop it for good" : "Drop it"}</button></div>
    </Sheet>
  );
}

const PACES = [["", "The usual"], ["once", "Once"], ["daily", "Daily at 8 PM"], ["15m", "Every 15 minutes"], ["30m", "Every 30 minutes"], ["1h", "Every hour"], ["3h", "Every 3 hours"]];
const REPEATS = [["", "Does not repeat"], ["daily", "Every day"], ["weekdays", "Every weekday"], ["weekly", "Every week"], ["monthly", "Every month"]];
export function Editor({ r, close, save }: { r: Item | null; close: () => void; save: (body: Record<string, unknown>) => Promise<void> }) {
  const start = useRef(boxTime(r ? Date.parse(r.when) : Math.ceil((Date.now() + 3600000) / 900000) * 900000)).current;
  const usual = !r || r.ping === DEFAULT_PING[r.priority], rep0 = r?.repeat === "mon,tue,wed,thu,fri" ? "weekdays" : r?.repeat || "";
  const [f, setF] = useState({ text: r?.text || "", when: start, priority: (r?.priority || "normal") as string, context: r?.context || "", notes: r?.notes || "", ping: usual ? "" : r!.ping, repeat: rep0 });
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));
  const quick = snoozeChoices(Date.now()).map(([n, u]) => [n, u.startsWith("in ") ? boxTime(Date.now() + parseInt(u.slice(3)) * 3600000) : u.replace(" ", "T")]);
  const paces = PACES.some(([v]) => v === f.ping) ? PACES : [...PACES, [f.ping, `Every ${f.ping}`]], repeats = REPEATS.some(([v]) => v === f.repeat) ? REPEATS : [...REPEATS, [f.repeat, repeatWords(f.repeat)]];
  const go = async () => {
    setBusy(true); setErr("");
    const b: Record<string, unknown> = { text: f.text, priority: f.priority, context: f.context, notes: f.notes, ping: f.ping || DEFAULT_PING[f.priority] };
    if (!r || f.when !== start) b.when = f.when;
    if (f.repeat !== rep0 || !r) b.repeat = f.repeat || null;
    try { await save(b); } catch (e: any) { setErr(e.message); setBusy(false); }
  };
  return (
    <Sheet title={r ? "Change it" : "New tag"} lead={r ? r.text : "Hang a reminder on the branch"} label={r ? "Change a reminder" : "Add a reminder"} tone={`p-${f.priority}`} close={close}>
      <form onSubmit={(e) => { e.preventDefault(); go(); }}>
        <label>What<textarea rows={2} maxLength={140} required autoFocus={!r} value={f.text} onChange={set("text")} enterKeyHint="done" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLElement).blur(); } }} /></label>
        <label>When, Central time<input type="datetime-local" required value={f.when} onChange={set("when")} /></label>
        <div className="chips">{quick.map(([n, w]) => <button type="button" key={n} className={f.when === w ? "on" : ""} onClick={() => setF((o) => ({ ...o, when: w }))}>{n}</button>)}</div>
        <fieldset><legend>How loud</legend><div className="levels">{LEVELS.map((l) => <label key={l.p} className={`p-${l.p}`}><input type="radio" name="level" checked={f.priority === l.p} onChange={() => setF((o) => ({ ...o, priority: l.p }))} /><span><i>{MARK[l.p]}</i>{l.name}</span></label>)}</div>
          <p className="fine">{LEVELS.find((l) => l.p === f.priority)!.what}</p></fieldset>
        <label>Where, or with who<input value={f.context} maxLength={120} onChange={set("context")} /></label>
        <label>Notes<textarea rows={2} maxLength={1000} value={f.notes} onChange={set("notes")} /></label>
        <div className="pair"><label>Pings<select value={f.ping} onChange={set("ping")}>{paces.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          <label>Repeats<select value={f.repeat} onChange={set("repeat")}>{repeats.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label></div>
        {err && <p className="err">{err}</p>}
        <button className="main" disabled={busy || !f.text.trim()}>{busy ? "Saving" : r ? "Save it" : "Hang it up"}</button>
      </form>
    </Sheet>
  );
}

export function History({ close, back }: { close: () => void; back: (r: Shown) => Promise<void> }) {
  const [list, setList] = useState<Shown[] | null>(null), [err, setErr] = useState("");
  useEffect(() => {
    call<{ reminders: Shown[] }>("GET", "/api/reminders?state=all").then((j) => setList(j.reminders.filter((r) => r.closed_at && (r.state === "done" || r.state === "dropped")).sort((a, b) => b.closed_at!.localeCompare(a.closed_at!)).slice(0, 60)), (e) => setErr(e.message));
  }, []);
  return (
    <Sheet title="Done and dropped" close={close}>
      {err && <p className="err">{err}</p>}{!list && !err && <p className="lead">Fetching</p>}{list && !list.length && <p className="lead">Nothing yet. What you tick off lands here.</p>}
      <ul className="old">{list?.map((r) => <li key={r.id}><div><b>{r.text}</b><small>{r.state === "done" ? "Done" : "Dropped"} {say(Date.parse(r.closed_at!))}</small></div>
        <button onClick={() => { setList((l) => l!.filter((x) => x.id !== r.id)); back(r).catch((e) => setErr(e.message)); }}>Bring back</button></li>)}</ul>
    </Sheet>
  );
}

// ---- notifications on this device ----
const HOME = location.host;
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
type Info = { publicKey: string; paused_until: string | null; devices: { id: string; name: string; added_at: string }[] };
const ident = async (s: PushSubscription) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s.endpoint)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 10);
const deviceName = () => { const u = navigator.userAgent; return /iPhone/.test(u) ? "iPhone" : /iPad|Macintosh/.test(u) && navigator.maxTouchPoints > 1 ? "iPad or iPhone, open" : /Android/.test(u) ? "Android phone" : /Windows/.test(u) ? "Windows PC" : /Mac/.test(u) ? "Mac" : "Device"; };

export function usePings() {
  const can = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const [info, setInfo] = useState<Info | null>(null), [me, setMe] = useState(""), [perm, setPerm] = useState(can ? Notification.permission : "none");
  const reg = useRef<Promise<ServiceWorkerRegistration> | null>(null);
  const load = useCallback(async () => {
    const i = await call<Info>("GET", "/api/push"); setInfo(i);
    if (!can) return;
    reg.current ??= navigator.serviceWorker.register("/reminders/sw.js", { scope: "/reminders/" });
    const s = await (await reg.current).pushManager.getSubscription();
    if (!s || Notification.permission !== "granted") return setMe("");
    const id = await ident(s);
    // the phone may hand out a new address on its own; tell the server, or the pings would quietly stop
    if (!i.devices.some((d) => d.id === id)) { await call("POST", "/api/push", { subscription: s.toJSON(), name: deviceName() }); setInfo(await call<Info>("GET", "/api/push")); }
    setMe(id);
  }, []);
  useEffect(() => { load().catch(() => {}); }, []);
  const allow = async () => {
    const p = await Notification.requestPermission(); setPerm(p);
    if (p !== "granted") return;
    const g = await reg.current!; await navigator.serviceWorker.ready.catch(() => {});
    const key = info?.publicKey || (await call<Info>("GET", "/api/push")).publicKey;
    const s = (await g.pushManager.getSubscription()) || (await g.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }));
    await call("POST", "/api/push", { subscription: s.toJSON(), name: deviceName() });
    setMe(await ident(s)); setInfo(await call<Info>("GET", "/api/push"));
  };
  const forget = async (id: string) => {
    if (id === me) { const s = await (await reg.current!).pushManager.getSubscription(); await s?.unsubscribe(); setMe(""); }
    await call("DELETE", "/api/push", { id }); setInfo(await call<Info>("GET", "/api/push"));
  };
  const pause = async (until: string | null) => { await call("POST", "/api/push", { pause: until }); setInfo(await call<Info>("GET", "/api/push")); };
  const on = !!me && !!info?.devices.some((d) => d.id === me);
  return { can, info, me, perm, on, allow, forget, pause };
}

export function Pings({ p, framed, close }: { p: ReturnType<typeof usePings>; framed: boolean; close: () => void }) {
  const [busy, setBusy] = useState(""), [msg, setMsg] = useState("");
  const run = (name: string, f: () => Promise<unknown>, done = "") => async () => { setBusy(name); setMsg(""); try { await f(); setMsg(done); } catch (e: any) { setMsg(e.message); } setBusy(""); };
  const alone = matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone, apple = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const elsewhere = framed || location.host !== HOME, paused = p.info?.paused_until && Date.parse(p.info.paused_until) > Date.now();
  const test = (level: string, name: string) => run(level, async () => { const r = await call("POST", "/api/push", { test: true, level }); if (!r.sent) throw new Error(r.errors?.[0] || "No device is signed up yet"); }, `${name} sent. Lock the screen to see how it lands.`);
  return (
    <Sheet title="Notifications" close={close}>
      {p.on ? <p className="lead">On for this device.</p>
        : elsewhere && p.info?.devices.length ? <p className="lead">On. They come from the Reminders app, on: {[...new Set(p.info.devices.map((d) => d.name))].join(", ")}. Keep its icon on the Home Screen; you can do everything else from here.</p>
        : elsewhere ? <><p className="lead">Pings come from the Reminders app, so they get their own icon.</p><ol><li>Open <b>{HOME}</b> in Safari and sign in.</li><li>Tap Share, then Add to Home Screen.</li><li>Open it from the new icon and tap the bell here.</li></ol><a className="main" href={`https://${HOME}/reminders/`} target="_blank" rel="noreferrer">Open the Reminders app</a></>
        : apple && !alone ? <><p className="lead">An iPhone only allows pings for apps on the Home Screen.</p><ol><li>Tap Share, then Add to Home Screen.</li><li>Open Reminders from the new icon and sign in.</li><li>Tap the bell and allow notifications.</li></ol></>
        : !p.can ? <p className="lead">This browser has no notifications.</p>
        : p.perm === "denied" ? <p className="lead">They are blocked for Reminders. Allow them in this device's notification settings, then come back.</p>
        : <><p className="lead">Off on this device.</p><button className="main" disabled={!!busy} onClick={run("allow", p.allow)}>{busy === "allow" ? "Asking" : "Allow notifications"}</button></>}
      {!!p.info?.devices.length && <>
        <h3>Try each level</h3>
        <div className="levels">{([["soft", "Soft", "low"], ["normal", "Normal", "normal"], ["big", "Important", "high"], ["alarm", "Alarm", "critical"]] as const).map(([l, n, c]) => <button key={l} className={`p-${c}`} disabled={!!busy} onClick={test(l, n)}><span>{busy === l ? "Sending" : <><i>{MARK[c]}</i>{n}</>}</span></button>)}</div>
        <h3>{paused ? `Paused until ${say(Date.parse(p.info.paused_until!))}` : "Pause them all"}</h3>
        <div className="chips">{paused ? <button onClick={run("p", () => p.pause(null))}>Start again now</button> : <><button onClick={run("p", () => p.pause("in 1h"))}>1 hour</button><button onClick={run("p", () => p.pause("in 3h"))}>3 hours</button><button onClick={run("p", () => p.pause("in 1d"))}>1 day</button></>}</div>
        <h3>Devices that get pings</h3>
        <ul className="old">{p.info.devices.map((d) => <li key={d.id}><div><b>{d.name}{d.id === p.me ? ", this one" : ""}</b><small>Since {say(Date.parse(d.added_at))}</small></div><button onClick={run("f", () => p.forget(d.id))}>Turn off</button></li>)}</ul></>}
      {msg && <p className="note-line" role="status">{msg}</p>}
    </Sheet>
  );
}
