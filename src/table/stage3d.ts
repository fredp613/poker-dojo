import * as THREE from 'three';
import { ATLAS, BACK, type DeckStyle, deckUrl, frameOf } from './atlas';
import { breakChips, CHIP_COLORS, type Layout, type Pose, pose, seatAngle, type Stage, type Thing } from './pose';
import { chipFace, feltTexture } from './textures';

const CARD_W = 0.62;
const CARD_H = CARD_W * 1.4;
const CHIP_R = 0.17;
const CHIP_H = 0.055;

/** The same table with depth: lit felt, a padded rail, cards that turn over in the air. Drawn with Three.js. */
export async function createStage3D(deck: DeckStyle): Promise<Stage> {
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

  const tex = await new THREE.TextureLoader().loadAsync(deckUrl(deck));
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
  const cardMat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.6, metalness: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.5 });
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
  scene.add(tableGroup);
  let n = 6;
  let back = 0;
  let W = 1;
  let H = 1;
  let half = { x: 4.4, z: 2.7 };
  const cards = new Set<{ refresh(): void }>();
  const anchors: THREE.Vector3[] = [];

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
    for (const m of [...tableGroup.children] as THREE.Mesh[]) {
      m.geometry.dispose();
      tableGroup.remove(m);
    }
    const felt = new THREE.CanvasTexture(feltTexture(512, 512));
    felt.colorSpace = THREE.SRGBColorSpace;
    const fg = new THREE.ShapeGeometry(stadium(0), 32);
    const p = fg.attributes.position!;
    const uv = fg.attributes.uv!;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (half.x * 2) + 0.5, p.getY(i) / (half.z * 2) + 0.5);
    const top = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ map: felt, roughness: 0.95 }));
    top.rotation.x = -Math.PI / 2;
    top.receiveShadow = true;
    const line = new THREE.Shape(stadium(-0.62).getPoints(32));
    line.holes.push(new THREE.Path(stadium(-0.65).getPoints(32)));
    const ring = new THREE.Mesh(new THREE.ShapeGeometry(line), new THREE.MeshStandardMaterial({ color: 0xf6c650, transparent: true, opacity: 0.45, roughness: 1 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.004;
    const railShape = new THREE.Shape(stadium(0.34).getPoints(40));
    railShape.holes.push(new THREE.Path(stadium(0.03).getPoints(40)));
    const rail = new THREE.Mesh(
      new THREE.ExtrudeGeometry(railShape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.09, bevelSegments: 5, curveSegments: 32 }),
      new THREE.MeshStandardMaterial({ color: 0x6d3f30, roughness: 0.48 }),
    );
    rail.rotation.x = -Math.PI / 2;
    rail.position.y = -0.1;
    rail.castShadow = rail.receiveShadow = true;
    tableGroup.add(top, ring, rail);
  };

  const at = (seat: number, k: number, off = 0) => {
    const a = seatAngle(seat, n);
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

  const stage: Stage = {
    canvas: renderer.domElement,
    layout: null as unknown as Layout,
    resize(w, h, seats, hole) {
      W = Math.max(200, w);
      H = Math.max(200, h);
      n = seats;
      renderer.setSize(W, H);
      cam.aspect = W / H;
      const tall = H > W * 0.82;
      half = tall ? { x: 2.35, z: 3.3 } : { x: 4.5, z: 2.6 };
      buildTable();
      for (let i = 0; i < 6; i++) {
        const p = at(i, 1, 0.2);
        anchors[i] = new THREE.Vector3(p.x, 0.25, p.z);
      }
      // Pull the camera back until every seat fits, whatever the screen shape.
      const angle = tall ? 1.02 : 0.86;
      cam.fov = tall ? 42 : 36;
      cam.updateProjectionMatrix();
      const look = new THREE.Vector3(0, 0, tall ? 0.34 : 0.35);
      const mx = tall ? 40 : 60;
      for (let d = 5; d < 26; d += 0.2) {
        cam.position.set(0, Math.sin(angle) * d, look.z + Math.cos(angle) * d);
        cam.lookAt(look);
        cam.updateMatrixWorld();
        const ok = anchors.slice(0, n).every((a, i) => {
          const s = toScreen(a.x, a.y, a.z);
          return i === 0 ? s.y < H + 6 : s.x > mx && s.x < W - mx && s.y > 46;
        });
        const near = toScreen(0, 0, half.z + 0.5);
        if (ok && near.y < H + 12) break;
      }
      const u = tall ? 1.1 : 1;
      const bz = tall ? -0.15 : -0.12;
      const heroZ = half.z - (tall ? 0.12 : 0.05);
      const heroS = Math.min(tall ? 1.72 : 1.45, (tall ? 3.75 : 5) / (CARD_W * (1 + (hole - 1) * (hole > 5 ? 0.56 : 0.7))));
      stage.layout = {
        arc: 1.1,
        deck: pose({ x: 0, y: -half.z * 0.62, z: 0.05, s: 0.7 }),
        muck: pose({ x: 0, y: -half.z * 0.62, z: 0.03, s: 0.6, a: 0 }),
        pot: pose({ x: 0, y: bz + CARD_H * u * 0.5 + (tall ? 0.55 : 0.42) }),
        board: (i) => pose({ x: (i - 2) * CARD_W * u * 1.08 * 1.02, y: bz, z: 0.012, s: u, flip: 1 }),
        card: (c) => {
          const mid = (c.count - 1) / 2;
          if (c.hero) {
            const step = CARD_W * heroS * (c.count > 5 ? 0.56 : c.count > 2 ? 0.7 : 0.66);
            return pose({ x: (c.index - mid) * step, y: heroZ, z: 0.86 + c.index * 0.016, s: heroS, rot: (c.index - mid) * -0.035, flip: 1, tilt: 0.55 });
          }
          const p = at(c.seat, tall ? 0.8 : 0.84);
          const inward = c.shown && c.count > 2 ? 0.5 : tall ? 0.7 : 0.9;
          const s = c.shown ? (c.count > 2 ? 0.8 : 1) : c.count > 2 ? 0.52 : 0.6;
          const step = CARD_W * s * (c.shown ? (c.count > 2 ? 0.52 : 0.8) : 0.5);
          const span = step * mid + (CARD_W * s) / 2;
          const x = Math.max(-half.x + span - 0.1, Math.min(half.x - span + 0.1, p.x * inward));
          const top = p.z < -half.z * 0.6;
          return pose({ x: x + (c.index - mid) * step, y: c.shown && tall && p.z > 0 ? Math.max(0.92, p.z - 0.34) : p.z + (top ? 0.42 : -0.34), z: 0.012 + c.index * 0.01 + (c.shown ? 0.1 : 0), s, flip: c.up || c.shown ? 1 : 0, rot: c.shown ? 0 : (c.index - mid) * -0.08, tilt: c.shown ? 0.25 : 0 });
        },
        bet: (s) => {
          if (s === 0) return pose({ x: 0, y: half.z - CARD_H * heroS * 0.62 - 0.85 });
          const p = at(s, 1);
          const side = Math.abs(p.x) > half.x * 0.4;
          return side ? pose({ x: p.x * (tall ? 0.42 : 0.6), y: p.z * 0.96 + (tall ? (p.z < 0 ? 0.72 : -0.25) : 0.02) }) : pose({ x: half.x * 0.34, y: p.z * 0.64 });
        },
        bank: (s) => {
          const p = at(s, 1);
          return pose({ x: p.x, y: p.z, z: 0.3, a: 0, s: 0.8 });
        },
        button: (s) => {
          const p = at(s, s === 0 ? 0.62 : 0.8);
          return s === 0 ? pose({ x: half.x * 0.62, y: half.z * 0.5 }) : pose({ x: p.x * 0.96 + (Math.abs(p.x) < 0.5 ? -0.62 : 0), y: p.z + (Math.abs(p.x) < 0.5 ? 0 : 0.42) });
        },
      };
    },
    card(): Thing {
      const g = new THREE.Group();
      const front = new THREE.Mesh(geoFor(BACK), cardMat);
      const rear = new THREE.Mesh(geoFor(BACK + back), cardMat);
      front.position.z = 0.003;
      rear.position.z = -0.003;
      rear.rotation.y = Math.PI;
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
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
  return stage;
}
