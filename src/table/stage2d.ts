import { Application, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import { ATLAS, BACK, type DeckStyle, deckUrl, frameOf } from './atlas';
import { breakChips, CHIP_COLORS, type Layout, type Pose, pose, seatAngle, type Stage } from './pose';
import { chipFace, feltTexture } from './textures';

const loadImage = async (url: string) => {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
};

/** Flat, top-down table drawn with PixiJS. */
export async function createStage2D(deck: DeckStyle): Promise<Stage> {
  const app = new Application();
  await app.init({ backgroundAlpha: 0, antialias: true, resolution: Math.min(2.5, devicePixelRatio || 1), autoDensity: true, autoStart: false, preference: 'webgl' });
  app.ticker.stop();
  const sheet = Texture.from(await loadImage(deckUrl(deck)));
  const frames = Array.from({ length: 55 }, (_, i) => {
    const f = frameOf(i);
    return new Texture({ source: sheet.source, frame: new Rectangle(f.x, f.y, ATLAS.cw, ATLAS.ch) });
  });
  sheet.source.autoGenerateMipmaps = true;
  sheet.source.updateMipmaps();
  const chipTex = CHIP_COLORS.map((c) => Texture.from(chipFace(c.base, c.spot)));
  const table = new Sprite();
  const layer = new Container();
  layer.sortableChildren = true;
  app.stage.addChild(table, layer);
  let back = 0;
  const things = new Set<{ refresh(): void }>();
  let W = 1;
  let H = 1;
  let n = 6;
  let geo = { cx: 0, cy: 0, rx: 1, ry: 1, cardW: 50 };
  const plates: { x: number; y: number }[] = [];

  const stage: Stage = {
    canvas: app.canvas,
    layout: null as unknown as Layout,
    resize(w, h, seats, hole) {
      W = Math.max(200, w);
      H = Math.max(200, h);
      n = seats;
      app.renderer.resize(W, H);
      const tall = H > W * 0.82;
      // The hero's cards sit over the near rail, so leave room for them below the felt.
      const heroW = Math.min(tall ? 86 : 84, (W * 0.94) / (1 + (hole - 1) * (hole > 5 ? 0.56 : hole > 2 ? 0.68 : 0.62)), H * 0.2);
      const heroH = heroW * 1.4;
      const padX = tall ? 46 : 78;
      const top = 44;
      const bottom = H - heroH * 0.62 - 8;
      geo = { cx: W / 2, cy: (top + bottom) / 2, rx: Math.min(W / 2 - padX, 560), ry: (bottom - top) / 2, cardW: 0 };
      geo.cardW = Math.min(78, (geo.rx * 2 * (tall ? 0.86 : 0.5)) / 5.3, geo.ry * 0.42);
      const old = table.texture;
      table.texture = Texture.from(drawTable(W, H, geo));
      if (old !== Texture.EMPTY) old.destroy(true);
      table.width = W;
      table.height = H;
      const cw = geo.cardW;
      const at = (seat: number, k: number) => {
        const a = seatAngle(seat, n);
        // Squash towards a stadium shape so side seats hug the rail.
        const c = Math.cos(a);
        const s = Math.sin(a);
        const p = 0.8;
        return { x: geo.cx + Math.sign(c) * Math.abs(c) ** p * geo.rx * k, y: geo.cy + Math.sign(s) * Math.abs(s) ** p * geo.ry * k };
      };
      for (let i = 0; i < 6; i++) plates[i] = i === 0 ? { x: geo.cx, y: H - 10 } : at(i, 1);
      const boardY = geo.cy + (tall ? 8 : -6);
      stage.layout = {
        arc: 40,
        deck: pose({ x: geo.cx, y: geo.cy - geo.ry * 0.62, s: 0.5 * (cw / ATLAS.cw), z: 1 }),
        muck: pose({ x: geo.cx, y: geo.cy - geo.ry * 0.62, s: 0.34 * (cw / ATLAS.cw), a: 0 }),
        pot: pose({ x: geo.cx, y: boardY + cw * 0.7 + 25, z: 0 }),
        board: (i) => pose({ x: geo.cx + (i - 2) * cw * 1.07, y: boardY, s: cw / ATLAS.cw, flip: 1 }),
        card: (c) => {
          if (c.hero) {
            const step = heroW * (c.count > 5 ? 0.56 : c.count > 2 ? 0.68 : 0.62);
            const mid = (c.count - 1) / 2;
            const fan = c.count > 5 ? 0.018 : 0.045;
            return pose({ x: geo.cx + (c.index - mid) * step, y: H - heroH * 0.53 + Math.abs(c.index - mid) ** 2 * 1.6 - (c.up && c.count > 5 && !c.shown ? 9 : 0), s: heroW / ATLAS.cw, rot: (c.index - mid) * fan, flip: 1, z: 2 + c.index * 0.01 });
          }
          const p = plates[c.seat]!;
          const small = tall ? 22 : 32;
          const w = c.shown ? Math.min(44, 132 / (1 + (c.count - 1) * 0.6)) : c.count > 5 ? small * 0.98 : c.count > 2 ? small * 0.94 : small * 1.14;
          const step = w * (c.shown ? 0.6 : c.count > 5 ? 0.5 : c.count > 2 ? 0.46 : 0.56);
          const span = step * (c.count - 1);
          // Keep the row on screen even for seats against the edge.
          const cx = Math.max(span / 2 + w / 2 + 3, Math.min(W - span / 2 - w / 2 - 3, p.x));
          // Hidden cards tuck in above the plate. Revealed ones go below it when above would cover the board.
          const above = p.y > geo.cy - geo.ry * 0.8 && !(c.shown && c.count === 2 && p.y > geo.cy);
          return pose({ x: cx + (c.index - (c.count - 1) / 2) * step, y: above ? p.y - 38 - w * 0.55 : p.y + 40 + w * 0.6, s: w / ATLAS.cw, flip: c.up || c.shown ? 1 : 0, z: (c.shown ? 3 : 1) + c.index * 0.01, rot: c.count <= 2 && !c.shown ? (c.index - 0.5) * 0.16 : 0 });
        },
        bet: (s) => {
          if (s === 0) return pose({ x: geo.cx, y: H - heroH * 1.1 - 40 });
          const q = at(s, 1);
          // Side bets sit beside the seat, clear of the board.
          const side = Math.abs(q.x - geo.cx) > geo.rx * 0.4;
          return side ? pose({ x: q.x + Math.sign(geo.cx - q.x) * (tall ? 68 : 84), y: q.y + (tall ? (q.y < geo.cy ? 30 : -6) : 0) }) : pose({ x: q.x + (tall ? 62 : 90), y: q.y + (tall ? 44 : 34) });
        },
        bank: (s) => pose({ ...plates[s]!, s: 0.6, a: 0, z: 1 }),
        button: (s) => {
          if (s === 0) return pose({ x: geo.cx + (heroW * (hole > 5 ? 0.56 : 0.62) * (hole - 1)) / 2 + heroW * 0.5 + (W < 500 && hole > 3 ? -10 : 18), y: H - heroH * 1.12 - 4, z: 1 });
          const q = plates[s]!;
          return pose({ x: q.x + (q.x > geo.cx + 4 ? -34 : 34), y: q.y - 20, z: 1 });
        },
      };
    },
    card() {
      const c = new Container();
      const shadow = new Graphics().roundRect(-ATLAS.cw / 2, -ATLAS.ch / 2, ATLAS.cw, ATLAS.ch, 16).fill({ color: 0x0b0714, alpha: 0.32 });
      const sp = new Sprite(frames[BACK + back]!);
      sp.anchor.set(0.5);
      c.addChild(shadow, sp);
      layer.addChild(c);
      let card = -1;
      let last = pose({});
      const self = {
        face(x: number) {
          card = x;
          self.place(last);
        },
        place(p: Pose) {
          last = p;
          if (c.destroyed) return;
          const up = p.flip > 0.5 && card >= 0;
          sp.texture = up ? frames[card]! : frames[BACK + back]!;
          const lift = 1 + p.z * 0.004;
          c.position.set(p.x, p.y - Math.max(0, p.z - 4) * 0.35);
          c.rotation = p.rot;
          c.alpha = p.a;
          c.visible = p.a > 0.01;
          c.zIndex = 10 + p.z;
          sp.scale.set(p.s * lift * Math.max(0.03, Math.abs(Math.cos(Math.PI * p.flip))), p.s * lift);
          shadow.scale.copyFrom(sp.scale);
          const off = 3 + Math.max(0, p.z - 4) * 0.4;
          shadow.position.set(off * 0.5, off);
        },
        refresh: () => self.place(last),
        remove() {
          things.delete(self);
          if (!c.destroyed) c.destroy({ children: true });
        },
      };
      things.add(self);
      return self;
    },
    chips() {
      const c = new Container();
      layer.addChild(c);
      return {
        chips(amount, bb) {
          if (c.destroyed) return;
          c.removeChildren().forEach((x) => x.destroy());
          breakChips(amount, bb, 7).forEach((k, i) => {
            const s = new Sprite(chipTex[k]!);
            s.anchor.set(0.5);
            s.width = s.height = 24;
            s.y = -i * 3.4;
            c.addChild(s);
          });
        },
        place(p) {
          if (c.destroyed) return;
          c.position.set(p.x, p.y - p.z * 0.35);
          c.alpha = p.a;
          c.scale.set(p.s);
          c.zIndex = 5 + p.z;
        },
        remove: () => !c.destroyed && c.destroy({ children: true }),
      };
    },
    button() {
      const c = new Container();
      const g = new Graphics().circle(1, 2, 10.5).fill({ color: 0x0b0714, alpha: 0.35 }).circle(0, 0, 10.5).fill(0xfbf7ee).circle(0, 0, 8).stroke({ color: 0x2b1e3f, width: 1.2 });
      const t = new Sprite(Texture.from(letterD()));
      t.anchor.set(0.5);
      t.width = t.height = 14;
      c.addChild(g, t);
      layer.addChild(c);
      return {
        place(p) {
          if (c.destroyed) return;
          c.position.set(p.x, p.y);
          c.alpha = p.a;
          c.zIndex = 4;
        },
        remove: () => !c.destroyed && c.destroy({ children: true }),
      };
    },
    plate: (s) => plates[s]!,
    project: (p) => ({ x: p.x, y: p.y }),
    render: () => app.render(),
    setBack(i) {
      back = i;
      for (const t of things) t.refresh();
      app.render();
    },
    destroy: () => app.destroy(true, { children: true }),
  };
  return stage;
}

function letterD(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 56;
  const x = c.getContext('2d')!;
  x.fillStyle = '#2b1e3f';
  x.font = '800 46px "Rokkitt Variable", Rokkitt, serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('D', 28, 31);
  return c;
}

function drawTable(W: number, H: number, g: { cx: number; cy: number; rx: number; ry: number }): HTMLCanvasElement {
  const k = Math.min(2, devicePixelRatio || 1);
  const c = document.createElement('canvas');
  c.width = W * k;
  c.height = H * k;
  const x = c.getContext('2d')!;
  x.scale(k, k);
  const shape = (grow: number) => {
    const rx = g.rx + grow;
    const ry = g.ry + grow;
    x.beginPath();
    x.roundRect(g.cx - rx, g.cy - ry, rx * 2, ry * 2, Math.min(rx, ry) * 0.98);
  };
  x.save();
  x.shadowColor = 'rgba(8,4,16,.65)';
  x.shadowBlur = 34;
  x.shadowOffsetY = 14;
  shape(15);
  x.fillStyle = '#4a2a21';
  x.fill();
  x.restore();
  const rail = x.createLinearGradient(0, g.cy - g.ry, 0, g.cy + g.ry);
  rail.addColorStop(0, '#7b4a38');
  rail.addColorStop(0.5, '#573125');
  rail.addColorStop(1, '#43241b');
  shape(15);
  x.fillStyle = rail;
  x.fill();
  shape(12.5);
  x.strokeStyle = 'rgba(255,220,190,.2)';
  x.lineWidth = 1.4;
  x.stroke();
  shape(0);
  x.fillStyle = '#0d3633';
  x.fill();
  x.save();
  shape(-2.5);
  x.clip();
  x.drawImage(feltTexture(g.rx * 2, g.ry * 2, 1), g.cx - g.rx, g.cy - g.ry, g.rx * 2, g.ry * 2);
  x.restore();
  shape(-Math.min(g.rx, g.ry) * 0.2);
  x.strokeStyle = 'rgba(246,198,80,.38)';
  x.lineWidth = 1.4;
  x.stroke();
  return c;
}
