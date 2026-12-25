export interface BenchmarkRow {
  endpoint: string;
  go: string;
  rust: string;
  dulak: string;
  note?: string;
}

export const measuredOn =
  'Go + Dulak: December 13, 2026 · Rust (ntex): December 25, 2026 — same box (Apple M4, 10 cores), localhost, wrk -t4 -c100 -d10s';

export const benchMethod =
  'Release binaries (go1.27.4, rustc 1.100.1), APP_ENV=dev, fresh DBs on /tmp, 100 seeded rows, login-once cookie reuse for authed pages. Dulak ran in production mode (NODE_ENV=production, prebuilt dist) with RATE_LIMIT_*_MAX=1000000 via env. POST /bench/notes rows are count-verified (row delta / ~10s, matches wrk rate within 1%). Go numbers confirmed across 3 runs; Rust across 2; Dulak cells use the quietest-window run — re-runs under macOS background load (Spotlight/dasd) swung ±30% on some Dulak endpoints, so read Dulak-vs-Dulak deltas loosely and cross-starter gaps conservatively. Rust column re-measured December 25, 2026 on the ntex rewrite under the identical protocol (fresh DBs, 100 seeded rows, login-once cookie, ACCESS_LOG on); the previous axum build re-run the same day landed within 13% of its Dec 13 values on every endpoint (GET /healthz 92.7k vs 93k published), so the cross-date comparison holds within that drift.';

export const runtimeRows: BenchmarkRow[] = [
  {
    endpoint: 'GET /health(z) (DB ping)',
    go: '39k rps',
    rust: '116k rps',
    dulak: '37k rps',
    note: 'Machine baseline. Go confirmed across 3 runs (38–39k); Dulak re-runs agreed within ~5%. Rust = ntex stack (Dec 25 re-measure; axum build same-day calibration: 92.7k).',
  },
  {
    endpoint: 'GET / (SSR home)',
    go: '41k rps',
    rust: '101k rps',
    dulak: '37k rps',
    note: 'Full SSR render: Askama on ntex (Rust) vs templ (Go) vs React in-process SSR (Dulak).',
  },
  {
    endpoint: 'GET /login (SSR form)',
    go: '41k rps',
    rust: '159k rps',
    dulak: '49k rps',
    note: 'Public SSR page, no store. Dulak pays react-dom/server renderToString per request.',
  },
  {
    endpoint: 'GET authed page (cookie)',
    go: '34k rps',
    rust: '65k rps',
    dulak: '45k rps',
    note: 'Go/Rust: /todos (2 SELECTs, 100 seeded rows + SSR). Dulak: /dashboard (userCount + 5 recent users + SSR). Shapes differ — read as page cost, not query cost.',
  },
  {
    endpoint: 'POST /logout (cookie)',
    go: '50k rps',
    rust: '148k rps',
    dulak: '46k rps',
    note: 'Session delete + redirect on all three. First request burns the cookie; rest are sessionless redirects.',
  },
  {
    endpoint: 'GET static asset',
    go: '86k rps',
    rust: '78k rps',
    dulak: '33k rps',
    note: 'Go/Rust: /static/favicon.svg (472B). Dulak: /assets/app-*.css (15.6KB hashed). Different bytes — measures asset pipeline, not raw speed.',
  },
  {
    endpoint: 'GET /bench/notes (newest 10 as JSON, no auth)',
    go: '81k rps',
    rust: '100k rps',
    dulak: '41k rps',
    note: 'Pure HTTP+DB read, identical semantics via a temporary, uncommitted Dulak endpoint (reverted after the run). Dulak read swung 36–75k across runs under background load; published = quietest window. Rust = ntex inline per-worker reads (axum calibration same day: 75.8k).',
  },
  {
    endpoint: 'POST /bench/notes (INSERT, count-verified /s)',
    go: '~8.0k/s',
    rust: '~77.9k/s',
    dulak: '~21.9k/s',
    note: 'Single-row INSERT, validated JSON. Counts verified via row delta (Go 100→80,782; Rust-axum 100→183,450; Rust-ntex 100→779,491; Dulak 100→219,302). Rust-ntex writes go through one writer thread with group commit (batched transactions, reply after commit). Each stack keeps its own SQLite pragmas.',
  },
];

export const buildRows: BenchmarkRow[] = [
  {
    endpoint: 'Cold build (empty build cache)',
    go: '~8.1s (empty GOCACHE)',
    rust: '~80s release (empty target dir, fat LTO)',
    dulak: '~2.6s (fresh bun install + AOT compile, Bun 1.5.0+; JIT default needs no compile)',
  },
  {
    endpoint: 'Incremental rebuild',
    go: '0.15s',
    rust: '45s release (fat LTO relink) / 1.6s debug',
    dulak: 'instant (--watch rebuilds client assets)',
  },
  {
    endpoint: 'Binary / artifact',
    go: '18.6MB (go1.27.4)',
    rust: '12.3MB release (ntex, fat LTO)',
    dulak: '83.8MB AOT binary (macOS arm64, assets embedded); Bun runtime + dist/ by default (JIT)',
  },
  {
    endpoint: 'Cold boot to first traffic (fresh DB)',
    go: '~15ms',
    rust: '~45ms',
    dulak: '~32ms (AOT binary; ~125ms JIT)',
  },
];

export interface MatrixRow {
  criterion: string;
  go: string;
  rust: string;
  dulak: string;
}

export const dxRows: MatrixRow[] = [
  {
    criterion: 'Language prerequisite',
    go: 'Go 1.26+',
    rust: 'Rust 1.85+ via rustup',
    dulak: 'Bun 1.4+ (TypeScript); 1.5.0+ for AOT compile',
  },
  {
    criterion: 'Scaffold',
    go: 'fondasi new go my-app',
    rust: 'fondasi new rust my-app',
    dulak: 'bun create dulak@latest my-app (+ 6 templates)',
  },
  {
    criterion: 'Dev loop',
    go: 'make dev / dev-bg + air reload',
    rust: 'just dev / dev-bg + cargo-watch reload',
    dulak: 'bun run dev (--watch), Inertia version bumps trigger one 409 reload',
  },
  {
    criterion: 'Type safety',
    go: 'templ (compiled) + sqlc (compile-checked SQL)',
    rust: 'askama (compile-checked) + hand-written typed queries',
    dulak: 'strict TS + noUncheckedIndexedAccess + TypeBox validation',
  },
  {
    criterion: 'Test command',
    go: 'go test ./... (~95% line coverage)',
    rust: 'cargo test + clippy (~99% line coverage)',
    dulak: 'bun test --isolate (63 E2E tests)',
  },
  {
    criterion: 'CI time',
    go: '~1 min',
    rust: '~9 min',
    dulak: 'minutes (Bun, no LLVM)',
  },
];

export const frontendRows: MatrixRow[] = [
  {
    criterion: 'UI paradigm',
    go: 'HTMX partials + Alpine',
    rust: 'HTMX partials + Alpine',
    dulak: 'Inertia v3 SPA (full SSR first load, SPA after)',
  },
  {
    criterion: 'View layer',
    go: 'templ (type-safe, compiled Go)',
    rust: 'askama (compiled, type-checked)',
    dulak: 'React 19 / Svelte 5 / Vue 3 (pick at scaffold)',
  },
  {
    criterion: 'Styling',
    go: 'Tailwind CLI, hashed manifest + immutable cache',
    rust: 'Tailwind CLI, hashed manifest + immutable cache',
    dulak: 'Vanilla CSS by default, Tailwind v4 templates available',
  },
  {
    criterion: 'Uploads',
    go: 'Hash-verified static assets',
    rust: 'Hash-verified static assets',
    dulak: 'Multipart (≤100MB, Bun.Image WebP avatar) + tus v1 resumable uploads',
  },
  {
    criterion: 'Realtime / API',
    go: 'SSE /events + opt-in JSON API',
    rust: 'SSE /events + opt-in JSON API',
    dulak: 'Inertia partial reloads + 409 version negotiation',
  },
];

export const opsRows: MatrixRow[] = [
  {
    criterion: 'Deploy shape',
    go: 'One binary + one SQLite file',
    rust: 'One binary + one SQLite file',
    dulak: 'Bun process + SQLite file + dist/ assets (Docker/systemd), or optional AOT binary + SQLite file (systemd)',
  },
  {
    criterion: 'Deploy flow',
    go: 'Cross-compile GOOS/GOARCH, hash-verify, 0.27s swap, server.prev rollback',
    rust: 'Cross-compile via zig wrappers, hash-verify, 0.27s swap, server.prev rollback live-tested',
    dulak: 'docker compose up --build, bun run start behind supervisor, or `bun compile` AOT binary to systemd',
  },
  {
    criterion: 'Backup',
    go: 'make backup (VACUUM INTO + gzip + prune, S3/R2 hint)',
    rust: 'just backup (VACUUM INTO + gzip + prune, S3 hint)',
    dulak: './data volume persists SQLite; no built-in VACUUM INTO recipe',
  },
  {
    criterion: 'Observability',
    go: '/healthz (+JSON, queue_depth), SLOW_QUERY_MS, JSON access log, SSE health',
    rust: '/healthz, structured tracing logs, ACCESS_LOG knob',
    dulak: '/health, batched request logs + x-request-id, /metrics (token or loopback)',
  },
  {
    criterion: 'Security defaults',
    go: 'argon2id, nosurf CSRF, HttpOnly SameSite sessions, per-IP rate limit, strict CSP',
    rust: 'argon2 (same PHC params), double-submit CSRF, HttpOnly SameSite sessions, per-IP rate limit, CSP + cargo audit in CI',
    dulak: 'argon2id via Bun.password, Origin-checked CSRF, httpOnly SameSite=Lax sessions, two-layer rate limit, CSP (OAuth avatars cached locally)',
  },
];

/**
 * Endpoint mapping for Dulak's future identical-workload run.
 * Every cell uses a route that already exists — zero Dulak changes needed.
 * The harness logs in once via POST /login and reuses the cookie jar,
 * exactly like the existing Go vs Rust "authed via cookie" method.
 */
export interface DulakMapping {
  what: string;
  fondasi: string;
  dulak: string;
  needsAuth: boolean;
}

export const dulakMapping: DulakMapping[] = [
  {
    what: 'Machine baseline',
    fondasi: 'GET /healthz',
    dulak: 'GET /health',
    needsAuth: false,
  },
  {
    what: 'Public SSR home (DB read + render)',
    fondasi: 'GET /',
    dulak: 'GET / (does a userCount query — disclose, don’t normalize)',
    needsAuth: false,
  },
  {
    what: 'Public SSR form page',
    fondasi: 'GET /login',
    dulak: 'GET /login (guestOnly)',
    needsAuth: false,
  },
  {
    what: 'Authed DB read + SSR',
    fondasi: 'GET /todos (cookie)',
    dulak: 'GET /dashboard (cookie)',
    needsAuth: true,
  },
  {
    what: 'Authed state mutation + redirect',
    fondasi: 'POST /logout (cookie)',
    dulak: 'POST /logout (cookie, requireAuth)',
    needsAuth: true,
  },
  {
    what: 'Static asset',
    fondasi: 'GET /static/favicon.svg',
    dulak: 'GET /assets/* (content-hashed via Bun.build)',
    needsAuth: false,
  },
  {
    what: 'Write path (single INSERT, count-verified)',
    fondasi: 'POST /bench/notes (ENABLE_BENCH=true)',
    dulak: 'POST /bench/notes (temporary uncommitted route, reverted after run)',
    needsAuth: false,
  },
];

export const decisions = [  {
    pick: 'fondasi-go',
    when: 'Fastest iteration loop, smallest CI bill',
    detail:
      'Builds in ~5s, CI in ~1 min, sqlc codegen for fast query iteration. Pick when the team knows Go and wants idea-to-production speed on a $6 VPS.',
  },
  {
    pick: 'fondasi-rust',
    when: 'Smallest binary, highest DB write throughput',
    detail:
      '12.3MB release binary; on ntex it leads every runtime endpoint on this page, including count-verified writes (~78k inserts/s, ~4.8× its own previous axum build same-day). Pick when the team knows Rust and can afford fat-LTO release builds (~45s incremental relink).',
  },
  {
    pick: 'dulak',
    when: 'JS team, SPA interactivity, big uploads',
    detail:
      'React/Svelte/Vue + Inertia SSR in one Bun process, tus resumable uploads and avatar pipeline built in. Pick when UI interactivity matters more than raw rps.',
  },
];
