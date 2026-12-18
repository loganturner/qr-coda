import { defineConfig } from 'astro/config';

// PUBLIC_PLAY_ORIGIN: where the sandboxed player page is served. In production this must be a
// different origin from the site (for example https://play.example.org). Locally it falls back
// to the same server, which is fine for previewing but gives no origin isolation.
export default defineConfig({
  output: 'static',
  site: process.env.SITE_URL || undefined,
});
