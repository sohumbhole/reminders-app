import { useEffect, useState, type ReactNode } from "react";
import { isSignedIn, signIn } from "./signIn";

// One time passcode, on a paper sheet with the owl; after that the device stays signed in for a year.
export function Gate({ children, mon = 163 }: { children: ReactNode; mon?: number }) {
  const [state, setState] = useState<"checking" | "out" | "in">("checking");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { isSignedIn().then((ok) => setState(ok ? "in" : "out")).catch(() => setState("out")); }, []);

  // ?preview skips this screen for layout proof images only. Safe: the server still refuses every read
  // without the passcode cookie, so a preview shows layout and no data.
  if (new URLSearchParams(location.search).has("preview")) return <>{children}</>;
  if (state === "checking") return <div className="wrap" />;
  if (state === "in") return <>{children}</>;
  return (
    <div className="wrap" style={{ maxWidth: 460 }}>
      <div style={{ textAlign: "center", marginTop: 30 }}>
        <img className="mon" src={`/mon/idle-${mon}.gif`} alt="" style={{ height: 96 }} />
        <span className="shadow" style={{ width: 70 }} />
      </div>
      <form className="paper" style={{ padding: "24px 22px", marginTop: 10, rotate: "-.4deg", animation: "deal 420ms var(--drop) both" }}
        onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setError("");
          const ok = await signIn(code).catch(() => false);
          setBusy(false);
          if (ok) setState("in"); else setError("That passcode did not work.");
        }}>
        <div style={{ font: "800 26px var(--font-display)", letterSpacing: "-.015em" }}>Sign in</div>
        <p className="muted" style={{ margin: "4px 0 16px" }}>Once on this device. It remembers you for a year.</p>
        <input className="field" type="password" autoComplete="current-password"
          value={code} onChange={(e) => setCode(e.target.value)} placeholder="Passcode" autoFocus />
        <div className="perf" style={{ margin: "18px 0" }} />
        <button className="btn press" style={{ width: "100%" }} disabled={busy || !code}>{busy ? "Checking…" : "Sign in"}</button>
        {error && <p className="err" style={{ margin: "12px 0 0" }}>{error}</p>}
      </form>
    </div>
  );
}
