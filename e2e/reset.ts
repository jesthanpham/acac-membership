import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

/** Empties the emulators and fills them with the demo data, so every run starts from the same place. */
export default async function reset() {
  for (const url of [
    'http://127.0.0.1:8080/emulator/v1/projects/demo-acac/databases/(default)/documents',
    'http://127.0.0.1:9099/emulator/v1/projects/demo-acac/accounts',
  ]) {
    const res = await fetch(url, { method: 'DELETE' });
    if (!res.ok) throw new Error(`Could not empty the emulator: ${url} answered ${res.status}`);
  }
  execFileSync(process.execPath, [join(__dirname, '../scripts/seed-emulators.mjs')], { stdio: 'inherit' });
}
