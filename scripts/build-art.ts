/**
 * Renders all artwork into static files, so nothing is drawn or licensed at run time.
 *  - Card faces: Adrian Kennard's playing cards (CC0), via @letele/playing-cards.
 *  - Portraits: DiceBear "Notionists" by Zoish (CC0).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createAvatar } from '@dicebear/core';
import { notionists } from '@dicebear/collection';
// The package only ships an ESM build that Node cannot resolve by name.
// @ts-expect-error no types
import * as cards from '../node_modules/@letele/playing-cards/dist/index.esm.js';
import { chromium } from '@playwright/test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ATLAS } from '../src/table/atlas';
import { DEALERS, HOUSE_COACHES } from '../src/core/casino/coaches';
import { COACHES } from '../src/core/coaches';
import { DECKS } from '../src/table/atlas';
import { PIP, themedBack, themedFace } from './themed-decks';
import { OPPONENTS } from '../src/app/opponents';

const KEN = '23456789TJQKA';
const file = (rank: number, suit: number) => {
  const r = KEN[rank]!;
  return `${'CDHS'[suit]}${r === 'T' ? '10' : /\d/.test(r) ? r : r.toLowerCase()}`;
};
const svg = (name: string) => renderToStaticMarkup(createElement((cards as unknown as Record<string, never>)[name]!, { style: { width: '100%', height: '100%', display: 'block' } }));

const { cw, ch, cols } = ATLAS;
const INK = { two: ['#1b1f2a', '#c8202f', '#c8202f', '#1b1f2a'], /* Chosen to stay apart for all common kinds of colour blindness. */ four: ['#00a06a', '#1f4fc4', '#b8230f', '#1b1f2a'] };

function bigFace(rank: number, suit: number, ink: string): string {
  const r = KEN[rank] === 'T' ? '10' : KEN[rank]!;
  const court = rank >= 9 && rank <= 11;
  const pip = (x: number, y: number, s: number, o = 1) => `<svg x="${x}" y="${y}" width="${s}" height="${s}" viewBox="0 0 100 100" opacity="${o}"><path d="${PIP[suit]}" fill="${ink}"/></svg>`;
  const art = court
    ? `<foreignObject x="18" y="158" width="206" height="164"><div xmlns="http://www.w3.org/1999/xhtml" style="width:206px;height:164px;overflow:hidden;border-radius:8px;position:relative"><div style="position:absolute;left:-59px;top:-54px;width:324px;height:453.6px">${svg(file(rank, suit))}</div></div></foreignObject>`
    : pip(92, 176, 132);
  return `<svg width="${cw}" height="${ch}" viewBox="0 0 240 336" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="238" height="334" rx="18" fill="#fdfcf8" stroke="#c9c5ba" stroke-width="2"/>${art}
  <text x="${r === '10' ? 8 : 16}" y="86" font-family="Rokkitt" font-weight="700" font-size="104" letter-spacing="${r === '10' ? -9 : 0}" fill="${ink}">${r}</text>${pip(17, 98, 54)}</svg>`;
}

function back(a: string, b: string, c: string): string {
  // Chip edge-spots repeated into a lattice.
  let m = '';
  for (let y = 0; y < 13; y++) for (let x = 0; x < 9; x++) {
    const px = 24 + x * 24, py = 24 + y * 24;
    m += `<g transform="translate(${px} ${py}) rotate(${(x + y) % 2 ? 45 : 0})"><circle r="9" fill="none" stroke="${b}" stroke-width="3" stroke-dasharray="4.7 4.7"/><circle r="3" fill="${c}"/></g>`;
  }
  return `<svg width="${cw}" height="${ch}" viewBox="0 0 240 336" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="238" height="334" rx="18" fill="#fdfcf8" stroke="#c9c5ba" stroke-width="2"/><rect x="12" y="12" width="216" height="312" rx="10" fill="${a}"/>${m}</svg>`;
}

const backs = [back('#3b2a56', '#8f7bb8', '#f3c14b'), back('#a5322f', '#e58a78', '#fdf1d6'), back('#14555a', '#5fb0a8', '#f3c14b')];
const classic = (r: number, s: number) => `<div style="width:${cw}px;height:${ch}px">${svg(file(r, s))}</div>`;
const jumbo = (rank: number, suit: number) => {
  const ink = INK.two[suit]!;
  const r = KEN[rank] === 'T' ? '10' : KEN[rank]!;
  return `<svg width="${cw}" height="${ch}" viewBox="0 0 240 336" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="238" height="334" rx="18" fill="#fdfcf8" stroke="#c9c5ba" stroke-width="2"/><text x="${r === '10' ? 6 : 18}" y="162" font-family="Rokkitt" font-weight="800" font-size="206" letter-spacing="${r === '10' ? -22 : 0}" fill="${ink}">${r}</text><svg x="${66}" y="178" width="146" height="146" viewBox="0 0 100 100"><path d="${PIP[suit]}" fill="${ink}"/></svg></svg>`;
};
const vintage = (r: number, s: number) => `<div style="width:${cw}px;height:${ch}px;border-radius:15px;overflow:hidden;background:radial-gradient(ellipse at 45% 40%,#f3e4c0,#e6cf9e 70%,#cfae74)"><div style="width:100%;height:100%;mix-blend-mode:multiply;filter:sepia(.45) contrast(.92)">${classic(r, s)}</div></div>`;
const decks: Record<string, (r: number, s: number) => string> = {
  big: (r, s) => bigFace(r, s, INK.two[s]!),
  four: (r, s) => bigFace(r, s, INK.four[s]!),
  classic, jumbo, vintage,
  ...Object.fromEntries(DECKS.filter((d) => d.kind === 'themed').map((d) => [d.id, (r: number, s: number) => themedFace(d.id, r, s)])),
};

mkdirSync('public/art/faces', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const page = await browser.newPage({ viewport: { width: cw * cols, height: ch * 5 }, deviceScaleFactor: 1 });
await page.goto(`file://${process.cwd()}/node_modules/@fontsource-variable/rokkitt/LICENSE`);
const { readFileSync } = await import('node:fs');
const font = readFileSync('node_modules/@fontsource-variable/rokkitt/files/rokkitt-latin-wght-normal.woff2').toString('base64');
for (const [name, face] of Object.entries(decks)) {
  let html = '';
  for (let i = 0; i < 65; i++) {
    const c = i < 52 ? face(i >> 2, i & 3) : i < 55 ? (i === 52 && DECKS.find((d) => d.id === name)?.kind === 'themed' ? themedBack(name) : backs[i - 52]!) : '';
    html += `<div style="position:absolute;left:${(i % cols) * cw}px;top:${Math.floor(i / cols) * ch}px;width:${cw}px;height:${ch}px">${c}</div>`;
  }
  await page.setContent(`<style>@font-face{font-family:Rokkitt;font-weight:100 900;src:url(data:font/woff2;base64,${font})}body{margin:0}</style>${html}`);
  await page.evaluate(() => document.fonts.load('700 100px Rokkitt').then(() => document.fonts.ready));
  const png = await page.screenshot({ omitBackground: true, type: 'png' });
  const webp = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    c.getContext('2d')!.drawImage(img, 0, 0);
    return c.toDataURL('image/webp', 0.82).split(',')[1]!;
  }, png.toString('base64'));
  writeFileSync(`public/art/deck-${name}.webp`, Buffer.from(webp, 'base64'));
  // A small fan of four cards for the deck picker.
  const thumb = await page.evaluate(async ([b64, w, h, c]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const out = Object.assign(document.createElement('canvas'), { width: 300, height: 126 });
    const x = out.getContext('2d')!;
    x.imageSmoothingQuality = 'high';
    [47, 42, 37, 48].forEach((i, k) => x.drawImage(img, (i % c) * w, Math.floor(i / c) * h, w, h, k * 71, 3, 86, 120));
    return out.toDataURL('image/webp', 0.86).split(',')[1]!;
  }, [png.toString('base64'), cw, ch, cols] as const);
  writeFileSync(`public/art/thumb-${name}.webp`, Buffer.from(thumb, 'base64'));
}

const TONES = ['f6c650', '8cc7f0', 'f0937a', '7fc8a9', 'c9b3ea', 'f3a9c0', 'b9d46a', 'e8b98a'];
/** Hair style, whether bearded, whether in glasses. */
const LOOKS: Record<string, [hair: number, beard?: boolean, glasses?: boolean]> = {
  mabel: [48, false, true], teo: [18, true], june: [41], anders: [32, true, true], priyanka: [23], cass: [37], ibrahim: [60, true], vesna: [57, false, true],
  dot: [30], remy: [33], sunny: [47], walt: [25, false, true], noor: [10], gus: [44, true], ines: [2], kofi: [22], bea: [59], lars: [42], you: [5],
  hal: [15, true], odile: [61], desmond: [26, false, true], lin: [13], fleur: [45], gil: [34, true], irina: [39, false, true], ambrose: [62, true, true],
  tuck: [55, true], bibi: [28], noah: [19, false, true], queenie: [46], pearl: [11, false, true], bruno: [21, true], sylvie: [8], maxim: [50],
  ada: [36], milo: [27, false, true], rosa: [42], quincy: [58, true],
};
Object.entries(LOOKS).forEach(([id, [hair, beard, glasses]], i) => {
  const a = createAvatar(notionists, {
    seed: `dojo-${id}`, hair: [`variant${String(hair).padStart(2, '0')}`] as never, beardProbability: beard ? 100 : 0, glassesProbability: glasses ? 100 : 0,
    backgroundColor: [TONES[i % TONES.length]!], bodyIconProbability: 0, gestureProbability: 0, scale: 118, translateY: 6,
  });
  writeFileSync(`public/art/faces/${id}.svg`, a.toString());
});
for (const p of [...COACHES, ...OPPONENTS, ...HOUSE_COACHES, ...Object.values(DEALERS)]) if (!LOOKS[p.id]) throw new Error(`No portrait for ${p.id}`);

// App icon: one chip.
const spots = Array.from({ length: 8 }, (_, i) => `<rect x="236" y="26" width="40" height="66" rx="4" fill="#fbf7ee" transform="rotate(${i * 45} 256 256)"/>`).join('');
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#1b6a63"/><circle cx="256" cy="256" r="230" fill="#f6c650"/>${spots}<circle cx="256" cy="256" r="150" fill="#2b1e3f"/><svg x="166" y="166" width="180" height="180" viewBox="0 0 100 100"><path d="${PIP[3]}" fill="#fbf7ee"/></svg></svg>`;
writeFileSync('public/art/icon.svg', icon);
for (const size of [180, 512]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}</style>${icon.replace('<svg ', `<svg width="${size}" height="${size}" `)}`);
  await page.screenshot({ path: `public/art/icon-${size}.png` });
}
await browser.close();
console.log('Art written to public/art');
