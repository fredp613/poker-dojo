/** The Last Card deck, drawn here: four colours, each with its own shape so nobody has to tell colours apart. */
export const COLOURS = [
  { name: 'Red', bg: '#c22f38', deep: '#8d1f28', ink: '#ffffff' },
  { name: 'Yellow', bg: '#efb92c', deep: '#c98d0c', ink: '#241a05' },
  { name: 'Green', bg: '#1f7f4f', deep: '#125837', ink: '#ffffff' },
  { name: 'Blue', bg: '#2764ad', deep: '#17447c', ink: '#ffffff' },
] as const;

/** Circle, triangle, square, star, on a 100 by 100 grid. */
export const SHAPES = [
  'M50 6a44 44 0 1 0 0 88a44 44 0 1 0 0-88z',
  'M50 8 96 90 4 90z',
  'M12 12h76v76H12z',
  'M50 4l13 31 33 3-25 22 8 33-29-18-29 18 8-33L4 38l33-3z',
] as const;
export const MARKS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'turn', '+2'];

export function paintColour(x: CanvasRenderingContext2D, px: number, py: number, w: number, h: number, face: number) {
  x.save();
  x.translate(px, py);
  const r = w * 0.09;
  x.beginPath();
  x.roundRect(3, 3, w - 6, h - 6, r);
  x.fillStyle = '#fbf7ee';
  x.fill();
  x.beginPath();
  x.roundRect(w * 0.055, w * 0.055, w * 0.89, h - w * 0.11, r * 0.7);
  const wild = face >= 52;
  const c = COLOURS[face & 3]!;
  x.save();
  x.clip();
  if (wild) {
    x.fillStyle = '#1f1830';
    x.fillRect(0, 0, w, h);
  } else {
    x.fillStyle = c.bg;
    x.fillRect(0, 0, w, h);
    // Slanting bands, like a deckchair.
    x.fillStyle = c.deep;
    x.globalAlpha = 0.5;
    for (let i = -4; i < 9; i += 2) {
      x.beginPath();
      x.moveTo(i * w * 0.2, h);
      x.lineTo(i * w * 0.2 + w * 0.2, h);
      x.lineTo(i * w * 0.2 + w * 0.2 + h * 0.5, 0);
      x.lineTo(i * w * 0.2 + h * 0.5, 0);
      x.fill();
    }
    x.globalAlpha = 1;
  }
  x.restore();
  const shape = (u: number, cx: number, cy: number, s: number, fill: string) => {
    x.save();
    x.translate(cx - s / 2, cy - s / 2);
    x.scale(s / 100, s / 100);
    x.fillStyle = fill;
    x.fill(new Path2D(SHAPES[u]));
    x.restore();
  };
  const text = (t: string, cx: number, cy: number, s: number, fill: string) => {
    x.font = `800 ${s}px "Rokkitt Variable", Rokkitt, serif`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = fill;
    x.fillText(t, cx, cy + s * 0.05);
  };
  const mark = (t: string, cx: number, cy: number, s: number, ink: string) => {
    x.strokeStyle = x.fillStyle = ink;
    x.lineWidth = s * 0.13;
    x.lineCap = 'round';
    if (t === 'skip') {
      x.beginPath();
      x.arc(cx, cy, s * 0.36, 0, 7);
      x.moveTo(cx - s * 0.25, cy + s * 0.25);
      x.lineTo(cx + s * 0.25, cy - s * 0.25);
      x.stroke();
    } else if (t === 'turn') {
      for (const d of [0, Math.PI]) {
        x.save();
        x.translate(cx, cy);
        x.rotate(d);
        x.beginPath();
        x.arc(0, 0, s * 0.33, Math.PI * 1.08, Math.PI * 1.85);
        x.stroke();
        x.beginPath();
        x.moveTo(s * 0.17, -s * 0.12);
        x.lineTo(s * 0.47, -s * 0.12);
        x.lineTo(s * 0.32, s * 0.12);
        x.fill();
        x.restore();
      }
    } else text(t, cx, cy, s, ink);
  };
  if (wild) {
    const s = w * 0.33;
    const mid = h * (face === 53 ? 0.42 : 0.5);
    ([[0, -1, -1], [1, 1, -1], [2, -1, 1], [3, 1, 1]] as const).forEach(([u, a, b]) => shape(u, w / 2 + a * s * 0.62, mid + b * s * 0.62, s, COLOURS[u]!.bg));
    if (face === 53) text('+4', w / 2, h * 0.82, w * 0.34, '#fbf7ee');
    for (const [cx, cy] of [[0.15, 0.11], [0.85, 0.89]] as const) text(face === 53 ? '+4' : '★', w * cx, h * cy, w * 0.17, '#fbf7ee');
  } else {
    const t = MARKS[face >> 2]!;
    x.globalAlpha = 0.93;
    shape(face & 3, w / 2, h * (( face & 3) === 1 ? 0.47 : 0.5), w * 0.74, '#fbf7ee');
    x.globalAlpha = 1;
    mark(t, w / 2, h * ((face & 3) === 1 ? 0.54 : 0.5), w * (t.length > 1 && t !== 'skip' && t !== 'turn' ? 0.36 : 0.44), c.deep === '#c98d0c' ? '#6b4700' : c.deep);
    mark(t, w * 0.17, h * 0.12, w * 0.24, c.ink);
    mark(t, w * 0.83, h * 0.88, w * 0.24, c.ink);
    shape(face & 3, w * 0.84, h * 0.11, w * 0.12, c.ink);
    shape(face & 3, w * 0.16, h * 0.89, w * 0.12, c.ink);
  }
  x.restore();
}

/** Two jokers for 500, in the spirit of whichever deck is in play. */
export function paintJoker(x: CanvasRenderingContext2D, px: number, py: number, w: number, h: number, black: boolean) {
  const ink = black ? '#1b1820' : '#b3141f';
  x.save();
  x.translate(px, py);
  x.beginPath();
  x.roundRect(3, 3, w - 6, h - 6, w * 0.07);
  x.fillStyle = '#fbf7ee';
  x.fill();
  // A three-pointed cap with bells.
  x.translate(w / 2, h * 0.5);
  x.scale(w / 240, w / 240);
  const cap = (d: string, fill: string) => {
    x.fillStyle = fill;
    x.fill(new Path2D(d));
  };
  cap('M-62 34C-70-20-104-34-96-60C-60-62-34-30-22 6L-10 34z', ink);
  cap('M62 34C70-20 104-34 96-60C60-62 34-30 22 6L10 34z', black ? '#6f6a78' : '#e08a2c');
  cap('M-34 34C-34-20-14-50 0-86C14-50 34-20 34 34z', black ? '#3b3645' : '#d9474f');
  x.fillStyle = '#e2b23e';
  for (const [a, b] of [[-96, -64], [96, -64], [0, -92]] as const) {
    x.beginPath();
    x.arc(a, b, 11, 0, 7);
    x.fill();
  }
  cap('M-66 32h132v20h-132z', '#e2b23e');
  x.fillStyle = '#f0c9a4';
  x.beginPath();
  x.ellipse(0, 84, 44, 40, 0, 0, 7);
  x.fill();
  cap('M-66 50h132v12h-132z', '#c48f22');
  x.fillStyle = '#1b1820';
  for (const e of [-16, 16]) {
    x.beginPath();
    x.arc(e, 80, 5, 0, 7);
    x.fill();
  }
  x.strokeStyle = '#1b1820';
  x.lineWidth = 5;
  x.beginPath();
  x.arc(0, 88, 19, 0.25, Math.PI - 0.25);
  x.stroke();
  x.restore();
  x.save();
  x.translate(px, py);
  x.fillStyle = ink;
  x.font = `800 ${w * 0.15}px "Rokkitt Variable", Rokkitt, serif`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  for (const flip of [false, true]) {
    x.save();
    if (flip) {
      x.translate(w, h);
      x.rotate(Math.PI);
    }
    [...'JOKER'].forEach((c, i) => x.fillText(c, w * 0.12, h * (0.09 + i * 0.075)));
    x.restore();
  }
  x.restore();
}
