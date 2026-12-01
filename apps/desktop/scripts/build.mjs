import { build } from 'esbuild';
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src');
const dist = path.join(root, 'dist');
rmSync(dist, { recursive: true, force: true });

const common = { bundle: true, sourcemap: true, logLevel: 'warning', target: 'node22' };
await build({ ...common, entryPoints: [path.join(src, 'main/index.ts')], outfile: path.join(dist, 'main/index.js'), platform: 'node', format: 'cjs', external: ['electron', 'get-windows'] });
await build({ ...common, entryPoints: [path.join(src, 'preload/index.ts')], outfile: path.join(dist, 'preload/index.js'), platform: 'node', format: 'cjs', external: ['electron'] });

const rendererSrc = path.join(src, 'renderer');
const rendererOut = path.join(dist, 'renderer');
mkdirSync(rendererOut, { recursive: true });
const files = readdirSync(rendererSrc);
const entries = files.filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts') && !f.endsWith('-view.ts')).map((f) => path.join(rendererSrc, f));
await build({ ...common, entryPoints: entries, outdir: rendererOut, platform: 'browser', format: 'iife', target: 'chrome130' });
for (const f of files.filter((f) => f.endsWith('.html') || f.endsWith('.css'))) cpSync(path.join(rendererSrc, f), path.join(rendererOut, f));
console.log('built', path.relative(process.cwd(), dist));
