import { defineConfig } from 'vite';

/** Address used in link previews. Vercel sets it during a production build. */
const site = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? 'localhost'}`;

export default defineConfig({
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  plugins: [{ name: 'site-address', transformIndexHtml: (html) => html.replaceAll('%SITE%', site) }],
});
