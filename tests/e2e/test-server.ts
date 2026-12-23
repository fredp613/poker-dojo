import { rmSync } from 'node:fs';
import { createApp } from '../../server/app';
import trust from './test-trust.json';

rmSync('/tmp/poker-dojo-e2e.sqlite', { force: true });
createApp({ dbFile: '/tmp/poker-dojo-e2e.sqlite', trust, origin: 'http://localhost:3100', dist: 'dist-e2e', authLimit: 500 }).app.listen(3100);
