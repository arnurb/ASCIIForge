import { readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = dirname(fileURLToPath(import.meta.url));

// Every examples/*.html page becomes its own entry, so each demo has its own URL.
const examples = Object.fromEntries(
  readdirSync(resolve(root, 'examples'))
    .filter((f) => f.endsWith('.html'))
    .map((f) => [f.replace(/\.html$/, ''), resolve(root, 'examples', f)]),
);

export default defineConfig({
  // GitHub Pages serves the site from /<repo>/; CI sets BASE_PATH.
  base: process.env.BASE_PATH ?? '/',
  // Community games import the engine as 'asciiforge', like a package.
  resolve: { alias: { asciiforge: resolve(root, 'src/index.ts') } },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: { index: resolve(root, 'index.html'), ...examples },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
