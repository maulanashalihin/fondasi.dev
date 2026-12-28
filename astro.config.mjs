// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config

// Minimal TextMate grammar for Blood so ```blood fences get highlighted
// instead of falling back to plain text (Shiki has no built-in blood lang).
const bloodLang = {
  id: 'blood',
  name: 'blood',
  scopeName: 'source.blood',
  patterns: [
    { name: 'comment.line.double-slash.blood', match: '//.*$' },
    { name: 'string.quoted.double.blood', match: '"(?:\\\\.|[^"\\\\])*"' },
    { name: 'constant.numeric.blood', match: '\\b0x[0-9a-fA-F_]+\\b|\\b\\d[\\d_]*(?:\\.\\d+)?\\b' },
    { name: 'keyword.control.blood', match: '\\b(fn|let|mut|move|pub|priv|struct|enum|match|const|impl|trait|return|if|else|for|while|loop|break|continue|in|as|mod|use|unsafe)\\b' },
    { name: 'constant.language.blood', match: '\\b(true|false)\\b' },
    { name: 'entity.name.type.blood', match: '\\b[A-Z][A-Za-z0-9_]*\\b' },
    { name: 'entity.name.function.blood', match: '\\b[a-zA-Z_]\\w*(?=\\s*\\()' },
    { name: 'keyword.operator.blood', match: '=>|->|::' },
  ],
};

export default defineConfig({
  site: 'https://fondasi.dev',
  compressHTML: true,
  markdown: {
    shikiConfig: {
      // Single dark theme: code blocks stay dark in both site themes
      // (matches --code-bg), so token colors are always readable.
      theme: 'github-dark',
      langs: [bloodLang],
    },
  },
  redirects: {
    '/projects/fondasi': '/projects/fondasi-go',
    '/guides/id/deploy-app-fondasi-ke-vps': '/guides/id/deploy-rust-go-ke-vps',
    '/guides/en/cargo-forks-build-cache-showdown': '/guides/en/rust-target-4gb-cargo-fork-50mb',
  },
});
