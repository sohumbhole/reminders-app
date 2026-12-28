import type { IncomingMessage, ServerResponse } from "node:http";
import { makeSessionCookie, passcodeMatches, signedIn } from "./_lib.js";

export default async function handler(req: IncomingMessage & { body?: any }, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json");
  if (req.method === "GET") {
    res.end(JSON.stringify({ signedIn: signedIn(req.headers.cookie) }));
    return;
  }
  if (req.method !== "POST") { res.statusCode = 405; res.end("{}"); return; }
  if (!passcodeMatches(req.body?.passcode)) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    res.statusCode = 401;
    res.end(JSON.stringify({ error: "Wrong passcode" }));
    return;
  }
  res.setHeader("Set-Cookie", makeSessionCookie());
  res.end(JSON.stringify({ signedIn: true }));
}
