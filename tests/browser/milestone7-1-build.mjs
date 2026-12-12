import { build } from 'vite';

const outDir = process.argv[2];
if (!outDir) throw new Error('Supply a new fixture output directory');
await build({ build: { outDir, rolldownOptions: {
  input: { index: 'index.html', lifecycle: 'tests/browser/milestone7-1.html' },
} } });
