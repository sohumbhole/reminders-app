// Shared server helpers: the sign in cookie, and the private GitHub repo that holds the reminders.
// Keys live only in Vercel env vars: APP_PASSCODE, SESSION_SECRET, DATA_GITHUB_TOKEN, DATA_REPO.
import { createHmac, timingSafeEqual } from "node:crypto";

const COOKIE = "rem_session";
const YEAR = 365 * 24 * 3600;

function sign(value: string): string {
  return createHmac("sha256", process.env.SESSION_SECRET || "").update(value).digest("hex");
}

export function makeSessionCookie(): string {
  const exp = String(Math.floor(Date.now() / 1000) + YEAR);
  return `${COOKIE}=${exp}.${sign(exp)}; Path=/; Max-Age=${YEAR}; HttpOnly; Secure; SameSite=Lax`;
}

export function signedIn(cookieHeader: string | undefined): boolean {
  if (!process.env.SESSION_SECRET) return false;
  const m = (cookieHeader || "").match(new RegExp(`${COOKIE}=(\\d+)\\.([a-f0-9]{64})`));
  if (!m) return false;
  const good = Buffer.from(sign(m[1]));
  const given = Buffer.from(m[2]);
  return good.length === given.length && timingSafeEqual(good, given) && Number(m[1]) > Date.now() / 1000;
}

export function passcodeMatches(given: unknown): boolean {
  const real = process.env.APP_PASSCODE || "";
  if (!real || typeof given !== "string") return false;
  const a = Buffer.from(sign(given)), b = Buffer.from(sign(real));
  return timingSafeEqual(a, b);
}

const API = "https://api.github.com";
function gh(path: string, init: RequestInit = {}) {
  return fetch(`${API}/repos/${process.env.DATA_REPO}/contents/${encodeURI(path)}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.DATA_GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "reminders-app",
      ...(init.headers || {}),
    },
  });
}

export async function readFile(path: string): Promise<{ content: string; sha: string } | null> {
  const r = await gh(`${path}?ref=main`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub read ${r.status}`);
  const j: any = await r.json();
  return { content: Buffer.from(j.content, "base64").toString("utf8"), sha: j.sha };
}

// Writes one file as one commit. sha must be the version the app last read (null for a new file);
// if someone changed the file since, GitHub refuses with 409 and the app re-reads instead of overwriting.
export async function writeFile(path: string, content: string, sha: string | null, message: string) {
  const r = await gh(path, {
    method: "PUT",
    body: JSON.stringify({
      message,
      content: Buffer.from(content, "utf8").toString("base64"),
      branch: "main",
      ...(sha ? { sha } : {}),
    }),
  });
  if (r.status === 409 || r.status === 422) return { conflict: true as const };
  if (!r.ok) throw new Error(`GitHub write ${r.status}`);
  const j: any = await r.json();
  return { conflict: false as const, sha: j.content.sha as string };
}
