"""Puts the Reminders app online. Plain Python 3.8+, nothing to install, no Node needed. Every step is safe to run again.

    python setup.py keys --passcode 1234   makes every key and saves them in setup.env (never committed)
    python setup.py data                   checks the private GitHub repo that will hold the reminders
    python setup.py deploy                 Vercel: project, address, settings, upload, waits until it is live
    python setup.py clock                  Cloudflare: the minute clock that sends what is due
    python setup.py check                  tries the live app: sign in, add, find, change, done, clock

Fill in by hand in setup.env (docs/SETUP.md says where each one comes from):
    DATA_REPO, DATA_GITHUB_TOKEN, VERCEL_TOKEN, CLOUDFLARE_API_TOKEN, APP_NAME
Secrets are never printed."""
import base64, hashlib, json, os, secrets, sys, time, urllib.error, urllib.request, uuid
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__)); FILE = os.path.join(HERE, "setup.env")
BLANK = ["APP_NAME", "DATA_REPO", "DATA_GITHUB_TOKEN", "DATA_DIR", "VERCEL_TOKEN", "VERCEL_TEAM_ID", "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "NTFY_TOPIC"]
SKIP = {".git", "node_modules", "dist", ".vercel", "__pycache__", "setup.env", "docs", "tests"}


def read():
    d = {}
    if os.path.exists(FILE):
        for line in open(FILE, encoding="utf-8"):
            if "=" in line and not line.startswith("#"):
                k, v = line.rstrip("\n").split("=", 1); d[k.strip()] = v.strip()
    return d


def save(d):
    with open(FILE, "w", encoding="utf-8") as f:
        f.write("# Private. Never commit or paste this file.\n" + "".join(f"{k}={v}\n" for k, v in d.items()))
    try: os.chmod(FILE, 0o600)
    except OSError: pass


def need(d, *names):
    d = {**d, **{k: os.environ[k] for k in names if os.environ.get(k)}}
    miss = [k for k in names if not d.get(k)]
    if miss: raise SystemExit("Missing in setup.env: " + ", ".join(miss) + ". See docs/SETUP.md")
    return d


def call(method, url, token="", body=None, raw=None, headers=None, ok=()):
    data = raw if raw is not None else json.dumps(body).encode() if body is not None else None
    h = {"User-Agent": "reminders-app-setup", "Content-Type": "application/json", **({"Authorization": "Bearer " + token} if token else {}), **(headers or {})}
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=data, method=method, headers=h), timeout=60) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        text = e.read().decode("utf-8", "replace")
        if ok == "any" or e.code in ok:
            try: return e.code, json.loads(text)
            except ValueError: return e.code, {"error": text[:300]}
        raise SystemExit(f"{method} {url.split('?')[0]} answered {e.code}: {text[:400]}")


def p256():
    """a key pair for web push (VAPID), in the unpadded base64 the browser wants"""
    P = 2**256 - 2**224 + 2**192 + 2**96 - 1; N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551
    G = (0x6B17D1F2E12C4247F8BCE6E563A440F277037D812DEB33A0F4A13945D898C296, 0x4FE342E2FE1A7F9B8EE7EB4A7C0F9E162BCE33576B315ECECBB6406837BF51F5)
    def add(a, b):
        if a is None: return b
        if b is None: return a
        if a[0] == b[0] and (a[1] + b[1]) % P == 0: return None
        m = (3 * a[0] * a[0] - 3) * pow(2 * a[1], P - 2, P) if a == b else (b[1] - a[1]) * pow(b[0] - a[0], P - 2, P)
        x = (m * m - a[0] - b[0]) % P; return x, (m * (a[0] - x) - a[1]) % P
    d = secrets.randbelow(N - 1) + 1; q, g, k = None, G, d
    while k:
        if k & 1: q = add(q, g)
        g = add(g, g); k >>= 1
    b = lambda x: base64.urlsafe_b64encode(x).rstrip(b"=").decode()
    return b(b"\x04" + q[0].to_bytes(32, "big") + q[1].to_bytes(32, "big")), b(d.to_bytes(32, "big"))


def keys():
    d = read()
    if "--passcode" in sys.argv: d["APP_PASSCODE"] = sys.argv[sys.argv.index("--passcode") + 1]
    if not d.get("APP_PASSCODE"): raise SystemExit("Say which passcode opens the app: python setup.py keys --passcode 1234")
    for k in ("SESSION_SECRET", "TICK_SECRET", "KEY_CLAUDE", "KEY_MUSE"): d.setdefault(k, secrets.token_urlsafe(32))
    if not d.get("VAPID_PRIVATE"): d["VAPID_PUBLIC"], d["VAPID_PRIVATE"] = p256()
    for k in BLANK: d.setdefault(k, "")
    d["DATA_DIR"] = d["DATA_DIR"] or "data/reminders"
    save(d); print("Saved in setup.env. Still empty:", ", ".join(k for k in BLANK if not d[k]) or "nothing")


def data():
    d = need(read(), "DATA_REPO", "DATA_GITHUB_TOKEN"); u = "https://api.github.com/repos/" + d["DATA_REPO"]
    r = call("GET", u, d["DATA_GITHUB_TOKEN"])[1]
    if not r["private"]: raise SystemExit("STOP: " + d["DATA_REPO"] + " is public. The reminders would be readable by anyone. Make it private first.")
    p = f"{u}/contents/{d.get('DATA_DIR') or 'data/reminders'}/setup-check.txt"
    s, w = call("PUT", p, d["DATA_GITHUB_TOKEN"], {"message": "reminders: setup check", "content": base64.b64encode(b"ok").decode(), "branch": "main"}, ok=(403, 404, 409, 422))
    if s > 201: raise SystemExit(f"Can not write to {d['DATA_REPO']} on branch main ({s}): {w.get('message')}. The token needs Contents: Read and write, and the repo needs a first commit on main.")
    call("DELETE", p, d["DATA_GITHUB_TOKEN"], {"message": "reminders: setup check done", "sha": w["content"]["sha"], "branch": "main"})
    print("Data repo is private and writable:", d["DATA_REPO"])


def deploy():
    d = need(read(), "APP_NAME", "VERCEL_TOKEN", "DATA_REPO", "DATA_GITHUB_TOKEN", "APP_PASSCODE", "SESSION_SECRET", "TICK_SECRET", "KEY_CLAUDE", "KEY_MUSE", "VAPID_PUBLIC", "VAPID_PRIVATE")
    t, name = d["VERCEL_TOKEN"], d["APP_NAME"]
    def v(method, path, body=None, **k):
        q = "&" if "?" in path else "?"
        return call(method, "https://api.vercel.com" + path + (f"{q}teamId={d['VERCEL_TEAM_ID']}" if d.get("VERCEL_TEAM_ID") else ""), t, body, **k)
    s, p = v("GET", f"/v9/projects/{name}", ok=(404,))
    if s == 404: p = v("POST", "/v11/projects", {"name": name, "framework": "vite"})[1]
    host = name + ".vercel.app"
    s, r = v("POST", f"/v10/projects/{p['id']}/domains", {"name": host}, ok=(400, 403, 409))
    mine = [x["name"] for x in v("GET", f"/v9/projects/{p['id']}/domains")[1]["domains"]]
    if host not in mine: raise SystemExit(f"{host} belongs to someone else. Put another APP_NAME in setup.env and run this again.")
    d["ORIGIN"] = "https://" + host
    env = {"APP_PASSCODE": d["APP_PASSCODE"], "SESSION_SECRET": d["SESSION_SECRET"], "DATA_REPO": d["DATA_REPO"], "DATA_GITHUB_TOKEN": d["DATA_GITHUB_TOKEN"],
           "DATA_DIR": d.get("DATA_DIR") or "data/reminders", "REMINDERS_KEYS": json.dumps({"claude": d["KEY_CLAUDE"], "muse": d["KEY_MUSE"]}),
           "TICK_SECRET": d["TICK_SECRET"], "VAPID_PUBLIC": d["VAPID_PUBLIC"], "VAPID_PRIVATE": d["VAPID_PRIVATE"], "REMINDERS_ORIGIN": d["ORIGIN"]}
    v("POST", f"/v10/projects/{p['id']}/env?upsert=true", [{"key": k, "value": x, "type": "encrypted", "target": ["production"]} for k, x in env.items()])
    files = []
    for base, dirs, names in os.walk(HERE):
        dirs[:] = [x for x in dirs if x not in SKIP]
        for n in names:
            if n in SKIP or n.startswith(".env") or n.endswith(".py"): continue
            f = os.path.join(base, n); raw = open(f, "rb").read(); sha = hashlib.sha1(raw).hexdigest()
            files.append(({"file": os.path.relpath(f, HERE).replace(os.sep, "/"), "sha": sha, "size": len(raw)}, raw))
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(lambda x: v("POST", "/v2/files", raw=x[1], headers={"Content-Type": "application/octet-stream", "x-vercel-digest": x[0]["sha"]}), files))
    files = [x[0] for x in files]
    r = v("POST", "/v13/deployments?skipAutoDetectionConfirmation=1", {"name": name, "project": p["id"], "target": "production", "files": files, "projectSettings": {"framework": "vite"}})[1]
    print(f"Uploaded {len(files)} files, building")
    while True:
        x = v("GET", "/v13/deployments/" + r["id"])[1]; s = x["readyState"]
        if s in ("READY", "ERROR", "CANCELED"): break
        time.sleep(4)
    if s != "READY":
        for e in v("GET", f"/v3/deployments/{r['id']}/events?builds=1&limit=-1")[1][-25:]: print("  ", (e.get("text") or e.get("payload", {}).get("text") or "")[:200])
        raise SystemExit("The build failed, see above.")
    save({**read(), "ORIGIN": d["ORIGIN"]}); print("Live:", d["ORIGIN"])


def clock():
    d = need(read(), "CLOUDFLARE_API_TOKEN", "TICK_SECRET", "ORIGIN", "APP_NAME"); t, api = d["CLOUDFLARE_API_TOKEN"], "https://api.cloudflare.com/client/v4/accounts"
    acc = d.get("CLOUDFLARE_ACCOUNT_ID")
    if not acc:
        a = call("GET", api, t)[1]["result"]
        if len(a) != 1: raise SystemExit("Put CLOUDFLARE_ACCOUNT_ID in setup.env, this token sees: " + (", ".join(f"{x['name']} {x['id']}" for x in a) or "no account"))
        acc = a[0]["id"]
    s, r = call("GET", f"{api}/{acc}/workers/subdomain", t, ok="any")
    if s == 404 or s == 200 and not (r.get("result") or {}).get("subdomain"):  # a brand new account has none yet, and Workers need one
        call("PUT", f"{api}/{acc}/workers/subdomain", t, {"subdomain": "apps-" + secrets.token_hex(4)})
    w = f"{api}/{acc}/workers/scripts/{d['APP_NAME']}-clock"
    meta = {"main_module": "tick.js", "compatibility_date": "2026-12-01", "observability": {"enabled": True}, "bindings": [
        {"type": "plain_text", "name": "TICK_URL", "text": d["ORIGIN"] + "/api/tick"}, {"type": "secret_text", "name": "TICK_SECRET", "text": d["TICK_SECRET"]},
        *([{"type": "plain_text", "name": "NTFY_TOPIC", "text": d["NTFY_TOPIC"]}] if d.get("NTFY_TOPIC") else [])]}
    b = "----r" + uuid.uuid4().hex
    part = lambda name, fn, ct, x: f'--{b}\r\nContent-Disposition: form-data; name="{name}"; filename="{fn}"\r\nContent-Type: {ct}\r\n\r\n'.encode() + x + b"\r\n"
    call("PUT", w, t, headers={"Content-Type": "multipart/form-data; boundary=" + b}, raw=part("metadata", "metadata.json", "application/json", json.dumps(meta).encode())
         + part("tick.js", "tick.js", "application/javascript+module", open(os.path.join(HERE, "worker", "tick.js"), "rb").read()) + f"--{b}--\r\n".encode())
    call("PUT", w + "/schedules", t, [{"cron": "* * * * *"}])
    print("The clock runs every minute. A new one can take about 15 minutes to start.")


def check():
    d = need(read(), "ORIGIN", "KEY_CLAUDE", "KEY_MUSE", "TICK_SECRET", "APP_PASSCODE"); R = d["ORIGIN"] + "/api/reminders"; bad = []
    def ok(name, good, got=""): print("PASS" if good else "FAIL", name, "" if good else str(got)[:300]); bad.extend([] if good else [name])
    def api(m, u, tok, body=None): return call(m, u, tok, body, ok="any")
    with urllib.request.urlopen(d["ORIGIN"] + "/") as r: ok("the page opens", b'id="root"' in r.read() and r.url.endswith("/reminders/"), r.url)
    ok("no key, no answer", api("GET", R, "")[0] == 401); ok("a wrong key is refused", api("GET", R, "x")[0] == 401)
    ok("the passcode signs in", api("POST", d["ORIGIN"] + "/api/login", "", {"passcode": d["APP_PASSCODE"]})[0] == 200)
    ok("a wrong passcode does not", api("POST", d["ORIGIN"] + "/api/login", "", {"passcode": "wrong"})[0] == 401)
    key, r = "setup-check-" + secrets.token_hex(3), {}
    try:
        s, r = api("POST", R, d["KEY_MUSE"], {"text": "Setup check", "when": "in 3d", "key": key}); ok("Muse's key adds one", s == 201 and r.get("created_by") == "muse", (s, r))
        s, x = api("POST", R, d["KEY_MUSE"], {"text": "Setup check", "when": "in 3d", "key": key}); ok("the same key makes no twin", x.get("already_there") is True and x.get("id") == r.get("id"), (s, x))
        s, x = api("POST", R, d["KEY_MUSE"], {"text": "a", "when": "soon"}); ok("a mistake is explained", s == 400 and "not understood" in x.get("error", ""), (s, x))
        s, x = api("GET", R + "?q=setup+check", d["KEY_CLAUDE"]); ok("Claude's key finds it", any(y["id"] == r.get("id") for y in x.get("reminders", [])), (s, x))
        s, x = api("PATCH", R, d["KEY_CLAUDE"], {"id": r.get("id"), "action": "snooze", "until": "in 5d"}); ok("snooze", x.get("state") == "snoozed", (s, x))
        s, x = api("PATCH", R, d["KEY_CLAUDE"], {"id": r.get("id"), "action": "done"}); ok("done", x.get("state") == "done", (s, x))
    finally:
        if r.get("id"): api("PATCH", R, d["KEY_CLAUDE"], {"id": r["id"], "action": "drop"})
    s, x = api("POST", d["ORIGIN"] + "/api/tick", d["TICK_SECRET"], {}); ok("the clock's address answers", s == 200, (s, x))
    s, x = api("GET", d["ORIGIN"] + "/api/push", d["KEY_CLAUDE"]); ok("notifications are ready", x.get("publicKey") == d.get("VAPID_PUBLIC"), s)
    print("Devices that get notifications:", ", ".join(y["name"] for y in x.get("devices", [])) or "none yet (Home Screen, then the bell)")
    print("FAILED: " + ", ".join(bad) if bad else "ALL PASSED"); sys.exit(bool(bad))


if __name__ == "__main__":
    steps = {"keys": keys, "data": data, "deploy": deploy, "clock": clock, "check": check}
    if len(sys.argv) < 2 or sys.argv[1] not in steps: raise SystemExit(__doc__)
    steps[sys.argv[1]]()
