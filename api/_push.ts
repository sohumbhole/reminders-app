/// <reference path="./_web-push.d.ts" />
import webpush from "web-push";
import { edit, origin, type Device } from "./_reminders.js";

/** sends to every device; a device whose permission is gone is removed. Returns how many accepted it */
export async function sendAll(devices: Device[], message: any): Promise<{ sent: number; errors: string[] }> {
  const gone: string[] = [], errors: string[] = [];
  let sent = 0;
  await Promise.all(devices.map(async (d) => {
    for (let i = 0; i < 3; i++) {
      try {
        await webpush.sendNotification(d.subscription, JSON.stringify(message), {
          TTL: 6 * 3600, urgency: message.level === "soft" ? "normal" : "high", timeout: 8000,
          vapidDetails: { subject: origin(), publicKey: process.env.VAPID_PUBLIC!, privateKey: process.env.VAPID_PRIVATE! },
        });
        sent++; return;
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) { gone.push(d.id); errors.push(`${d.name}: no longer allowed, removed`); return; }
        if (i === 2 || (e?.statusCode >= 400 && e?.statusCode < 500 && e?.statusCode !== 429)) { errors.push(`${d.name}: ${e?.statusCode ?? ""} ${String(e?.body || e?.message || e).slice(0, 160)}`); return; }
        await new Promise((r) => setTimeout(r, 600 * (i + 1)));
      }
    }
  }));
  if (gone.length) await edit("devices", "reminders: remove a device that stopped accepting", (x) => { x.devices = x.devices.filter((d) => !gone.includes(d.id)); });
  return { sent, errors };
}
