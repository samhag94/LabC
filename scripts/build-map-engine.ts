/**
 * Bundles the map engine and three.js into one HTML page and stores it as
 * `src/map/generated/mapEngine.json`. Metro ships that file like any other
 * module, so the WebView never has to load anything from a server or a CDN.
 *
 * Run `npm run build:map` after changing anything the engine imports. A unit
 * test compares `sourceHash` with the sources and fails if it was forgotten.
 */
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { hashEngineSources } from './engineHash';

const ROOT = join(__dirname, '..');

async function main(): Promise<void> {
  const result = await build({
    entryPoints: [join(ROOT, 'src/map/engine/main.ts')],
    bundle: true,
    minify: true,
    write: false,
    format: 'iife',
    // WebGL 2 needs iOS 15, which also has everything in ES2020.
    target: ['es2020', 'safari15', 'chrome90'],
    loader: { '.woff2': 'dataurl' },
    legalComments: 'none',
    logLevel: 'warning',
  });
  const script = result.outputFiles[0]!.text;
  const page = readFileSync(join(ROOT, 'src/map/engine/page.html'), 'utf8');
  // A function as replacement, because the script contains "$&" and the like.
  const html = page.replace('/*ENGINE*/', () => script);
  const output = join(ROOT, 'src/map/generated/mapEngine.json');
  writeFileSync(output, `${JSON.stringify({ sourceHash: hashEngineSources(ROOT), html })}\n`);
  console.log(`mapEngine.json: ${Math.round(html.length / 1024)} kB`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
