import { tr } from '../i18n';
import * as THREE from 'three';
import type { HouseId } from '../core/casino/types';
import { colourOf, pocketName } from '../core/casino/roulette';
import type { Mood } from '../core/mind';
import type { DeckStyle } from './atlas';
import { CARD_H, CARD_W, createKit, light } from './kit';
import { CARD_SIZES, type CardSize, type DesignId, designById, type Signal, type ViewId, viewById } from './looks';
import { Person } from './people';
import { mix, type Pose, pose, type Thing } from './pose';
import { feltTexture } from './textures';

/** Where a card belongs: a hand on the table, and its place in that hand. */
export interface Place {
  /** dealer, player, banker, or a seat number with a hand number: 0.0 is your first hand. */
  hand: string;
  index: number;
  count: number;
  /** How many hands that seat is playing. */
  hands?: number;
}
export interface HouseStage {
  readonly canvas: HTMLCanvasElement;
  readonly people: boolean;
  speed: number;
  setView(v: ViewId): void;
  setDesign(d: DesignId): void;
  setCardSize(s: CardSize): void;
  setBack(i: number): void;
  /** Your seat first, then the others. */
  seat(ids: (string | null)[]): void;
  mood(i: number, m: Mood | null): void;
  signal(i: number, s: Signal): void;
  turn(i: number): void;
  resize(w: number, h: number): void;
  /** Slide a card in from the shoe. -1 is face down. */
  deal(key: string, card: number, at: Place): Promise<void>;
  /** Re-lay cards already on the table, for example after a split. */
  arrange(keys: [string, Place][]): Promise<void>;
  reveal(key: string, card: number): Promise<void>;
  sweep(): Promise<void>;
  stake(i: number, amount: number, unit: number): void;
  settle(i: number, back: number, unit: number): Promise<void>;
  spin(pocket: number): Promise<void>;
  roll(a: number, b: number, from: number): Promise<void>;
  point(p: number | null): void;
  /** Screen spots for labels, in CSS pixels. */
  plate(i: number): { x: number; y: number };
  dealer(): { x: number; y: number };
  spot(hand: string, hands?: number): { x: number; y: number };
  chipsAt(i: number): { x: number; y: number };
  render(): void;
  destroy(): void;
}

export interface HouseSetup {
  game: HouseId;
  deck: DeckStyle;
  view: ViewId;
  design: DesignId;
  cardSize: CardSize;
  dealer: string;
  /** Pocket order, for roulette. */
  ring: number[];
  /** Words printed on the felt. */
  words: string[];
  progress(share: number): void;
}

const TAU = Math.PI * 2;
const out = (t: number) => 1 - (1 - t) ** 3;
const canvasTex = (w: number, h: number, draw: (x: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};
const DISPLAY = '"Rokkitt Variable", Rokkitt, serif';

/** One stage for all four games: the felt, the people, and whatever decides the round. */
export async function createHouse3D(o: HouseSetup): Promise<HouseStage> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  const full = Math.min(2, devicePixelRatio || 1);
  renderer.setPixelRatio(full);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  const lamp = light(scene);
  const kit = await createKit(scene, renderer, o.deck, o.progress);

  const half = { x: o.game === 'craps' ? 3.1 : 2.9, z: o.game === 'craps' ? 1.55 : 1.75 };
  let W = 1;
  let H = 1;
  let spec = viewById(o.view);
  let design = designById(o.design);
  let size = CARD_SIZES[o.cardSize];
  let ids: (string | null)[] = [];
  let people: (Person | null)[] = [];
  let boss: Person | null = null;
  const moods = new Map<number, Mood>();
  let turnAt = -1;
  let prop = 0.5;

  // --- Furniture --------------------------------------------------------------------------
  const table = new THREE.Group();
  const crowd = new THREE.Group();
  scene.add(table, crowd);
  const shape = (grow: number, round: number) => {
    const s = new THREE.Shape();
    const a = half.x + grow;
    const b = half.z + grow;
    const r = Math.min(b, round + grow);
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
  const ROUND = o.game === 'craps' ? 0.6 : 1.5;

  const print = (x: CanvasRenderingContext2D, w: number, h: number) => {
    x.fillStyle = x.strokeStyle = design.line;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.globalAlpha = 0.85;
    const X = (v: number) => (v / (half.x * 2) + 0.5) * w;
    const Y = (v: number) => (v / (half.z * 2) + 0.5) * h;
    const U = w / (half.x * 2);
    x.lineWidth = U * 0.025;
    const arc = (text: string, py: number, px: number, bend: number) => {
      x.font = `700 ${px * U}px ${DISPLAY}`;
      // Longer languages get smaller letters rather than running off the felt.
      const room = 4.3 * U;
      const full = x.measureText(text).width;
      if (full > room) x.font = `700 ${(px * U * room) / full}px ${DISPLAY}`;
      const widths = [...text].map((c) => x.measureText(c).width);
      const all = widths.reduce((a, b) => a + b, 0);
      let at = -all / 2;
      for (const [i, c] of [...text].entries()) {
        const m = at + widths[i]! / 2;
        const a = m / (bend * U);
        x.save();
        x.translate(w / 2 + Math.sin(a) * bend * U, Y(py) - (1 - Math.cos(a)) * bend * U);
        x.rotate(-a);
        x.fillText(c, 0, 0);
        x.restore();
        at += widths[i]!;
      }
    };
    if (o.game === 'blackjack') {
      arc(tr(o.words[0] ?? ''), 0.3, 0.27, 6);
      arc(tr(o.words[1] ?? ''), 0.62, 0.155, 6);
    }
    if (o.game === 'baccarat') {
      for (const [cx, name] of [[-1.12, 'Player'], [1.12, 'Banker']] as const) {
        x.strokeRect(X(cx - 0.98), Y(-0.85), 1.96 * U, 1.42 * U);
        x.font = `700 ${0.27 * U}px ${DISPLAY}`;
        x.fillText(tr(name), X(cx), Y(0.8), 1.9 * U);
      }
      x.font = `600 ${0.15 * U}px ${DISPLAY}`;
      x.fillText(tr(o.words[0] ?? ''), X(0), Y(1.32));
    }
    if (o.game === 'craps') {
      [4, 5, 6, 8, 9, 10].forEach((n, i) => {
        const cx = -2.05 + i * 0.82;
        x.strokeRect(X(cx - 0.39), Y(-1.12), 0.78 * U, 0.78 * U);
        x.font = `800 ${(n === 6 || n === 9 ? 0.3 : 0.4) * U}px ${DISPLAY}`;
        x.fillText(n === 6 ? tr('Six') : n === 9 ? tr('Nine') : String(n), X(cx), Y(-0.66));
      });
      x.font = `700 ${0.24 * U}px ${DISPLAY}`;
      x.strokeRect(X(-2.44), Y(-0.24), 4.88 * U, 0.52 * U);
      x.fillText(tr('Come'), X(0), Y(0.03));
      x.strokeRect(X(-2.44), Y(0.95), 4.88 * U, 0.36 * U);
      x.fillText(tr('Pass line'), X(0), Y(1.14));
    }
  };

  const build = () => {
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
    const h = Math.round((1536 * half.z) / half.x / 2) * 2;
    const cloth = feltTexture(1536, h, design);
    print(cloth.getContext('2d')!, 1536, h);
    const felt = new THREE.CanvasTexture(cloth);
    felt.colorSpace = THREE.SRGBColorSpace;
    felt.anisotropy = 8;
    const fg = new THREE.ShapeGeometry(shape(0, ROUND), 32);
    const p = fg.attributes.position!;
    const uv = fg.attributes.uv!;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (half.x * 2) + 0.5, p.getY(i) / (half.z * 2) + 0.5);
    flat(fg, new THREE.MeshStandardMaterial({ map: felt, roughness: 0.95 })).receiveShadow = true;
    const tall = o.game === 'craps' ? 0.34 : 0.16;
    const railShape = new THREE.Shape(shape(0.34, ROUND).getPoints(40));
    railShape.holes.push(new THREE.Path(shape(0.03, ROUND).getPoints(40)));
    const rail = flat(new THREE.ExtrudeGeometry(railShape, { depth: tall, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.09, bevelSegments: 5, curveSegments: 32 }), new THREE.MeshStandardMaterial({ color: design.rail, roughness: 0.48 }), -0.1);
    rail.castShadow = rail.receiveShadow = true;
    flat(new THREE.ExtrudeGeometry(shape(0.2, ROUND), { depth: 0.42, bevelEnabled: false, curveSegments: 24 }), new THREE.MeshStandardMaterial({ color: new THREE.Color(design.rail).multiplyScalar(0.45), roughness: 0.8 }), -0.5);
    const floor = canvasTex(256, 256, (x) => {
      const g = x.createRadialGradient(128, 128, 20, 128, 128, 128);
      g.addColorStop(0, design.room[0]);
      g.addColorStop(0.5, `${design.room[0]}aa`);
      g.addColorStop(1, `${design.room[1]}00`);
      x.fillStyle = g;
      x.fillRect(0, 0, 256, 256);
    });
    flat(new THREE.CircleGeometry(9, 40), new THREE.MeshBasicMaterial({ map: floor, transparent: true, depthWrite: false }), -1.5);
  };

  // --- The wheel -----------------------------------------------------------------------------
  const WHEEL = { x: 0, z: 0.12, r: 1.5 };
  const rotor = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.062, 20, 16), new THREE.MeshStandardMaterial({ color: 0xfbf7ee, roughness: 0.2, emissive: 0x555555 }));
  let relative = 0;
  let resting = true;
  const slice = o.ring.length ? TAU / o.ring.length : 1;
  if (o.game === 'roulette') {
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a2716, roughness: 0.35 });
    const bowl = new THREE.Mesh(new THREE.LatheGeometry([[0.98, 0.05], [1.02, 0.07], [1.2, 0.16], [1.36, 0.27], [1.42, 0.31], [1.5, 0.33], [1.56, 0.28], [1.58, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 72), wood);
    (bowl.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    bowl.position.set(WHEEL.x, 0, WHEEL.z);
    bowl.castShadow = bowl.receiveShadow = true;
    scene.add(bowl);
    const brass = new THREE.MeshStandardMaterial({ color: 0xe2b85a, roughness: 0.28, metalness: 0.75 });
    for (let i = 0; i < 8; i++) {
      const d = new THREE.Mesh(new THREE.OctahedronGeometry(0.055), brass);
      d.scale.set(1, 0.45, i % 2 ? 1.9 : 0.8);
      d.position.set(WHEEL.x + Math.cos((i * TAU) / 8) * 1.2, 0.185, WHEEL.z + Math.sin((i * TAU) / 8) * 1.2);
      d.rotation.y = -(i * TAU) / 8;
      scene.add(d);
    }
    const S = 1536;
    const disc = canvasTex(S, S, (x) => {
      x.translate(S / 2, S / 2);
      const R = S / 2;
      const ringOf = (r: number, c: string) => {
        x.fillStyle = c;
        x.beginPath();
        x.arc(0, 0, r * R, 0, TAU);
        x.fill();
      };
      ringOf(1, '#c99b45');
      o.ring.forEach((n, i) => {
        const a = i * slice - Math.PI / 2;
        const c = { red: ['#b3222d', '#7d141d'], black: ['#1b1820', '#0d0b10'], green: ['#1c7a4c', '#125233'] }[colourOf(n)];
        for (const [r0, r1, k] of [[0.98, 0.755, 0], [0.745, 0.56, 1]] as const) {
          x.fillStyle = c[k]!;
          x.beginPath();
          x.arc(0, 0, r0 * R, a - slice / 2, a + slice / 2);
          x.arc(0, 0, r1 * R, a + slice / 2, a - slice / 2, true);
          x.fill();
        }
        x.strokeStyle = '#d9b05c';
        x.lineWidth = S * 0.0035;
        x.beginPath();
        x.moveTo(Math.cos(a - slice / 2) * R * 0.56, Math.sin(a - slice / 2) * R * 0.56);
        x.lineTo(Math.cos(a - slice / 2) * R * 0.98, Math.sin(a - slice / 2) * R * 0.98);
        x.stroke();
        x.save();
        x.rotate(a + Math.PI / 2);
        x.translate(0, -R * 0.868);
        x.fillStyle = '#fffaf0';
        x.font = `800 ${R * (o.ring.length > 37 ? 0.118 : 0.125)}px ${DISPLAY}`;
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillText(pocketName(n), 0, 0);
        x.restore();
      });
      const g = x.createRadialGradient(0, 0, 0, 0, 0, R * 0.56);
      g.addColorStop(0, '#8a5230');
      g.addColorStop(1, '#4f2a17');
      x.fillStyle = g;
      x.beginPath();
      x.arc(0, 0, R * 0.555, 0, TAU);
      x.fill();
    });
    const top = new THREE.Mesh(new THREE.CircleGeometry(1.02, 96), new THREE.MeshStandardMaterial({ map: disc, roughness: 0.5 }));
    top.rotation.x = -Math.PI / 2;
    top.receiveShadow = true;
    const hub = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.42], [0.05, 0.42], [0.07, 0.34], [0.04, 0.28], [0.09, 0.2], [0.16, 0.14], [0.3, 0.07], [0.42, 0.01]].map(([x, y]) => new THREE.Vector2(x, y)), 40), brass);
    hub.castShadow = true;
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.24, 4, 8), brass);
      arm.rotation.set(Math.PI / 2, 0, (i * Math.PI) / 2);
      arm.position.set(Math.sin((i * Math.PI) / 2) * -0.13, 0.27, Math.cos((i * Math.PI) / 2) * 0.13);
      rotor.add(arm);
    }
    rotor.add(top, hub);
    rotor.position.set(WHEEL.x, 0.06, WHEEL.z);
    ball.castShadow = true;
    scene.add(rotor, ball);
  }
  const placeBall = (a: number, r: number, y: number) => ball.position.set(WHEEL.x + Math.sin(a) * r, y, WHEEL.z - Math.cos(a) * r);
  const restBall = () => placeBall(relative - rotor.rotation.y, 0.655, 0.115);

  // --- The dice ----------------------------------------------------------------------------------
  const dice: THREE.Mesh[] = [];
  const puck = new THREE.Group();
  if (o.game === 'craps') {
    const pips: Record<number, [number, number][]> = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [1, 1], [-1, 1], [1, -1], [-1, 0], [1, 0]] };
    const side = (n: number) => new THREE.MeshStandardMaterial({ roughness: 0.22, emissive: 0x3a0508, map: canvasTex(128, 128, (x) => {
      const g = x.createLinearGradient(0, 0, 128, 128);
      g.addColorStop(0, '#d92f3c');
      g.addColorStop(1, '#a5141f');
      x.fillStyle = g;
      x.fillRect(0, 0, 128, 128);
      x.fillStyle = '#fffdf6';
      for (const [a, b] of pips[n]!) {
        x.beginPath();
        x.arc(64 + a * 33, 64 + b * 33, 13.5, 0, 7);
        x.fill();
      }
    }) });
    // Opposite sides add up to seven.
    const mats = [2, 5, 1, 6, 3, 4].map(side);
    for (let i = 0; i < 2; i++) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), mats);
      d.castShadow = true;
      d.position.set(i ? 0.32 : -0.2, 0.17, 0.62);
      dice.push(d);
      scene.add(d);
    }
    const disc = (text: string, ink: string, paper: string) => new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.06, 32), [paper, 'x', paper].map((c) => new THREE.MeshStandardMaterial(c === 'x' ? { roughness: 0.4, map: canvasTex(128, 128, (x) => {
      x.fillStyle = paper;
      x.fillRect(0, 0, 128, 128);
      x.fillStyle = ink;
      x.font = `800 54px ${DISPLAY}`;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.translate(64, 64);
      x.rotate(-Math.PI / 2);
      x.fillText(text, 0, 5);
    }) } : { color: c, roughness: 0.4 })));
    puck.add(disc(tr('On'), '#1b1820', '#fbf7ee'), disc(tr('Off'), '#fbf7ee', '#1b1820'));
    puck.children.forEach((c) => (c.castShadow = true));
    scene.add(puck);
  }
  const UPS: Record<number, THREE.Quaternion> = Object.fromEntries(([[1, 0, 0], [6, Math.PI, 0], [2, 0, Math.PI / 2], [5, 0, -Math.PI / 2], [3, -Math.PI / 2, 0], [4, Math.PI / 2, 0]] as const).map(([n, x, z]) => [n, new THREE.Quaternion().setFromEuler(new THREE.Euler(x, 0, z))]));

  // --- Moving things ---------------------------------------------------------------------------------
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const moving = new Set<(now: number) => boolean>();
  let raf = 0;
  let last = 0;
  let dead = false;
  let effort = 0;
  let slow = 0;
  let gap = 32;
  let drew = false;
  let dirty = false;
  let awake = 0;
  const clock = () => performance.now() / 1000;
  const alive = (dt: number) => {
    const t = clock();
    const all: [Person | null, number][] = [[boss, -9], ...people.map((p, i) => [p, i] as [Person | null, number])];
    for (const [p, i] of all) {
      if (!p) continue;
      let g = 0;
      const at = turnAt > 0 ? people[turnAt] : turnAt === -2 ? boss : null;
      if (at && turnAt !== i && at !== p) {
        g = Math.atan2(at.root.position.x - p.root.position.x, at.root.position.z - p.root.position.z + 0.6) - p.root.rotation.y;
        g = Math.max(-0.7, Math.min(0.7, Math.atan2(Math.sin(g), Math.cos(g)) * 0.7));
      }
      p.wantGaze = g;
      p.update(t, dt, calm);
    }
  };
  const draw = () => renderer.render(scene, cam);
  // As at the poker table: a device that falls behind gets a lighter picture before it gets slow buttons.
  const ease = (ms: number) => {
    slow = ms > 45 ? slow + 1 : Math.max(0, slow - 0.25);
    if (slow < 5 || effort >= 3) return;
    effort++;
    slow = 0;
    lamp.castShadow = false;
    renderer.setPixelRatio(effort === 1 ? Math.min(full, 1.25) : Math.min(full, 0.75));
    draw();
  };
  const loop = (now: number) => {
    raf = 0;
    if (dead) return;
    if (drew) {
      const g = now - last;
      drew = false;
      if (g < 5000) ease(g);
      gap = moving.size ? 0 : Math.max(32, Math.min(g, 1000) * 2);
    }
    if (now - last >= gap && !document.hidden) {
      for (const m of [...moving]) if (m(now)) moving.delete(m);
      if (o.game === 'roulette' && resting && !calm && effort < 2) {
        rotor.rotation.y += Math.min(0.1, (now - last) / 1000) * 0.22;
        restBall();
      }
      alive(Math.min(0.1, (now - last) / 1000));
      last = now;
      drew = true;
      dirty = false;
      draw();
    }
    const busy = moving.size > 0 || ((people.some(Boolean) || o.game === 'roulette') && !calm && (effort < 3 || now < awake));
    if (busy || drew || dirty) raf = requestAnimationFrame(loop);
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
        if (t >= 0) step(t);
        if (t >= 1) done();
        return t >= 1;
      });
      gap = 0;
      wake();
    });
  };

  // --- Where things go --------------------------------------------------------------------------------
  /** Everyone sits across from you, beside the dealer. */
  const seatX = (i: number) => {
    const n = ids.length - 1;
    const x = n <= 2 ? [0, -1.75, 1.75][i]! : [0, -1.42, 1.42, -2.6, 2.6][i]!;
    return x;
  };
  const seatZ = (i: number) => -half.z - 0.5 + (Math.abs(seatX(i)) > 2 ? 0.42 : 0.05);
  const SHOE = pose({ x: half.x * 0.78, y: -half.z * 0.62, z: 0.2, s: 0.7 });
  const spotOf = (hand: string, hands = 1): { x: number; y: number; s: number; step: number } => {
    const k = size.board;
    if (hand === 'dealer') return { x: 0, y: -0.52, s: 1.02 * k, step: 0.8 };
    if (hand === 'player') return { x: -1.12, y: -0.12, s: 1.0 * k, step: 0.92 };
    if (hand === 'banker') return { x: 1.12, y: -0.12, s: 1.0 * k, step: 0.92 };
    const [seat, h] = hand.split('.').map(Number) as [number, number];
    if (seat === 0) {
      const s = (hands > 2 ? 0.95 : hands > 1 ? 1.12 : 1.34) * Math.min(1.25, 0.55 + size.hand * 0.45);
      return { x: (h - (hands - 1) / 2) * (hands > 2 ? 1.3 : 1.75), y: 1.12, s, step: hands > 2 ? 0.34 : hands > 1 ? 0.5 : 0.62 };
    }
    return { x: seatX(seat) * 0.94 + (h - (hands - 1) / 2) * 0.62, y: -1.2, s: hands > 1 ? 0.5 : 0.62, step: 0.42 };
  };
  const cardPose = (p: Place, up: boolean): Pose => {
    const q = spotOf(p.hand, p.hands);
    const step = CARD_W * q.s * (p.count > 5 ? q.step * 0.72 : q.step);
    const t = prop;
    return pose({ x: q.x + (p.index - (p.count - 1) / 2) * step, y: q.y, z: 0.012 + p.index * 0.011 + (Math.sin(t) * CARD_H * q.s) / 2, s: q.s, flip: up ? 1 : 0, tilt: t });
  };
  const chipPose = (i: number): Pose => {
    if (i === 0) return o.game === 'blackjack' ? pose({ x: -1.5, y: 1.05 }) : pose({ x: o.game === 'roulette' ? -2.1 : -1.9, y: 1.2 });
    return pose({ x: seatX(i) * (o.game === 'roulette' && Math.abs(seatX(i)) < 2 ? 1.28 : 0.9) + (o.game === 'blackjack' ? 0.55 : 0), y: o.game === 'baccarat' ? -1.3 : -1.12, s: 0.85 });
  };

  const v3 = new THREE.Vector3();
  const screen = (x: number, y: number, z: number) => {
    v3.set(x, y, z).project(cam);
    return { x: ((v3.x + 1) / 2) * W, y: ((1 - v3.y) / 2) * H };
  };

  const cards = new Map<string, { t: Thing; p: Pose; at: Place; up: boolean }>();
  const stakes = new Map<number, { t: Thing; p: Pose; amount: number }>();
  const slide = (c: { t: Thing; p: Pose }, to: Pose, ms: number, arc = 0) => {
    const from = c.p;
    return tween(ms, (t) => {
      const p = mix(from, to, out(t));
      p.z += Math.sin(Math.PI * out(t)) * arc;
      c.t.place(p);
      if (t === 1) c.p = to;
    });
  };

  const seatCrowd = () => {
    for (const p of [boss, ...people]) if (p) {
      crowd.remove(p.root);
      p.dispose();
    }
    boss = null;
    people = [];
    if (!spec.people) return;
    const add = (id: string, x: number, z: number, k: number) => {
      const p = new Person(id);
      p.root.position.set(x, -0.02, z);
      p.root.scale.setScalar(k);
      p.root.rotation.y = Math.atan2(-x * 0.6, half.z + 1.4);
      p.settle(false);
      crowd.add(p.root);
      return p;
    };
    boss = add(o.dealer, 0, -half.z - 0.5, 1.1);
    people = ids.map((id, i) => {
      if (!id || i === 0) return null;
      const p = add(id, seatX(i), seatZ(i), 1);
      p.mood = moods.get(i) ?? 'calm';
      return p;
    });
    alive(1);
    wake();
  };

  let home = new THREE.Vector3();
  let homeLook = new THREE.Vector3();
  const look = (at: THREE.Vector3, to: THREE.Vector3) => {
    cam.position.copy(at);
    cam.lookAt(to);
    cam.updateMatrixWorld();
  };

  const self: HouseStage = {
    canvas: renderer.domElement,
    get people() {
      return spec.people > 0;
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
    setCardSize(s) {
      size = CARD_SIZES[s];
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
    mood(i, m) {
      if (m) moods.set(i, m);
      else moods.delete(i);
      const p = people[i];
      if (p) p.mood = m ?? 'calm';
      wake();
    },
    signal(i, s) {
      const p = i === -2 ? boss : people[i];
      if (s === 'fold') p?.settle(true);
      else {
        if (s === 'none') p?.settle(false);
        p?.signal(s, clock());
      }
      wake();
    },
    turn(i) {
      turnAt = i;
      people.forEach((p, k) => p?.setTurn(k === i));
      wake();
    },
    resize(w, h) {
      W = Math.max(200, w);
      H = Math.max(140, h);
      renderer.setSize(W, H);
      cam.aspect = W / H;
      const wide = W / H;
      const angle = spec.people ? spec.angle[0] + 0.12 + Math.max(0, 1.3 - wide) * 0.35 : spec.angle[0] + 0.1;
      cam.fov = spec.people ? 40 : 36;
      cam.updateProjectionMatrix();
      prop = Math.max(0, (Math.PI / 2 - angle) * 0.55);
      const reach = ids.length > 3 ? 2.95 : 2.5;
      const top = spec.people ? 62 : 40;
      const headY = spec.people ? 1.86 : 0.3;
      const at = new THREE.Vector3();
      const to = new THREE.Vector3();
      for (let d = 3.4; d < 24; d += 0.1) {
        // Slide the picture until the tallest head sits just under the names.
        let lo = -3;
        let hi = 2.5;
        for (let i = 0; i < 12; i++) {
          const m = (lo + hi) / 2;
          to.set(0, 0, m);
          at.set(0, Math.sin(angle) * d, m + Math.cos(angle) * d);
          look(at, to);
          if (screen(0, headY, -half.z - 0.5).y < top) hi = m;
          else lo = m;
        }
        const side = screen(reach, 0.6, seatZ(ids.length > 3 ? 4 : 2) || -half.z);
        const near = screen(0, 0, half.z + (o.game === 'blackjack' ? 0.28 : 0.05));
        const edge = screen(o.game === 'roulette' ? 1.6 : half.x * 0.8, 0, 0.6);
        if (side.x < W - 22 && near.y < H + 6 && edge.x < W + 6) break;
      }
      home = at.clone();
      homeLook = to.clone();
      seatCrowd();
      for (const [, c] of cards) {
        c.p = cardPose(c.at, c.up);
        c.t.place(c.p);
      }
      for (const [i, c] of stakes) {
        c.p = chipPose(i);
        c.t.place(c.p);
      }
      if (o.game === 'roulette') restBall();
      draw();
      wake();
    },
    async deal(key, card, at) {
      const t = kit.card();
      t.face!(card);
      const c = { t, p: { ...SHOE }, at, up: card >= 0 };
      t.place(c.p);
      cards.set(key, c);
      await slide(c, cardPose(at, c.up), 330, 0.75);
    },
    async arrange(list) {
      await Promise.all(list.map(([k, at]) => {
        const c = cards.get(k);
        if (!c) return;
        c.at = at;
        return slide(c, cardPose(at, c.up), 200);
      }));
    },
    async reveal(key, card) {
      const c = cards.get(key);
      if (!c) return;
      c.t.face!(card);
      c.up = true;
      await slide(c, cardPose(c.at, true), 340, 0.45);
    },
    async sweep() {
      const all = [...cards.values()];
      cards.clear();
      const bin = pose({ x: -half.x * 0.78, y: -half.z * 0.62, z: 0.1, s: 0.6 });
      await Promise.all(all.map((c) => slide(c, bin, 260, 0.2)));
      for (const c of all) c.t.remove();
      for (const p of people) p?.settle(false);
      wake();
    },
    stake(i, amount, unit) {
      const old = stakes.get(i);
      if (!amount) {
        old?.t.remove();
        stakes.delete(i);
        return wake();
      }
      if (old?.amount === amount) return;
      const c = old ?? { t: kit.chips(), p: i === 0 ? { ...chipPose(0), y: half.z + 0.9, z: 0.3 } : { ...chipPose(i), y: seatZ(i) + 0.3, z: 0.4 }, amount };
      c.amount = amount;
      c.t.chips!(amount, unit * 2);
      c.t.place(c.p);
      stakes.set(i, c);
      if (!old) void slide(c, chipPose(i), 240, 0.3);
      wake();
    },
    async settle(i, back, unit) {
      const c = stakes.get(i);
      if (!c) return;
      const won = back > c.amount;
      if (back <= 0) {
        stakes.delete(i);
        await slide(c, pose({ x: 0, y: -half.z * 0.8, z: 0.05, s: 0.7 }), 380, 0.25);
        c.t.remove();
        return wake();
      }
      if (won) {
        const pay = { t: kit.chips(), p: pose({ x: 0, y: -half.z * 0.8, z: 0.05 }) };
        pay.t.chips!(back - c.amount, unit * 2);
        const to = chipPose(i);
        await slide(pay, { ...to, x: to.x + 0.42 }, 420, 0.35);
        await tween(180, () => {});
        pay.t.remove();
      }
      stakes.delete(i);
      const mine = i === 0 ? { ...chipPose(0), y: half.z + 1.2, z: 0.3 } : { ...chipPose(i), y: seatZ(i) + 0.2, z: 0.4 };
      c.t.chips!(back, unit * 2);
      await slide(c, mine, 330, 0.3);
      c.t.remove();
      wake();
    },
    async spin(pocket) {
      resting = false;
      const goal = o.ring.indexOf(pocket) * slice;
      const start = rotor.rotation.y;
      const close = new THREE.Vector3(WHEEL.x, Math.max(3.1, home.y * 0.62), WHEEL.z + home.z * 0.52);
      const eye = new THREE.Vector3(WHEEL.x, 0, WHEEL.z - 0.1);
      const spinT = 5600;
      turnAt = -2;
      await tween(spinT, (t) => {
        // The wheel turns one way and slows; the ball runs the other way, drops, and is carried to its pocket.
        rotor.rotation.y = start + 7.5 * (1 - (1 - t) ** 1.8);
        const fall = Math.max(0, Math.min(1, (t - 0.5) / 0.4));
        const hop = t > 0.62 && t < 0.92 ? Math.abs(Math.sin(((t - 0.62) / 0.3) * Math.PI * 4)) * (0.92 - t) * 0.75 : 0;
        const jitter = t > 0.62 && t < 0.92 ? Math.sin(((t - 0.62) / 0.3) * Math.PI * 5) * (0.92 - t) * 1.6 : 0;
        const run = t < 0.92 ? TAU * 11 * (1 - t / 0.92) ** 2.1 : 0;
        relative = goal + run + jitter;
        const r = 1.31 - fall ** 1.6 * (1.31 - 0.655);
        const y = 0.3 - Math.min(1, fall * 1.15) ** 1.4 * 0.185 + hop;
        placeBall(relative - rotor.rotation.y, r, y);
        const z = Math.min(1, t / 0.16) * (1 - Math.max(0, (t - 0.94) / 0.06) * 0);
        const k = z * z * (3 - 2 * z);
        look(new THREE.Vector3().lerpVectors(home, close, k * 0.85), new THREE.Vector3().lerpVectors(homeLook, eye, k * 0.85));
      });
      relative = goal;
      resting = true;
      restBall();
      await tween(700, () => {});
      const from = cam.position.clone();
      await tween(420, (t) => {
        const k = t * t * (3 - 2 * t);
        look(new THREE.Vector3().lerpVectors(from, home, k), new THREE.Vector3().lerpVectors(eye.clone().lerp(homeLook, 0.15), homeLook, k));
      });
      look(home, homeLook);
      turnAt = -1;
      wake();
    },
    async roll(a, b, from) {
      const x0 = from === 0 ? 0.6 : seatX(from) * 0.8;
      const z0 = from === 0 ? half.z + 0.8 : -half.z + 0.1;
      const wall = from === 0 ? -half.z + 0.25 : half.z - 0.25;
      await Promise.all(dice.map((d, i) => {
        const end = { x: (i ? 0.42 : -0.42) + (Math.random() - 0.5) * 0.35, z: 0.5 + (Math.random() - 0.5) * 0.4 };
        const face = UPS[i ? b : a]!.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * TAU));
        const axis = new THREE.Vector3(from === 0 ? -1 : 1, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.9).normalize();
        const hit = { x: x0 * 0.4 + end.x * 0.6, z: wall };
        return tween(1250 + i * 130, (t) => {
          const u = t < 0.42 ? t / 0.42 : (t - 0.42) / 0.58;
          const p = t < 0.42 ? { x: x0 + (hit.x - x0) * u, z: z0 + (hit.z - z0) * u } : { x: hit.x + (end.x - hit.x) * out(u), z: hit.z + (end.z - hit.z) * out(u) };
          const up = t < 0.42 ? Math.sin(Math.PI * u) * 0.75 : Math.abs(Math.sin(u * Math.PI * 2.5)) * 0.42 * (1 - u) ** 1.5;
          d.position.set(p.x + (i ? 0.02 : -0.02), 0.17 + up, p.z);
          d.quaternion.setFromAxisAngle(axis, (1 - out(Math.min(1, t * 1.06))) * 17).multiply(face);
        });
      }));
      await tween(260, () => {});
    },
    point(p) {
      const i = p ? [4, 5, 6, 8, 9, 10].indexOf(p) : -1;
      puck.children[0]!.visible = !!p;
      puck.children[1]!.visible = !p;
      puck.position.set(p ? -2.05 + i * 0.82 : -2.72, 0.03, p ? -0.98 : -0.75);
      wake();
    },
    plate: (i) => (spec.people ? screen(seatX(i), 1.66, seatZ(i)) : screen(seatX(i), 0.2, -half.z - 0.25)),
    dealer: () => (spec.people ? screen(0, 1.84, -half.z - 0.5) : screen(0, 0.2, -half.z - 0.25)),
    spot(hand, hands) {
      const q = spotOf(hand, hands);
      return screen(q.x, 0.1, q.y + (CARD_H * q.s) / 2);
    },
    chipsAt: (i) => {
      const p = chipPose(i);
      return screen(p.x, 0.1, p.y);
    },
    render: draw,
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
  build();
  return self;
}
