import { match } from './calibrate';
const [a, b, n, seed, v] = process.argv.slice(2);
const r = match((v ?? 'nlhe') as never, +a!, +b!, +n!, +seed!, true); console.log(v ?? 'nlhe', `${a}v${b}`, n, r.bb100.toFixed(1), '±', r.se.toFixed(1));
