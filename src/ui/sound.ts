/** Table sounds made from filtered noise and short tones, so there are no audio files to load. */
let ctx: AudioContext | null = null;
let on = true;
export const setSound = (v: boolean) => {
  on = v;
};

function noise(ms: number, freq: number, q: number, gain: number, at = 0) {
  if (!ctx) return;
  const n = Math.floor((ctx.sampleRate * ms) / 1000);
  const b = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const s = ctx.createBufferSource();
  s.buffer = b;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.value = gain;
  s.connect(f).connect(g).connect(ctx.destination);
  s.start(ctx.currentTime + at);
}
function tone(freq: number, ms: number, gain: number, at = 0) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  const t = ctx.currentTime + at;
  o.frequency.value = freq;
  o.type = 'triangle';
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + ms / 1000);
}

export function play(what: 'deal' | 'chips' | 'check' | 'fold' | 'win' | 'turn' | 'bust' | 'spin' | 'dice') {
  if (!on) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    return;
  }
  if (what === 'deal') noise(70, 3200, 0.8, 0.16);
  if (what === 'fold') noise(110, 1500, 0.7, 0.12);
  if (what === 'check') noise(28, 260, 2, 0.6), noise(28, 240, 2, 0.5, 0.11);
  if (what === 'chips') for (let i = 0; i < 4; i++) noise(24, 4200 + i * 500, 9, 0.35, i * 0.035);
  if (what === 'win') for (let i = 0; i < 9; i++) noise(24, 3800 + Math.random() * 1800, 9, 0.3, i * 0.045);
  if (what === 'turn') tone(660, 140, 0.05), tone(880, 180, 0.05, 0.08);
  if (what === 'spin') {
    noise(4200, 900, 1.4, 0.07);
    for (let i = 0; i < 9; i++) noise(22, 2600 + Math.random() * 900, 6, 0.32, 3.5 + i * 0.11 + i * i * 0.012);
  }
  if (what === 'dice') for (let i = 0; i < 7; i++) noise(26, 900 + Math.random() * 900, 3, 0.4, 0.42 + i * 0.09 + Math.random() * 0.04);
  if (what === 'bust') tone(220, 320, 0.07);
}
