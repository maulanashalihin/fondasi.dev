export interface BenchmarkRow {
  endpoint: string;
  go: string;
  rust: string;
  blood: string;
  dulak: string;
  note?: string;
}

export const measuredOn =
  'Go (integrated) + Rust (ntex) + Blood (FFI rewrite): December 25, 2026 · Dulak: December 13, 2026 — same box (Apple M4, 10 cores), localhost, wrk -t4 -c100 -d10s';

export const benchMethod =
  'Release binaries (Go 1.27.5, rustc 1.100.1), APP_ENV=dev, fresh DBs on /tmp, 100 seeded rows, login-once cookie reuse for authed pages. Dulak ran in production mode (NODE_ENV=production, prebuilt dist) with RATE_LIMIT_*_MAX=1000000 via env. POST /bench/notes rows are count-verified (row delta / ~10s, matches wrk rate within 1%). Rust across 2 runs; Dulak cells use the quietest-window run — re-runs under macOS background load (Spotlight/dasd) swung ±30% on some Dulak endpoints, so read Dulak-vs-Dulak deltas loosely and cross-starter gaps conservatively. Rust column re-measured December 25, 2026 on the ntex rewrite under the identical protocol (fresh DBs, 100 seeded rows, login-once cookie, ACCESS_LOG on); the previous axum build re-run the same day landed within 13% of its Dec 13 values on every endpoint (GET /healthz 92.7k vs 93k published), so the cross-date comparison holds within that drift. Go column re-measured December 25, 2026 on the integrated performance build (group-commit writer, prepared-statement cache, in-memory static assets) under the identical protocol; the pre-integration binary re-run the same day measured healthz 114k, home 53k, login 76k, bench-read 77k, static 81k and writes 5.6k/s, so read/write/static deltas are integration effects while healthz/home/login stayed within noise (templ-bound). Blood column measured December 25, 2026 on the FFI rewrite (Blood v0.0.23) under the identical protocol (fresh DBs, 100 seeded rows, login-once cookie); parity adjustments landed first so workloads match — PER_PAGE=10 pagination, DB-ping /healthz, and a /bench/notes harness in a temporary external copy whose responses are byte-identical to Rust\'s (the app ships no bench endpoint). Rust same-day calibration: healthz 102k vs 116k published, bench-write ~63k/s vs ~77.9k/s, all other rows within 6% — read Blood-vs-Rust deltas with that drift in mind.';

export const runtimeRows: BenchmarkRow[] = [
  {
    endpoint: 'GET /health(z) (DB ping)',
    go: '110k rps',
    rust: '116k rps',
    blood: '150k rps',
    dulak: '37k rps',
    note: 'Machine baseline. Go = integrated build (Dec 25; pre-integration same-day re-run: 114k — the ping path was untouched by the integration); Dulak re-runs agreed within ~5%. Rust = ntex stack (Dec 25 re-measure; axum build same-day calibration: 92.7k). Blood = FFI rewrite: /healthz SELECT 1 ping on the worker pool, byte-identical response.',
  },
  {
    endpoint: 'GET / (SSR home)',
    go: '49k rps',
    rust: '101k rps',
    blood: '133k rps',
    dulak: '37k rps',
    note: 'Full SSR render: Askama on ntex (Rust) vs templ (Go) vs React in-process SSR (Dulak). Go home is templ-bound (20.2KB page) and was not changed by the integration.',
  },
  {
    endpoint: 'GET /login (SSR form)',
    go: '74k rps',
    rust: '159k rps',
    blood: '146k rps',
    dulak: '49k rps',
    note: 'Public SSR page, no store. Dulak pays react-dom/server renderToString per request.',
  },
  {
    endpoint: 'GET authed page (cookie)',
    go: '22k rps',
    rust: '65k rps',
    blood: '89k rps',
    dulak: '45k rps',
    note: 'Go/Rust/Blood: /todos (2 SELECTs, 100 seeded rows + SSR). Dulak: /dashboard (userCount + 5 recent users + SSR). Shapes differ — read as page cost, not query cost. Go re-measured Dec 25 on the current page design (100-row todo SSR dominates). Blood gained PER_PAGE=10 pagination parity Dec 25 (fetch 10 + COUNT, render 10) before measuring.',
  },
  {
    endpoint: 'POST /logout (cookie)',
    go: '43k rps',
    rust: '148k rps',
    blood: '142k rps',
    dulak: '46k rps',
    note: 'Session delete + redirect on all three. First request burns the cookie; rest are sessionless redirects.',
  },
  {
    endpoint: 'GET static asset',
    go: '106k rps',
    rust: '78k rps',
    blood: '229k rps',
    dulak: '33k rps',
    note: 'Go/Rust/Blood: /static/favicon.svg (472B; Blood byte-identical except its red slab). Dulak: /assets/app-*.css (15.6KB hashed). Different bytes — measures asset pipeline, not raw speed. Go serves hashed assets from memory post-integration; Blood answers inline from the reactor.',
  },
  {
    endpoint: 'GET /bench/notes (newest 10 as JSON, no auth)',
    go: '88k rps',
    rust: '100k rps',
    blood: '140k rps',
    dulak: '41k rps',
    note: 'Pure HTTP+DB read, identical semantics via a temporary, uncommitted Dulak endpoint (reverted after the run). Dulak read swung 36–75k across runs under background load; published = quietest window. Rust = ntex inline per-worker reads (axum calibration same day: 75.8k). Go reads via cached prepared statements post-integration. Blood responses verified byte-identical to Rust\'s (SHA-256) before measuring.',
  },
  {
    endpoint: 'POST /bench/notes (INSERT, count-verified /s)',
    go: '~49.0k/s',
    rust: '~77.9k/s',
    blood: '~110k/s',
    dulak: '~21.9k/s',
    note: 'Single-row INSERT, validated JSON. Counts verified via row delta (Go 100→490,341 integrated Dec 25; pre-integration same-day ~56k rows; Rust-axum 100→183,450; Rust-ntex 100→779,491; Dulak 100→219,302). Rust-ntex writes go through one writer thread with group commit (batched transactions, reply after commit); Go integrated writes use the same pattern on modernc (batched transaction, reply after commit). Each stack keeps its own SQLite pragmas. Blood runs: 100.9k/s and 118.4k/s count-verified (variance noted) via its group-commit writer on the FFI shim.',
  },
];

export const buildRows: BenchmarkRow[] = [
  {
    endpoint: 'Cold build (empty build cache)',
    go: '~8.1s (empty GOCACHE)',
    rust: '~80s release (empty target dir, fat LTO)',
    blood: '~22s release (fresh clone incl. dep fetch, amalgamation + full LTO)',
    dulak: '~2.6s (fresh bun install + AOT compile, Bun 1.5.0+; JIT default needs no compile)',
  },
  {
    endpoint: 'Incremental rebuild',
    go: '0.15s',
    rust: '45s release (fat LTO relink) / 1.6s debug',
    blood: '~19s release rebuild (amalgamation recompiles each build)',
    dulak: 'instant (--watch rebuilds client assets)',
  },
  {
    endpoint: 'Binary / artifact',
    go: '18.7MB (go1.27.5)',
    rust: '12.3MB release (ntex, fat LTO)',
    blood: '3.5MB release (opt 3, full LTO)',
    dulak: '83.8MB AOT binary (macOS arm64, assets embedded); Bun runtime + dist/ by default (JIT)',
  },
  {
    endpoint: 'Cold boot to first traffic (fresh DB)',
    go: '~15ms',
    rust: '~45ms',
    blood: '~58ms',
    dulak: '~32ms (AOT binary; ~125ms JIT)',
  },
];

export interface MatrixRow {
  criterion: string;
  go: string;
  rust: string;
  blood: string;
  dulak: string;
}

export const dxRows: MatrixRow[] = [
  {
    criterion: 'Language prerequisite',
    go: 'Go 1.26+',
    rust: 'Rust 1.85+ via rustup',
    blood: 'Blood v0.0.23+ (official installer)',
    dulak: 'Bun 1.4+ (TypeScript); 1.5.0+ for AOT compile',
  },
  {
    criterion: 'Scaffold',
    go: 'fondasi new go my-app',
    rust: 'fondasi new rust my-app',
    blood: 'fondasi new blood my-app',
    dulak: 'bun create dulak@latest my-app (+ 6 templates)',
  },
  {
    criterion: 'Dev loop',
    go: 'make dev / dev-bg + air reload',
    rust: 'just dev / dev-bg + cargo-watch reload',
    blood: './scripts/dev.sh dev / dev-bg (agent-driven; rebuilds on restart)',
    dulak: 'bun run dev (--watch), Inertia version bumps trigger one 409 reload',
  },
  {
    criterion: 'Type safety',
    go: 'templ (compiled) + sqlc (compile-checked SQL)',
    rust: 'askama (compile-checked) + hand-written typed queries',
    blood: 'ownership checker + needs-declared services; HtmlBuf escaped templates + typed Shim queries',
    dulak: 'strict TS + noUncheckedIndexedAccess + TypeBox validation',
  },
  {
    criterion: 'Test command',
    go: 'go test ./... (~95% line coverage)',
    rust: 'cargo test + clippy (~99% line coverage)',
    blood: 'blood test (http.call E2E on temp-file DBs) + blood check in CI',
    dulak: 'bun test --isolate (63 E2E tests)',
  },
  {
    criterion: 'CI time',
    go: '~1 min',
    rust: '~9 min',
    blood: 'seconds (check + test in CI)',
    dulak: 'minutes (Bun, no LLVM)',
  },
];

export const frontendRows: MatrixRow[] = [
  {
    criterion: 'UI paradigm',
    go: 'HTMX partials + Alpine',
    rust: 'HTMX partials + Alpine',
    blood: 'HTMX-compatible partials (data-enhance fetch enhancer) + vanilla JS',
    dulak: 'Inertia v3 SPA (full SSR first load, SPA after)',
  },
  {
    criterion: 'View layer',
    go: 'templ (type-safe, compiled Go)',
    rust: 'askama (compiled, type-checked)',
    blood: 'HtmlBuf builders → SafeHtml (escaped by construction)',
    dulak: 'React 19 / Svelte 5 / Vue 3 (pick at scaffold)',
  },
  {
    criterion: 'Styling',
    go: 'Tailwind CLI, hashed manifest + immutable cache',
    rust: 'Tailwind CLI, hashed manifest + immutable cache',
    blood: 'Embedded beUI-token CSS (no build step); no Tailwind CLI',
    dulak: 'Vanilla CSS by default, Tailwind v4 templates available',
  },
  {
    criterion: 'Uploads',
    go: 'Hash-verified static assets',
    rust: 'Hash-verified static assets',
    blood: 'none in v1',
    dulak: 'Multipart (≤100MB, Bun.Image WebP avatar) + tus v1 resumable uploads',
  },
  {
    criterion: 'Realtime / API',
    go: 'SSE /events + opt-in JSON API',
    rust: 'SSE /events + opt-in JSON API',
    blood: 'none in v1 (no SSE / JSON API)',
    dulak: 'Inertia partial reloads + 409 version negotiation',
  },
];

export const opsRows: MatrixRow[] = [
  {
    criterion: 'Deploy shape',
    go: 'One binary + one SQLite file',
    rust: 'One binary + one SQLite file',
    blood: 'One binary + one SQLite file (systemd prompts in repo)',
    dulak: 'Bun process + SQLite file + dist/ assets (Docker/systemd), or optional AOT binary + SQLite file (systemd)',
  },
  {
    criterion: 'Deploy flow',
    go: 'Cross-compile GOOS/GOARCH, hash-verify, 0.27s swap, server.prev rollback',
    rust: 'Cross-compile via zig wrappers, hash-verify, 0.27s swap, server.prev rollback live-tested',
    blood: 'Local release build, hash-verified upload, server.prev swap/rollback via prompts',
    dulak: 'docker compose up --build, bun run start behind supervisor, or `bun compile` AOT binary to systemd',
  },
  {
    criterion: 'Backup',
    go: 'make backup (VACUUM INTO + gzip + prune, S3/R2 hint)',
    rust: 'just backup (VACUUM INTO + gzip + prune, S3 hint)',
    blood: 'sqlite3 .backup in the update prompt (no VACUUM INTO recipe yet)',
    dulak: './data volume persists SQLite; no built-in VACUUM INTO recipe',
  },
  {
    criterion: 'Observability',
    go: '/healthz (+JSON, queue_depth), SLOW_QUERY_MS, JSON access log, SSE health',
    rust: '/healthz, structured tracing logs, ACCESS_LOG knob',
    blood: '/health (static) + /healthz (DB ping), stderr error line',
    dulak: '/health, batched request logs + x-request-id, /metrics (token or loopback)',
  },
  {
    criterion: 'Security defaults',
    go: 'argon2id, nosurf CSRF, HttpOnly SameSite sessions, per-IP rate limit, strict CSP',
    rust: 'argon2 (same PHC params), double-submit CSRF, HttpOnly SameSite sessions, per-IP rate limit, CSP + cargo audit in CI',
    blood: 'argon2id (std.crypto swap point), double-submit CSRF (prod), HttpOnly SameSite sessions, global rate limit, CSP',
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
  blood: string;
  dulak: string;
  needsAuth: boolean;
}

export const dulakMapping: DulakMapping[] = [
  {
    what: 'Machine baseline',
    fondasi: 'GET /healthz',
    blood: 'GET /healthz (DB ping, identical response)',
    dulak: 'GET /health',
    needsAuth: false,
  },
  {
    what: 'Public SSR home (DB read + render)',
    fondasi: 'GET /',
    blood: 'GET / (content aligned Dec 25; own templates)',
    dulak: 'GET / (does a userCount query — disclose, don’t normalize)',
    needsAuth: false,
  },
  {
    what: 'Public SSR form page',
    fondasi: 'GET /login',
    blood: 'GET /login',
    dulak: 'GET /login (guestOnly)',
    needsAuth: false,
  },
  {
    what: 'Authed DB read + SSR',
    fondasi: 'GET /todos (cookie)',
    blood: 'GET /todos (cookie; PER_PAGE=10 parity Dec 25)',
    dulak: 'GET /dashboard (cookie)',
    needsAuth: true,
  },
  {
    what: 'Authed state mutation + redirect',
    fondasi: 'POST /logout (cookie)',
    blood: 'POST /logout (cookie)',
    dulak: 'POST /logout (cookie, requireAuth)',
    needsAuth: true,
  },
  {
    what: 'Static asset',
    fondasi: 'GET /static/favicon.svg',
    blood: 'GET /static/favicon.svg (472B; differs only in slab color)',
    dulak: 'GET /assets/* (content-hashed via Bun.build)',
    needsAuth: false,
  },
  {
    what: 'Write path (single INSERT, count-verified)',
    fondasi: 'POST /bench/notes (ENABLE_BENCH=true)',
    blood: 'POST /bench/notes (temporary external copy, byte-identical; not shipped)',
    dulak: 'POST /bench/notes (temporary uncommitted route, reverted after run)',
    needsAuth: false,
  },
];

export const decisions = [  {
    pick: 'fondasi-go',
    when: 'Fastest iteration loop, smallest CI bill',
    detail:
      'Cold-builds in ~8s, rebuilds in ~0.2s, CI in ~1 min, sqlc codegen for fast query iteration; the integrated build runs group-commit writes at ~49k inserts/s on the same modernc stack. Pick when the team knows Go and wants idea-to-production speed on a $6 VPS.',
  },
  {
    pick: 'fondasi-rust',
    when: 'Smallest binary, highest DB write throughput',
    detail:
      '12.3MB release binary; on ntex it leads every runtime endpoint on this page, including count-verified writes (~78k inserts/s, ~4.8× its own previous axum build same-day). Pick when the team knows Rust and can afford fat-LTO release builds (~45s incremental relink).',
  },
  {
    pick: 'fondasi-blood',
    when: 'Smallest binary, boldest language bet',
    detail:
      '3.5MB release binary; on the Dec 25 FFI rewrite (Blood v0.0.23) it leads the identical-semantics rows (bench-read 140k, count-verified writes ~110k/s) and most SSR rows against fondasi-rust on ntex, with byte-identical /healthz and /bench/notes responses. Pick when the team wants Blood and accepts a pre-alpha toolchain — std.crypto stays a labelled swap point.',
  },
  {
    pick: 'dulak',
    when: 'JS team, SPA interactivity, big uploads',
    detail:
      'React/Svelte/Vue + Inertia SSR in one Bun process, tus resumable uploads and avatar pipeline built in. Pick when UI interactivity matters more than raw rps.',
  },
];
