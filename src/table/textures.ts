/** Canvas textures shared by both tables. Kept free of PixiJS so 3D never downloads it. */
export function chipFace(base: string, spot: string, size = 96): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d')!;
  const r = size / 2;
  x.translate(r, r);
  x.fillStyle = 'rgba(11,7,20,.35)';
  x.beginPath();
  x.arc(0, size * 0.03, r * 0.94, 0, 7);
  x.fill();
  x.fillStyle = base;
  x.beginPath();
  x.arc(0, 0, r * 0.92, 0, 7);
  x.fill();
  x.strokeStyle = spot;
  x.lineWidth = r * 0.24;
  x.setLineDash([r * 0.32, r * 0.95 * ((2 * Math.PI * 0.8) / 6) - r * 0.32]);
  x.beginPath();
  x.arc(0, 0, r * 0.8, 0, Math.PI * 2);
  x.stroke();
  x.setLineDash([]);
  x.lineWidth = r * 0.05;
  x.beginPath();
  x.arc(0, 0, r * 0.55, 0, 7);
  x.stroke();
  x.strokeStyle = 'rgba(11,7,20,.35)';
  x.lineWidth = r * 0.04;
  x.beginPath();
  x.arc(0, 0, r * 0.92, 0, 7);
  x.stroke();
  return c;
}

/** Felt with a real weave: tiny random flecks, lit from above the dealer. */
export function feltTexture(w: number, h: number, scale = 1): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * scale);
  c.height = Math.ceil(h * scale);
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(c.width / 2, c.height * 0.38, 0, c.width / 2, c.height * 0.42, Math.max(c.width, c.height) * 0.62);
  g.addColorStop(0, '#2b8a7f');
  g.addColorStop(0.55, '#1f7068');
  g.addColorStop(1, '#134b47');
  x.fillStyle = g;
  x.fillRect(0, 0, c.width, c.height);
  const img = x.getImageData(0, 0, c.width, c.height);
  let s = 7;
  for (let i = 0; i < img.data.length; i += 4) {
    s = (s * 16807) % 2147483647;
    const d = (s % 15) - 7;
    img.data[i]! += d;
    img.data[i + 1]! += d;
    img.data[i + 2]! += d;
  }
  x.putImageData(img, 0, 0);
  return c;
}

