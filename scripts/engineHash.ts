import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Files outside the engine folder that are compiled into it. */
const SHARED_SOURCES = [
  'src/constants/huddinge.ts',
  'src/types/mapBridge.ts',
  'src/utils/mapProjection.ts',
  'src/utils/mapVisibility.ts',
];

/** Fingerprint of everything that ends up in the engine bundle. */
export function hashEngineSources(root: string): string {
  const engine = readdirSync(join(root, 'src/map/engine')).map((name) => `src/map/engine/${name}`);
  const hash = createHash('sha256');
  for (const file of [...engine, ...SHARED_SOURCES].sort()) {
    hash.update(file).update(readFileSync(join(root, file), 'utf8').replace(/\r\n/g, '\n'));
  }
  return hash.digest('hex').slice(0, 16);
}
