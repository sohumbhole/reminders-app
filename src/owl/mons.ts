import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
const BOUNDS = 17;

// The Pokemon as real 3D models . Models: the Pokemon 3D
// API asset set (github.com/Pokemon-3D-api/assets, Draco compressed GLB with WebP textures; fan uploads of Nintendo
// characters, private personal use). The regular models are posed, with no animation clips (the only animated Lucario
// in the set is Mega Lucario Z, the wrong form), so they get code driven life: breathing, a stepping bob, turning to face where
// they walk, and floating for the ones that float.

let loader: GLTFLoader | null = null;
function gltf() {
  if (loader) return loader;
  const draco = new DRACOLoader();
  draco.setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.7/");
  loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  return loader;
}

export type MonSpec = { key: string; mon: number; name: string; height: number; home: [number, number]; roam: number;
  speed: number; float?: number; model: string; turn?: number; noJaw?: boolean; idle?: "owl"; clips?: { idle: string; walk: string } };

export class Mon {
  spec: MonSpec;
  root = new THREE.Group();     // position and heading
  body = new THREE.Group();     // breathing and bobbing
  shadow: THREE.Mesh;
  pos = new THREE.Vector3();
  target = new THREE.Vector3();
  heading = 0;
  wait = 1 + Math.random() * 2;
  ready = false;
  caught = 0;
  w = 1; h = 1;
  mixer: THREE.AnimationMixer | null = null;
  idle: THREE.AnimationAction | null = null;
  walk: THREE.AnimationAction | null = null;
  walking = false;
  t0 = Math.random() * 10;
  // posed arms for models that ship in a T pose: [bone, quaternion swung back, quaternion swung forward]
  arms: [THREE.Object3D, THREE.Quaternion, THREE.Quaternion][] = [];

  constructor(spec: MonSpec, scene: THREE.Scene) {
    this.spec = spec;
    this.root.add(this.body);
    scene.add(this.root);
    const sm = new THREE.MeshBasicMaterial({ color: "#0b2205", transparent: true, opacity: 0.32, depthWrite: false });
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 28), sm);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = 1;
    scene.add(this.shadow);
    // a different spot and facing every time the app opens, inside the Pokemon's own patch
    const sa = Math.random() * Math.PI * 2, sr = Math.sqrt(Math.random()) * spec.roam;
    this.pos.set(spec.home[0] + Math.cos(sa) * sr, 0, spec.home[1] + Math.sin(sa) * sr);
    this.target.copy(this.pos);
    this.heading = Math.random() * Math.PI * 2;
    this.wait = Math.random() * 3;
  }

  async load() {
    const g = await gltf().loadAsync(this.spec.model);
    const model = g.scene;
    if (this.spec.turn) model.rotation.y = this.spec.turn; // models whose front points the other way
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.frustumCulled = false; }
    });
    // normalise: feet on the ground, centred, scaled to the wanted height
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const k = this.spec.height / Math.max(size.y, 1e-3);
    model.scale.setScalar(k);
    const ctr = box.getCenter(new THREE.Vector3());
    model.position.set(-ctr.x * k, -box.min.y * k, -ctr.z * k);
    this.body.add(model);
    this.poseArms(model);
    this.collectRig(model);
    this.h = this.spec.height; this.w = Math.max(size.x, size.z) * k;
    this.shadow.scale.set(this.w * 0.75, this.w * 0.75, 1);
    if (this.spec.clips && g.animations.length) {
      this.mixer = new THREE.AnimationMixer(model);
      const find = (part: string) => g.animations.find((a) => a.name.includes(part));
      const i = find(this.spec.clips.idle), w = find(this.spec.clips.walk);
      if (i) { this.idle = this.mixer.clipAction(i); this.idle.play(); }
      if (w) { this.walk = this.mixer.clipAction(w); this.walk.play(); this.walk.weight = 0; }
    }
    this.ready = true;
  }

  /** Bones that give the idle life: head, jaw, ears, tail chain, feelers and hair. For each, the rest pose and the
   * model space axes (pitch, yaw, roll) expressed in the bone's own frame, so a rotation reads the same on every rig. */
  rig: { bone: THREE.Object3D; rest: THREE.Quaternion; ax: THREE.Vector3[]; kind: string; side: number; i: number }[] = [];
  collectRig(model: THREE.Object3D) {
    model.updateMatrixWorld(true);
    const modelInv = model.getWorldQuaternion(new THREE.Quaternion()).invert();
    const armBones = new Set(this.arms.map((a) => a[0]));
    model.traverse((o) => {
      // some rigs number their bones (Eevee: Head_06, LEar2_09); end markers carry no motion
      const n = o.name.replace(/_\d+$/, "");
      if (!(o as THREE.Bone).isBone || armBones.has(o) || /_end/.test(n)) return;
      let kind = "";
      if (n === "Head") kind = "head";
      else if (n === "Neck") kind = "neck";
      else if (n === "Jaw") kind = this.spec.noJaw ? "" : "jaw"; // Gengar: teeth are painted on, a moving jaw stretches them
      else if (/Ear/.test(n)) kind = "ear";
      else if (/^Tail/.test(n)) kind = "tail";
      else if (/Feeler|Hair/.test(n)) kind = "feeler";
      if (this.spec.idle === "owl" && /^[LR]Thigh$/.test(n)) kind = "thigh";
      if (!kind) return;
      const q = modelInv.clone().multiply(o.getWorldQuaternion(new THREE.Quaternion())).invert();
      const ax = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)].map((v) => v.applyQuaternion(q));
      const side = n.startsWith("L") ? 1 : n.startsWith("R") ? -1 : 0;
      const i = Number((n.match(/(\d+)$/) || [])[1] || 1);
      this.rig.push({ bone: o, rest: o.quaternion.clone(), ax, kind, side, i });
    });
  }

  /** Lower T pose arms to hang by the sides (aimed in model space), with a back and a forward swing for walking. */
  poseArms(model: THREE.Object3D) {
    model.updateMatrixWorld(true);
    const aim = (bone: THREE.Object3D, child: THREE.Object3D, dir: THREE.Vector3) => {
      const a = bone.getWorldPosition(new THREE.Vector3()), b = child.getWorldPosition(new THREE.Vector3());
      const cur = b.sub(a).normalize();
      const rot = new THREE.Quaternion().setFromUnitVectors(cur, dir.clone().normalize());
      const boneWorld = bone.getWorldQuaternion(new THREE.Quaternion());
      const parentWorld = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
      return parentWorld.invert().multiply(rot.multiply(boneWorld));
    };
    const owl = this.spec.idle === "owl"; // its rig numbers the bones (LArm_016)
    const bone = (name: string) => { let hit: THREE.Object3D | undefined;
      model.traverse((o) => { if (!hit && (owl ? o.name.replace(/_\d+$/, "") : o.name) === name) hit = o; }); return hit; };
    for (const side of ["L", "R"]) {
      const arm = bone(side + "Arm"), fore = bone(side + "ForeArm");
      if (!arm || !fore) continue;
      const out = Math.sign(fore.getWorldPosition(new THREE.Vector3()).x - arm.getWorldPosition(new THREE.Vector3()).x) || 1;
      const swing = (f: number) => aim(arm, fore, new THREE.Vector3(out * 0.32, -1, f));
      if (owl) { // wings: folded along the round body, or thrown up and out for a flutter
        const fold = aim(arm, fore, new THREE.Vector3(out * 0.12, -1, -0.22)), open = aim(arm, fore, new THREE.Vector3(out, 0.75, -0.1));
        arm.quaternion.copy(fold);
        this.arms.push([arm, fold, open]);
        continue;
      }
      const back = swing(-0.3), fwd = swing(0.3), rest = swing(0.08);
      arm.quaternion.copy(rest);
      this.arms.push([arm, side === "L" ? back : fwd, side === "L" ? fwd : back]);
    }
  }

  /** Idle life in the spirit of David Khourshid's CSS Eevee (codepen.io/davidkpiano/pen/NreaMB): a 13 beat loop of soft
   * bounces, a happy wiggle, calmer bounces, then a crouch and a little hop; head, ears, tail and feelers follow the
   * body a beat late so the motion carries through. Written for 3D bones here; no code copied. */
  life(t: number) {
    const L = 13, beat = 0.8;                       // one beat is 0.8 s, the loop about 10 s
    const b = ((t / beat) % L + L) % L;
    const sm = (x: number) => x * x * (3 - 2 * x);
    const inWin = (a: number, z: number, edge = 0.3) => sm(THREE.MathUtils.clamp(Math.min(b - a, z - b) / edge, 0, 1));
    const walking = this.walking;
    // the bounce: down on whole beats, up on half beats
    const bounce = 0.5 - 0.5 * Math.cos(b * Math.PI * 2);            // 0 up .. 1 down
    const calm = walking ? 0.3 : 1;
    const wiggle = walking ? 0 : inWin(4.3, 5.8);
    const hopPrep = walking ? 0 : inWin(9.8, 10.35, 0.2);
    const hopT = walking ? -1 : (b - 10.35) / 0.9;                    // airborne 0..1
    const air = hopT > 0 && hopT < 1 ? Math.sin(hopT * Math.PI) : 0;
    const land = hopT >= 1 && hopT < 1.5 ? Math.sin((hopT - 1) / 0.5 * Math.PI) : 0;
    const step = walking ? Math.abs(Math.sin(t * 7)) : 0;

    // body: squash on the way down, stretch in the air
    const squash = 1 - bounce * 0.035 * calm - hopPrep * 0.09 - land * 0.07 + air * 0.08;
    this.body.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
    this.body.position.y = (air * 0.22 + step * 0.06) * this.h;
    this.body.rotation.z = walking ? Math.sin(t * 7) * 0.05 : Math.sin(b * Math.PI * 2 * 0.5) * 0.02 + wiggle * Math.sin(t * 9) * 0.06;
    this.body.rotation.x = walking ? 0.06 : hopPrep * 0.08 - air * 0.05;

    const lag = (d: number) => 0.5 - 0.5 * Math.cos((b - d) * Math.PI * 2);   // the bounce, a little later
    const rot = (r: (typeof this.rig)[number], pitch: number, yaw: number, roll: number) => {
      const q = r.rest.clone();
      if (pitch) q.multiply(new THREE.Quaternion().setFromAxisAngle(r.ax[0], pitch));
      if (yaw) q.multiply(new THREE.Quaternion().setFromAxisAngle(r.ax[1], yaw));
      if (roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(r.ax[2], roll));
      r.bone.quaternion.copy(q);
    };
    const look = Math.sin(t * 0.37 + this.t0) * 0.25 * (1 - wiggle);  // glances around now and then
    for (const r of this.rig) {
      switch (r.kind) {
        case "head":
          rot(r, (lag(0.12) - 0.5) * 0.12 * calm + hopPrep * 0.15 - air * 0.12, look, wiggle * Math.sin(t * 6) * 0.22 + Math.sin(t * 0.5) * 0.04);
          break;
        case "neck":
          rot(r, (lag(0.06) - 0.5) * 0.06 * calm, look * 0.4, 0);
          break;
        case "jaw":
          rot(r, wiggle * (0.5 + 0.5 * Math.sin(t * 8)) * 0.18 + air * 0.12, 0, 0);
          break;
        case "ear": {
          const flick = wiggle * Math.sin(t * 16 + r.i) * 0.28 + (air - land) * 0.25;
          rot(r, (lag(0.25 + r.i * 0.08) - 0.5) * 0.25 * calm + flick, 0, r.side * ((lag(0.3) - 0.5) * 0.15 + flick * 0.6));
          break;
        }
        case "tail": {
          const speed = 2.2 + wiggle * 5;
          rot(r, (lag(0.3 + r.i * 0.1) - 0.5) * 0.08, Math.sin(t * speed - r.i * 0.55) * (0.1 + wiggle * 0.12) * (0.6 + r.i * 0.1), 0);
          break;
        }
        case "feeler":
          rot(r, (lag(0.35 + r.i * 0.12) - 0.5) * 0.3 * calm + (air - land) * 0.3, Math.sin(t * 1.6 - r.i * 0.6 + r.side) * 0.12, 0);
          break;
      }
    }
  }

  /** Hoothoot, the Pokemon that always knows the time (Reminders). It ticks: the whole head snaps left and right once a
   * second like a clock hand, with a small overshoot, the crest feathers whip after it and a foot taps on the beat.
   * Every 16 seconds it stops, turns its head far round to each side like an owl, then flutters into a hop. */
  flap = 0;
  calm = false; // nothing due: the clock ticking rests, the rest of the idle goes on
  owl(t: number) {
    const L = 16, b = ((t % L) + L) % L, walking = this.walking;
    const sm = (x: number) => { x = THREE.MathUtils.clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const win = (a: number, z: number, e = 0.35) => sm(Math.min(b - a, z - b) / e);
    const scan = walking ? 0 : win(9.6, 13.2), hop = walking ? 0 : win(13.4, 15.1, 0.2), tick = this.calm ? 0 : walking ? 0.35 : 1 - Math.max(scan, hop);
    // one swing per second: quick snap, a little past the mark, settle, hold
    const swing = (at: number) => { const n = Math.floor(at), f = at - n, dir = n % 2 ? 1 : -1;
      const k = f < 0.16 ? sm(f / 0.16) : 1 + Math.exp(-(f - 0.16) * 11) * Math.sin((f - 0.16) * 26) * 0.35; return dir * (2 * k - 1); };
    const now = swing(t), late = swing(t - 0.07), later = swing(t - 0.13);
    const f = t - Math.floor(t), tap = tick * Math.max(0, Math.sin(Math.min(f / 0.3, 1) * Math.PI));
    const hopT = walking ? -1 : (b - 13.9) / 0.8, air = hopT > 0 && hopT < 1 ? Math.sin(hopT * Math.PI) : 0;
    const crouch = walking ? 0 : win(13.5, 13.95, 0.2), land = hopT >= 1 && hopT < 1.5 ? Math.sin((hopT - 1) * 2 * Math.PI) : 0;
    const step = walking ? Math.abs(Math.sin(t * 7)) : 0;
    this.flap = Math.min(1, air * 0.55 + (hop > 0.5 ? hop * (0.3 + 0.35 * Math.sin(t * 30)) : 0) + step * 0.12);
    const breathe = Math.sin(t * 2.1) * 0.012, squash = 1 + breathe - tap * 0.025 - crouch * 0.12 - land * 0.09 + air * 0.08;
    this.body.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
    this.body.position.y = (air * 0.3 + step * 0.07) * this.h;
    this.body.rotation.z = walking ? Math.sin(t * 7) * 0.09 : now * tick * 0.035;
    this.body.rotation.x = walking ? 0.05 : crouch * 0.1 - air * 0.08;
    const turn = scan * Math.sin((b - 9.6) / 3.6 * Math.PI * 2) * 1.15;
    for (const r of this.rig) {
      let p = 0, y = 0, z = 0;
      if (r.kind === "head") { z = now * tick * 0.17; y = turn; p = crouch * 0.12 - air * 0.12; }
      else if (r.kind === "feeler") { const w = r.i === 1 ? late : later; z = -(w - now) * tick * 0.22 + r.side * (air * -0.3 + land * 0.3); p = tap * 0.08 + Math.sin(t * 1.7 + r.side) * 0.05 - scan * 0.1; }
      else if (r.kind === "tail") { y = Math.sin(t * 2.4) * 0.12; p = tap * 0.15 - air * 0.4; }
      else if (r.kind === "thigh") { const mine = Math.floor(t / 4) % 2 ? 1 : -1; p = walking ? Math.sin(t * 7) * r.side * 0.5 : (r.side === mine ? -tap * 0.42 : 0) + air * 0.35; }
      const q = r.rest.clone();
      [p, y, z].forEach((a, i) => { if (a) q.multiply(new THREE.Quaternion().setFromAxisAngle(r.ax[i], a)); });
      r.bone.quaternion.copy(q);
    }
  }

  centre(out: THREE.Vector3) { return out.set(this.pos.x, this.baseY() + this.h * 0.5, this.pos.z); }
  top(out: THREE.Vector3) { return out.set(this.pos.x, this.baseY() + this.h + 0.18, this.pos.z); }
  baseY() { return this.spec.float ? this.spec.float + Math.sin(performance.now() / 700 + this.spec.mon) * 0.1 : 0; }

  update(dt: number) {
    if (!this.ready) return;
    this.mixer?.update(dt);
    if (this.caught > 0) return;
    const to = new THREE.Vector3().subVectors(this.target, this.pos); to.y = 0;
    const d = to.length();
    let moving = false;
    if (d > 0.05) {
      // turn toward the target first, then walk
      const want = Math.atan2(to.x, to.z);
      let diff = want - this.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.heading += THREE.MathUtils.clamp(diff, -2.4 * dt, 2.4 * dt);
      if (Math.abs(diff) < 0.5) {
        this.pos.addScaledVector(to.normalize(), Math.min(d, this.spec.speed * dt));
        moving = true;
      }
    } else {
      this.wait -= dt;
      if (this.wait <= 0) {
        const a = Math.random() * Math.PI * 2, r = 0.6 + Math.random() * this.spec.roam;
        let x = this.spec.home[0] + Math.cos(a) * r, z = this.spec.home[1] + Math.sin(a) * r;
        const len = Math.hypot(x, z);
        if (len > BOUNDS - 1) { x *= (BOUNDS - 1) / len; z *= (BOUNDS - 1) / len; }
        this.target.set(x, 0, z);
        this.wait = 2.5 + Math.random() * 4;
      }
    }
    // crossfade the real walk clip where there is one
    if (this.walk && this.idle) {
      const k = THREE.MathUtils.damp(this.walk.weight, moving ? 1 : 0, 6, dt);
      this.walk.weight = k; this.idle.weight = 1 - k;
    }
    this.walking = moving;
    this.place(dt);
  }

  place(dt = 0) {
    void dt;
    const t = performance.now() / 1000 + this.t0;
    this.root.position.set(this.pos.x, this.baseY(), this.pos.z);
    this.root.rotation.y = this.heading;
    const owl = this.spec.idle === "owl";
    if (owl) this.owl(t);
    for (const [bone, a, b] of this.arms) {
      const k = owl ? this.flap : this.walking ? Math.sin(t * 7) * 0.5 + 0.5 : 0.5 + Math.sin(t * 1.3) * 0.06;
      bone.quaternion.slerpQuaternions(a, b, k);
    }
    if (!this.mixer && !owl) this.life(t);
    this.shadow.position.set(this.pos.x, 0.02, this.pos.z);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = this.spec.float ? 0.2 : 0.32;
  }
}

/** Cartoon look for a loaded model: three flat light bands (cel shading) and a dark outline drawn by a slightly
 * inflated copy of the mesh seen from inside (the inverted hull trick), skinned so it follows the bones. */
export function toonify(m: Mon, outline = 0.012) {
  const bands = new Uint8Array([90, 170, 255]);
  const ramp = new THREE.DataTexture(bands, 3, 1, THREE.RedFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  const meshes: THREE.Mesh[] = [];
  m.body.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  for (const mesh of meshes) {
    const old = mesh.material as THREE.MeshStandardMaterial;
    mesh.material = new THREE.MeshToonMaterial({ map: old.map, color: old.color, gradientMap: ramp, transparent: old.transparent, alphaTest: old.alphaTest });
    const ws = mesh.getWorldScale(new THREE.Vector3()).x || 1;
    const om = new THREE.MeshBasicMaterial({ color: "#3a2a1a", side: THREE.BackSide, fog: false });
    om.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>",
        `#include <begin_vertex>\n  transformed += normalize(normal) * ${(outline / ws).toFixed(6)};`);
    };
    // three.js shares a compiled shader between materials whose hook reads the same, so without its own key every Pokemon
    // would get the outline width of whichever model loaded first (a tiny scale turns that into a brown screen)
    om.customProgramCacheKey = () => "outline" + (outline / ws).toFixed(6);
    let line: THREE.Mesh;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      const sk = mesh as THREE.SkinnedMesh;
      const l = new THREE.SkinnedMesh(sk.geometry, om);
      l.bind(sk.skeleton, sk.bindMatrix);
      line = l;
    } else line = new THREE.Mesh(mesh.geometry, om);
    line.frustumCulled = false;
    line.position.copy(mesh.position); line.quaternion.copy(mesh.quaternion); line.scale.copy(mesh.scale);
    mesh.parent!.add(line);
  }
}
