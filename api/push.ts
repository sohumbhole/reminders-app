import type { IncomingMessage, ServerResponse } from "node:http";
import { createHash } from "node:crypto";
import { caller, edit, load, origin } from "./_reminders.js";
import { sendAll } from "./_push.js";
import { BadInput, messages, parseWhen } from "../shared/reminders-core.js";

// GET                                 { publicKey, devices, paused_until }
// POST { subscription, name }         this device gets the notifications
// POST { test: true, level }          one test notification to every device; level soft | normal | big | alarm
// POST { pause: "in 2h" } or null     stop or restart every notification
// DELETE { id }                       forget a device
export default async function handler(req: IncomingMessage & { body?: any }, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  const send = (code: number, body: unknown) => { res.statusCode = code; res.end(JSON.stringify(body)); };
  try {
    if (!caller(req)) return send(401, { error: "Sign in first" });
    const b = req.body || {};
    if (req.method === "GET") {
      const [d, p] = await Promise.all([load("devices"), load("pings")]);
      return send(200, { publicKey: process.env.VAPID_PUBLIC, paused_until: p.paused_until, devices: d.devices.map(({ id, name, added_at }) => ({ id, name, added_at })) });
    }
    if (req.method === "DELETE") {
      const left = await edit("devices", "reminders: device removed", (d) => { d.devices = d.devices.filter((x) => x.id !== b.id); return d.devices.length; });
      return send(200, { devices: left });
    }
    if (req.method !== "POST") return send(405, { error: "Method" });
    if (b.subscription) {
      const s = b.subscription;
      if (!/^https:\/\//.test(s.endpoint || "") || !s.keys?.p256dh || !s.keys?.auth) return send(400, { error: "Not a push subscription" });
      const id = createHash("sha256").update(s.endpoint).digest("hex").slice(0, 10);
      await edit("devices", "reminders: device added", (d) => {
        d.devices = [...d.devices.filter((x) => x.id !== id), { id, name: String(b.name || "device").slice(0, 40), subscription: { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }, added_at: new Date().toISOString() }];
      });
      return send(200, { id });
    }
    if (b.test) {
      const { devices } = await load("devices");
      // the real builder, so a test looks and sounds exactly like a reminder of that level
      const priority = ({ soft: "low", normal: "normal", big: "high", alarm: "critical" } as Record<string, string>)[String(b.level ?? "normal")];
      if (!priority) return send(400, { error: "level must be soft, normal, big or alarm" });
      const now = Date.now(), names: Record<string, string> = { low: "A soft one", normal: "A normal one", high: "An important one", critical: "An alarm" };
      const [m] = messages([{ id: "test-" + priority, text: names[priority], when: new Date(now).toISOString(), priority, context: "Test", notes: "Notes show here, so you know what to do without opening it." } as any], 0, origin(), now);
      m.notification.navigate = `${origin()}/reminders/`; delete m.notification.app_badge;
      return send(200, { devices: devices.length, ...(await sendAll(devices, m)) });
    }
    if ("pause" in b) {
      const until = b.pause === null ? null : new Date(parseWhen(b.pause, Date.now())).toISOString();
      await edit("pings", "reminders: pause changed", (p) => { p.paused_until = until; });
      return send(200, { paused_until: until });
    }
    send(400, { error: "Nothing to do" });
  } catch (e: any) { send(e instanceof BadInput ? 400 : 502, { error: String(e?.message || e) }); }
}
