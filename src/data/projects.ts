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
  quickstartNotes?: string[];
  quickstartInstall?: string;
  quickstartInstallWindows?: string;
  repoUrl?: string; // omitted for private repos (live URL only)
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
    tagline: 'Secure Rust web apps from day one — one binary, one SQLite file',
    description:
      'Axum + bundled SQLite + Askama templates + HTMX. Authentication, CSRF on every form, rate-limited endpoints, and HttpOnly sessions come wired in — not as TODOs — inside one compact binary.',
    overview: [
      'fondasi-rust was born together with fondasi-go around a single goal: a web scaffold that is already secure on the first commit. Authentication, CSRF, rate limiting, and tests are not post-scaffold homework — they are the starting point, packed into one compiled binary and one SQLite file.',
      'Everything that can break is checked early: templates are compile-checked, flows are covered by tests, and repository conventions live in AGENTS.md so AI coding agents extend and deploy the app the same safe way you would. From scaffold to production takes minutes, with hash-verified uploads and one-command rollback.',
    ],
    stack: ['Rust', 'Axum 0.8', 'SQLite', 'Askama', 'HTMX', 'Argon2id'],
    highlights: [
      'Security on day one — auth, CSRF, rate limiting, and sessions work out of the box, no hardening sprint required.',
      'One binary plus one SQLite file: deploy by swapping a file, back up by copying it.',
      '99% line coverage over auth flows, production CSRF, FTS5 search, and CRUD — the scaffold proves itself.',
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
    quickstartInstall: `curl -fsSL https://fondasi.dev/install.sh | sh -s -- --rust`,
    quickstartInstallWindows: `powershell -ExecutionPolicy Bypass -c "irm https://fondasi.dev/install.ps1 | iex"`,
    quickstart: `fondasi new rust my-app
# open my-app in your AI agent and say "run the dev server"
# or run it yourself: cd my-app && just dev   # http://localhost:8081`,
    quickstartNotes: [
      'Installer covers Rust stable, just, and fondasi-new — needs curl + git.',
      'Windows: paste install.ps1 in PowerShell (native install, no WSL needed).',
      'Verify anytime with fondasi doctor · update the CLI with fondasi self-update.',
    ],
    repoUrl: 'https://github.com/maulanashalihin/fondasi-rust',
    liveUrl: 'https://demo-rust.fondasi.dev',
    liveLabel: 'Live Demo',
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
      'fondasi-go was born together with fondasi-rust around a single goal: a web scaffold that is already secure on the first commit. Where its sibling leans on the compiler, fondasi-go leans on speed — Go builds in seconds, so the loop from idea to running production stays tight.',
      'Same promise as its twin: one binary, one SQLite file, with auth, CSRF, and rate limiting wired in. Because SQLite is pure Go with no CGO, that binary cross-compiles to a $6 Linux VPS from any laptop with zero C toolchain setup — and backups are copying one file.',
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
    quickstartInstall: `curl -fsSL https://fondasi.dev/install.sh | sh -s -- --go`,
    quickstartInstallWindows: `powershell -ExecutionPolicy Bypass -c "irm https://fondasi.dev/install.ps1 | iex"`,
    quickstart: `fondasi new go my-app
# open my-app in your AI agent and say "run the dev server"
# or run it yourself: cd my-app && make dev   # http://localhost:8080`,
    quickstartNotes: [
      'Installer covers the Go toolchain, make check, and the fondasi helper — needs curl + git + tar.',
      'Windows: paste install.ps1 in PowerShell (native install, no WSL needed).',
      'Verify anytime with fondasi doctor · update the CLI with fondasi self-update.',
    ],
    repoUrl: 'https://github.com/maulanashalihin/fondasi',
    liveUrl: 'https://demo-go.fondasi.dev',
    liveLabel: 'Live Demo',
  },
  {
    slug: 'fondasi-blood',
    name: 'fondasi-blood',
    logo: '/logos/fondasi-blood.svg',
    badge: 'Blood Monolith',
    license: 'MIT',
    tagline: 'Secure Blood web apps from day one — one binary, one SQLite file',
    description:
      'Blood + vendored SQLite amalgamation (FFI shim) + HtmlBuf templates. Authentication, CSRF in prod, rate-limited auth, and HttpOnly sessions come wired in — inside one 3.5MB binary.',
    overview: [
      'fondasi-blood is the third sibling in the fondasi family: the same secure-on-day-one scaffold, written in Blood. Auth, sessions, CSRF, rate limiting, and tests are the starting point, packed into one compiled binary and one SQLite file.',
      'Its HTTP layer is http.Exchange + WorkerLane: static health and assets are answered inline by the reactor, DB routes run on a worker pool calling a C shim over the vendored SQLite amalgamation directly, and every write funnels through one group-commit writer actor. Measured under the fondasi.dev protocol it leads most endpoints against fondasi-rust on ntex — with byte-identical /healthz and /bench/notes responses. Blood itself is pre-alpha upstream; the starter says so loudly and keeps std.crypto behind a labelled swap point.',
    ],
    stack: ['Blood v0.0.23+', 'SQLite (FFI amalgamation 3.50.4)', 'html.Buffer', 'Argon2id', 'HTMX + Alpine + Tailwind v4 (beUI)'],
    highlights: [
      'One 3.5MB binary plus one SQLite file: deploy by swapping a file, back up by copying it.',
      'FFI SQLite shim with thread-local connections and cached prepared statements — no pool checkout on reads, group-commit writer on writes.',
      'Blood checker as the boundary: ownership + needs-declared services at compile time, escaped templates by construction.',
    ],
    architecture: [
      { layer: 'HTTP Server', choice: 'http.Exchange + WorkerLane', notes: 'Static /health and assets inline on the reactor; DB routes (incl. DB-ping /healthz) on a worker pool.' },
      { layer: 'Database', choice: 'SQLite via FFI shim (vendored amalgamation)', notes: 'Thread-local connections, lazily cached prepared statements; writes through one group-commit writer actor. Embedded checksum-tracked migrations.' },
      { layer: 'Templates', choice: 'HtmlBuf builders → SafeHtml', notes: 'Server-rendered pages with auto-escaping; data-enhance partials swap without a JS framework.' },
      { layer: 'Assets', choice: 'Embedded beUI-token CSS/JS constants', notes: 'No asset build step, no web/ folder to sync — CSS/JS ship inside the binary.' },
    ],
    securityDefaults: [
      'Argon2id password hashing (PHC format, legacy-cost hashes stay verifiable); unknown-email logins verify against a dummy hash.',
      'Double-submit-cookie CSRF enforced in production (skipped in dev, fondasi parity).',
      'HttpOnly, SameSite=Lax sessions; only SHA-256 of the token stored, logout deletes the row, Secure in prod.',
      'Fixed-window auth rate limiting (30/min, global per process) plus CSP, nosniff, frame denial, and referrer headers.',
    ],
    quickstartInstall: `curl -fsSL https://fondasi.dev/install.sh | sh -s -- --blood`,
    quickstart: `fondasi new blood my-app
# open my-app in your AI agent and say "run the dev server"
# or run it yourself: cd my-app && ./scripts/dev.sh dev   # http://localhost:8082`,
    quickstartNotes: [
      'Installer covers Blood v0.0.22+ — needs curl + git, plus Clang 16+ (Linux) / Xcode CLT (macOS).',
      'Verify anytime with fondasi doctor · update the CLI with fondasi self-update.',
    ],
    repoUrl: 'https://github.com/maulanashalihin/fondasi-blood',
  },
  {
    slug: 'fondasi-blood-cf',
    name: 'fondasi-blood-cf',
    logo: '/logos/fondasi-blood-cf.svg',
    badge: 'Blood on Cloudflare',
    license: 'MIT',
    tagline: 'Secure Blood web apps on Cloudflare — WASM in Workers, SQLite in Durable Objects',
    description:
      'The fondasi-blood app compiled to WebAssembly: a JS Worker hands each request to one Durable Object, which runs the full Blood dispatch (auth, todos, JSON API) against DO SQLite storage. Same flows as fondasi-blood, deployed at the edge.',
    overview: [
      'fondasi-blood-cf takes the fondasi-blood scaffold to the edge: the Blood app compiles to a freestanding wasm32 module, and a thin JavaScript host in a single Durable Object marshals each request in and out. SQL runs synchronously against the Durable Object\'s own SQLite storage — no database image copies, no per-query network hops — while writes stay single-writer by construction.',
      'Auth, sessions, CSRF, rate limiting, and the test suite come along unchanged: argon2id verification runs at full cost on Workers, data survives redeploys in DO storage, and the wasm entry is exercised end-to-end by a local harness (register → session → create todo → restart) before anything ships. Google sign-in and hand-placed public files are the known v1 gaps on Cloudflare.',
    ],
    stack: ['Blood v0.0.25+', 'Cloudflare Workers + Durable Objects', 'DO SQLite Storage', 'Argon2id', 'HTMX + Alpine + Tailwind v4 (beUI)'],
    highlights: [
      'One wasm binary plus one Durable Object: deploy with wrangler, data persists across redeploys in DO storage.',
      'Synchronous DO SQL per operation (no JSPI, no image copies) — per-request cost tracks rows touched, not database size.',
      'Live demo running the production build: register an account and use the todos app at the link below.',
    ],
    architecture: [
      { layer: 'Edge host', choice: 'Worker + single Durable Object', notes: 'JS host marshals env/request into one synchronous wasm call per request; /health answered without touching Blood.' },
      { layer: 'Database', choice: 'DO SQLite via Shim.DoSql', notes: 'ctx.storage.sql per operation, implicit transactions per exec, checksum-tracked embedded migrations applied atomically per migration.' },
      { layer: 'Templates', choice: 'html.Buffer builders → Html', notes: 'Server-rendered pages with auto-escaping; HTMX partials and no-JS forms keep working unchanged.' },
      { layer: 'Assets', choice: 'Embedded beUI-token CSS/JS constants', notes: 'Fingerprinted embedded assets served by the app itself; no asset pipeline at the edge.' },
    ],
    securityDefaults: [
      'Argon2id password hashing (PHC format); unknown-email logins verify against a dummy hash.',
      'Double-submit-cookie CSRF enforced in production (APP_ENV=prod on the Worker).',
      'HttpOnly, SameSite=Lax sessions; only SHA-256 of the token stored, Secure cookies in prod.',
      'Fixed-window auth rate limiting (30/min per isolate) plus CSP, nosniff, frame denial, and referrer headers.',
    ],
    quickstartInstall: `curl -fsSL https://fondasi.dev/install.sh | sh -s -- --blood`,
    quickstart: `git clone https://github.com/maulanashalihin/fondasi-blood-cf.git
cd fondasi-blood-cf
./tools/fondasi-cf/cf/build.sh && bun tools/fondasi-cf/cf/local-test.mjs
# deploy: cd tools/fondasi-cf/cf && wrangler deploy`,
    quickstartNotes: [
      'Installer covers Blood v0.0.25+ — needs curl + git, Clang 16+ / Xcode CLT, and wasm-ld.',
      'Deploy with wrangler from tools/fondasi-cf/cf/; select the account via CLOUDFLARE_ACCOUNT_ID, never committed.',
      'Verify anytime with fondasi doctor · update the CLI with fondasi self-update.',
    ],
    repoUrl: 'https://github.com/maulanashalihin/fondasi-blood-cf',
    liveUrl: 'https://fondasi-blood.bisnis-maulanashalihin.workers.dev',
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
  {
    slug: 'setorku',
    name: 'setorku',
    logo: '/logos/setorku.webp',
    badge: 'Kids Hifz App',
    license: 'Private',
    tagline: 'Memorize the Qur’an by listening, following, and depositing — verified on-device',
    description:
      'React PWA + ntex/SQLite API. Children listen to a verse, read it aloud, link verse blocks from memory, then deposit a whole surah in one take — verified on-device by Tilawa. Audio never leaves the device.',
    overview: [
      'SetorKu is a Qur’an memorization companion for Indonesian children, built around a simple ladder: Dengar (listen), Ikuti (follow along reading aloud), Sambung Blok (link a block of verses from memory), then Setor Surah — one whole surah, first verse to last, with the text hidden. A verse only counts as independently memorized (mandiri) after a clean full-surah deposit; practice never inflates status, and unclear audio is never punished.',
      'Around the ladder sit six verse-arranging games, two-device and online races (matchmaking plus private rooms up to six players), a daily target with Berlian points and leaderboards, and a parent rapor with per-verse evidence, medals, and printable certificates. Everything runs offline-first as a PWA — Qur’an data and fonts are cached, murottal audio streams with a device-TTS fallback — and children’s recitation audio is processed on-device and never uploaded or stored.',
    ],
    stack: ['React 19', 'TanStack Router', 'Vite PWA', 'Tailwind CSS v4', 'Tilawa (on-device)', 'ntex + SQLite API'],
    highlights: [
      'On-device recitation verification (Tilawa): children’s audio never leaves the device and is never stored.',
      'Method ladder from listening to a full-surah deposit, plus arranging games and online verse races with parent-visible evidence (rapor).',
      'Offline-first PWA, also packaged for Android/Play Store — wake-lock keeps the screen on during recitation and race sessions.',
    ],
    architecture: [
      { layer: 'Client', choice: 'React 19 SPA (TanStack Router) + Vite PWA', notes: 'Offline shell with precached app data; service-worker update prompt; lazy per-juz Qur’an data (114 surahs, 6,236 verses).' },
      { layer: 'Verification', choice: 'Tilawa on-device (@tilawa/core)', notes: 'Recitation assessment runs locally; audio is never uploaded. Verse status rises to mandiri only from a clean full-surah deposit.' },
      { layer: 'API & Sync', choice: 'setorku-api (ntex + SQLite)', notes: 'Parent account, up to 5 child profiles, cross-device sync, Berlian points/leaderboards, and online race matchmaking/rooms.' },
      { layer: 'Audio', choice: 'Local files → equran CDN → device TTS', notes: 'Per-verse murottal with automatic fallbacks; audio is deliberately not precached.' },
    ],
    securityDefaults: [
      'Children’s recitation audio is processed on-device — never uploaded, never stored.',
      'Parent account gates child profiles (Google sign-in); at most 5 child profiles per account.',
      'Rate limiting on auth/install endpoints; per-install UUIDv7 IDs keep devices separate without accounts on the child side.',
    ],
    quickstart: `npm install
npm run dev   # http://localhost:5173`,
    quickstartNotes: [
      'Full PWA preview: npm run build && npm run preview.',
      'Accounts, sync, and online races use the separate setorku-api service; the SPA also runs standalone offline.',
    ],
    liveUrl: 'https://setorku.app/',
    liveLabel: 'setorku.app',
  },
];
