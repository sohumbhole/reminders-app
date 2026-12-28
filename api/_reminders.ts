// Reminders storage: three plain files in a private GitHub repo (DATA_REPO, folder DATA_DIR). Pings and devices sit in their own files so
// a notification never collides with an edit to a reminder.
// Env: REMINDERS_KEYS ({"claude":"...","muse":"..."}), DATA_DIR, TICK_SECRET, VAPID_PUBLIC, VAPID_PRIVATE, REMINDERS_ORIGIN.
import { timingSafeEqual, createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { readFile, signedIn, writeFile } from "./_lib.js";

const DIR = process.env.DATA_DIR || "data/reminders";
export const FILES = {
  reminders: `${DIR}/reminders.json`, // { version, reminders: [...] }
  pings: `${DIR}/pings.json`,         // { paused_until, last: { id: iso }, fails: { id: n } }
  devices: `${DIR}/devices.json`,     // { devices: [{ id, name, subscription, added_at }] }
};
export type Pings = { paused_until: string | null; last: Record<string, string>; fails: Record<string, number>; day?: { date: string; count: number } };
export type Device = { id: string; name: string; subscription: any; added_at: string };
export const EMPTY = {
  reminders: { version: 1, reminders: [] as any[] },
  pings: { paused_until: null, last: {}, fails: {} } as Pings,
  devices: { devices: [] as Device[] },
};

export async function load<K extends keyof typeof FILES>(k: K): Promise<(typeof EMPTY)[K]> {
  const f = await readFile(FILES[k]);
  return f ? JSON.parse(f.content) : structuredClone(EMPTY[k]);
}

/** read, change, save; when something else saved meanwhile, read again and redo the change on the fresh copy */
export async function edit<K extends keyof typeof FILES, T>(k: K, message: string, fn: (d: (typeof EMPTY)[K]) => T): Promise<T> {
  for (let i = 0; i < 6; i++) {
    const f = await readFile(FILES[k]);
    const data = f ? JSON.parse(f.content) : structuredClone(EMPTY[k]);
    let out: T;
    try { out = fn(data); } catch (e) {
      // GitHub can hand out the copy from before a save made a moment ago; look again before calling the request wrong
      if (i >= 2) throw e;
      await new Promise((r) => setTimeout(r, 700));
      if ((await readFile(FILES[k]))?.sha === f?.sha) throw e;
      continue;
    }
    const w = await writeFile(FILES[k], JSON.stringify(data, null, 1) + "\n", f?.sha ?? null, message);
    if (!w.conflict) return out;
    await new Promise((r) => setTimeout(r, 250 * (i + 1) + Math.random() * 250));
  }
  throw new Error("The reminders file kept changing elsewhere, nothing was saved. Try again");
}

export function same(a: string, b: string | undefined) {
  if (!a || !b) return false;
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(a), h(b));
}
export const bearer = (req: IncomingMessage) => /^Bearer (.+)$/.exec(req.headers.authorization || "")?.[1] ?? "";

/** who is calling: the owner on a signed in device, or an AI with its own key. null = nobody */
export function caller(req: IncomingMessage): string | null {
  const t = bearer(req);
  if (t) return Object.entries(JSON.parse(process.env.REMINDERS_KEYS || "{}") as Record<string, string>).find(([, k]) => same(t, k))?.[0] ?? null;
  return signedIn(req.headers.cookie) ? "me" : null;
}
export const origin = () => process.env.REMINDERS_ORIGIN || `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
