/**
 * Creates (or rotates) the root account. Writes the public half to src/config/root-trust.json
 * and the break-glass key to .root-secret, which is git-ignored. Rotating cancels every unused invite.
 */
import { existsSync, writeFileSync } from 'node:fs';
import { createRoot } from '../src/auth/crypto';

if (existsSync('src/config/root-trust.json') && !process.argv.includes('--rotate')) {
  console.error('A root already exists. Run "npm run root:rotate" to replace it.');
  process.exit(1);
}
const { breakGlass, trust } = await createRoot();
writeFileSync('src/config/root-trust.json', `${JSON.stringify(trust, null, 2)}\n`);
writeFileSync('.root-secret', `${breakGlass}\n`, { mode: 0o600 });
console.log('Root created. The break-glass key is in .root-secret: move it to a password manager, then delete the file.');
