import type { IncomingMessage, ServerResponse } from "node:http";
import { bearer, edit, load, origin, same } from "./_reminders.js";
import { sendAll } from "./_push.js";
import { MARK, messages, nextPing, say, view } from "../shared/reminders-core.js";

const CAP = 100;

// Called every minute by the Cloudflare Worker reminders-tick. The ping is written down BEFORE it is sent, so a crash can
// cost one notification but can never repeat one every minute. A send that every device refuses is tried again, 5 times.
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json");
  const send = (code: number, body: unknown) => { res.statusCode = code; res.end(JSON.stringify(body)); };
  if (!same(bearer(req), process.env.TICK_SECRET)) return send(401, { error: "No" });
  try {
    const now = Date.now();
    const [d, p, v] = await Promise.all([load("reminders"), load("pings"), load("devices")]);
    if (p.paused_until && Date.parse(p.paused_until) > now) return send(200, { paused: true });
    const isDue = (r: any, last?: string) => { const n = nextPing(r, last ? Date.parse(last) : null); return n !== null && n <= now; };
    const due = d.reminders.filter((r) => isDue(r, p.last[r.id]));
    if (!due.length || !v.devices.length) return send(200, { due: due.length, devices: v.devices.length, sent: 0 });

    // a cap, so no mistake can ring the phone all day: after 100 in one day it says so once and stops till tomorrow
    const today = say(now).split(",").slice(0, 2).join(",");
    const used = p.day?.date === today ? p.day.count : 0;
    if (used > CAP) return send(200, { due: due.length, capped: true });

    const before: Record<string, string | undefined> = {};
    const mine: string[] = await edit("pings", `reminders: pinged ${due.length}`, (x) => {
      const ids = due.filter((r) => isDue(r, x.last[r.id])).map((r) => r.id); // another check may have taken it
      for (const id of ids) { before[id] = x.last[id]; x.last[id] = new Date(now).toISOString(); }
      const live = new Set(d.reminders.filter((r) => r.state === "open" || r.state === "snoozed").map((r) => r.id));
      for (const id of Object.keys(x.last)) if (!live.has(id)) { delete x.last[id]; delete x.fails[id]; }
      const n = x.day?.date === today ? x.day.count : 0;
      x.day = { date: today, count: n + Math.min(ids.length, 6) };
      return ids;
    });
    const list = due.filter((r) => mine.includes(r.id));
    const open = d.reminders.filter((r) => (view(r, null, now) as any).overdue).length;
    let sent = 0; const errors: string[] = [];
    const out = messages(list, open, origin(), now);
    if (list.length && used + out.length > CAP) {
      out.length = 0;
      out.push({ web_push: 8030, notification: { title: `${MARK.normal} Reminders are quiet until tomorrow`, body: `${CAP} notifications went out today, that is the limit. Open the app to see what is waiting.`, navigate: `${origin()}/reminders/`, tag: "cap", lang: "en-US", dir: "ltr", silent: false } });
    }
    for (const m of out) { const r = await sendAll(v.devices, m); sent += r.sent; errors.push(...r.errors); }
    if (!sent && list.length) {
      await edit("pings", "reminders: send failed, will retry", (x) => {
        for (const id of mine) {
          x.fails[id] = (x.fails[id] || 0) + 1;
          if (x.fails[id] <= 5) { if (before[id]) x.last[id] = before[id]!; else delete x.last[id]; } else delete x.fails[id];
        }
      });
      return send(502, { error: "No device accepted the notification", errors });
    }
    send(200, { due: due.length, sent, errors });
  } catch (e: any) { console.error(e); send(502, { error: String(e?.message || e) }); }
}
