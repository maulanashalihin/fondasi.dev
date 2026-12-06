// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  site: 'https://fondasi.dev',
  compressHTML: true,
  redirects: {
    '/projects/fondasi': '/projects/fondasi-go',
  },
});
