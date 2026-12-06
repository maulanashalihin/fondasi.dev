export interface ArchitectureLayer {
  layer: string;
  choice: string;
  notes: string;
}

export interface ProjectItem {
  slug: string;
  name: string;
  logo: string;
  badge: string;
  license: string;
  tagline: string;
  description: string;
  overview: string[];
  stack: string[];
  highlights: string[];
  architecture: ArchitectureLayer[];
  securityDefaults: string[];
  quickstart: string;
  repoUrl: string;
  liveUrl?: string;
  liveLabel?: string;
}

export const projects: ProjectItem[] = [
  {
    slug: 'fondasi-rust',
    name: 'fondasi-rust',
    logo: '/logos/fondasi-rust.svg',
    badge: 'Rust Monolith',
    license: 'MIT',
    tagline: 'Single-binary Rust monolith with security wired upfront',
    description:
      'Axum + bundled SQLite + Askama templates + HTMX. Auth, CSRF on every form, rate-limited endpoints, HttpOnly sessions, and compile-checked HTML in one compact binary.',
    overview: [
      'fondasi-rust is the Rust port of fondasi-go. Instead of leaving authentication, CSRF, rate limiting, and tests as post-scaffold TODOs, it builds those guardrails into a single compiled binary and a single SQLite file.',
      'Templates (Askama) are compile-checked so renaming a field or breaking a route fails at build time rather than in front of users, while AGENTS.md encodes repository conventions so AI coding agents can extend and deploy safely.',
    ],
    stack: ['Rust', 'Axum 0.8', 'SQLite', 'Askama', 'HTMX', 'Argon2id'],
    highlights: [
      'Zero runtime dependencies on the server — bundled SQLite (WAL) inside one compact Rust binary.',
      'Cross-compiled locally with hash-verified upload and measured ~0.27s binary swap deploys.',
      '99% line coverage test suite covering auth flows, production CSRF, FTS5 search, and CRUD.',
    ],
    architecture: [
      { layer: 'HTTP Router', choice: 'Axum 0.8', notes: 'Typed extractors, graceful shutdown, and clean middleware layering.' },
      { layer: 'Database', choice: 'rusqlite (bundled) + r2d2', notes: 'No system SQLite libs required; embedded migrations via rusqlite_migration.' },
      { layer: 'Templates', choice: 'Askama + HTMX / Alpine', notes: 'Compile-checked HTML templates with progressive enhancement.' },
      { layer: 'Assets', choice: 'Tailwind CLI + esbuild', notes: 'Auto-downloaded into .tools/ for dev; hashed manifest.json for immutable prod caching.' },
    ],
    securityDefaults: [
      'Argon2id password hashing (PHC format) with SHA-256 hashed 1-hour single-use reset tokens.',
      'Double-Submit-Cookie CSRF middleware active in production plus x-csrf-token header support.',
      'HttpOnly, SameSite sessions backed by SQLite, with Secure enforced in production behind TLS.',
      'Per-IP rate limiting on auth routes and baseline CSP, nosniff, framing, and referrer headers.',
    ],
    quickstart: `cargo install --git https://github.com/maulanashalihin/fondasi-rust fondasi-new
fondasi-new my-app
cd my-app && just dev   # http://localhost:8081`,
    repoUrl: 'https://github.com/maulanashalihin/fondasi-rust',
  },
  {
    slug: 'fondasi-go',
    name: 'fondasi-go',
    logo: '/logos/fondasi-go.svg',
    badge: 'Go Monolith',
    license: 'MIT',
    tagline: 'From idea to production on the fastest dev loop',
    description:
      'Go + chi + pure-Go SQLite (no CGO) + templ + sqlc + Argon2id. Designed for predictable operations on a single VPS with hash-verified uploads and instant rollbacks.',
    overview: [
      'fondasi-go pairs fast Go compilation and iteration loops with the exact same security and single-file operational model as fondasi-rust. A $6 VPS runs it comfortably, and backups are copying one SQLite file.',
      'Because SQLite uses pure-Go modernc.org/sqlite (no CGO), cross-compiling from macOS or Windows to a Linux VPS requires zero C toolchain setup.',
    ],
    stack: ['Go', 'chi', 'SQLite (modernc)', 'templ', 'sqlc', 'Argon2id'],
    highlights: [
      'Pure-Go SQLite (no CGO) with sqlc compile-checked SQL and goose migrations.',
      'Built-in async mail queue backed by SQLite jobs table — no Redis needed.',
      'Includes /healthz, SSE /events, opt-in JSON API, and make backup snapshots via VACUUM INTO.',
    ],
    architecture: [
      { layer: 'HTTP Router', choice: 'chi', notes: 'Stdlib-compatible routing with X-Request-ID echo and structured slog JSON logs.' },
      { layer: 'Database', choice: 'modernc.org/sqlite + sqlc', notes: 'Pure Go SQLite with WAL mode, FTS5 search, and embedded goose migrations.' },
      { layer: 'Templates', choice: 'templ + HTMX / Alpine', notes: 'Type-safe compiled Go HTML components with fragment responses.' },
      { layer: 'Background Jobs', choice: 'SQLite jobs queue', notes: 'Async mail poller with poison-drop retry limits — zero external brokers.' },
    ],
    securityDefaults: [
      'Argon2id password hashing (x/crypto/argon2) with role guards and optional email verification.',
      'Automatic CSRF protection on all forms via nosurf in production + HTMX header support.',
      'HttpOnly, SameSite session cookies stored in SQLite with remember-me TTL.',
      'Strict CSP blocking inline script tags and onclick attributes, plus nosniff and framing headers.',
    ],
    quickstart: `go run github.com/maulanashalihin/fondasi/scripts/new@latest my-app
cd my-app && make dev   # http://localhost:8080`,
    repoUrl: 'https://github.com/maulanashalihin/fondasi',
    liveUrl: 'https://fondasi.drip.id',
    liveLabel: 'Live Demo',
  },
  {
    slug: 'dulak',
    name: 'dulak',
    logo: '/logos/dulak.svg',
    badge: 'Bun Full-Stack',
    license: 'MIT',
    tagline: 'Deliberately boring full-stack TypeScript on Bun',
    description:
      'Hono + bun:sqlite + Inertia v3 with in-process SSR (React, Svelte, or Vue). Trades structural cleverness for obvious, traceable code with zero ORM overhead.',
    overview: [
      'Named after the Banjar word for "bored", Dulak treats boring, predictable code as the highest form of engineering leverage. Given any URL, you immediately know the single route file that owns both its GET render and POST actions.',
      'Instead of splitting HTTP, SSR, database drivers, bundler, and test runner across half a dozen tools, everything runs inside a single Bun process.',
    ],
    stack: ['Bun', 'Hono', 'bun:sqlite', 'Inertia v3', 'In-Process SSR'],
    highlights: [
      'Zero-dependency implementations where cheap: hand-rolled rate limiter, plain-fetch Google OAuth, raw SQL.',
      'Supports React 19, Svelte 5, and Vue 3 templates with vanilla CSS or Tailwind CSS v4.',
      'Includes both multipart uploads (with Bun.Image WebP avatar resizing) and tus v1 resumable uploads.',
    ],
    architecture: [
      { layer: 'Runtime & HTTP', choice: 'Bun + Hono 4.x', notes: 'Single process serving HTTP, static assets, and graceful shutdown.' },
      { layer: 'Frontend & SSR', choice: 'Inertia v3 (in-process SSR)', notes: 'Full SSR on first load and SPA transitions after, without a separate Node server.' },
      { layer: 'Database', choice: 'bun:sqlite', notes: 'Synchronous typed query functions using raw prepared statements — no ORM.' },
      { layer: 'Validation', choice: 'TypeBox + strict TypeScript', notes: 'Strict compiler flags (noUncheckedIndexedAccess) and deterministic bun test E2E.' },
    ],
    securityDefaults: [
      'Argon2id passwords with DB-backed httpOnly SameSite=Lax sessions and 60-minute hashed reset tokens.',
      'Two-layer rate limiting: global per-IP baseline plus stricter brute-force window on auth routes.',
      'Origin-checked CSRF protection, CSP (blocking external images; OAuth avatars cached locally), and frame denial.',
      'Fail-fast environment validation at startup in src/server/config.ts.',
    ],
    quickstart: `bun create dulak@latest my-app
cd my-app && bun run dev   # http://localhost:4000`,
    repoUrl: 'https://github.com/maulanashalihin/dulak',
    liveUrl: 'https://dulak.pages.dev',
    liveLabel: 'dulak.pages.dev',
  },
  {
    slug: 'slugpost',
    name: 'slugpost',
    logo: '/logos/slugpost.png',
    badge: 'Publishing Engine',
    license: 'GPL-2.0',
    tagline: 'Instant publishing without signup friction',
    description:
      'Write or paste Markdown, raw HTML, or build visually and get a clean shareable URL in seconds. Built in Rust (Axum + SQLite + Sailfish) as a single binary.',
    overview: [
      'SlugPost removes the friction of sharing formatted text, AI outputs, and standalone pages. Publish anonymously in seconds with a custom slug, then optionally claim the post into an account later using a secure edit link.',
      'Built as a Rust single-binary port (slugpost-rust) pixel-faithful to slugpost.com, following the Dulak one-typed-function-per-query SQL pattern.',
    ],
    stack: ['Rust', 'Axum', 'SQLite', 'Sailfish', 'REST API'],
    highlights: [
      'Three publishing modes: Markdown (CodeMirror live preview), raw HTML IDE, and Visual Builder.',
      'Supports custom domains (pending -> verify -> promote), domain-aware SEO (/sitemap.xml, /rss.xml), and media proxying.',
      'Built-in streaming AI rewrite support and Bearer token REST API v1.',
    ],
    architecture: [
      { layer: 'HTTP & Templates', choice: 'Axum + Sailfish (*.stpl)', notes: 'High-throughput Rust handlers paired with compiled Sailfish templates.' },
      { layer: 'Database', choice: 'SQLite (WAL) + embedded migrations', notes: 'One table per migration file; typed query functions in src/db/<domain>.rs.' },
      { layer: 'Editors', choice: 'CodeMirror + custom Visual Builder', notes: 'Bundled assets with autosave, device width previews, and in-place editing.' },
      { layer: 'Media & Mail', choice: 'S3-compatible proxy + async mail queue', notes: 'Private media served via /media/* with presigned uploads and thumbnails.' },
    ],
    securityDefaults: [
      'Production boot guard refuses to start with a localhost BASE_URL.',
      'TRUST_PROXY flag ensures rate limits key off real client IPs behind Cloudflare or Caddy.',
      'CSRF protection in prod, CSP and security headers, plus hashed 1-hour single-use password reset tokens.',
      'Service-token gated moderation API and scoped Bearer slugpost_* REST API keys.',
    ],
    quickstart: `cp .env.example .env
just dev   # http://localhost:8081 (cargo watch auto-reload)`,
    repoUrl: 'https://github.com/maulanashalihin/slugpost-rust',
    liveUrl: 'https://slugpost.com',
    liveLabel: 'slugpost.com',
  },
];
