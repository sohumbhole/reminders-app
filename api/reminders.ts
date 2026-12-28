import type { IncomingMessage, ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { caller, edit, load } from "./_reminders.js";
import { BadInput, PRIORITIES, STATES, change, create, merge, parseWhen, twinOf, view } from "../shared/reminders-core.js";

// The reminders API. Guide with examples: docs/API.md
// GET   ?state=open|snoozed|done|dropped|active|all &priority= &q= &before= &after= &overdue=true &id=
// POST  one reminder, or { "reminders": [ ... ] } (all or nothing)
//       409 when it looks like one that is already there: change that one, or send it again with "separate": true
// PATCH { id, action?: done|drop|snooze|reopen, until?, ...fields to change }, or { id, action: "merge", into: <id to keep> }
class Twin extends BadInput { constructor(public old: any, i: string) { super(`${i}This looks like one that is already there: "${old.text}", ${old.when_central} (${old.id}). Nothing was saved. Change that one with PATCH, or, only if it really is another thing, send this again with "separate": true`); } }

export default async function handler(req: IncomingMessage & { body?: any; query?: any }, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  const send = (code: number, body: unknown) => { res.statusCode = code; res.end(JSON.stringify(body)); };
  try {
    const by = caller(req);
    if (!by) return send(401, { error: "Send your key: Authorization: Bearer <key>" });
    const now = Date.now();
    let body: any;
    try { body = req.body; } catch { return send(400, { error: "The body is not valid JSON" }); }

    if (req.method === "GET") {
      const q = req.query || {}, known = ["state", "priority", "q", "before", "after", "overdue", "id"];
      for (const k of Object.keys(q)) if (!known.includes(k)) throw new BadInput(`Unknown filter "${k}". Allowed: ${known.join(", ")}`);
      const state = String(q.state || (q.id ? "all" : "active"));
      if (![...STATES, "active", "all"].includes(state)) throw new BadInput(`"state" must be one of ${[...STATES, "active", "all"].join(", ")}`);
      if (q.priority && !PRIORITIES.includes(String(q.priority))) throw new BadInput(`"priority" must be one of ${PRIORITIES.join(", ")}`);
      const before = q.before ? parseWhen(String(q.before), now) : Infinity, after = q.after ? parseWhen(String(q.after), now) : -Infinity;
      const [d, p] = await Promise.all([load("reminders"), load("pings")]);
      const words = String(q.q || "").toLowerCase();
      const list = d.reminders.map((r) => view(r, p.last[r.id] ? Date.parse(p.last[r.id]) : null, now)).filter((r: any) =>
        (!q.id || r.id === q.id) && (state === "all" || (state === "active" ? r.state === "open" || r.state === "snoozed" : r.state === state))
        && (!q.priority || r.priority === q.priority) && (!words || `${r.text} ${r.context} ${r.notes}`.toLowerCase().includes(words))
        && Date.parse(r.when) <= before && Date.parse(r.when) >= after && (q.overdue !== "true" || r.overdue));
      list.sort((a: any, b: any) => a.when.localeCompare(b.when));
      if (q.id && !list.length) return send(404, { error: `No reminder with id ${q.id}` });
      return send(200, { now: new Date(now).toISOString(), paused_until: p.paused_until, count: list.length, reminders: list });
    }

    if (req.method === "POST") {
      const many = Array.isArray(body?.reminders), items = many ? body.reminders : [body];
      if (!items.length || items.length > 50) throw new BadInput("Send 1 to 50 reminders");
      const apart = items.map((x: any) => { const s = x?.separate === true; if (x && typeof x === "object") delete x.separate; return s; });
      const made = items.map((x: any, i: number) => {
        try { return create(x, { now, by, id: "r_" + randomBytes(5).toString("hex") }); }
        catch (e: any) { if (many && e instanceof BadInput) throw new BadInput(`Reminder ${i + 1}: ${e.message}. Nothing was saved`); throw e; }
      });
      // a "key" makes a repeat of the same request safe: the live reminder with that key comes back instead of a twin
      const out = await edit("reminders", `reminders: ${by} added ${made.length}`, (d) => made.map((r: any, i: number) => {
        const twin = twinOf(r, d.reminders, now);
        if (twin?.same) return { ...view(twin.r, null, now), already_there: true };
        // an assistant is asked to look again; what the owner adds by hand is always taken
        if (twin && !apart[i] && by !== "me") throw new Twin(view(twin.r, null, now), many ? `Reminder ${i + 1}: ` : "");
        d.reminders.push(r); return view(r, null, now);
      }));
      return send(201, many ? { reminders: out } : out[0]);
    }

    if (req.method === "PATCH") {
      if (!body?.id) throw new BadInput('"id" is required');
      let missing = false;
      if (body.action === "merge") {
        const kept = await edit("reminders", `reminders: ${by} merged two`, (d) => {
          const a = d.reminders.find((y) => y.id === body.id), b = d.reminders.find((y) => y.id === body.into);
          if (!a || !b) throw new BadInput(`No reminder with id ${a ? body.into : body.id}. "merge" needs "id" (goes) and "into" (stays)`);
          return merge(a, b, { now, by });
        });
        return send(200, view(kept, null, now));
      }
      const r = await edit("reminders", `reminders: ${by} ${body.action || "changed"} one`, (d) => {
        const x = d.reminders.find((y) => y.id === body.id);
        if (!x) { missing = true; throw new BadInput(`No reminder with id ${body.id}`); }
        return change(x, body, { now, by });
      }).catch((e) => { if (missing) return null; throw e; });
      if (!r) return send(404, { error: `No reminder with id ${body.id}` });
      const p = await load("pings");
      return send(200, view(r, p.last[r.id] ? Date.parse(p.last[r.id]) : null, now));
    }
    send(405, { error: "Use GET, POST or PATCH. Nothing is deleted: use action drop" });
  } catch (e: any) {
    if (e instanceof Twin) return send(409, { error: e.message, existing: e.old });
    if (e instanceof BadInput) return send(400, { error: e.message });
    console.error(e); send(502, { error: String(e?.message || e) });
  }
}
