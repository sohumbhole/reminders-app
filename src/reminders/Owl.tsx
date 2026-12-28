import { useEffect, useRef, useState } from "react";

// Hoothoot, alive on the branch: the same 3D model, cartoon look and clock like idle. A still picture of
// it stands in until the model is ready, and stays when the device has no WebGL.
// Its mood is the loudest thing that is due: 0 nothing, 1 soft (rests), 2 normal (ticks), 3 important (ticks fast), 4 alarm
// (flutters again and again).
export type OwlHandle = { flutter: () => void };
export function Owl({ width, mood, api }: { width: number; mood: number; api: { current: OwlHandle | null } }) {
  const box = useRef<HTMLDivElement>(null), [live, setLive] = useState(false), moodNow = useRef(mood);
  moodNow.current = mood;
  const S = width * 2.3;
  useEffect(() => {
    let stop = () => {}, dead = false;
    (async () => {
      const [THREE, { Mon, toonify }] = await Promise.all([import("three"), import("../owl/mons")]);
      if (dead) return;
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
      r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.setSize(460, 460, false);
      const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
      scene.add(new THREE.HemisphereLight("#fff", "#9c8", 2)); const sun = new THREE.DirectionalLight("#fff", 2.4); sun.position.set(2, 4, 4); scene.add(sun);
      cam.position.set(0, 0.75, 3.2); cam.lookAt(0, 0.55, 0);
      const m = new Mon({ key: "owl", mon: 163, name: "Hoothoot", height: 0.95, home: [0, 0], roam: 0, speed: 0, model: "/models/163.glb", idle: "owl" }, scene);
      await m.load(); if (dead) return r.dispose();
      toonify(m); m.shadow.visible = false; m.pos.set(0, 0, 0); m.heading = -0.12; m.t0 = 0;
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      let raf = 0, last = 0;
      const PACE = [0.8, 0.8, 1, 1.9, 1.25]; let was = performance.now() / 1000;
      const draw = () => {
        const mood = moodNow.current, now = performance.now() / 1000;
        m.calm = mood < 2; m.t0 += Math.min(now - was, 0.1) * (PACE[mood] - 1); was = now;
        const at = (((now + m.t0) % 16) + 16) % 16; // where it is in its 16 second loop
        if (mood === 4 && at > 1.6 && at < 13.3) m.t0 += 13.35 - at; // two ticks, then straight to the flutter
        m.place(); m.body.position.y *= 0.5; r.render(scene, cam); }; // a lower jump than in the field: there is a screen edge above it
      const loop = (t: number) => { raf = requestAnimationFrame(loop); if (document.hidden || t - last < 30) return; last = t; draw(); };
      draw(); if (!still) raf = requestAnimationFrame(loop);
      r.domElement.className = "owl-live"; box.current?.append(r.domElement); setLive(true);
      // jump its 16 second loop to the crouch and flutter
      api.current = { flutter: () => { m.t0 = 13.55 - ((performance.now() / 1000) % 16); } };
      stop = () => { cancelAnimationFrame(raf); r.domElement.remove(); r.dispose(); api.current = null; };
    })().catch((e) => console.warn("Hoothoot stays a picture:", e));
    return () => { dead = true; stop(); };
  }, []);
  return <div ref={box} className="owl3d" style={{ width: S, height: S }}>{!live && <img src="/reminders/owl.webp" alt="" style={{ width }} />}</div>;
}
