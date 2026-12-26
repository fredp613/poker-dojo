import * as THREE from 'three';
import { ATLAS, BACK, type DeckStyle, deckUrl, frameOf } from './atlas';
import { breakChips, CHIP_COLORS, type Pose, type Thing } from './pose';
import { paintColour, paintJoker } from './colours';
import { chipFace } from './textures';

export const CARD_W = 0.62;
export const CARD_H = CARD_W * 1.4;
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

/** The sheet has room for a few more faces: jokers for 500, or a whole deck of coloured cards. */
async function withExtras(tex: THREE.Texture, extra: 'jokers' | 'colours') {
  const c = document.createElement('canvas');
  c.width = ATLAS.cw * ATLAS.cols;
  c.height = ATLAS.ch * ATLAS.rows;
  const x = c.getContext('2d')!;
  x.drawImage(tex.image as HTMLImageElement, 0, 0, c.width, c.height);
  tex.dispose();
  await document.fonts.load('800 40px "Rokkitt Variable"').catch(() => {});
  for (let f = extra === 'colours' ? 0 : 52; f < 54; f++) {
    const at = frameOf(f >= 52 ? f + 3 : f);
    x.clearRect(at.x, at.y, ATLAS.cw, ATLAS.ch);
    if (extra === 'colours') paintColour(x, at.x, at.y, ATLAS.cw, ATLAS.ch, f);
    else paintJoker(x, at.x, at.y, ATLAS.cw, ATLAS.ch, f === 53);
  }
  return new THREE.CanvasTexture(c);
}

export interface Kit {
  card(): Thing;
  chips(): Thing;
  setBack(i: number): void;
}

/** Cards and chips, shared by the poker table and the casino games. */
export async function createKit(scene: THREE.Scene, renderer: THREE.WebGLRenderer, deck: DeckStyle, progress: (share: number) => void, extra?: 'jokers' | 'colours'): Promise<Kit> {
  const art = URL.createObjectURL(await download(deckUrl(deck), progress));
  let tex: THREE.Texture = await new THREE.TextureLoader().loadAsync(art).finally(() => URL.revokeObjectURL(art));
  if (extra) tex = await withExtras(tex, extra);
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
  let back = 0;
  const cards = new Set<{ refresh(): void }>();

  return {
    setBack(i) {
      back = i;
      for (const c of cards) c.refresh();
    },
    card() {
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
          // Faces past the ordinary 52 sit after the backs; second copies are 100 higher.
          const f = c % 100;
          front.geometry = geoFor(c < 0 ? BACK + back : f >= 52 ? f + 3 : f);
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
    chips() {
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
  };
}

/** The lamp over the table and the soft light on faces. */
export function light(scene: THREE.Scene) {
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
  return lamp;
}
