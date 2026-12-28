// Signing in: one passcode, checked by the server, remembered on the device for a year.
export async function isSignedIn(): Promise<boolean> {
  const r = await fetch("/api/login", { credentials: "same-origin" });
  return r.ok && (await r.json()).signedIn === true;
}

export async function signIn(passcode: string): Promise<boolean> {
  const r = await fetch("/api/login", {
    method: "POST", credentials: "same-origin",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passcode }),
  });
  return r.ok;
}
