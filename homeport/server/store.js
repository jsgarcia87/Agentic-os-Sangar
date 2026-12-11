import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from './config.js';

// Persistencia mínima en JSON (escritura atómica: archivo temporal + rename).
export async function readJson(name, fallback) {
  try {
    return JSON.parse(await readFile(join(config.dataDir, name), 'utf8'));
  } catch {
    return fallback;
  }
}

export async function writeJson(name, value) {
  await mkdir(config.dataDir, { recursive: true });
  const path = join(config.dataDir, name);
  await writeFile(`${path}.tmp`, JSON.stringify(value, null, 2));
  await rename(`${path}.tmp`, path);
}
