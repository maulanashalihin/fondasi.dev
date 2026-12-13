export interface BenchmarkRow {
  endpoint: string;
  go: string;
  rust: string;
  php: string;
  note?: string;
}

export const measuredOn =
  'December 13, 2026 — same box (Apple M4, 10 cores), localhost, wrk -t4 -c100 -d10s';

export const benchMethod =
  'Postgres 19 locally (one database per app), fresh migrate, 100 seeded posts, React 19 + Inertia CSR shells (default builds, no SSR server), login-once cookie reuse for authed pages. PHP ran on Octane + FrankenPHP in production mode (APP_DEBUG=false, config/route/view cached); Go/Rust ran as single release binaries (go.laravel.com v0.1.0, laravel-rust v0.1.4). POST /api/bench/posts rows are count-verified (row delta / ~10s, matches wrk rate within 1%).';

export const runtimeRows: BenchmarkRow[] = [
  {
    endpoint: 'GET /api/version (framework ping)',
    go: '17.7k rps',
    rust: '14.1k rps',
    php: '7.4k rps',
    note: 'Smallest JSON each stack serves. PHP value is the stable one (/up swung 2.6k–7.8k under background load).',
  },
  {
    endpoint: 'GET / (React CSR shell)',
    go: '17.7k rps',
    rust: '10.6k rps',
    php: '2.6k rps',
    note: 'Inertia shell HTML + page JSON, client renders. No SSR server on any stack by default.',
  },
  {
    endpoint: 'GET /login (React CSR shell)',
    go: '15.2k rps',
    rust: '13.2k rps',
    php: '2.8k rps',
  },
  {
    endpoint: 'GET /dashboard (cookie)',
    go: '7.0k rps',
    rust: '6.7k rps',
    php: '2.8k rps',
    note: 'Session read from Postgres + render. Go/Rust added for this bench (mirroring the Rust app); PHP comes from the React starter kit.',
  },
  {
    endpoint: 'POST /logout (cookie)',
    go: '8.4k rps',
    rust: '7.3k rps',
    php: '4.4k rps',
    note: 'Session destroy + redirect on all three. CSRF passed via Sec-Fetch-Site (Go/Rust) and X-XSRF-TOKEN (PHP) — the documented browser flow.',
  },
  {
    endpoint: 'GET static CSS (hashed build)',
    go: '72.2k rps',
    rust: '28.2k rps',
    php: '5.7k rps',
    note: 'Go 9.9KB, Rust 10.4KB, PHP 92KB (starter-kit app.css). Different bytes — measures the asset pipeline, not raw speed.',
  },
  {
    endpoint: 'GET /api/bench/posts (newest 10 as JSON, no auth)',
    go: '36.9k rps',
    rust: '54.8k rps',
    php: '7.0k rps',
    note: 'Pure HTTP+DB read, identical semantics on all three. PHP returns the fewest columns per row yet is slowest — framework overhead dominates payload size here.',
  },
  {
    endpoint: 'POST /api/bench/posts (INSERT, count-verified /s)',
    go: '~23.2k/s',
    rust: '~30.5k/s',
    php: '~6.4k/s',
    note: 'Single-row INSERT, validated (title required/max 255, body required), 201 + row object. Counts verified via row delta (Go 100→232,546; Rust 100→307,789; PHP 100→63,897).',
  },
];

export const buildRows: BenchmarkRow[] = [
  {
    endpoint: 'Cold build / install',
    go: 'go build, seconds (~57MB binary)',
    rust: 'cargo build --release ~2 min (~72MB binary)',
    php: 'composer install + npm build, minutes (code + FrankenPHP runtime via Octane)',
  },
  {
    endpoint: 'Deploy shape',
    go: 'One binary + Postgres',
    rust: 'One binary + Postgres',
    php: 'Code + FrankenPHP worker (Octane) + Postgres',
  },
  {
    endpoint: 'Dev loop',
    go: 'laravel serve + vp dev (vite HMR)',
    rust: 'laravel serve + vp dev (vite HMR)',
    php: 'octane (FrankenPHP) + vite dev',
  },
];

export interface MatrixRow {
  criterion: string;
  go: string;
  rust: string;
  php: string;
}

export const dxRows: MatrixRow[] = [
  {
    criterion: 'Scaffold',
    go: 'laravel new --go (then add auth by hand)',
    rust: 'laravel new --rust (ships auth + posts CRUD)',
    php: 'laravel new --php --database=pgsql --react (ships auth + dashboard)',
  },
  {
    criterion: 'Auth included?',
    go: 'No — added for this bench (login/register/dashboard/logout)',
    rust: 'Yes — login/register/dashboard/logout + verification scaffolding',
    php: 'Yes — login/register/dashboard + email verification + 2FA columns',
  },
  {
    criterion: 'Validation',
    go: 'rule.Required / Email / Unique / Min / Confirmed (compile-checked via generics)',
    rust: '#[validate(...)] attributes on input structs',
    php: '$request->validate([...]) arrays (runtime)',
  },
  {
    criterion: 'Type safety',
    go: 'Static types + generic model queries',
    rust: 'Static types + macros (strictest)',
    php: 'Dynamic (Eloquent runtime, caught by tests)',
  },
];

export const frontendRows: MatrixRow[] = [
  {
    criterion: 'UI paradigm',
    go: 'Inertia + React 19 (CSR shell by default)',
    rust: 'Inertia + React 19 (CSR shell by default)',
    php: 'Inertia + React 19 starter kit (CSR shell by default)',
  },
  {
    criterion: 'SSR option',
    go: 'npm run build:ssr + node bootstrap/ssr (not run in this bench)',
    rust: 'npm run build:ssr + node bootstrap/ssr (not run in this bench)',
    php: 'php artisan inertia:start-ssr (not run in this bench)',
  },
  {
    criterion: 'Styling',
    go: 'Tailwind (starter CSS)',
    rust: 'Tailwind (starter CSS)',
    php: 'Tailwind v4 (starter kit components)',
  },
];

export const opsRows: MatrixRow[] = [
  {
    criterion: 'Sessions',
    go: 'Postgres sessions table (SESSION_DRIVER=database)',
    rust: 'Postgres sessions table (SESSION_DRIVER=database)',
    php: 'Postgres sessions table (SESSION_DRIVER=database)',
  },
  {
    criterion: 'Password hashing',
    go: 'bcrypt, BCRYPT_ROUNDS=12',
    rust: 'Framework default hasher (verify before production use)',
    php: 'bcrypt default (BCRYPT_ROUNDS=12)',
  },
  {
    criterion: 'Migrations',
    go: 'Go files (schema.Blueprint), laravel migrate:fresh',
    rust: 'Rust files (schema builder), laravel migrate:fresh',
    php: 'PHP files (Schema::), php artisan migrate:fresh',
  },
  {
    criterion: 'Observability',
    go: '/api/version, LOG_CHANNEL=stderr, OTEL hooks present',
    rust: '/api/version, tracing (LOG_LEVEL=info)',
    php: '/up health route, LOG_CHANNEL=stderr',
  },
];

export interface MappingRow {
  what: string;
  go: string;
  rust: string;
  php: string;
}

export const mapping: MappingRow[] = [
  {
    what: 'Machine baseline',
    go: 'GET /api/version',
    rust: 'GET /api/version',
    php: 'GET /api/version (added; mirrors the ports)',
  },
  {
    what: 'Public SSR/CSR shell',
    go: 'GET / (Welcome)',
    rust: 'GET / (Welcome)',
    php: 'GET / (welcome)',
  },
  {
    what: 'Public auth shell',
    go: 'GET /login (added for this bench)',
    rust: 'GET /login',
    php: 'GET /login',
  },
  {
    what: 'Authed page (cookie)',
    go: 'GET /dashboard (added for this bench)',
    rust: 'GET /dashboard',
    php: 'GET /dashboard (email verified via SQL, like REQUIRE_EMAIL_VERIFICATION=false)',
  },
  {
    what: 'State mutation + redirect',
    go: 'POST /logout (cookie)',
    rust: 'POST /logout (cookie)',
    php: 'POST /logout (cookie)',
  },
  {
    what: 'Write path (single INSERT, count-verified)',
    go: 'POST /api/bench/posts',
    rust: 'POST /api/bench/posts',
    php: 'POST /api/bench/posts (added; mirrors the ports)',
  },
];

export const decisions = [
  {
    pick: 'laravel-go',
    when: 'Go team that wants Laravel structure',
    detail:
      'Fastest pages of the three on Postgres (15–18k shell renders), single 57MB binary, 23k inserts/s. Auth is DIY — the framework gives primitives, not pages.',
  },
  {
    pick: 'laravel-rust',
    when: 'Maximum throughput per box',
    detail:
      'Fastest JSON paths (55k read, 30k writes/s) with the strictest compile-time checks. Ships auth + CRUD scaffolding. Pays with a ~2 min release build and 72MB binary.',
  },
  {
    pick: 'laravel-php',
    when: 'Ecosystem and hiring over raw rps',
    detail:
      'Slowest per-request (2–7k) under Octane+FrankenPHP, but the full starter kit (auth, verification, 2FA columns, mail, queues) plus the biggest hiring pool and package ecosystem. Add SSR or RoadRunner tuning before judging pages.',
  },
];
