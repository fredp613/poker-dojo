import * as THREE from 'three';
import type { Mood } from '../core/mind';
import type { Signal } from './looks';

/** Cartoon players built from simple shapes, so there are no models to download. */
interface Look {
  skin: string;
  hair: string;
  style: 'short' | 'curly' | 'bob' | 'long' | 'tail' | 'buns' | 'quiff' | 'spiky' | 'sides';
  shirt: string;
  trim: string;
  beard?: boolean;
  glasses?: boolean;
}

const LOOKS: Record<string, Look> = {
  dot: { skin: '#a9714b', hair: '#2a1a16', style: 'curly', shirt: '#e8b13c', trim: '#fbf7ee' },
  remy: { skin: '#f0c3a0', hair: '#6b3f22', style: 'quiff', shirt: '#4f8fc4', trim: '#23405c' },
  sunny: { skin: '#e9b088', hair: '#c4552d', style: 'tail', shirt: '#e4694c', trim: '#fbf7ee' },
  walt: { skin: '#f3cfb4', hair: '#d9d5cd', style: 'sides', shirt: '#5f8f6a', trim: '#e9e4da', glasses: true },
  noor: { skin: '#c98f63', hair: '#1d1520', style: 'long', shirt: '#8d6cc4', trim: '#f3c14b' },
  gus: { skin: '#eab692', hair: '#7a4a25', style: 'short', shirt: '#b23a48', trim: '#33211b', beard: true },
  ines: { skin: '#d9a273', hair: '#38231b', style: 'bob', shirt: '#2f9f91', trim: '#fbf7ee' },
  kofi: { skin: '#6f452e', hair: '#17110f', style: 'curly', shirt: '#f08a4b', trim: '#2b1e3f' },
  bea: { skin: '#f1c8a8', hair: '#2b1e3f', style: 'buns', shirt: '#f3a9c0', trim: '#7b3f61' },
  ada: { skin: '#8a5a3c', hair: '#1c1512', style: 'bob', shirt: '#22202a', trim: '#f6c650' },
  milo: { skin: '#edc09c', hair: '#4a2f1e', style: 'quiff', shirt: '#22202a', trim: '#c8323a', glasses: true },
  rosa: { skin: '#d39a6d', hair: '#5a1f1a', style: 'tail', shirt: '#22202a', trim: '#7fd0ae' },
  quincy: { skin: '#5f3b28', hair: '#d9d5cd', style: 'sides', shirt: '#22202a', trim: '#fbf7ee', beard: true },
  lars: { skin: '#f5d3bd', hair: '#e6c56b', style: 'spiky', shirt: '#46607c', trim: '#c9d8e4' },
};

const ramp = (() => {
  const t = new THREE.DataTexture(new Uint8Array([150, 205, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();
const INK = new THREE.MeshBasicMaterial({ color: 0x1a1024, side: THREE.BackSide });
const sphere = new THREE.SphereGeometry(1, 28, 20);

export class Person {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private hands: THREE.Group[] = [];
  private arms: { upper: THREE.Mesh; lower: THREE.Mesh; side: number }[] = [];
  private lids: THREE.Mesh[] = [];
  private brows: THREE.Mesh[] = [];
  private mouth: THREE.Mesh;
  private mats: { m: THREE.MeshToonMaterial; base: THREE.Color }[] = [];
  private doing: { kind: Signal; at: number } = { kind: 'none', at: -99 };
  private folded = 0;
  private wantFolded = 0;
  private lean = 0;
  private turn = false;
  private seed = Math.random() * 10;
  private gaze = 0;
  wantGaze = 0;
  mood: Mood = 'calm';
  /** Expression, eased from one mood to the next: smile, brow, lids, slump, jitter, tilt. */
  private feel = [0, 0, 0, 0, 0, 0];

  constructor(id: string) {
    const k = LOOKS[id] ?? LOOKS.remy!;
    const mat = (c: string) => {
      const m = new THREE.MeshToonMaterial({ color: c, gradientMap: ramp });
      this.mats.push({ m, base: new THREE.Color(c) });
      return m;
    };
    const skin = mat(k.skin);
    const hair = mat(k.hair);
    const shirt = mat(k.shirt);
    const trim = mat(k.trim);
    const white = mat('#ffffff');
    const ink = new THREE.MeshBasicMaterial({ color: 0x1a1024 });

    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number], s: [number, number, number] | number = 1, outline = 0) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(...p);
      if (typeof s === 'number') mesh.scale.setScalar(s);
      else mesh.scale.set(...s);
      mesh.castShadow = outline > 0;
      if (outline) {
        const o = new THREE.Mesh(geo, INK);
        const sc = mesh.scale;
        o.scale.set(1 + outline / sc.x, 1 + outline / sc.y, 1 + outline / sc.z);
        mesh.add(o);
      }
      parent.add(mesh);
      return mesh;
    };

    // Chair back, body and collar
    add(this.root, new THREE.CapsuleGeometry(0.42, 0.5, 6, 18), mat('#3a2438'), [0, -0.05, -0.42], [1.15, 1, 0.28], 0.02);
    add(this.body, new THREE.CapsuleGeometry(0.36, 0.62, 8, 22), shirt, [0, -0.05, 0], [1.12, 1, 0.82], 0.022);
    add(this.body, new THREE.TorusGeometry(0.17, 0.055, 10, 22), trim, [0, 0.55, 0.02]).rotation.x = Math.PI / 2;
    add(this.body, new THREE.CylinderGeometry(0.11, 0.13, 0.22, 14), skin, [0, 0.62, 0]);

    // Head: big, round, friendly
    this.head.position.y = 1.03;
    add(this.head, sphere, skin, [0, 0, 0], [0.4, 0.42, 0.38], 0.02);
    for (const x of [-1, 1]) {
      add(this.head, sphere, skin, [x * 0.395, -0.03, 0], [0.07, 0.1, 0.06], 0.014);
      add(this.head, sphere, white, [x * 0.145, 0.035, 0.325], [0.088, 0.105, 0.05]);
      const pupil = add(this.head, sphere, ink, [x * 0.138, 0.028, 0.366], [0.044, 0.056, 0.02]);
      pupil.name = 'pupil';
      add(this.head, sphere, white, [x * 0.138 + 0.016, 0.05, 0.383], 0.014);
      this.lids.push(add(this.head, sphere, skin, [x * 0.145, 0.05, 0.328], [0.1, 0.001, 0.062]));
      const brow = add(this.head, new THREE.CapsuleGeometry(0.017, 0.1, 4, 8), hair, [x * 0.15, 0.185, 0.35]);
      brow.rotation.z = Math.PI / 2 + x * -0.12;
      this.brows.push(brow);
    }
    add(this.head, sphere, skin, [0, -0.055, 0.385], [0.05, 0.045, 0.05], 0.008);
    this.mouth = add(this.head, new THREE.TorusGeometry(0.085, 0.015, 8, 18, Math.PI), ink, [0, -0.15, 0.345]);
    this.mouth.rotation.z = Math.PI;
    if (k.beard) {
      const b = add(this.head, new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, Math.PI * 0.58, Math.PI * 0.42), hair, [0, 0.01, 0.02], [0.425, 0.46, 0.41], 0.012);
      b.rotation.x = -0.12;
      this.mouth.position.set(0, -0.15, 0.405);
      (this.mouth.material as THREE.MeshBasicMaterial) = new THREE.MeshBasicMaterial({ color: 0xf5d9c6 });
    }
    if (k.glasses) for (const x of [-1, 1]) {
      add(this.head, new THREE.TorusGeometry(0.115, 0.013, 8, 24), ink, [x * 0.145, 0.035, 0.392]);
      add(this.head, new THREE.CapsuleGeometry(0.011, 0.26, 3, 6), ink, [x * 0.33, 0.05, 0.24]).rotation.set(Math.PI / 2, 0, x * -0.42);
    }
    this.hair(k, hair, add);

    for (const x of [-1, 1]) {
      const hand = new THREE.Group();
      add(hand, sphere, skin, [0, 0, 0], [0.1, 0.07, 0.12], 0.014);
      add(hand, new THREE.CylinderGeometry(0.085, 0.085, 0.07, 14), trim, [0, 0.01, -0.12]).rotation.x = Math.PI / 2;
      this.hands.push(hand);
      this.root.add(hand);
      const limb = () => {
        const m = add(this.root, new THREE.CylinderGeometry(0.095, 0.095, 1, 14), shirt, [0, 0, 0], 1, 0);
        m.castShadow = true;
        return m;
      };
      this.arms.push({ upper: limb(), lower: limb(), side: x });
      add(this.body, sphere, shirt, [x * 0.38, 0.3, 0], 0.135, 0.018);
    }
    this.body.add(this.head);
    this.root.add(this.body);
  }

  private hair(k: Look, m: THREE.Material, add: (p: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, at: [number, number, number], s?: [number, number, number] | number, o?: number) => THREE.Mesh) {
    const H = this.head;
    const cap = (s = 1, theta = 0.5, back = 0.42) => {
      const c = add(H, new THREE.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI * theta), m, [0, 0.02, -0.02], [0.435 * s, 0.455 * s, 0.42 * s], 0.014);
      c.rotation.x = -back;
    };
    const ball = (x: number, y: number, z: number, r: number) => add(H, sphere, m, [x, y, z], r, 0.014);
    if (k.style === 'sides') {
      for (const x of [-1, 1]) for (const [y, z] of [[0.02, -0.12], [0.12, -0.1], [-0.06, -0.2]] as const) ball(x * 0.35, y, z, 0.12);
      for (const x of [-0.15, 0, 0.15]) ball(x, 0.02, -0.34, 0.13);
      return;
    }
    cap(1, k.style === 'bob' || k.style === 'long' ? 0.53 : 0.5, k.style === 'short' ? 0.5 : 0.4);
    switch (k.style) {
      case 'curly':
        for (const [x, y, z] of [[0, 0.44, 0.02], [0.2, 0.39, 0.1], [-0.2, 0.39, 0.1], [0.33, 0.25, 0.02], [-0.33, 0.25, 0.02], [0.2, 0.38, -0.16], [-0.2, 0.38, -0.16], [0, 0.32, 0.25], [0.36, 0.1, -0.12], [-0.36, 0.1, -0.12], [0, 0.3, -0.3], [0.25, 0.16, -0.3], [-0.25, 0.16, -0.3]] as const) ball(x, y, z, 0.145);
        break;
      case 'quiff':
        for (const [x, y, z, r] of [[0.02, 0.4, 0.2, 0.17], [-0.15, 0.38, 0.17, 0.14], [0.17, 0.41, 0.14, 0.15]] as const) ball(x, y, z, r);
        break;
      case 'bob':
        for (const x of [-1, 1]) add(H, new THREE.CapsuleGeometry(0.12, 0.3, 6, 14), m, [x * 0.36, -0.12, -0.02], 1, 0.014);
        add(H, sphere, m, [0, -0.1, -0.22], [0.38, 0.32, 0.22], 0.014);
        break;
      case 'long':
        for (const x of [-1, 1]) add(H, new THREE.CapsuleGeometry(0.11, 0.62, 6, 14), m, [x * 0.36, -0.26, -0.05], 1, 0.014);
        add(H, new THREE.CapsuleGeometry(0.33, 0.5, 6, 18), m, [0, -0.25, -0.24], [1, 1, 0.55], 0.014);
        break;
      case 'tail':
        ball(0, 0.34, -0.3, 0.13);
        add(H, new THREE.CapsuleGeometry(0.11, 0.42, 6, 14), m, [0.12, 0.02, -0.46], 1, 0.014).rotation.z = 0.35;
        break;
      case 'buns':
        for (const x of [-1, 1]) ball(x * 0.31, 0.39, -0.05, 0.175);
        break;
      case 'spiky':
        for (const [x, z, r] of [[0, 0.12, 0], [0.18, 0.06, -0.35], [-0.18, 0.06, 0.35], [0.1, -0.14, -0.2], [-0.1, -0.14, 0.2]] as const) add(H, new THREE.ConeGeometry(0.12, 0.3, 10), m, [x, 0.46, z], 1, 0.012).rotation.set(0.25, 0, r);
        break;
      default:
    }
  }

  signal(kind: Signal, now: number) {
    if (kind === 'none') {
      this.wantFolded = 0;
      return;
    }
    this.doing = { kind, at: now };
    if (kind === 'fold') this.wantFolded = 1;
  }
  setTurn(on: boolean) {
    this.turn = on;
  }
  /** Skip straight to a resting pose, for loading and stepping through replays. */
  settle(folded: boolean) {
    this.wantFolded = this.folded = folded ? 1 : 0;
    this.doing.at = -99;
  }

  update(t: number, dt: number, still: boolean) {
    const k = still ? 1 : 1 - Math.exp(-dt * 6);
    this.folded += (this.wantFolded - this.folded) * k;
    this.lean += ((this.turn ? 0.13 : 0) - this.lean) * k;
    this.gaze += (this.wantGaze - this.gaze) * k * 0.6;
    const p = t + this.seed;
    const want = FACES[this.mood];
    this.feel = this.feel.map((x, i) => x + (want[i]! - x) * k * 0.4);
    const [joy, brow, heavy, slump, jitter, tilt] = this.feel as [number, number, number, number, number, number];
    const calmBody = still ? 0 : 1 - this.folded * 0.5;
    const tremble = Math.sin(p * 31) * 0.006 * jitter * calmBody;
    const glance = this.mood === 'fidgety' || this.mood === 'nervous' || this.mood === 'strange' ? Math.sin(p * 1.9) * Math.sin(p * 0.73) * 0.55 * jitter * calmBody : 0;
    const tap = this.mood === 'fidgety' || this.mood === 'frustrated' ? Math.max(0, Math.sin(p * 11)) * 0.05 * jitter * calmBody : 0;
    const nodOff = this.mood === 'tired' && !still ? Math.max(0, Math.sin(p * 0.55)) ** 6 * 0.3 : 0;
    const chat = this.mood === 'talkative' && !still ? Math.max(0, Math.sin(p * 9) * Math.sin(p * 1.1)) : 0;
    const breathe = still ? 0 : Math.sin(p * 1.7) * 0.012;
    const age = t - this.doing.at;
    const live = (d: number) => (age >= 0 && age < d ? Math.sin((Math.PI * age) / d) : 0);
    const kind = this.doing.kind;
    const push = kind === 'raise' ? live(0.9) : kind === 'allin' ? live(1.3) : kind === 'call' ? live(0.7) * 0.6 : 0;
    const both = kind === 'allin' ? push : 0;
    const knock = kind === 'check' && age >= 0 && age < 0.6 ? Math.abs(Math.sin(age * 10.5)) * (1 - age / 0.6) : 0;
    const cheer = kind === 'win' && age < 2.2 ? Math.min(1, age * 4) * Math.min(1, (2.2 - age) * 3) : 0;
    const bounce = cheer ? Math.abs(Math.sin(age * 8)) * 0.07 * cheer : 0;
    const shake = kind === 'fold' && age >= 0 && age < 0.8 ? Math.sin(age * 16) * 0.22 * (1 - age / 0.8) : 0;
    const nod = kind === 'call' ? live(0.5) * 0.22 : 0;

    this.body.position.set(tremble, breathe + bounce - this.folded * 0.07 - slump * 0.05, 0);
    this.body.rotation.x = this.lean + push * 0.17 - this.folded * 0.17 + slump * 0.09;
    this.head.rotation.set(nod - this.lean * 0.7 - push * 0.1 + this.folded * 0.3 + slump * 0.16 + nodOff, this.gaze * (1 - this.folded * 0.5) + shake + glance, tilt * 0.3 + (still ? 0 : Math.sin(p * 0.6) * 0.035));

    const blink = !still && p % 3.7 < 0.13 ? 1 : 0;
    const lid = Math.max(blink, this.folded * 0.55, heavy, nodOff * 3);
    for (const l of this.lids) {
      l.scale.y = Math.max(0.001, 0.112 * lid);
      l.position.y = 0.035 + 0.105 * (1 - lid) * (lid > 0 ? 1 : 0);
    }
    const fierce = kind === 'raise' || kind === 'allin' ? Math.min(1, Math.max(0, 1 - (age - 2.5))) : 0;
    this.brows.forEach((b, i) => {
      const x = i ? 1 : -1;
      b.rotation.z = Math.PI / 2 + x * (-0.12 + (age < 3.5 ? fierce : 0) * 0.5 - this.folded * 0.35 * (1 - Math.abs(brow)) + brow * 0.5);
      b.position.y = 0.185 + (this.turn ? 0.02 : 0) + cheer * 0.03;
    });
    const smile = cheer ? 1.35 : this.folded > 0.5 ? 0.7 : 1 + Math.max(0, joy) * 0.3;
    const curve = cheer ? 1.4 : joy < 0 ? 0.35 + joy * 1.15 : (this.folded > 0.5 ? -0.55 : 0.7) + joy * 0.55;
    this.mouth.scale.set(smile, Math.abs(curve) < 0.12 ? 0.12 : curve + chat * 0.8, 1);

    this.hands.forEach((h, i) => {
      const x = i ? 1 : -1;
      const f = i ? Math.max(push, both) : both;
      const rest = 0.62 - this.folded * 0.34;
      h.position.set(x * (0.34 - f * 0.12 + cheer * 0.18), 0.1 + (i ? knock * 0.13 + tap : 0) + cheer * 1.25 + bounce - this.folded * 0.1, rest + f * 0.55 - cheer * 0.45);
      const arm = this.arms[i]!;
      const s = new THREE.Vector3(x * 0.4, 0.3 + this.body.position.y, this.body.rotation.x * 0.3);
      const e = new THREE.Vector3(x * 0.52, (s.y + h.position.y) / 2 - 0.13 + cheer * 0.1, (s.z + h.position.z) / 2);
      link(arm.upper, s, e);
      link(arm.lower, e, h.position);
    });
    // Folded players lose their colour, so who is still in reads from across the room.
    for (const { m, base } of this.mats) {
      const g = (base.r + base.g + base.b) / 3;
      const f = this.folded * 0.78;
      m.color.setRGB((base.r + (g - base.r) * f) * (1 - f * 0.55), (base.g + (g - base.g) * f) * (1 - f * 0.55), (base.b + (g - base.b) * f) * (1 - f * 0.48));
    }
  }

  dispose() {
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry !== sphere) o.geometry.dispose();
    });
    for (const { m } of this.mats) m.dispose();
  }
}

const FACES: Record<Mood, [smile: number, brow: number, lids: number, slump: number, jitter: number, tilt: number]> = {
  calm: [0, 0, 0, 0, 0, 0], focused: [-0.25, 0.35, 0.22, 0.15, 0, 0], happy: [1, -0.25, 0, 0, 0, 0.1], talkative: [0.7, -0.2, 0, 0, 0.2, -0.12],
  sad: [-1, -0.8, 0.35, 0.8, 0, 0.15], angry: [-0.9, 1, 0.12, 0.2, 0.5, 0], nervous: [-0.45, -0.7, 0, 0.25, 1, 0], frustrated: [-0.7, 0.6, 0.15, 0.35, 0.7, -0.1],
  fidgety: [-0.1, -0.1, 0, 0, 1, 0.1], tired: [-0.3, -0.35, 0.62, 0.9, 0, 0.2], strange: [0.5, -0.5, 0, 0, 0.6, 0.75],
};
const UP = new THREE.Vector3(0, 1, 0);
const dir = new THREE.Vector3();
function link(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  dir.subVectors(b, a);
  const len = dir.length();
  m.position.addVectors(a, b).multiplyScalar(0.5);
  m.scale.set(1, len, 1);
  m.quaternion.setFromUnitVectors(UP, dir.divideScalar(len));
}
