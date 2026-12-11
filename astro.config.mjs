// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  site: 'https://fondasi.dev',
  compressHTML: true,
  markdown: {
    shikiConfig: {
      // Single dark theme: code blocks stay dark in both site themes
      // (matches --code-bg), so token colors are always readable.
      theme: 'github-dark',
    },
  },
  redirects: {
    '/projects/fondasi': '/projects/fondasi-go',
    '/guides/id/deploy-app-fondasi-ke-vps': '/guides/id/deploy-rust-go-ke-vps',
    '/guides/en/cargo-forks-build-cache-showdown': '/guides/en/rust-target-4gb-cargo-fork-50mb',
  },
});
