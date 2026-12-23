import { mkdirSync } from 'node:fs';
import trust from '../src/config/root-trust.json';
import { createApp } from './app';

const port = Number(process.env.PORT ?? 3000);
const origin = process.env.ORIGIN ?? `http://localhost:${port}`;
const dir = process.env.DATA_DIR ?? 'data';
mkdirSync(dir, { recursive: true });
if (!process.env.SESSION_SECRET && process.env.NODE_ENV === 'production') throw new Error('Set SESSION_SECRET in production.');

createApp({ dbFile: `${dir}/poker-dojo.sqlite`, trust, origin, sessionSecret: process.env.SESSION_SECRET, dist: 'dist' })
  .app.listen(port, () => console.log(`Poker Dojo is running at ${origin}`));
