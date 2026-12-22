import { defineConfig, type Plugin } from 'vite';
import type { Server } from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { simHash } from './scripts/sim-hash.ts';

/** Address used in link previews. Vercel sets it during a production build. */
const site = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? 'localhost'}`;

/** Leaderboard and rooms on this computer, with a database in memory. */
const backend: Plugin = {
  name: 'backend',
  async configureServer(server) {
    const { mount } = (await server.ssrLoadModule('/server/local.ts')) as typeof import('./server/local.ts');
    await mount(server.httpServer as Server, (h) => server.middlewares.use(h));
  },
  async configurePreviewServer(server) {
    Object.assign(globalThis, { __SIM__: simHash() });
    const { mount } = await import('./server/local.ts');
    await mount(server.httpServer as Server, (h) => server.middlewares.use(h));
  },
};

/** Writes the service worker with the names of all built files. */
const offline: Plugin = {
  name: 'offline',
  apply: (_, { command, isSsrBuild }) => command === 'build' && !isSsrBuild,
  generateBundle(_, bundle) {
    const files = ['/', '/ikon.svg', '/ikon-180.png', '/manifest.webmanifest', ...Object.keys(bundle).filter((f) => f !== 'index.html').map((f) => `/${f}`)];
    const page = bundle['index.html'];
    const version = createHash('sha256').update(files.join() + (page?.type === 'asset' ? page.source : '')).digest('hex').slice(0, 10);
    const source = readFileSync('src/worker.js', 'utf8').replace('%VERSION%', version).replace('%FILES%', JSON.stringify(files));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source });
  },
};

export default defineConfig(({ isSsrBuild }) => ({
  define: { __SIM__: JSON.stringify(simHash()) },
  build: isSsrBuild ? { target: 'node22', outDir: 'server-dist', copyPublicDir: false } : { target: 'es2022', chunkSizeWarningLimit: 900 },
  plugins: [{ name: 'site-address', transformIndexHtml: (html) => html.replaceAll('%SITE%', site) }, backend, offline],
}));
