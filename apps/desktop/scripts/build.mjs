import { build } from 'esbuild';

const shared = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  tsconfig: '../../tsconfig.json',
  logLevel: 'info',
};

await build({ ...shared, entryPoints: ['src/main.ts'], outfile: 'dist/main.cjs' });
await build({ ...shared, entryPoints: ['src/preload.ts'], outfile: 'dist/preload.cjs' });
