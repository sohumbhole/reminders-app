// Reminders: every rule in one place, no I/O, so the API, the minute check and the screen agree and it can be tested.
// Times are stored as UTC ISO strings; everything a person reads or types is in TZ, US Central.
// Another time zone: change TZ here, and the words "Central" on the edit sheet and in docs/API.md.
export const TZ = "America/Chicago";
export const DAY_START = 8 * 60;   // repeat pings only between 8 AM
export const DAY_END = 23 * 60;    // and 11 PM Central (a reminder's own time always fires exactly, day or night)
export const DAILY_AT = 20 * 60;   // "daily" pings land at 8 PM, the evening look at what is still open
export const PRIORITIES = ["low", "normal", "high", "critical"];
export const STATES = ["open", "snoozed", "done", "dropped"];
export const DEFAULT_PING = { low: "once", normal: "daily", high: "3h", critical: "1h" };
/** how it lands on the lock screen: soft = no sound, one line; normal = one banner; big = marked, with its notes;
 * alarm = marked, rings 3 times in 10 minutes as separate banners, then keeps its own pace until ticked off */
export const LEVEL = { low: "soft", normal: "normal", high: "big", critical: "alarm" };
const BURST = 10 * 60000, BURST_GAP = 5 * 60000;
const WD = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MIN = 60000;

export class BadInput extends Error {}
const bad = (m) => { throw new BadInput(m); };

const fmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
/** Central wall clock parts of a moment */
export function wall(ms) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]));
  return { y: p.year, m: p.month, d: p.day, min: p.hour * 60 + p.minute, s: p.second, wd: new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() };
}
/** the moment of a Central wall clock time; day overflow is fine, daylight saving handled */
export function fromWall(y, m, d, min) {
  const want = Date.UTC(y, m - 1, d, 0, min);
  let t = want + 6 * 60 * MIN;
  for (let i = 0; i < 3; i++) { const w = wall(t); t += want - Date.UTC(w.y, w.m - 1, w.d, 0, w.min, w.s); }
  return t;
}

export function parseWhen(v, now) {
  if (typeof v !== "string") bad('"when" must be text, like "2026-12-28 17:15" (Central time)');
  const s = v.trim();
  let m = s.match(/^in (\d+) ?(m|h|d)$/i);
  if (m) return Math.ceil((now + Number(m[1]) * { m: 1, h: 60, d: 1440 }[m[2].toLowerCase()] * MIN) / MIN) * MIN;
  m = s.match(/^(\d{4})-(\d\d)-(\d\d)(?:[ T](\d\d):(\d\d)(?::\d\d(?:\.\d+)?)?)?(Z|[+-]\d\d:?\d\d)?$/i);
  if (!m) bad(`"when" not understood: "${s}". Use "YYYY-MM-DD HH:MM" (24 hour, Central), "YYYY-MM-DD" (9 AM), or "in 30m", "in 2h", "in 3d"`);
  const [, y, mo, d, h, mi, zone] = m, chk = new Date(Date.UTC(+y, +mo - 1, +d));
  if (chk.getUTCMonth() !== +mo - 1 || chk.getUTCDate() !== +d || +(h ?? 0) > 23 || +(mi ?? 0) > 59) bad(`"when" is not a real date or time: "${s}"`);
  if (zone) { if (!h) bad('"when" with a time zone needs a time too'); return Date.parse(s.replace(" ", "T")); }
  return fromWall(+y, +mo, +d, h ? +h * 60 + +mi : 9 * 60);
}

const spanMin = (s) => { const m = /^(\d+)(m|h|d)$/.exec(s); return m ? Number(m[1]) * { m: 1, h: 60, d: 1440 }[m[2]] : NaN; };
export function cleanPing(v, name = "ping") {
  const s = String(v).trim().toLowerCase();
  if (s === "once" || s === "daily") return s;
  if (s === "hourly") return "1h";
  const n = /^\d+[mh]$/.test(s) ? spanMin(s) : NaN;
  if (!(n >= 5 && n <= 1440)) bad(`"${name}" must be "once", "daily" (8 PM), or a gap from "5m" to "24h", like "30m" or "3h"`);
  return s;
}
export function cleanRepeat(v) {
  if (v === null || v === "" || v === "none") return null;
  const s = String(v).trim().toLowerCase().replace(/\s+/g, "");
  if (["daily", "weekly", "monthly"].includes(s)) return s;
  if (s === "weekdays") return "mon,tue,wed,thu,fri";
  const days = s.split(",");
  if (!days.every((x) => WD.includes(x))) bad('"repeat" must be "daily", "weekdays", "weekly", "monthly", or days like "mon,wed,fri"');
  return WD.filter((x) => days.includes(x)).join(",");
}
/** one tidy line: no long dashes (plain commas read better), no stray spaces */
export function tidy(v, name, max) {
  if (typeof v !== "string") bad(`"${name}" must be text`);
  const s = v.replace(/(\d)\s*[\u2013\u2014]\s*(\d)/g, "$1 to $2").replace(/\s*[\u2013\u2014]\s*/g, ", ").replace(/\s+/g, " ").trim();
  if (s.length > max) bad(`"${name}" is ${s.length} characters, the limit is ${max}. Put detail in "notes"`);
  return s;
}
const iso = (ms) => new Date(ms).toISOString();

const FIELDS = ["text", "when", "priority", "context", "notes", "ping", "escalate", "repeat", "key"];
/** checks and tidies the fields given; anything unknown is refused so a typo never vanishes silently */
function clean(input, now, extra = []) {
  if (!input || typeof input !== "object" || Array.isArray(input)) bad("Send one JSON object per reminder");
  for (const k of Object.keys(input)) if (!FIELDS.includes(k) && !extra.includes(k)) bad(`Unknown field "${k}". Allowed: ${[...FIELDS, ...extra].join(", ")}`);
  const o = {};
  if ("text" in input) { o.text = tidy(input.text, "text", 140); if (!o.text) bad('"text" is empty'); o.text = o.text[0].toUpperCase() + o.text.slice(1); }
  if ("when" in input) o.when = iso(parseWhen(input.when, now));
  if ("priority" in input) { o.priority = String(input.priority).toLowerCase(); if (!PRIORITIES.includes(o.priority)) bad(`"priority" must be one of ${PRIORITIES.join(", ")}`); }
  if ("context" in input) o.context = tidy(input.context ?? "", "context", 120);
  if ("notes" in input) o.notes = tidy(input.notes ?? "", "notes", 1000);
  if ("ping" in input) o.ping = cleanPing(input.ping);
  if ("repeat" in input) o.repeat = cleanRepeat(input.repeat);
  if ("key" in input) o.key = tidy(input.key, "key", 80);
  if ("escalate" in input) {
    const e = input.escalate;
    if (e === null) o.escalate = null;
    else {
      if (typeof e !== "object" || Object.keys(e).some((k) => !["after", "ping"].includes(k)) || !(spanMin(String(e.after)) >= 5)) bad('"escalate" must be {"after":"2h","ping":"30m"} or null');
      o.escalate = { after: String(e.after), ping: cleanPing(e.ping, "escalate.ping") };
      if (o.escalate.ping === "once") bad('"escalate.ping" can not be "once"');
    }
  }
  return o;
}

const log = (r, now, by, what) => { r.updated_at = iso(now); r.log = [...(r.log || []), { at: iso(now), by, what }].slice(-20); };

export function create(input, { now, by, id }) {
  const o = clean(input, now);
  if (!o.text) bad('"text" is required: what to remember');
  if (!o.when) bad('"when" is required, like "2026-12-28 17:15" (Central time)');
  const priority = o.priority || "normal";
  const r = {
    id, text: o.text, when: o.when, priority, context: o.context || "", notes: o.notes || "",
    ping: o.ping || DEFAULT_PING[priority], escalate: o.escalate ?? null, repeat: o.repeat ?? null,
    state: "open", snoozed_until: null, closed_at: null, key: o.key || null,
    created_by: by, created_at: iso(now), updated_at: iso(now), log: [],
  };
  alignRepeat(r);
  log(r, now, by, "created");
  return r;
}
/** "every Mon, Wed" given with a Tuesday date starts on the first matching day */
function alignRepeat(r) {
  if (!r.repeat || !WD.includes(r.repeat.split(",")[0])) return;
  if (!r.repeat.split(",").includes(WD[wall(Date.parse(r.when)).wd])) r.when = iso(nextOccurrence(r, Date.parse(r.when)));
}

/** the first repeat after a moment, at the same Central clock time */
export function nextOccurrence(r, after) {
  if (!r.repeat) return null;
  const a = wall(Date.parse(r.when));
  if (r.repeat === "monthly") {
    for (let i = 1; i < 2400; i++) {
      const last = new Date(Date.UTC(a.y, a.m - 1 + i + 1, 0)).getUTCDate();
      const t = fromWall(a.y, a.m + i, Math.min(r.month_day || a.d, last), a.min);
      if (t > after) return t;
    }
    return null;
  }
  const days = r.repeat === "daily" ? WD : r.repeat === "weekly" ? [WD[a.wd]] : r.repeat.split(",");
  const from = wall(Math.max(after, Date.parse(r.when)));
  for (let i = 0; i <= 8; i++) {
    const t = fromWall(from.y, from.m, from.d + i, a.min);
    if (t > after && t > Date.parse(r.when) && days.includes(WD[wall(t).wd])) return t;
  }
  return null;
}

export function change(r, input, { now, by }) {
  const { action, until, ...rest } = input;
  delete rest.id;
  if (Object.keys(rest).length) {
    const o = clean(rest, now);
    if (o.priority && !o.ping && r.ping === DEFAULT_PING[r.priority]) o.ping = DEFAULT_PING[o.priority]; // keep the usual pace of the new priority
    Object.assign(r, o);
    if (o.when) { r.snoozed_until = null; delete r.month_day; if (r.state === "snoozed") r.state = "open"; }
    if (o.when || o.repeat) alignRepeat(r);
    log(r, now, by, `changed ${Object.keys(o).join(", ")}`);
  }
  if (action === undefined) { if (until !== undefined) bad('"until" only goes with "action":"snooze"'); if (!Object.keys(rest).length) bad("Nothing to change"); return r; }
  if (until !== undefined && action !== "snooze" && action !== "reopen") bad('"until" only goes with "action":"snooze" or "reopen"');
  if (action === "snooze") {
    if (!until) bad('"snooze" needs "until", like "in 1h" or "2026-12-26 09:00"');
    const t = parseWhen(until, now); if (t <= now) bad('"until" must be in the future');
    if (r.state === "done" || r.state === "dropped") bad(`This one is ${r.state}. Reopen it first`);
    r.state = "snoozed"; r.snoozed_until = iso(t); log(r, now, by, "snoozed");
  } else if (action === "done" && r.repeat) {
    if (r.state === "dropped") bad("This one is dropped. Reopen it first");
    // done early counts for the coming one, done late moves past every missed one
    const next = nextOccurrence(r, Math.max(now, Date.parse(r.when)));
    if (r.repeat === "monthly" && !r.month_day) r.month_day = wall(Date.parse(r.when)).d;
    r.when = iso(next); r.state = "open"; r.snoozed_until = null; log(r, now, by, "done, next one set");
  } else if (action === "done" || action === "drop") {
    r.state = action === "done" ? "done" : "dropped"; r.closed_at = iso(now); r.snoozed_until = null; log(r, now, by, r.state);
  } else if (action === "reopen") {
    r.state = "open"; r.closed_at = null; r.snoozed_until = null; log(r, now, by, "reopened");
    if (until) { const t = parseWhen(until, now); if (t > now) { r.state = "snoozed"; r.snoozed_until = iso(t); log(r, now, by, "snoozed"); } } // an undo puts both back in one save
  } else bad('"action" must be done, drop, snooze or reopen');
  return r;
}

// ---- the same thing twice ----
// Two assistants pick different keys and words for one thing, so a key alone can not stop a double.
const FILLER = new Set("the and for with from today tomorrow tonight this that will not are is was has have day date still now then before after one two first check call get send start reminder follow".split(" "));
const words = (s) => new Set(s.toLowerCase().replace(/'s\b/g, "").split(/[^a-z0-9$]+/).filter((w) => w.length > 2 && !FILLER.has(w) && !/^\d+$/.test(w)).map((w) => w.replace(/(ing|ed|es|s)$/, "")));
/** the same words, whatever the time: at least two shared, and most of the shorter one */
export function sameWords(a, b) {
  const A = words(a), B = words(b), both = [...A].filter((w) => B.has(w)).length;
  return both >= 2 && both / Math.min(A.size, B.size) >= 0.6;
}
/** do these two look like one thing? At the same time a little in common is enough; up to 3 days apart, or both already due, most words must match */
export function alike(a, b, now) {
  const A = words(a.text), B = words(b.text), both = [...A].filter((w) => B.has(w)).length, share = both / Math.max(1, Math.min(A.size, B.size));
  const ta = Date.parse(a.when), tb = Date.parse(b.when), gap = Math.abs(ta - tb);
  if (gap <= 120 * MIN) return both >= 2 || share >= 0.5 || (!!a.context && a.context.toLowerCase() === b.context.toLowerCase() && gap <= 15 * MIN);
  return sameWords(a.text, b.text) && (gap <= 72 * 60 * MIN || (ta <= now && tb <= now));
}
/** the live reminder a new one repeats, or null: by its key, by the key of a double that was merged into it, or because it is alike */
export function twinOf(r, list, now) {
  const live = (x) => x && x.state !== "done" && x.state !== "dropped";
  const byKey = r.key && (list.find((x) => x.key === r.key && live(x)) || list.find((x) => live(x) && (x.also || []).includes(r.key)));
  if (byKey) return { r: byKey, same: true };
  const near = list.find((x) => live(x) && alike(r, x, now));
  return near ? { r: near, same: false } : null;
}
/** two for one thing: this one goes, the other stays and also answers to its key */
export function merge(r, into, { now, by }) {
  if (r.id === into.id) bad('"into" must be another reminder');
  if (into.state === "done" || into.state === "dropped") bad(`The one to keep is ${into.state}`);
  into.also = [...new Set([...(into.also || []), ...(r.also || []), ...(r.key ? [r.key] : [])])];
  log(into, now, by, `took in "${r.text}"`);
  r.state = "dropped"; r.closed_at = iso(now); r.snoozed_until = null; log(r, now, by, `merged into ${into.id}`);
  return into;
}

/** when this reminder next makes a sound; last = when it last did (ms or null). null = never */
export function nextPing(r, last) {
  if (r.state === "done" || r.state === "dropped") return null;
  const base = Date.parse(r.snoozed_until || r.when);
  if (!last || last < base) return base;
  const step = (p) => {
    if (p === "once") return null;
    if (p === "daily") { const w = wall(last); const t = fromWall(w.y, w.m, w.d, DAILY_AT); return t > last ? t : fromWall(w.y, w.m, w.d + 1, DAILY_AT); }
    return daytime(last + spanMin(p) * MIN);
  };
  const c = [step(r.ping)];
  if (r.priority === "critical" && r.ping !== "once" && last - base < BURST) c.push(last + BURST_GAP);
  if (r.escalate) {
    const e = base + spanMin(r.escalate.after) * MIN;
    c.push(last >= e ? step(r.escalate.ping) : daytime(e));
  }
  if (r.repeat) c.push(nextOccurrence(r, last));
  const ok = c.filter((x) => x !== null);
  return ok.length ? Math.min(...ok) : null;
}
function daytime(t) {
  const w = wall(t);
  if (w.min < DAY_START) return fromWall(w.y, w.m, w.d, DAY_START);
  if (w.min > DAY_END) return fromWall(w.y, w.m, w.d + 1, DAY_START);
  return t;
}

/** what the API and the screen show */
export function view(r, last, now) {
  const n = nextPing(r, last), snoozing = r.state === "snoozed" && Date.parse(r.snoozed_until) > now;
  const live = r.state === "open" || r.state === "snoozed";
  return {
    ...r, state: live ? (snoozing ? "snoozed" : "open") : r.state,
    when_central: say(Date.parse(r.when)), overdue: live && !snoozing && Date.parse(r.when) <= now,
    last_ping: last ? iso(last) : null, next_ping: n === null ? null : iso(Math.max(n, now)), next_ping_central: n === null ? null : say(Math.max(n, now)),
  };
}
export const say = (ms) => new Date(ms).toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).replace(/\u202f/g, " ").replace(" at ", ", "); // Safari joins them with "at"

/** An iPhone always shows the app's own icon, so the first character is what tells the levels apart on the lock screen. */
export const MARK = { low: "\u{1F60C}", normal: "\u{1F989}", high: "\u2757", critical: "\u{1F6A8}" };

/** the notifications for one check. Alarms always get their own; more than three of the rest become a single list */
export function messages(due, open, origin, now) {
  const rank = (r) => PRIORITIES.indexOf(r.priority);
  const list = [...due].sort((a, b) => rank(b) - rank(a) || a.when.localeCompare(b.when));
  const n = (title, body, navigate, tag, level = "normal") => ({ web_push: 8030, level, notification: { title, body, navigate, tag, lang: "en-US", dir: "ltr", silent: level === "soft", app_badge: String(open) } });
  const alarms = list.filter((r) => r.priority === "critical").slice(0, 3), rest = list.filter((r) => !alarms.includes(r));
  if (rest.length > 3) return [...messages(alarms, open, origin, now), listOf(rest)];
  function listOf(list) { return n(`${MARK[list[0].priority]} ${list.length} reminders are waiting`, list.slice(0, 6).map((r) => r.text).join("\n") + (list.length > 6 ? `\nand ${list.length - 6} more` : ""), `${origin}/reminders/`, "list", list.every((r) => r.priority === "low") ? "soft" : list.some((r) => r.priority === "critical") ? "alarm" : "normal"); }
  return list.map((r) => {
    const late = now - Date.parse(r.when) > 10 * MIN;
    const level = LEVEL[r.priority], loud = level === "big" || level === "alarm";
    const line = [late ? `Still open, was ${say(Date.parse(r.when))}` : say(Date.parse(r.when)), r.context].filter(Boolean).join(" · ");
    // an alarm gets a new tag every ring, so it rings again instead of quietly replacing the last banner
    return n(`${MARK[r.priority]} ${r.text}`, loud && r.notes ? `${line}\n${r.notes.slice(0, 220)}` : line,
      `${origin}/reminders/#${r.id}`, level === "alarm" ? `${r.id}-${Math.floor(now / MIN)}` : r.id, level);
  });
}
