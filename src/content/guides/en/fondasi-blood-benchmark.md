---
title: "fondasi-blood Beat ntex on Six of Eight Endpoints. Here's What Had to Match First."
description: "fondasi-blood — the Blood sibling of fondasi-rust — was rewritten on http.Exchange plus a C FFI SQLite shim with a group-commit writer, then measured under the published fondasi.dev protocol: healthz 150k, todos 89k, count-verified writes ~110k/s against fondasi-rust on ntex. But first, the responses had to be made identical — pagination, a DB-ping health endpoint, and a favicon that differs in exactly five bytes."
category: "performance"
publishedAt: "2026-12-25"
readingTime: "8 min read"
relatedProject: "fondasi-blood"
---

Today we're releasing [fondasi-blood](https://github.com/maulanashalihin/fondasi-blood): the Blood sibling of fondasi-rust and fondasi-go, with the same boring parts wired up front — argon2id auth, sessions, CSRF, checksum-tracked migrations, security headers, tests, one static binary plus one SQLite file. Before its first release it got a full rewrite, and we measured it under the exact protocol on the [benchmarks page](/benchmarks) (Apple M4, `wrk -t4 -c100 -d10s`, 100 seeded rows, login-once cookie, access log on, 2 alternating rounds). The Blood binary measured here is the v0.0.23 build.

The headline: against fondasi-rust on ntex, fondasi-blood leads six of the eight runtime rows, including all three rows whose responses are byte-identical (/healthz and the /bench/notes pair). The Rust column below is a same-day alternating re-measure, not the published Dec 25 column on the [benchmarks page](/benchmarks) — the calibration paragraph under the table accounts for the difference.

| Endpoint | fondasi-blood | fondasi-rust (ntex) |
|---|---:|---:|
| GET /healthz (DB ping) | **150k** | 102k |
| GET / (SSR home) | **133k** | 95k |
| GET /login | 146k | **158k** |
| GET /todos (cookie, 10 rendered) | **89k** | 66k |
| POST /logout (cookie) | 142k | **144k** |
| GET /static/favicon.svg (472B both) | **229k** | 75k |
| GET /bench/notes (identical response) | **140k** | 95k |
| POST /bench/notes (identical, count-verified) | **~110k/s** | ~63k/s |

Writes are count-verified by row delta, not wrk's number. Calibration against the published Dec 25 Rust column (healthz 116k, home 101k, login 159k, todos 65k, logout 148k, static 78k, bench-read 100k, writes ~77.9k/s): today's Rust re-measure lands within ~12% on seven rows and −19% on bench-write — read the cross-stack deltas conservatively, as always on a laptop under background load. Blood's bench-write rounds were 100.9k/s and 118.4k/s count-verified; the ~110k/s average hides that ±8% variance.

## What the rewrite actually is

The old shape was `http.App` with direct queries on a single reactor-bound database handle — one funnel for every request — and the authed todos page topped out around 7.2k rps. The rewrite keeps the folder structure (it already mirrored fondasi-rust) and changes the machinery inside it:

- **Server shape:** `http.Exchange` + `WorkerLane`. Static `/health` and assets are answered inline by the reactor; DB routes run on a worker pool (16 workers by default).
- **SQLite over FFI:** a thin C shim over the vendored SQLite 3.50.4 amalgamation, exposed to Blood as a shareable extern service. Thread-local connections with lazily prepared, cached statements — reads are a direct shim call from the worker, no pool checkout, no channel hop.
- **One group-commit writer:** every write (users, sessions, todo mutations) goes to a single writer actor that drains queued jobs into one transaction and replies only after COMMIT, so handlers always read their own writes.

Same-session before/after on the old-vs-new binaries (same 100-item render): authed todos-read went 7.2k → 33k rps, and count-verified todo creation ~8.6k/s → ~88k/s. Then we did the less glamorous part.

## The responses had to match first

A benchmark where the two sides do different work is marketing, not measurement. Three mismatches surfaced before any number was worth publishing, and in each case **Blood changed to match Rust**, because Blood is the port and Rust is the reference:

1. **Pagination.** Rust renders 10 todos per page (`PER_PAGE = 10`, `LIMIT/OFFSET`, newest first); Blood rendered all 100 seeded rows. The DB was seeded with 100 rows on both sides, but Rust's query fetches 10 — so did Blood's, after the fix. That single change took the comparable todos number from 33.7k to 89k rps against Rust's 66k, with identical fetch/render counts (pages are 15.6KB vs 38.8KB because the templates differ).
2. **Health semantics.** Rust's `/healthz` pings the database; Blood's `/health` was a static `ok`. Blood gained a real `/healthz` (`SELECT 1` on a worker; the code returns `503 unhealthy` if the ping fails — that failure branch is by construction, not measured) — success responses byte-identical, 150k vs 102k rps.
3. **The favicon.** 551B of bespoke artwork vs Rust's 472B file. Blood now serves artwork byte-identical to Rust's — exactly five bytes differ — because the slab is Blood red `#FF0000` where Rust is orange `#F46623`. One deliberate brand difference, measurable in a hex dump.

The `/bench/notes` rows needed the same discipline: Blood has no such endpoint in the app, so it was measured through a temporary copy outside the repo (the same approach Dulak used) whose JSON responses are byte-identical to Rust's — including serde's alphabetical key order, which cost us one rebuild to discover via SHA-256 comparison. Transparency note: **all** Blood rows in the table above were measured on that temporary copy's binary — the shipped app code plus bench-only notes routes/table, additions that do not touch the measured routes' code paths. Nothing bench-only ships in the released binary.

## Where Blood loses, honestly

Login (−8% vs Rust, despite a 3.3KB page against Rust's 9.5KB) and logout (−2%) go to ntex. The static favicon row (229k vs 75k) mostly measures pipelines, not raw speed: Blood answers from an inline reactor constant while Rust serves a file through middleware with the access log on. Home and todos pages differ in template weight (10.0KB vs 20.3KB; 15.6KB vs 38.8KB), so those rows measure each starter's own rendering cost — the mapping table on the [benchmarks page](/benchmarks) is the legend.

Two sizes worth knowing: the release binary is 3.5MB against Rust's 12.3MB, and cold boot to first traffic measured 58ms against 63ms on the same box. A fresh-clone release build (dependency fetch included) took ~22s here; an immediate rebuild ~19s.

## The catch, stated plainly

Blood is pre-alpha upstream: no compatibility promise before 1.0, and `std.crypto` is unaudited (the starter's password hashing is textbook argon2id behind a labelled swap point, and the README says so loudly). These numbers say the *shape* — exchange reactor, worker pool, FFI SQLite, group-commit writer — is not the bottleneck. Whether you bet a young project on a pre-alpha language is a different question, and we'd rather you ask it with the numbers on the table.

## Get it

```sh
curl -fsSL https://fondasi.dev/install.sh | sh -s -- --blood
fondasi new blood my-app     # clones the starter, .git stripped
cd my-app && ./scripts/dev.sh dev   # → http://localhost:8082
```

The one-liner installs the `fondasi` CLI and runs `fondasi setup --blood` (Blood v0.0.23+, pinned); `fondasi new blood` then clones the starter — `dev.sh` fetches dependencies and builds on first run, no manual steps.

Or clone [maulanashalihin/fondasi-blood](https://github.com/maulanashalihin/fondasi-blood) directly (v0.1.0 is tagged). The `fondasi` CLI gained the Blood stack in [cli-v0.2.0](https://github.com/maulanashalihin/fondasi-cli/releases/tag/cli-v0.2.0): `fondasi setup --blood`, `fondasi new blood`, and a `doctor` row. Same philosophy as the other two starters — one process, one SQLite file, secure on day one — now in a third language.
