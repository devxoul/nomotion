import { cp, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

const ROOT = import.meta.dir;
const SRC = join(ROOT, 'src');
const PUBLIC_DIR = join(ROOT, 'public');
const DIST = join(ROOT, 'dist');

const isProd = process.env.NODE_ENV === 'production';

async function clean(): Promise<void> {
  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });
}

async function bundle(): Promise<void> {
  const result = await Bun.build({
    entrypoints: [
      join(SRC, 'content.ts'),
      join(SRC, 'page-world.ts'),
      join(SRC, 'popup', 'popup.ts'),
    ],
    outdir: DIST,
    target: 'browser',
    format: 'esm',
    minify: isProd,
    sourcemap: isProd ? 'none' : 'linked',
    splitting: false,
    naming: '[name].js',
  });

  if (!result.success) {
    for (const log of result.logs) console.error(log);
    throw new Error('bun build failed');
  }
}

async function copyStatic(): Promise<void> {
  await cp(PUBLIC_DIR, DIST, { recursive: true });
  await cp(join(SRC, 'popup', 'popup.html'), join(DIST, 'popup.html'));
  await cp(join(SRC, 'popup', 'popup.css'), join(DIST, 'popup.css'));
}

async function main(): Promise<void> {
  const t0 = performance.now();
  await clean();
  await bundle();
  await copyStatic();
  const ms = (performance.now() - t0).toFixed(0);
  console.log(`✓ built ${isProd ? 'production' : 'development'} bundle in ${ms}ms → ${DIST}`);
}

await main();
