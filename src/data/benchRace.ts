/**
 * Shared BenchRace chart data, shown identically on the homepage and as
 * the TL;DR on both bench pages (all seven stacks, so the two benches
 * compare directly). Values are same-box numbers (k rps unless a frame
 * says otherwise) — keep in sync with the tables in benchmarks.ts /
 * laravelBenchmarks.ts. Provenance: Dulak/Laravel values are the
 * published Dec 13, 2026 run; Rust values are the Dec 25, 2026 ntex
 * re-measure (previous Axum build calibration: healthz 92.7k vs 93k
 * published, all endpoints within 13%); Go values are the Dec 25, 2026
 * integrated performance build re-measure (pre-integration same-day
 * baseline: healthz 114k, home 53k, login 76k, read 77k, static 81k,
 * writes 5.6k/s); Blood values are the Dec 25, 2026 FFI-rewrite
 * re-measure under the identical protocol (parity-adjusted first:
 * PER_PAGE=10 pagination, DB-ping /healthz, byte-identical bench
 * responses — see benchmarks.ts).
 */
export interface BenchSeries {
  key: string;
  label: string;
  color: string;
  group?: string;
}

export interface BenchFrame {
  chip: string;
  label: string;
  sub: string;
  dec?: boolean;
  unit?: string;
  values: Record<string, number>;
}

export const benchSeries: BenchSeries[] = [
  { key: 'dulak', label: 'dulak', color: '#34d399', group: 'SQLite starters' },
  { key: 'go', label: 'fondasi-go', color: '#6ea8d8', group: 'SQLite starters' },
  { key: 'rust', label: 'fondasi-rust', color: '#d98e5f', group: 'SQLite starters' },
  { key: 'blood', label: 'fondasi-blood', color: '#e5484d', group: 'SQLite starters' },
  { key: 'lgo', label: 'laravel-go', color: '#4a86c5', group: 'Laravel · Postgres' },
  { key: 'lrust', label: 'laravel-rust', color: '#c05a33', group: 'Laravel · Postgres' },
  { key: 'lphp', label: 'laravel-php', color: '#e05d4f', group: 'Laravel · Postgres' },
];

export const benchFrames: BenchFrame[] = [
  { chip: 'health', label: 'GET /health', sub: 'Machine baseline — framework ping on all seven', values: { dulak: 37, go: 110, rust: 116, blood: 152, lgo: 17.7, lrust: 14.1, lphp: 7.4 } },
  { chip: 'SSR home', label: 'GET / — home', sub: 'Dulak + fondasi SSR renders · Laravel CSR shells (no SSR server)', values: { dulak: 37, go: 49, rust: 101, blood: 134, lgo: 17.7, lrust: 10.6, lphp: 2.6 } },
  { chip: 'login', label: 'GET /login', sub: 'Dulak + fondasi SSR forms · Laravel CSR shells', values: { dulak: 49, go: 74, rust: 159, blood: 140, lgo: 15.2, lrust: 13.2, lphp: 2.8 } },
  { chip: 'authed page', label: 'GET authed page (cookie)', sub: 'Cookie session + render · SQLite (top) vs Postgres (bottom)', values: { dulak: 45, go: 22, rust: 65, blood: 104, lgo: 7.0, lrust: 6.7, lphp: 2.8 } },
  { chip: 'logout', label: 'POST /logout', sub: 'Session delete + redirect on all seven', values: { dulak: 46, go: 43, rust: 148, blood: 136, lgo: 8.4, lrust: 7.3, lphp: 4.4 } },
  { chip: 'static', label: 'GET static asset', sub: 'Hashed CSS · payloads differ per stack (472B–92KB)', values: { dulak: 33, go: 106, rust: 78, blood: 226, lgo: 72.2, lrust: 28.2, lphp: 5.7 } },
  { chip: 'JSON read', label: 'GET bench posts (JSON)', sub: 'JSON read, newest 10 · identical semantics within each bench', values: { dulak: 41, go: 88, rust: 100, blood: 137, lgo: 36.9, lrust: 54.8, lphp: 7.0 } },
  { chip: 'INSERT', label: 'POST bench posts — INSERT', sub: 'Count-verified · fondasi-blood (group commit) now leads all seven', dec: true, unit: 'k inserts/s', values: { dulak: 21.9, go: 49.0, rust: 77.9, blood: 107.3, lgo: 23.2, lrust: 30.5, lphp: 6.4 } },
];
