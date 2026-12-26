import * as THREE from 'three';
import type { DeckStyle } from './atlas';
import { CARD_H, CARD_W, createKit, light } from './kit';
import { type DesignId, designById, type Signal, type ViewId, viewById } from './looks';
import { Person } from './people';
import { mix, type Pose, pose, type Thing } from './pose';
import { feltTexture } from './textures';

/** Where one card should be. The table works out how to get it there. */
export interface CardPut {
  key: string;
  card: number;
  up: boolean;
  x: number;
  y: number;
  /** Stacking order. */
  z?: number;
  s?: number;
  rot?: number;
  /** Leaning towards you, as in your hand. */
  stand?: boolean;
}
export interface CardStage {
  readonly canvas: HTMLCanvasElement;
  readonly people: boolean;
  /** Half the felt, across and deep. */
  readonly area: { x: number; z: number };
  speed: number;
  setView(v: ViewId): void;
  setDesign(d: DesignId): void;
  setBack(i: number): void;
  /** You first, then the others from left to right across the table. */
  seat(ids: (string | null)[]): void;
  turn(i: number): void;
  signal(i: number, s: Signal): void;
  resize(w: number, h: number): void;
  /** Make the table look like this. New cards come from `from`, and cards no longer listed go to `gone`. */
  lay(list: CardPut[], o?: { from?: Record<string, { x: number; y: number }>; deck?: { x: number; y: number }; gone?: { x: number; y: number }; stagger?: number; jump?: boolean }): Promise<void>;
  /** The felt beside a seat, where its cards go. */
  spot(i: number): { x: number; y: number };
  plate(i: number): { x: number; y: number };
  /** A point on the felt, in CSS pixels. */
  at(x: number, y: number, z?: number): { x: number; y: number };
  /** Where a card shows on screen, for tap areas. */
  rect(c: CardPut): { x: number; y: number; w: number; h: number };
  destroy(): void;
}
export interface CardSetup {
  deck: DeckStyle;
  view: ViewId;
  design: DesignId;
  extra?: 'jokers' | 'colours';
  /** Seen from straight above, for games with cards all over the table. */
  flat?: boolean;
  progress(share: number): void;
}
export { CARD_H, CARD_W };

export async function createCards3D(o: CardSetup): Promise<CardStage> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  const full = Math.min(2, devicePixelRatio || 1);
  renderer.setPixelRatio(full);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  const lamp = light(scene);
  const kit = await createKit(scene, renderer, o.deck, o.progress, o.extra);

  let half = { x: 2.3, z: 2.4 };
  let W = 1;
  let H = 1;
  let spec = viewById(o.view);
  let design = designById(o.design);
  let ids: (string | null)[] = [];
  let people: (Person | null)[] = [];
  let turnAt = -1;
  let prop = 0;
  const table = new THREE.Group();
  const crowd = new THREE.Group();
  scene.add(table, crowd);
  const seen = () => !o.flat && spec.people > 0;

  const outline = (grow: number) => {
    const s = new THREE.Shape();
    const a = half.x + grow;
    const b = half.z + grow;
    const r = (o.flat ? 0.22 : 0.5) + grow;
    s.moveTo(-a + r, -b);
    s.lineTo(a - r, -b);
    s.absarc(a - r, -b + r, r, -Math.PI / 2, 0, false);
    s.lineTo(a, b - r);
    s.absarc(a - r, b - r, r, 0, Math.PI / 2, false);
    s.lineTo(-a + r, b);
    s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI, false);
    s.lineTo(-a, -b + r);
    s.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5, false);
    return s;
  };
  let built = '';
  const build = () => {
    const key = `${design.id}/${half.x.toFixed(2)}/${half.z.toFixed(2)}`;
    if (key === built) return;
    built = key;
    for (const m of [...table.children] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]) {
      m.geometry.dispose();
      m.material.map?.dispose();
      m.material.dispose();
      table.remove(m);
    }
    const flat = (g: THREE.BufferGeometry, m: THREE.Material, y = 0) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = y;
      table.add(mesh);
      return mesh;
    };
    const felt = new THREE.CanvasTexture(feltTexture(1024, Math.round((1024 * half.z) / half.x), design));
    felt.colorSpace = THREE.SRGBColorSpace;
    felt.anisotropy = 8;
    const g = new THREE.ShapeGeometry(outline(0), 24);
    const p = g.attributes.position!;
    const uv = g.attributes.uv!;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (half.x * 2) + 0.5, p.getY(i) / (half.z * 2) + 0.5);
    flat(g, new THREE.MeshStandardMaterial({ map: felt, roughness: 0.95 })).receiveShadow = true;
    const rail = new THREE.Shape(outline(0.24).getPoints(32));
    rail.holes.push(new THREE.Path(outline(0.02).getPoints(32)));
    const r = flat(new THREE.ExtrudeGeometry(rail, { depth: 0.12, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 4, curveSegments: 24 }), new THREE.MeshStandardMaterial({ color: design.rail, roughness: 0.48 }), -0.08);
    r.castShadow = r.receiveShadow = true;
    flat(new THREE.ExtrudeGeometry(outline(0.14), { depth: 0.4, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: new THREE.Color(design.rail).multiplyScalar(0.45), roughness: 0.8 }), -0.48);
  };

  /** The others sit across from you in a shallow arc. */
  const place = (i: number) => {
    const n = ids.length - 1;
    const f = n <= 1 ? 0 : ((i - 1) / (n - 1)) * 2 - 1;
    const wide = n === 2 ? 0.62 : 0.86;
    return { x: f * half.x * wide, z: -half.z + Math.abs(f) ** 2 * half.z * (n >= 3 ? 0.42 : 0.12) };
  };

  // --- Moving ----------------------------------------------------------------------------
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const moving = new Set<(now: number) => boolean>();
  let raf = 0;
  let last = 0;
  let dead = false;
  let slow = 0;
  let effort = 0;
  let gap = 0;
  let drew = false;
  /** Something changed that has not been drawn yet. */
  let dirty = false;
  let awake = 0;
  const draw = () => renderer.render(scene, cam);
  const loop = (now: number) => {
    raf = 0;
    if (dead) return;
    if (drew) {
      const g = now - last;
      drew = false;
      // A device that falls behind gets a lighter picture before it gets slow buttons.
      if (g < 5000) {
        slow = g > 45 ? slow + 1 : Math.max(0, slow - 0.25);
        if (slow >= 5 && effort < 3) {
          effort++;
          slow = 0;
          lamp.castShadow = false;
          renderer.setPixelRatio(effort === 1 ? Math.min(full, 1.25) : Math.min(full, 0.75));
        }
      }
      gap = moving.size ? 0 : Math.max(32, Math.min(g, 1000) * 2);
    }
    if (now - last >= gap && !document.hidden) {
      for (const m of [...moving]) if (m(now)) moving.delete(m);
      const t = now / 1000;
      people.forEach((p, i) => {
        if (!p) return;
        const to = turnAt > 0 && turnAt !== i ? people[turnAt] : null;
        p.wantGaze = to ? Math.max(-0.7, Math.min(0.7, Math.atan2(to.root.position.x - p.root.position.x, to.root.position.z - p.root.position.z + 0.6) * 0.5 - p.root.rotation.y)) : 0;
        p.update(t, Math.min(0.1, (now - last) / 1000), calm);
      });
      last = now;
      drew = true;
      dirty = false;
      draw();
    }
    if (moving.size || (people.some(Boolean) && !calm && (effort < 3 || now < awake)) || drew || dirty) raf = requestAnimationFrame(loop);
  };
  const wake = () => {
    dirty = true;
    awake = performance.now() + 1500;
    if (!raf && !dead) raf = requestAnimationFrame(loop);
  };
  const tween = (ms: number, step: (t: number) => void, delay = 0): Promise<void> => {
    const k = calm ? 0 : self.speed;
    if (k === 0 || dead) {
      step(1);
      wake();
      return Promise.resolve();
    }
    return new Promise((done) => {
      const start = performance.now() + delay * k;
      moving.add((now) => {
        if (dead) return done(), true;
        const t = Math.min(1, (now - start) / (ms * k));
        if (t >= 0) step(1 - (1 - t) ** 3);
        if (t >= 1) done();
        return t >= 1;
      });
      gap = 0;
      wake();
    });
  };

  interface Held {
    t: Thing;
    p: Pose;
    put: CardPut;
    /** Counts moves, so an older one stops when a newer one starts. */
    n: number;
  }
  const cards = new Map<string, Held>();
  const poseOf = (c: CardPut): Pose => {
    const s = c.s ?? 1;
    const t = c.stand ? prop : 0;
    return pose({ x: c.x, y: c.y, z: 0.008 + (c.z ?? 0) * 0.0075 + (Math.sin(t) * CARD_H * s) / 2, s, rot: c.rot ?? 0, flip: c.up ? 1 : 0, tilt: t });
  };
  const slide = (c: Held, to: Pose, ms: number, arc: number, delay = 0) => {
    const from = c.p;
    const n = ++c.n;
    return tween(ms, (t) => {
      if (c.n !== n) return;
      const p = mix(from, to, t);
      p.z += Math.sin(Math.PI * t) * arc;
      c.t.place(p);
      c.p = p;
      if (t === 1) c.p = to;
    }, delay);
  };

  const seatCrowd = () => {
    for (const p of people) if (p) {
      crowd.remove(p.root);
      p.dispose();
    }
    people = [];
    if (!seen()) return;
    people = ids.map((id, i) => {
      if (!id || i === 0) return null;
      const at = place(i);
      const p = new Person(id);
      const side = at.x / half.x;
      p.root.position.set(at.x + Math.sign(side) * Math.abs(side) * 0.5, -0.02, at.z - 0.6 + Math.abs(side) * 0.25);
      p.root.scale.setScalar(0.92 * spec.people);
      p.root.rotation.y = Math.atan2(-at.x * 0.7, half.z + 0.8);
      p.settle(false);
      p.setTurn(i === turnAt);
      crowd.add(p.root);
      return p;
    });
    wake();
  };
  const v3 = new THREE.Vector3();
  const screen = (x: number, y: number, z: number) => {
    v3.set(x, y, z).project(cam);
    return { x: ((v3.x + 1) / 2) * W, y: ((1 - v3.y) / 2) * H };
  };

  const self: CardStage = {
    canvas: renderer.domElement,
    get people() {
      return seen();
    },
    get area() {
      return half;
    },
    speed: 1,
    setView(v) {
      spec = viewById(v);
    },
    setDesign(d) {
      design = designById(d);
      build();
      wake();
    },
    setBack(i) {
      kit.setBack(i);
      wake();
    },
    seat(list) {
      if (list.join() === ids.join()) return;
      ids = list;
      seatCrowd();
    },
    turn(i) {
      turnAt = i;
      people.forEach((p, k) => p?.setTurn(k === i));
      wake();
    },
    signal(i, s) {
      people[i]?.signal(s, performance.now() / 1000);
      wake();
    },
    resize(w, h) {
      W = Math.max(200, w);
      H = Math.max(140, h);
      renderer.setSize(W, H);
      cam.aspect = W / H;
      const tall = W / H < 1.15;
      const angle = o.flat ? 1.36 : Math.max(spec.angle[tall ? 0 : 1], 0.5) + (tall ? 0.16 : 0.08);
      cam.fov = 34;
      cam.updateProjectionMatrix();
      prop = (Math.PI / 2 - angle) * 0.6;
      const people = seen();
      const x = tall ? 2.3 : 3.7;
      const top = people ? 64 : o.flat ? 8 : 34;
      half = { x, z: Math.max(1.45, Math.min(tall ? 3.7 : 2.6, ((H - top) / W) * x * (o.flat ? 1 : 1.04 / Math.sin(angle)) * (people ? 0.82 : 0.97))) };
      build();
      const back = people ? 1.62 * spec.people : 0.1;
      const from = new THREE.Vector3();
      const to = new THREE.Vector3();
      for (let d = 3; d < 26; d += 0.1) {
        let lo = -3;
        let hi = 3;
        for (let i = 0; i < 12; i++) {
          const m = (lo + hi) / 2;
          to.set(0, 0, m);
          from.set(0, Math.sin(angle) * d, m + Math.cos(angle) * d);
          cam.position.copy(from);
          cam.lookAt(to);
          cam.updateMatrixWorld();
          if (screen(0, back, -half.z - (people ? 0.6 : 0)).y < top) hi = m;
          else lo = m;
        }
        if (screen(half.x + 0.02, 0, half.z).x < W + 2 && screen(0, 0, half.z).y < H + 2) break;
      }
      seatCrowd();
      draw();
      wake();
    },
    async lay(list, q = {}) {
      const want = new Set(list.map((c) => c.key));
      const out = q.gone ?? { x: 0, y: -half.z - 1 };
      const jobs: Promise<void>[] = [];
      for (const [k, c] of [...cards]) if (!want.has(k)) {
        cards.delete(k);
        if (q.jump) c.t.remove();
        else jobs.push(slide(c, { ...c.p, x: out.x, y: out.y, s: c.p.s * 0.7 }, 280, 0.25).then(() => void c.t.remove()));
      }
      let fresh = 0;
      for (const put of list) {
        const to = poseOf(put);
        const c = cards.get(put.key);
        if (!c) {
          const s = q.from?.[put.key] ?? q.deck ?? out;
          const t = kit.card();
          const held: Held = { t, p: { ...to, x: s.x, y: s.y, z: 0.2, flip: put.up && q.from?.[put.key] ? 1 : 0, rot: 0 }, put, n: 0 };
          t.face!(put.card);
          cards.set(put.key, held);
          if (q.jump) {
            held.p = to;
            t.place(to);
          } else {
            t.place(held.p);
            jobs.push(slide(held, to, 300, 0.45, fresh++ * (q.stagger ?? 45)));
          }
          continue;
        }
        if (c.put.card !== put.card) c.t.face!(put.card);
        c.put = put;
        const far = Math.hypot(c.p.x - to.x, c.p.y - to.y);
        if (q.jump) {
          c.n++;
          c.p = to;
          c.t.place(to);
        } else if (far > 0.001 || Math.abs(c.p.z - to.z) > 0.0005 || c.p.flip !== to.flip || c.p.s !== to.s || c.p.rot !== to.rot || c.p.tilt !== to.tilt) jobs.push(slide(c, to, far > 0.4 ? 300 : 200, c.p.flip !== to.flip || far > 0.5 ? 0.35 : 0));
      }
      await Promise.all(jobs);
      wake();
    },
    spot: (i) => {
      const p = place(i);
      return { x: p.x * 0.86, y: p.z + 0.62 };
    },
    plate: (i) => {
      const p = place(i);
      const q = people[i]?.root.position;
      return q ? screen(q.x, 1.5 * spec.people, q.z) : screen(p.x, 0.1, p.z + 0.05);
    },
    at: (x, y, z = 0.02) => screen(x, z, y),
    rect(c) {
      const t = c.stand ? prop : 0;
      const w = (CARD_W * (c.s ?? 1)) / 2;
      const h = CARD_H * (c.s ?? 1);
      const top = [-w, w].map((k) => screen(c.x + k, Math.sin(t) * h, c.y - (Math.cos(t) * h) / 2));
      const low = [-w, w].map((k) => screen(c.x + k, 0, c.y + (Math.cos(t) * h) / 2));
      const x = Math.min(top[0]!.x, low[0]!.x);
      return { x, y: top[0]!.y, w: Math.max(top[1]!.x, low[1]!.x) - x, h: low[0]!.y - top[0]!.y };
    },
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
  return self;
}
