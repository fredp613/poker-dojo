import * as THREE from 'three';
import { ATLAS, BACK, type DeckStyle, deckUrl, frameOf } from './atlas';
import type { Mood } from '../core/mind';
import { CARD_SIZES, type CardSize, type DesignId, designById, type Signal, SIGNAL_COLOR, type ViewId, viewById } from './looks';
import { Person } from './people';
import { breakChips, CHIP_COLORS, type Layout, type Pose, pose, seatAngle, type Stage, type Thing } from './pose';
import { chipFace, feltTexture } from './textures';

const CARD_W = 0.62;
const CARD_H = CARD_W * 1.4;
const CHIP_R = 0.17;
const CHIP_H = 0.055;

/** Fetch a file and report how much of it has arrived. */
async function download(url: string, progress: (share: number) => void): Promise<Blob> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load ${url}`);
  const size = Number(r.headers.get('content-length')) || 380_000;
  if (!r.body) return r.blob();
  const reader = r.body.getReader();
  const parts: BlobPart[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value as BlobPart);
    got += value.length;
    progress(Math.min(1, got / size));
  }
  return new Blob(parts, { type: 'image/webp' });
}

/** Lit felt, a padded rail, cards that turn over in the air and, up close, the players themselves. */
export async function createStage3D(deck: DeckStyle, view: ViewId, designId: DesignId, cardSize: CardSize, progress: (share: number) => void = () => {}): Promise<Stage> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xfff1dc, 0x3a2b57, 1.5));
  const lamp = new THREE.SpotLight(0xfff0d2, 190, 30, 0.75, 0.75, 2);
  lamp.position.set(0, 9.5, -0.8);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.02;
  scene.add(lamp, lamp.target);
  // Soft light from the player's side, so faces across the table are never in shadow.
  const fill = new THREE.DirectionalLight(0xffe9d0, 1.1);
  fill.position.set(0, 4, 8);
  scene.add(fill);

  const art = URL.createObjectURL(await download(deckUrl(deck), progress));
  const tex = await new THREE.TextureLoader().loadAsync(art).finally(() => URL.revokeObjectURL(art));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const sheetW = ATLAS.cw * ATLAS.cols;
  const sheetH = ATLAS.ch * ATLAS.rows;
  const faceGeo = new Map<number, THREE.PlaneGeometry>();
  const geoFor = (i: number) => {
    let g = faceGeo.get(i);
    if (!g) {
      g = new THREE.PlaneGeometry(CARD_W, CARD_H);
      const f = frameOf(i);
      const u0 = f.x / sheetW, u1 = (f.x + ATLAS.cw) / sheetW, v1 = 1 - f.y / sheetH, v0 = 1 - (f.y + ATLAS.ch) / sheetH;
      g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v1, u1, v1, u0, v0, u1, v0], 2));
      faceGeo.set(i, g);
    }
    return g;
  };
  const cardMat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.6, metalness: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.6 });
  const chipGeo = new THREE.CylinderGeometry(CHIP_R, CHIP_R, CHIP_H, 28);
  const chipMats = CHIP_COLORS.map((c) => {
    const top = new THREE.CanvasTexture(chipFace(c.base, c.spot, 128));
    top.colorSpace = THREE.SRGBColorSpace;
    const edge = document.createElement('canvas');
    edge.width = 192;
    edge.height = 8;
    const x = edge.getContext('2d')!;
    x.fillStyle = c.base;
    x.fillRect(0, 0, 192, 8);
    x.fillStyle = c.spot;
    for (let i = 0; i < 6; i++) x.fillRect(i * 32 + 10, 0, 12, 8);
    const side = new THREE.CanvasTexture(edge);
    side.colorSpace = THREE.SRGBColorSpace;
    const cap = new THREE.MeshStandardMaterial({ map: top, roughness: 0.45 });
    return [new THREE.MeshStandardMaterial({ map: side, roughness: 0.5 }), cap, cap];
  });

  const tableGroup = new THREE.Group();
  const crowd = new THREE.Group();
  scene.add(tableGroup, crowd);
  let heroPx = 80;
  let sizes = CARD_SIZES[cardSize];
  const moods = new Map<number, Mood>();
  let spec = viewById(view);
  let design = designById(designId);
  let n = 6;
  let back = 0;
  let W = 1;
  let H = 1;
  let half = { x: 2.35, z: 3.3 };
  let tall = true;
  const cards = new Set<{ refresh(): void }>();
  const anchors: THREE.Vector3[] = [];
  let ids: (string | null)[] = [];
  let people: (Person | null)[] = [];
  const signals = new Map<number, Signal>();
  let turnAt = -1;

  // Coloured glow on the felt in front of each seat.
  const glowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(64, 64, 20, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,.55)');
    g.addColorStop(0.55, 'rgba(255,255,255,.35)');
    g.addColorStop(0.72, 'rgba(255,255,255,.95)');
    g.addColorStop(0.82, 'rgba(255,255,255,.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const glows = Array.from({ length: 6 }, () => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, toneMapped: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.006;
    m.visible = false;
    scene.add(m);
    return m;
  });

  const stadium = (grow: number) => {
    const s = new THREE.Shape();
    const a = half.x + grow;
    const b = half.z + grow;
    const r = Math.min(a, b) * 0.98;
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

  const buildTable = () => {
    for (const m of [...tableGroup.children] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]) {
      m.geometry.dispose();
      m.material.map?.dispose();
      m.material.dispose();
      tableGroup.remove(m);
    }
    const flat = (g: THREE.BufferGeometry, m: THREE.Material, y = 0) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = y;
      tableGroup.add(mesh);
      return mesh;
    };
    const felt = new THREE.CanvasTexture(feltTexture(1024, Math.round((1024 * half.z) / half.x / 2) * 2, design));
    felt.colorSpace = THREE.SRGBColorSpace;
    felt.anisotropy = 4;
    const fg = new THREE.ShapeGeometry(stadium(0), 32);
    const p = fg.attributes.position!;
    const uv = fg.attributes.uv!;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (half.x * 2) + 0.5, p.getY(i) / (half.z * 2) + 0.5);
    flat(fg, new THREE.MeshStandardMaterial({ map: felt, roughness: 0.95 })).receiveShadow = true;
    const line = new THREE.Shape(stadium(-0.62).getPoints(32));
    line.holes.push(new THREE.Path(stadium(-0.65).getPoints(32)));
    flat(new THREE.ShapeGeometry(line), new THREE.MeshStandardMaterial({ color: design.line, transparent: true, opacity: 0.5, roughness: 1 }), 0.004);
    const railShape = new THREE.Shape(stadium(0.34).getPoints(40));
    railShape.holes.push(new THREE.Path(stadium(0.03).getPoints(40)));
    const rail = flat(
      new THREE.ExtrudeGeometry(railShape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.09, bevelSegments: 5, curveSegments: 32 }),
      new THREE.MeshStandardMaterial({ color: design.rail, roughness: 0.48 }), -0.1);
    rail.castShadow = rail.receiveShadow = true;
    if (spec.people) {
      // Seen from the side, the table needs a skirt and a floor to stand on.
      flat(new THREE.ExtrudeGeometry(stadium(0.2), { depth: 0.42, bevelEnabled: false, curveSegments: 24 }), new THREE.MeshStandardMaterial({ color: new THREE.Color(design.rail).multiplyScalar(0.45), roughness: 0.8 }), -0.5);
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      const x = c.getContext('2d')!;
      const g = x.createRadialGradient(128, 128, 20, 128, 128, 128);
      g.addColorStop(0, design.room[0]);
      g.addColorStop(0.5, `${design.room[0]}aa`);
      g.addColorStop(1, `${design.room[1]}00`);
      x.fillStyle = g;
      x.fillRect(0, 0, 256, 256);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      flat(new THREE.CircleGeometry(9, 40), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }) as unknown as THREE.MeshStandardMaterial, -1.5);
    }
  };

  /** With people at the table, everyone sits across from you, as they do in your line of sight. */
  const angleOf = (seat: number) => {
    if (!spec.people || seat === 0) return seatAngle(seat, n);
    if (n === 2) return Math.PI * 1.5;
    const span = [0, 0, 0, 80, 118, 146, 168][n]! * (Math.PI / 180);
    return Math.PI * 1.5 - span / 2 + ((seat - 1) * span) / (n - 2);
  };
  const at = (seat: number, k: number, off = 0) => {
    const a = angleOf(seat);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const p = 0.8;
    return { x: Math.sign(c) * Math.abs(c) ** p * (half.x * k + off), z: Math.sign(s) * Math.abs(s) ** p * (half.z * k + off) };
  };

  const v3 = new THREE.Vector3();
  const toScreen = (x: number, y: number, z: number) => {
    v3.set(x, y, z).project(cam);
    return { x: ((v3.x + 1) / 2) * W, y: ((1 - v3.y) / 2) * H };
  };

  const seatCrowd = () => {
    for (const p of people) if (p) {
      crowd.remove(p.root);
      p.dispose();
    }
    people = spec.people ? ids.map((id, i) => (id && i > 0 ? new Person(id) : null)) : [];
    people.forEach((p, i) => {
      if (!p) return;
      const q = at(i, 1, 0.62 * spec.people);
      p.root.position.set(q.x, -0.02, q.z);
      p.root.scale.setScalar(spec.people);
      // Face a point near the player, not the exact centre, so we see faces and not profiles.
      p.root.rotation.y = Math.atan2(-q.x * 0.72, half.z * 0.75 - q.z);
      p.settle(signals.get(i) === 'fold');
      p.setTurn(turnAt === i);
      p.mood = moods.get(i) ?? 'calm';
      crowd.add(p.root);
    });
    run();
  };

  const paintGlow = () => {
    glows.forEach((m, i) => {
      const s = signals.get(i) ?? 'none';
      const lit = s === 'raise' || s === 'allin' || s === 'call' || s === 'win';
      const on = i < n && (lit || turnAt === i);
      m.visible = on;
      if (!on || !stage.layout) return;
      const b = stage.layout.bet(i);
      m.position.set(b.x, 0.006, b.y);
      m.scale.setScalar(s === 'raise' || s === 'allin' ? 1.05 : 0.78);
      m.material.color.set(lit ? SIGNAL_COLOR[s] : '#ffffff');
      m.material.opacity = lit ? 0.95 : 0.4;
    });
  };

  // People breathe and blink, so they need frames of their own. Capped to save battery.
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0;
  let last = 0;
  let dead = false;
  const clock = () => performance.now() / 1000;
  const pose3 = (dt: number) => {
    const t = clock();
    people.forEach((p, i) => {
      if (!p) return;
      // Watch whoever is acting.
      let g = 0;
      if (turnAt > 0 && turnAt !== i && people[turnAt]) {
        const a = p.root.position;
        const b = people[turnAt]!.root.position;
        g = Math.atan2(b.x - a.x, b.z - a.z) - p.root.rotation.y;
        g = Math.max(-0.75, Math.min(0.75, Math.atan2(Math.sin(g), Math.cos(g)) * 0.7));
      }
      p.wantGaze = g;
      p.update(t, dt, calm);
    });
  };
  // Slow devices get a lighter picture, and drawing never takes more than about half the time,
  // so buttons stay quick. Steps: full, no shadows at normal sharpness, softer, then people move only when they act.
  let effort = 0;
  let slowFrames = 0;
  let wait = 32;
  let drew = false;
  let awakeUntil = 0;
  const ease = (ms: number) => {
    slowFrames = ms > 45 ? slowFrames + 1 : Math.max(0, slowFrames - 0.25);
    if (slowFrames < 5 || effort >= 3) return;
    effort++;
    slowFrames = 0;
    lamp.castShadow = false;
    const full = Math.min(2, devicePixelRatio || 1);
    renderer.setPixelRatio(effort === 1 ? Math.min(full, 1.25) : Math.min(full, 0.75));
    renderer.render(scene, cam); // resizing clears the canvas
  };
  const loop = (now: number) => {
    raf = 0;
    if (dead || !people.some(Boolean)) return;
    // Drawing is handed to the graphics chip, so its real cost shows in how late the next frame comes.
    if (drew) {
      const gap = now - last;
      drew = false;
      if (gap < 5000) ease(gap);
      wait = Math.max(32, Math.min(gap, 1000) * 2);
    }
    if (now - last >= wait && !document.hidden) {
      pose3(Math.min(0.1, (now - last) / 1000));
      last = now;
      drew = true;
      renderer.render(scene, cam);
    }
    if (effort >= 3 && now > awakeUntil && !drew) return; // next action wakes them
    raf = requestAnimationFrame(loop);
  };
  const wake = () => {
    awakeUntil = performance.now() + 1500;
    if (!calm && !raf && !dead && people.some(Boolean)) raf = requestAnimationFrame(loop);
  };
  const run = () => {
    if (!people.some(Boolean)) return;
    pose3(1);
    if (!calm && !raf) raf = requestAnimationFrame(loop);
  };

  const stage: Stage = {
    canvas: renderer.domElement,
    get people() {
      return spec.people > 0;
    },
    get heroTop() {
      return H - heroPx * 1.4 - 12;
    },
    get heroWidth() {
      return heroPx;
    },
    layout: null as unknown as Layout,
    setView(v) {
      spec = viewById(v);
    },
    setDesign(d) {
      design = designById(d);
      buildTable();
      stage.render();
    },
    setCardSize(s) {
      sizes = CARD_SIZES[s];
    },
    mood(i, m) {
      if (m) moods.set(i, m);
      else moods.delete(i);
      const p = people[i];
      if (!p) return;
      p.mood = m ?? 'calm';
      if (calm) pose3(1);
      else wake();
    },
    seatPeople(list) {
      if (list.join() === ids.join()) return;
      ids = list;
      seatCrowd();
    },
    signal(i, s, quiet = false) {
      if (s === 'none') signals.delete(i);
      else signals.set(i, s);
      const p = people[i];
      if (p) {
        if (quiet) p.settle(s === 'fold');
        else p.signal(s, clock());
        if (calm) pose3(1);
        else wake();
      }
      paintGlow();
    },
    turn(i) {
      turnAt = i;
      people.forEach((p, k) => p?.setTurn(k === i));
      if (calm) pose3(1);
      paintGlow();
    },
    resize(w, h, seats, hole) {
      W = Math.max(200, w);
      H = Math.max(200, h);
      n = seats;
      renderer.setSize(W, H);
      cam.aspect = W / H;
      tall = H > W * 0.82;
      half = { ...(tall ? spec.tall : spec.wide) };
      // More room, as with the small panel, goes to the table: deeper felt and a slightly higher camera.
      const room = tall ? Math.max(-0.1, Math.min(0.5, H / W - 0.92)) : 0;
      half.z *= 1 + room * (spec.people ? 1.25 : 0.5);
      const ring = !spec.people;
      buildTable();
      for (let i = 0; i < 6; i++) {
        const p = at(i, 1, ring ? 0.2 : 0.62 * spec.people);
        anchors[i] = new THREE.Vector3(p.x, ring || i === 0 ? 0.25 : 1.62 * spec.people, p.z);
      }
      // Pull the camera back until every seat fits, whatever the screen shape.
      const angle = spec.angle[tall ? 0 : 1] + (spec.people ? room * 0.75 : 0);
      cam.fov = spec.fov[tall ? 0 : 1];
      cam.updateProjectionMatrix();
      const look = new THREE.Vector3(0, 0, ring ? 0.34 : 0);
      const mx = ring ? (tall ? 40 : 60) : tall ? 40 : 90;
      const top = ring ? 46 : 66;
      const px = Math.min((tall ? (ring ? 94 : 88) : ring ? 100 : 94) * sizes.hand, (W * 0.92) / (1 + (hole - 1) * (hole > 5 ? 0.56 : hole > 2 ? 0.7 : 0.66)), H * 0.25 * Math.max(1, sizes.hand * 0.92));
      heroPx = px;
      const aim = (d: number, y: number) => {
        look.y = y;
        cam.position.set(0, y + Math.sin(angle) * d, look.z + Math.cos(angle) * d);
        cam.lookAt(look);
        cam.updateMatrixWorld();
      };
      for (let d = 3; d < 26; d += 0.1) {
        aim(d, 0);
        if (!ring) {
          // Slide the picture up until the tallest head sits just under the top edge.
          let lo = -4;
          let hi = 3;
          for (let i = 0; i < 14; i++) {
            const mid = (lo + hi) / 2;
            aim(d, mid);
            const head = Math.min(...anchors.slice(1, n).map((a) => toScreen(a.x, a.y, a.z).y));
            if (head < top + 1) lo = mid;
            else hi = mid;
          }
          aim(d, hi);
        }
        const ok = anchors.slice(1, n).every((a) => {
          const s = toScreen(a.x, a.y, a.z);
          return s.x > mx && s.x < W - mx && s.y > top - 1;
        });
        const near = toScreen(0, 0, ring ? half.z + 0.5 : 0.95);
        if (ok && near.y < (ring ? H + 12 : H - Math.min(px * 1.4, H * 0.35, 140) - 28) && cam.position.z > half.z + 0.6) break;
      }
      // Cards lying on the felt are lifted towards a low camera, or nobody could read them.
      const prop = ring && angle > 0.9 ? 0 : Math.max(0, (Math.PI / 2 - angle) * (ring ? 0.35 : 0.62));
      const stand = (s: number, t: number) => (Math.sin(t) * CARD_H * s) / 2;
      const u = (ring ? (tall ? 1.1 : 1) : tall ? 1.02 : 1.05) * sizes.board;
      const bz = ring ? (tall ? -0.15 : -0.12) : 0.12;

      // Your own cards float just in front of the camera, always the same readable size.
      const depth = Math.min(3.2, cam.position.distanceTo(new THREE.Vector3(0, 0, half.z)) * 0.55);
      const perPx = (2 * depth * Math.tan((cam.fov * Math.PI) / 360)) / H;
      const heroS = (px * perPx) / CARD_W;
      const fwd = new THREE.Vector3();
      cam.getWorldDirection(fwd);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
      const heroAt = (sx: number, sy: number, d: number) => new THREE.Vector3().copy(cam.position).addScaledVector(fwd, depth - d).addScaledVector(up, sy * perPx).setX(sx * perPx);
      const heroY = -H / 2 + px * 1.4 * 0.5 + 6;

      stage.layout = {
        arc: 1.1,
        deck: pose({ x: 0, y: -half.z * 0.62, z: 0.05, s: 0.7 }),
        muck: pose({ x: 0, y: -half.z * 0.62, z: 0.03, s: 0.6, a: 0 }),
        pot: pose({ x: ring ? 0 : -0.52, y: bz + CARD_H * u * 0.5 + (ring ? (tall ? 0.55 : 0.42) : 0.36) }),
        board: (i) => pose({ x: (i - 2) * CARD_W * u * 1.1, y: bz, z: 0.012 + stand(u, prop), s: u, flip: 1, tilt: prop }),
        card: (c) => {
          const mid = (c.count - 1) / 2;
          if (c.hero) {
            const step = px * (c.count > 5 ? 0.56 : c.count > 2 ? 0.7 : 0.66);
            const q = heroAt((c.index - mid) * step, heroY - Math.abs(c.index - mid) ** 2 * 1.4, c.index * 0.012);
            return pose({ x: q.x, y: q.z, z: q.y, s: heroS, rot: (c.index - mid) * -0.035, flip: 1, tilt: Math.PI / 2 - angle });
          }
          if (!ring) {
            const k = spec.people;
            if (c.shown) {
              // Held up in front of the chest, facing you, clear of the board.
              const q = at(c.seat, 1, 0.62 * k);
              const ry = Math.atan2(-q.x * 0.72, half.z * 0.75 - q.z);
              const s = (c.count > 5 ? 0.46 : c.count > 2 ? 0.52 : 0.74) * k * 0.86;
              const step = CARD_W * s * (c.count > 5 ? 0.42 : c.count > 2 ? 0.5 : 0.8);
              return pose({ x: q.x + Math.sin(ry) * 0.75 * k + (c.index - mid) * step, y: q.z + Math.cos(ry) * 0.75 * k + c.index * 0.012, z: 0.42 * k, s, flip: 1, rot: (c.index - mid) * -0.06, tilt: Math.PI / 2 - angle });
            }
            const p = at(c.seat, 0.7);
            const s = c.count > 2 ? 0.44 : 0.54;
            const step = CARD_W * s * 0.5;
            const t = c.up ? prop : 0;
            const side = Math.abs(p.x) > half.x * 0.5;
            const x = Math.max(-half.x * 0.86 + step * mid, Math.min(half.x * 0.86 - step * mid, p.x * (side ? 1.12 : 1)));
            return pose({ x: x + (c.index - mid) * step, y: Math.min(p.z, bz - (side ? 0.62 : 0.72)), z: 0.012 + c.index * 0.01 + stand(s, t), s, flip: c.up ? 1 : 0, rot: (c.index - mid) * -0.08, tilt: t });
          }
          const p = at(c.seat, tall ? 0.8 : 0.84);
          const inward = c.shown && c.count > 2 ? 0.5 : tall ? 0.7 : 0.9;
          const s = c.shown ? (c.count > 2 ? 0.8 : 1) : c.count > 2 ? 0.52 : 0.6;
          const step = CARD_W * s * (c.shown ? (c.count > 2 ? 0.52 : 0.8) : 0.5);
          const span = step * mid + (CARD_W * s) / 2;
          const x = Math.max(-half.x + span - 0.1, Math.min(half.x - span + 0.1, p.x * inward));
          const far = p.z < -half.z * 0.6;
          const t = c.shown ? Math.max(0.25, prop) : c.up ? prop : 0;
          return pose({ x: x + (c.index - mid) * step, y: c.shown && tall && p.z > 0 ? Math.max(0.92, p.z - 0.34) : p.z + (far ? 0.42 : -0.34), z: 0.012 + c.index * 0.01 + (c.shown ? 0.1 : 0) + (prop ? stand(s, t) : 0), s, flip: c.up || c.shown ? 1 : 0, rot: c.shown ? 0 : (c.index - mid) * -0.08, tilt: t });
        },
        bet: (s) => {
          if (!ring) {
            if (s === 0) return pose({ x: 0.58, y: bz + CARD_H * u * 0.5 + 0.36 });
            const p = at(s, 0.58);
            const side = Math.abs(at(s, 1).x) > half.x * 0.8;
            return side ? pose({ x: at(s, 0.74).x, y: bz + 0.72 }) : pose({ x: p.x, y: Math.min(at(s, 0.52).z, bz - 0.78) });
          }
          if (s === 0) return pose({ x: 0, y: half.z - (tall ? 1.55 : 1.35) });
          const p = at(s, 1);
          const side = Math.abs(p.x) > half.x * 0.4;
          return side ? pose({ x: p.x * (tall ? 0.42 : 0.6), y: p.z * 0.96 + (tall ? (p.z < 0 ? 0.72 : -0.62) : 0.02) }) : pose({ x: half.x * 0.34, y: p.z * 0.64 });
        },
        bank: (s) => {
          const p = at(s, 1);
          return pose({ x: p.x, y: p.z, z: 0.3, a: 0, s: 0.8 });
        },
        button: (s) => {
          const p = at(s, s === 0 ? 0.62 : 0.8);
          if (s === 0) return pose({ x: half.x * 0.62, y: half.z * 0.55 });
          if (!ring) return pose({ x: at(s, 0.9).x * 0.92 + (Math.abs(p.x) < 0.5 ? -0.55 : 0), y: Math.min(bz + 0.35, at(s, 0.9).z + 0.2) });
          return pose({ x: p.x * 0.96 + (Math.abs(p.x) < 0.5 ? -0.62 : 0), y: p.z + (Math.abs(p.x) < 0.5 ? 0 : 0.42) });
        },
      };
      seatCrowd();
      paintGlow();
    },
    card(): Thing {
      const g = new THREE.Group();
      const front = new THREE.Mesh(geoFor(BACK), cardMat);
      const rear = new THREE.Mesh(geoFor(BACK + back), cardMat);
      front.castShadow = rear.castShadow = true;
      front.receiveShadow = rear.receiveShadow = true;
      g.add(front, rear);
      g.rotation.order = 'YXZ';
      scene.add(g);
      const self = {
        face(c: number) {
          front.geometry = geoFor(c >= 0 ? c : BACK + back);
        },
        place(p: Pose) {
          g.position.set(p.x, p.z + 0.006, p.y);
          g.scale.setScalar(p.s);
          // Lie flat, turn in the plane, then roll over around the long edge.
          g.rotation.set(-Math.PI / 2 + p.tilt, 0, p.rot);
          const roll = (1 - p.flip) * Math.PI;
          front.position.set(Math.sin(roll) * 0.003, 0, Math.cos(roll) * 0.003);
          rear.position.set(-Math.sin(roll) * 0.003, 0, -Math.cos(roll) * 0.003);
          front.rotation.y = roll;
          rear.rotation.y = roll + Math.PI;
          g.visible = p.a > 0.05;
        },
        refresh() {
          rear.geometry = geoFor(BACK + back);
        },
        remove() {
          cards.delete(self);
          scene.remove(g);
        },
      };
      cards.add(self);
      return self;
    },
    chips(): Thing {
      const g = new THREE.Group();
      scene.add(g);
      return {
        chips(amount, bb) {
          g.clear();
          breakChips(amount, bb, 12).forEach((k, i) => {
            const m = new THREE.Mesh(chipGeo, chipMats[k]);
            const col = i < 6 ? 0 : 1;
            m.position.set(col * CHIP_R * 2.1, (i % 6) * CHIP_H + CHIP_H / 2, col * 0.06);
            m.rotation.y = i * 1.7;
            m.castShadow = m.receiveShadow = true;
            g.add(m);
          });
        },
        place(p) {
          g.position.set(p.x, p.z, p.y);
          g.scale.setScalar(p.s);
          g.visible = p.a > 0.05;
        },
        remove: () => void scene.remove(g),
      };
    },
    button(): Thing {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const x = c.getContext('2d')!;
      x.fillStyle = '#fbf7ee';
      x.fillRect(0, 0, 128, 128);
      x.fillStyle = '#2b1e3f';
      x.font = '800 88px "Rokkitt Variable", Rokkitt, serif';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.translate(64, 64);
      x.rotate(-Math.PI / 2);
      x.fillText('D', 0, 6);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      const white = new THREE.MeshStandardMaterial({ color: 0xfbf7ee, roughness: 0.4 });
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 32), [white, new THREE.MeshStandardMaterial({ map: t, roughness: 0.4 }), white]);
      m.castShadow = true;
      scene.add(m);
      return {
        place: (p) => void m.position.set(p.x, 0.03, p.y),
        remove: () => void scene.remove(m),
      };
    },
    plate: (s) => {
      const a = anchors[s]!;
      return toScreen(a.x, a.y, a.z);
    },
    project: (p) => toScreen(p.x, p.z + 0.1, p.y),
    render: () => renderer.render(scene, cam),
    setBack(i) {
      back = i;
      for (const c of cards) c.refresh();
      stage.render();
    },
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
  return stage;
}
