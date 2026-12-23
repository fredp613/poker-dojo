/**
 * Five original decks. Every person, team and name here is invented: no real players, clubs,
 * leagues or logos. The portraits are drawn from a handful of shapes, so they are ours to share.
 */
export const PIP = [
  'M50 8c-13 0-22 10-22 21 0 5 2 9 4 12-15-2-26 7-26 20 0 12 9 21 21 21 9 0 16-5 19-12-1 12-5 19-12 24h32c-7-5-11-12-12-24 3 7 10 12 19 12 12 0 21-9 21-21 0-13-11-22-26-20 2-3 4-7 4-12C72 18 63 8 50 8z',
  'M50 4 86 50 50 96 14 50z',
  'M50 92C24 70 6 54 6 33 6 18 17 8 30 8c9 0 16 5 20 13C54 13 61 8 70 8c13 0 24 10 24 25 0 21-18 37-44 59z',
  'M50 6C36 24 8 40 8 60c0 12 9 21 20 21 8 0 14-4 18-10-1 11-5 18-11 23h30c-6-5-10-12-11-23 4 6 10 10 18 10 11 0 20-9 20-21C92 40 64 24 50 6z',
];
export const pip = (suit: number, ink: string, x: number, y: number, s: number, o = 1) => `<svg x="${x}" y="${y}" width="${s}" height="${s}" viewBox="0 0 100 100" opacity="${o}"><path d="${PIP[suit]}" fill="${ink}"/></svg>`;
const INK = ['#1b1f2a', '#c01d2c', '#c01d2c', '#1b1f2a'];
const KEN = '23456789TJQKA';

type Hair = 'short' | 'flat' | 'afro' | 'long' | 'bun' | 'bald' | 'mop' | 'braids' | 'slick';
interface Face {
  name: string;
  no: number;
  skin: string;
  hair: Hair;
  tone: string;
  beard?: 'full' | 'tash' | 'stubble';
  look?: 'grin' | 'mean' | 'cool';
  extra?: 'patch' | 'scar' | 'gap' | 'glasses' | 'paint';
}
interface Theme {
  font: string;
  paper: string;
  /** Colours by suit: shirt, trim, background, background pattern. */
  kit: [string, string, string, string][];
  cast: Face[];
  wear: (f: Face, a: string, b: string) => string;
  hat: (f: Face, a: string, b: string) => string;
  scene: (bg: string, p: string) => string;
  motif: (x: number, y: number, s: number, o: number) => string;
  back: [string, string, string];
}

const S = ['#f3cfb4', '#e9b088', '#c98f63', '#a9714b', '#7b4c31', '#5a3523'];

function hairBack(f: Face): string {
  const c = `fill="${f.tone}"`;
  if (f.hair === 'afro') return `<circle cx="120" cy="150" r="60" ${c}/>`;
  if (f.hair === 'long') return `<path d="M72 150c0-40 20-62 48-62s48 22 48 62l6 70H66z" ${c}/>`;
  if (f.hair === 'mop') return `<path d="M70 176c-6-50 14-84 50-84s56 34 50 84z" ${c}/>`;
  if (f.hair === 'bun') return `<circle cx="120" cy="92" r="19" ${c}/>`;
  if (f.hair === 'braids') return [78, 92, 148, 162].map((x) => `<rect x="${x - 5}" y="140" width="10" height="82" rx="5" ${c}/>`).join('');
  return '';
}
function hairFront(f: Face): string {
  const c = `fill="${f.tone}"`;
  switch (f.hair) {
    case 'flat': return `<path d="M80 146V98q0-6 6-6h68q6 0 6 6v48q-6-24-18-28H98q-12 4-18 28z" ${c}/>`;
    case 'afro': return `<path d="M80 150q4-36 40-36t40 36q8-52-40-54t-40 54z" ${c}/>`;
    case 'long': case 'braids': case 'bun': return `<path d="M79 156q-2-54 41-54t41 54q-8-30-41-34-33 4-41 34z" ${c}/>`;
    case 'mop': return `<path d="M78 158q-4-58 42-58t42 58q-6-18-16-26-14 10-26-2-12 12-26 2-10 8-16 26z" ${c}/>`;
    case 'slick': return `<path d="M79 150q-2-48 41-50 42 0 41 50-6-26-30-30-34 0-52 30z" ${c}/>`;
    case 'bald': return '';
    default: return `<path d="M79 148q-2-46 41-46t41 46q-6-22-20-24H99q-14 2-20 24z" ${c}/>`;
  }
}
const shade = (c: string) => `#${[1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * 0.8).toString(16).padStart(2, '0')).join('')}`;

function head(f: Face): string {
  const ink = '#20151c';
  const mean = f.look === 'mean';
  const brow = (x: number, d: number) => `<path d="M${x - 11} ${mean ? 147 + d * 5 : 146}L${x + 11} ${mean ? 147 - d * 5 : 146}" stroke="${f.hair === 'bald' ? ink : f.tone}" stroke-width="5.5" stroke-linecap="round"/>`;
  const eye = (x: number) => f.look === 'cool' ? `<path d="M${x - 8} 160h16" stroke="${ink}" stroke-width="4.5" stroke-linecap="round"/>` : `<ellipse cx="${x}" cy="160" rx="8" ry="7" fill="#fff"/><circle cx="${x + 1}" cy="160.500" r="4.200" fill="${ink}"/>`;
  const mouth = f.look === 'grin'
    ? `<path d="M102 190q18 5 36 0-3 17-18 17t-18-17z" fill="#fff" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>${f.extra === 'gap' ? `<rect x="113" y="193" width="7" height="8" fill="${ink}"/>` : ''}`
    : `<path d="M106 ${mean ? 200 : 194}q14 ${mean ? -9 : 9} 28 0" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`;
  const beard = f.beard === 'full' ? `<path d="M80 168q4 14 18 12 22-10 44 0 14 2 18-12 2 54-40 56-42-2-40-56z" fill="${f.tone}"/>`
    : f.beard === 'tash' ? `<path d="M96 188q10-11 24-5 14-6 24 5-12 4-24 0-12 4-24 0z" fill="${f.tone}"/>`
    : f.beard === 'stubble' ? `<path d="M82 174q6 12 38 8 32 4 38-8 0 44-38 46-38-2-38-46z" fill="${f.tone}" opacity=".28"/>` : '';
  const extra = f.extra === 'patch' ? `<path d="M78 138l84 16" stroke="${ink}" stroke-width="4"/><path d="M90 148h26q0 24-13 24t-13-24z" fill="${ink}"/>`
    : f.extra === 'scar' ? `<path d="M146 166l8 22M144 174l9-3M147 182l9-3" stroke="#a04a3c" stroke-width="3" stroke-linecap="round"/>`
    : f.extra === 'glasses' ? `<g fill="none" stroke="${ink}" stroke-width="5"><rect x="87" y="148" width="28" height="23" rx="8"/><rect x="125" y="148" width="28" height="23" rx="8"/><path d="M115 157h10"/></g>`
    : f.extra === 'paint' ? `<path d="M92 173h20M128 173h20" stroke="${ink}" stroke-width="7" stroke-linecap="round"/>` : '';
  return `<rect x="103" y="198" width="34" height="42" fill="${shade(f.skin)}"/><ellipse cx="79" cy="164" rx="8" ry="12" fill="${f.skin}"/><ellipse cx="161" cy="164" rx="8" ry="12" fill="${f.skin}"/>
  <path d="M80 150q0-44 40-44t40 44v26q0 44-40 44t-40-44z" fill="${f.skin}"/>${beard}<path d="M120 164l-6 16h10" fill="none" stroke="${shade(f.skin)}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>${brow(103, -1)}${brow(137, 1)}${eye(103)}${eye(137)}${mouth}${extra}`;
}
const torso = (fill: string) => `<path d="M34 336c0-58 14-84 52-94 18 14 50 14 68 0 38 10 52 36 52 94z" fill="${fill}"/>`;
const number = (f: Face, c: string, font: string, y = 304, size = 50) => `<text x="120" y="${y}" text-anchor="middle" font-family="${font}" font-weight="800" font-size="${size}" fill="${c}">${f.no}</text>`;

export const THEMES: Record<string, Theme> = {
  outlaws: {
    font: 'Rokkitt', paper: '#ecdcb4', back: ['#4a2f1d', '#8a6238', '#ecdcb4'],
    kit: [['#3d4a3a', '#c9b27c', '#d8c28d', '#b99c62'], ['#6b2f22', '#e2c78a', '#d8c28d', '#b99c62'], ['#7a3030', '#e8d3a0', '#d8c28d', '#b99c62'], ['#2f2c33', '#b9a37a', '#d8c28d', '#b99c62']],
    cast: [
      { name: 'Buttons Malloy', no: 200, skin: S[1]!, hair: 'mop', tone: '#8a4a22', look: 'grin', extra: 'gap' }, { name: 'Quick Nell', no: 500, skin: S[2]!, hair: 'braids', tone: '#2a1a16', look: 'mean' }, { name: 'Deacon Crowe', no: 900, skin: S[4]!, hair: 'short', tone: '#1c1512', beard: 'full', look: 'mean' },
      { name: 'Two-Coat Tully', no: 150, skin: S[0]!, hair: 'slick', tone: '#3a261a', beard: 'tash', look: 'cool' }, { name: 'Duchess Vane', no: 750, skin: S[0]!, hair: 'bun', tone: '#a03d20', look: 'cool' }, { name: 'Banker Boggs', no: 990, skin: S[1]!, hair: 'bald', tone: '#6d6258', beard: 'full', extra: 'glasses' },
      { name: 'Sparrow Finch', no: 120, skin: S[3]!, hair: 'afro', tone: '#1c1512', look: 'grin' }, { name: 'Ruby Rattler', no: 640, skin: S[1]!, hair: 'long', tone: '#6b1f1a', look: 'mean', extra: 'scar' }, { name: 'Big Hush', no: 880, skin: S[5]!, hair: 'bald', tone: '#1c1512', beard: 'tash', look: 'mean' },
      { name: 'Ink Pascoe', no: 330, skin: S[2]!, hair: 'slick', tone: '#17110f', beard: 'stubble', extra: 'patch' }, { name: 'Midnight Mags', no: 700, skin: S[4]!, hair: 'long', tone: '#17110f', look: 'cool' }, { name: 'The Undertaker’s Son', no: 999, skin: S[0]!, hair: 'mop', tone: '#cfc6b6', beard: 'full', look: 'mean', extra: 'scar' },
    ],
    wear: (_f, a, b) => `${torso(a)}<path d="M86 242l34 52 34-52-12 8q-22 12-44 0z" fill="#efe4cb"/><path d="M84 238q36 26 72 0l6 20q-42 30-84 0z" fill="${b}"/>`,
    hat: (f, a, b) => ['bun', 'afro'].includes(f.hair) ? '' : `<ellipse cx="120" cy="122" rx="84" ry="15" fill="${shade(a)}"/><path d="M76 122q0-56 24-54 20 9 40 0 24-2 24 54z" fill="${a}"/><rect x="76" y="106" width="88" height="13" fill="${b}"/>`,
    scene: (bg, p) => `<rect width="240" height="336" fill="${bg}"/><g fill="none" stroke="${p}" stroke-width="3"><rect x="14" y="14" width="212" height="308"/></g>${[40, 90, 140, 190, 240].map((y, i) => `<path d="M${20 + i * 9} ${y}h${150 - i * 14}" stroke="${p}" stroke-width="1.500" opacity=".5"/>`).join('')}`,
    motif: (x, y, s, o) => `<g transform="translate(${x} ${y}) scale(${s / 100})" opacity="${o}"><path d="M50 4l12 28 30 3-23 20 7 30-26-16-26 16 7-30L8 35l30-3z" fill="#a5763a"/></g>`,
  },
  hoops: {
    font: 'Rokkitt', paper: '#f7ead2', back: ['#5b2a86', '#ff7a3d', '#38c6c0'],
    kit: [['#1f7a5a', '#f4e04d', '#e8b06f', '#d0934d'], ['#d9552b', '#f7f0df', '#3fb8b0', '#5dd0c6'], ['#b4235a', '#ffd166', '#7d4fc0', '#9a70d8'], ['#26262e', '#ff7a3d', '#f0a35c', '#d98a40']],
    cast: [
      { name: 'Slick Morrow', no: 41, skin: S[4]!, hair: 'flat', tone: '#17110f', look: 'grin' }, { name: 'Tasha Vaughn-Bell', no: 7, skin: S[3]!, hair: 'braids', tone: '#17110f', look: 'cool' }, { name: 'Moses Tremaine', no: 55, skin: S[5]!, hair: 'bald', tone: '#17110f', beard: 'full', look: 'mean' },
      { name: 'Dizzy Okoro', no: 16, skin: S[5]!, hair: 'afro', tone: '#17110f', look: 'grin', extra: 'gap' }, { name: 'June Castellan', no: 9, skin: S[1]!, hair: 'bun', tone: '#5a321d', look: 'grin' }, { name: 'Stretch Halvorsen', no: 72, skin: S[0]!, hair: 'mop', tone: '#d8b04f', beard: 'tash' },
      { name: 'Pogo Reyes', no: 19, skin: S[2]!, hair: 'flat', tone: '#1c1512', beard: 'stubble', look: 'cool' }, { name: 'Coco Baptiste', no: 27, skin: S[4]!, hair: 'afro', tone: '#5a2d16', look: 'grin' }, { name: 'Iron Lou Danvers', no: 64, skin: S[3]!, hair: 'short', tone: '#17110f', beard: 'full', look: 'mean', extra: 'glasses' },
      { name: 'Whisper Quill', no: 38, skin: S[4]!, hair: 'short', tone: '#17110f', look: 'cool', extra: 'glasses' }, { name: 'Roz Delacroix', no: 81, skin: S[2]!, hair: 'long', tone: '#2a1a16', look: 'mean' }, { name: 'King Barnaby', no: 90, skin: S[5]!, hair: 'flat', tone: '#17110f', beard: 'tash', look: 'grin' },
    ],
    wear: (f, a, b) => `<path d="M34 336c0-58 14-84 52-94 18 14 50 14 68 0 38 10 52 36 52 94z" fill="${f.skin}"/><path d="M66 336V250l24-8q6 30 30 30t30-30l24 8v86z" fill="${a}"/><path d="M90 242q6 30 30 30t30-30" fill="none" stroke="${b}" stroke-width="8"/><path d="M66 250v86M174 250v86" stroke="${b}" stroke-width="7"/>${number(f, b, 'Rokkitt', 326)}`,
    hat: (f, a, b) => f.hair === 'bald' || f.hair === 'mop' ? `<path d="M80 134q40-14 80 0v14q-40-14-80 0z" fill="${b}"/><path d="M80 141q40-14 80 0" fill="none" stroke="${a}" stroke-width="3"/>` : '',
    scene: (bg, p) => `<rect width="240" height="336" fill="${bg}"/>${Array.from({ length: 9 }, (_, i) => `<path d="M${i * 34 - 40} 336l46-120-22-10 58-206" fill="none" stroke="${p}" stroke-width="${i % 2 ? 10 : 4}" opacity=".55"/>`).join('')}${[[34, 230], [204, 60], [212, 210], [60, 46]].map(([x, y], i) => i % 2 ? `<circle cx="${x}" cy="${y}" r="13" fill="none" stroke="#fff" stroke-width="5" opacity=".7"/>` : `<path d="M${x! - 14} ${y! + 12}l14-26 14 26z" fill="none" stroke="#fff" stroke-width="5" opacity=".7"/>`).join('')}`,
    motif: (x, y, s, o) => `<g transform="translate(${x} ${y}) scale(${s / 100})" opacity="${o}"><circle cx="50" cy="50" r="46" fill="#e0752d"/><g fill="none" stroke="#5a2a10" stroke-width="4"><circle cx="50" cy="50" r="46"/><path d="M50 4v92M4 50h92M18 18q30 32 0 64M82 18q-30 32 0 64"/></g></g>`,
  },
  rink: {
    font: 'Rokkitt', paper: '#eef4f7', back: ['#1d3a5f', '#c9dbe6', '#b3362e'],
    kit: [['#2f5d43', '#efe6cf', '#d4e3ea', '#b9d0db'], ['#274b7a', '#e9c15a', '#d4e3ea', '#b9d0db'], ['#8f2b2b', '#efe6cf', '#d4e3ea', '#b9d0db'], ['#2b2b30', '#d99a2b', '#d4e3ea', '#b9d0db']],
    cast: [
      { name: 'Teeth Tremblay-Roy', no: 14, skin: S[0]!, hair: 'mop', tone: '#6b3f22', look: 'grin', extra: 'gap' }, { name: 'Agnes Thunder', no: 6, skin: S[1]!, hair: 'braids', tone: '#a8642c', look: 'mean' }, { name: 'Ox Lindqvist', no: 44, skin: S[0]!, hair: 'short', tone: '#d8b04f', beard: 'full', look: 'mean' },
      { name: 'Pepper Gagnier', no: 18, skin: S[1]!, hair: 'slick', tone: '#2a1a16', beard: 'tash', look: 'cool' }, { name: 'Dot Kowalchuk', no: 3, skin: S[0]!, hair: 'bun', tone: '#cfc6b6', look: 'grin', extra: 'gap' }, { name: 'The Reverend', no: 77, skin: S[4]!, hair: 'short', tone: '#17110f', beard: 'full', look: 'cool' },
      { name: 'Sticks McAllen', no: 21, skin: S[0]!, hair: 'mop', tone: '#b5502a', look: 'mean', extra: 'scar' }, { name: 'Lucille Frost', no: 12, skin: S[2]!, hair: 'long', tone: '#17110f', look: 'cool' }, { name: 'Boom Boom Bilodeau', no: 52, skin: S[1]!, hair: 'bald', tone: '#3a261a', beard: 'tash', look: 'grin', extra: 'gap' },
      { name: 'Nails Petrenko', no: 26, skin: S[0]!, hair: 'flat', tone: '#8d7a5f', look: 'mean', extra: 'scar' }, { name: 'Maeve Blackice', no: 31, skin: S[3]!, hair: 'afro', tone: '#1c1512', look: 'mean' }, { name: 'Grandpa Zamboski', no: 88, skin: S[0]!, hair: 'bald', tone: '#e6e0d3', beard: 'full', look: 'grin' },
    ],
    wear: (f, a, b) => `${torso(a)}<path d="M36 312q84-14 168 0v-22q-84-14-168 0zM44 276q76-14 152 0v-10q-76-14-152 0z" fill="${b}"/><path d="M86 240q34 26 68 0l4 14q-38 26-76 0z" fill="${b}"/><path d="M112 262l8 14 8-14" fill="none" stroke="#fff" stroke-width="4"/><circle cx="120" cy="302" r="27" fill="${a}"/>${number(f, b, 'Rokkitt', 316, 38)}`,
    hat: (f, a, b) => f.hair === 'bald' ? `<path d="M78 140q0-46 42-46t42 46z" fill="${a}"/><path d="M76 128h88v16H76z" fill="${b}"/><circle cx="120" cy="90" r="12" fill="${b}"/>` : '',
    scene: (bg, p) => `<rect width="240" height="336" fill="${bg}"/><path d="M0 120h240" stroke="#b3362e" stroke-width="10" opacity=".55"/><circle cx="120" cy="200" r="104" fill="none" stroke="#3d6ea5" stroke-width="6" opacity=".5"/>${Array.from({ length: 16 }, (_, i) => `<path d="M${(i * 53) % 230} ${(i * 71) % 320}l${20 + (i % 4) * 9} ${8 - (i % 5) * 5}" stroke="${p}" stroke-width="3" stroke-linecap="round"/>`).join('')}`,
    motif: (x, y, s, o) => `<g transform="translate(${x} ${y}) scale(${s / 100})" opacity="${o}"><path d="M22 6l34 66M78 6L44 72" stroke="#8a5a34" stroke-width="8" stroke-linecap="round"/><path d="M56 72h28M44 72H16" stroke="#8a5a34" stroke-width="11" stroke-linecap="round"/><ellipse cx="50" cy="88" rx="17" ry="7" fill="#20151c"/></g>`,
  },
  gridiron: {
    font: 'Rokkitt', paper: '#eef0df', back: ['#24452c', '#e9e2c8', '#c4572a'],
    kit: [['#3a6b35', '#f0d264', '#6f9a58', '#83ad6a'], ['#c4572a', '#fff2dc', '#5f8f4e', '#74a562'], ['#8a2342', '#dfe3e8', '#6f9a58', '#83ad6a'], ['#2c3440', '#e0a02e', '#5f8f4e', '#74a562']],
    cast: [
      { name: 'Turbo Lyle Banks', no: 24, skin: S[4]!, hair: 'short', tone: '#17110f', look: 'grin', extra: 'paint' }, { name: 'Bea “Blitz” Novak', no: 51, skin: S[0]!, hair: 'long', tone: '#d8b04f', look: 'mean', extra: 'paint' }, { name: 'Truck Hollister', no: 78, skin: S[5]!, hair: 'bald', tone: '#17110f', beard: 'full', look: 'mean' },
      { name: 'Skip Delaney', no: 11, skin: S[1]!, hair: 'mop', tone: '#8a4a22', look: 'cool', extra: 'paint' }, { name: 'Zora Pike', no: 33, skin: S[4]!, hair: 'braids', tone: '#17110f', look: 'cool', extra: 'paint' }, { name: 'Meatloaf Marsh', no: 63, skin: S[0]!, hair: 'short', tone: '#b5502a', beard: 'full', look: 'grin', extra: 'gap' },
      { name: 'Hands Oyelaran', no: 85, skin: S[5]!, hair: 'flat', tone: '#17110f', look: 'grin' }, { name: 'Lena Lockjaw', no: 45, skin: S[2]!, hair: 'bun', tone: '#2a1a16', look: 'mean', extra: 'paint' }, { name: 'Coach Pop Grady', no: 1, skin: S[1]!, hair: 'bald', tone: '#cfc6b6', beard: 'tash', look: 'mean', extra: 'glasses' },
      { name: 'Ghost Whitlock', no: 28, skin: S[3]!, hair: 'short', tone: '#17110f', look: 'cool', extra: 'paint' }, { name: 'Tank Irena', no: 99, skin: S[0]!, hair: 'slick', tone: '#20151c', look: 'mean', extra: 'scar' }, { name: 'Bishop Colt', no: 12, skin: S[1]!, hair: 'slick', tone: '#5a321d', beard: 'stubble', look: 'grin' },
    ],
    wear: (f, a, b) => `<path d="M14 336c-2-62 20-92 66-98 24 16 56 16 80 0 46 6 68 36 66 98z" fill="${a}"/><path d="M84 238q36 28 72 0l4 10q-40 30-80 0z" fill="${b}"/><path d="M22 290q12-34 40-42M218 290q-12-34-40-42" fill="none" stroke="${b}" stroke-width="9"/>${number(f, b, 'Rokkitt', 324, 58)}`,
    hat: (f, a, b) => f.name.startsWith('Coach') ? `<path d="M78 134q0-40 42-40t42 40z" fill="${a}"/><path d="M76 130h92q10 0 12 10H76z" fill="${b}"/>` : ['bun', 'long', 'braids'].includes(f.hair) ? '' : `<path d="M68 196q-10-104 52-104t52 104l-12 2q4-52-14-64H94q-18 12-14 64z" fill="${a}"/><path d="M113 93h14v40h-14z" fill="${b}"/><path d="M74 186h22v24h48v-24h22M74 202h92" fill="none" stroke="#dfe3e8" stroke-width="6" stroke-linejoin="round"/>`,
    scene: (bg, p) => `<rect width="240" height="336" fill="${bg}"/>${[0, 2, 4, 6].map((i) => `<rect y="${i * 48}" width="240" height="48" fill="${p}"/>`).join('')}${[48, 96, 144, 192, 240].map((y) => `<path d="M0 ${y}h240" stroke="#fff" stroke-width="3" opacity=".6"/><path d="M20 ${y + 20}v10M220 ${y + 20}v10" stroke="#fff" stroke-width="3" opacity=".6"/>`).join('')}`,
    motif: (x, y, s, o) => `<g transform="translate(${x} ${y}) scale(${s / 100}) rotate(-28 50 50)" opacity="${o}"><path d="M2 50q48-56 96 0-48 56-96 0z" fill="#8a4a26"/><path d="M34 50h32M42 43v14M50 42v16M58 43v14" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M17 36v28M83 36v28" stroke="#fff" stroke-width="5"/></g>`,
  },
  pitch: {
    font: 'Rokkitt', paper: '#eaf3e4', back: ['#7a1f3d', '#f3e9d2', '#2f8f83'],
    kit: [['#1f6b4c', '#f3e9d2', '#8cc08a', '#7ab27a'], ['#e8a13a', '#23405c', '#8cc08a', '#7ab27a'], ['#a8233f', '#f3e9d2', '#8cc08a', '#7ab27a'], ['#263a5e', '#9fd3e8', '#8cc08a', '#7ab27a']],
    cast: [
      { name: 'Nico Farolito', no: 17, skin: S[2]!, hair: 'mop', tone: '#2a1a16', look: 'grin' }, { name: 'Saoirse Quirke', no: 8, skin: S[0]!, hair: 'bun', tone: '#b5502a', look: 'cool' }, { name: 'Baba Diallo-Ruiz', no: 34, skin: S[5]!, hair: 'short', tone: '#17110f', beard: 'full', look: 'grin' },
      { name: 'Teo Paperboots', no: 22, skin: S[1]!, hair: 'slick', tone: '#3a261a', beard: 'stubble', look: 'cool' }, { name: 'Amara Swift', no: 13, skin: S[4]!, hair: 'braids', tone: '#17110f', look: 'grin' }, { name: 'Old Man Brannigan', no: 40, skin: S[0]!, hair: 'bald', tone: '#cfc6b6', beard: 'tash', look: 'mean' },
      { name: 'Zé Trovão', no: 29, skin: S[3]!, hair: 'afro', tone: '#1c1512', look: 'grin' }, { name: 'Ingrid Vollmer', no: 5, skin: S[0]!, hair: 'long', tone: '#d8b04f', look: 'mean' }, { name: 'The Professor', no: 60, skin: S[2]!, hair: 'mop', tone: '#6d6258', beard: 'full', extra: 'glasses' },
      { name: 'Jinx Abernathy', no: 36, skin: S[1]!, hair: 'flat', tone: '#d8d4cb', look: 'mean', extra: 'scar' }, { name: 'Yuki Tanabe-Holt', no: 15, skin: S[1]!, hair: 'bun', tone: '#17110f', look: 'cool' }, { name: 'Goalie Gustavo', no: 1, skin: S[3]!, hair: 'long', tone: '#17110f', beard: 'tash', look: 'grin' },
    ],
    wear: (f, a, b) => `${torso(a)}${f.no % 2 ? [62, 96, 138, 172].map((x) => `<path d="M${x} 246h12v90h-12z" fill="${b}" opacity=".85"/>`).join('') : `<path d="M40 296l160-46v26L40 322z" fill="${b}" opacity=".9"/>`}<path d="M92 238l28 26 28-26 10 8-38 34-38-34z" fill="${b}"/><circle cx="120" cy="306" r="25" fill="${a}"/>${number(f, '#fff', 'Rokkitt', 319, 36)}`,
    hat: (f, _a, b) => f.hair === 'long' ? `<path d="M80 134q40-12 80 0v10q-40-12-80 0z" fill="${b}"/>` : '',
    scene: (bg, p) => `<rect width="240" height="336" fill="${bg}"/>${[0, 2, 4, 6].map((i) => `<rect x="${i * 40 - 20}" width="40" height="336" fill="${p}"/>`).join('')}<circle cx="120" cy="170" r="96" fill="none" stroke="#fff" stroke-width="5" opacity=".65"/><path d="M0 170h240" stroke="#fff" stroke-width="5" opacity=".65"/>`,
    motif: (x, y, s, o) => `<g transform="translate(${x} ${y}) scale(${s / 100})" opacity="${o}"><circle cx="50" cy="50" r="45" fill="#fff" stroke="#20151c" stroke-width="4"/><path d="M50 32l17 12-6 20H39l-6-20z" fill="#20151c"/><path d="M50 32V7M67 44l24-8M61 64l15 21M39 64L24 85M33 44L9 36" stroke="#20151c" stroke-width="4"/></g>`,
  },
};

const card = (inner: string, paper: string) => `<svg width="240" height="336" viewBox="0 0 240 336" xmlns="http://www.w3.org/2000/svg"><defs><clipPath id="c"><rect x="1" y="1" width="238" height="334" rx="18"/></clipPath></defs><g clip-path="url(#c)"><rect width="240" height="336" fill="${paper}"/>${inner}</g><rect x="1" y="1" width="238" height="334" rx="18" fill="none" stroke="#b9b1a0" stroke-width="2"/></svg>`;

export function themedFace(id: string, rank: number, suit: number): string {
  const t = THEMES[id]!;
  const ink = INK[suit]!;
  const r = KEN[rank] === 'T' ? '10' : KEN[rank]!;
  const court = rank >= 9 && rank <= 11;
  // The corner always sits on clean paper, so rank and suit read the same as in any other deck.
  const corner = `<path d="M0 0h${court ? 88 : 0}v${court ? 146 : 0}q0 10-10 10H0z" fill="${t.paper}"/><text x="${r === '10' ? 8 : 15}" y="84" font-family="Rokkitt" font-weight="700" font-size="100" letter-spacing="${r === '10' ? -9 : 0}" fill="${ink}">${r}</text>${pip(suit, ink, 16, 94, 52)}`;
  if (!court) return card(`${rank === 12 ? t.motif(76, 150, 150, 1) + pip(suit, ink, 170, 26, 50) : t.motif(140, 14, 84, 0.3) + pip(suit, ink, 88, 176, 136)}${corner}`, t.paper);
  const f = t.cast[suit * 3 + rank - 9]!;
  const [a, b, bg, p] = t.kit[suit]!;
  const plate = id === 'outlaws'
    ? `<text x="158" y="50" text-anchor="middle" font-family="Rokkitt" font-weight="800" font-size="32" fill="#3a2414">WANTED</text>`
    : '';
  const size = Math.min(23, 380 / f.name.length);
  return card(`${t.scene(bg, p)}<g transform="translate(${id === 'outlaws' ? 27 : 30} ${id === 'outlaws' ? -14 : -44})">${hairBack(f)}${t.wear(f, a, b)}${head(f)}${hairFront(f)}${t.hat(f, a, b)}</g>${plate}
  <rect y="292" width="240" height="44" fill="${id === 'outlaws' ? '#ecdcb4' : a}"/><rect y="289" width="240" height="4" fill="${b}"/><text x="120" y="${320}" text-anchor="middle" font-family="Rokkitt" font-weight="700" font-size="${size}" fill="${id === 'outlaws' ? '#3a2414' : id === 'pitch' && suit === 1 ? '#23405c' : '#fff'}">${f.name}${id === 'outlaws' ? `  $${f.no}` : ''}</text>${corner}`, t.paper);
}

export function themedBack(id: string): string {
  const t = THEMES[id]!;
  const [a, b, c] = t.back;
  let m = '';
  for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) m += t.motif(34 + x * 62, 30 + y * 58, 46, (x + y) % 2 ? 0.95 : 0.55);
  return card(`<rect x="11" y="11" width="218" height="314" rx="11" fill="${a}"/><rect x="19" y="19" width="202" height="298" rx="7" fill="none" stroke="${b}" stroke-width="4"/>${m}<rect x="19" y="19" width="202" height="298" rx="7" fill="none" stroke="${c}" stroke-width="1.500"/>`, '#fdfcf8');
}
