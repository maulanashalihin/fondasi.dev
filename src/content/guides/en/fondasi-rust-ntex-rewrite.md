---
title: "fondasi-rust Replaced Axum with ntex. Every Endpoint Got Faster."
description: "On Dec 25, 2026 fondasi-rust swapped its entire web stack — Axum out, ntex in — and rebuilt how it talks to SQLite: per-worker inline reads, one writer thread, group commit. Re-measured under the published benchmark protocol: healthz 116k, home 101k, login 159k, count-verified writes ~77.9k/s. Same templates, same schema, zero migrations."
category: "performance"
publishedAt: "2026-12-25"
readingTime: "9 min read"
relatedProject: "fondasi-rust"
---

On December 25, 2026, fondasi-rust replaced its entire web stack. Axum, hyper, tower, and the custom accept loop are gone; ntex handles HTTP now, and SQLite is accessed through per-worker read connections plus a single writer thread with group commit. Same Askama templates, same schema, same auth flows, zero migrations — the previous `main` is preserved on the `axum-main` branch, one checkout away.

The headline: re-measured under the exact protocol on the [benchmarks page](/benchmarks) (Apple M4, `wrk -t4 -c100 -d10s`, 100 seeded rows, login-once cookie, access log on), the Rust column moved on every endpoint:

| Endpoint | Go (Dec 13) | Dulak (Dec 13) | Rust on Axum (Dec 13) | Rust on ntex (Dec 25) |
|---|---:|---:|---:|---:|
| GET /healthz | 39k | 37k | 93k | **116k** |
| GET / (SSR home) | 41k | 37k | 93k | **101k** |
| GET /login | 41k | 49k | 93k | **159k** |
| GET /todos (cookie) | 34k | 45k | 55k | **65k** |
| POST /logout (cookie) | 50k | 46k | 77k | **148k** |
| GET /static/favicon.svg | 86k | 33k | 76k | **78k** |
| GET /bench/notes | 81k | 41k | 80k | **100k** |
| POST /bench/notes (count-verified) | ~8.0k/s | ~21.9k/s | ~18.1k/s | **~77.9k/s** |

Calibration, because the columns come from different days: the old Axum binary re-run the same morning landed within 13% of its published values on every endpoint (healthz 92.7k vs 93k published, bench-read 75.8k vs 80k, writes 16.3k/s vs 18.1k/s). Same box, same drift band — so the Rust column can sit in the same table as Go and Dulak honestly.

Under heavier load the gap widens where it matters most. At 512 concurrent connections, bench-read went 60.8k → 145.3k rps (−73% CPU per request), and bench-write went 13.6k → 91.4k rps with p99 latency collapsing from 727 ms to 21 ms. The write path was the real story, as usual in this series.

## Why revisit a stack that was already winning

The Dec 13 numbers already had Rust ahead on most endpoints. The reason to keep digging was the shape of the remaining costs, not the framework logo:

- Every DB read paid a `spawn_blocking` hop plus a pool checkout to run a query that itself takes single-digit microseconds. The hop cost more than the query.
- Writes already funneled through one writer thread, but each job still committed alone.
- Axum's `Send + Sync` state requirement made the optimal SQLite shape inexpressible: rusqlite's `Connection` is not `Sync`, so one connection per thread — the shape the SQLite research keeps converging on — was blocked by the compiler, not by judgment.

ntex workers are single-threaded by design. That one property removes all three constraints at once: a worker can own its read connection for its whole lifetime, run queries inline where the request already is, and the writer thread can batch whatever is queued when it wakes.

## Choosing ntex: measurement, not vibes

The selection followed the same filter used for the SlugPost migration a few weeks earlier: [HTTP Arena](https://http-arena.com), flagship tier only (proven, maintained), standard configuration only (no benchmark-only tuning). Under that filter ntex tops every family that matters here — HTTP/1.1 composite 6285 (#1 of 93), HTTP/2 #1, gRPC #1, WebSocket #1, database workloads #1 — with perfect protocol compliance (HTTP/1.1 170/170, HTTP/2 146/146, Autobahn 244/244). The research stack for SQLite specifically was the same shape: ntex + rusqlite done properly, no SQLx pool, no thread hop per query.

Skeptics welcome: both binaries were built and measured before committing, which is where the calibration row in the table above comes from.

## The SQLite pattern: inline reads, grouped writes

```
reads:  handler -> own worker connection (query_only, cached statements) -> done inline
writes: handler -> bounded queue -> 1 writer thread -> BEGIN IMMEDIATE, savepoint per job, COMMIT -> replies
```

Two rules carry the whole design:

- **Reads never leave the worker.** Each ntex worker opens one `Rc<Connection>` with `query_only=ON` at startup. Statements are cached by rusqlite. No pool, no mutex, no `spawn_blocking`. An accidental write on a read path fails loudly instead of silently contending with the writer.
- **Replies go out only after COMMIT.** Jobs drained together share one transaction — one `SAVEPOINT` per job, so a failing job rolls back alone and the rest of the batch still lands. Because replies are sent after the batch commits, `write().await` returning always means "visible to every reader." The first cut replied inside the batch, pre-commit; solo tests passed and parallel tests caught read-your-writes races. Reply-after-commit is now the invariant.

One bug only this architecture could produce: `PRAGMA wal_checkpoint(PASSIVE)` fails with `SQLITE_LOCKED` when executed inside the group-commit transaction. The checkpoint job now runs *bare* — outside the batch, still serialized through the same writer queue, FIFO preserved. The hourly PASSIVE checkpoint from `main` needed exactly that distinction.

SQLite pragmas kept the tuned recipe (WAL, `synchronous=NORMAL`, `busy_timeout=5000`, 16 MiB cache per connection — not 64 MiB, because read connections now multiply by worker count — temp in RAM, 256 MB mmap).

## Migration mechanics, briefly

- **Middleware became filters.** The old tower layers are now an ntex filter chain in registration order — https redirect → session → flash → CSRF → guards (auth bounce with `?next=`, admin role, rate limits) — plus four `from_fn` middlewares for access log, request-id, cookies, and security headers. Machine endpoints (`/healthz`, `/events`, `/api/v1/*`, `/static`, `/public`, bench) skip session/flash/CSRF and get minimal headers, exactly as the old machine router did.
- **The custom accept loop is deleted.** `serve.rs` existed to reap idle keep-alive connections that once piled up to the fd limit. ntex's `HttpServiceConfig` does the same job natively: 120s idle timeout between requests, 420s write timeout for long SSE streams (`/events` still streams its 5s health ticks).
- **Tail routes use ntex syntax.** `/public/{path}*`, not axum's `/public/{*path}` — and not `{path:.*}`; the regex form matches single segments only and silently broke nested assets (blog thumbnails, media keys) in the SlugPost port. A regression test now pins nested paths plus encoded traversal.
- **Transactions became savepoints.** Eight `c.transaction()` sites inside write closures converted to `savepoint()` so they nest inside the group-commit batch.
- **Tokio backend, deliberately.** ntex workers are single-threaded under either runtime, so the SQLite shape is identical — and reqwest (Google OAuth) keeps working untouched. The native runtime (io_uring) stays an open upgrade path, not a day-one bet.
- **Panic handling changed shape.** The styled-500 catch-panic layer couldn't survive the port; `#[ntex::main(panic_handling = true)]` replaces it. A handler panic costs the connection, not a pretty page — 187 tests exist to keep handlers from panicking.

## What it costs

Honesty section, three items:

- **Build time.** The release profile now uses fat LTO + mimalloc. The binary is the same 12.3 MB, but an incremental rebuild went from ~5s to ~45s of relink. On a starter template that an agent rebuilds constantly, that is real money. Debug builds are unaffected.
- **Ecosystem size.** ntex is the smaller project competing against Axum's ~28k stars — one dominant maintainer, a fast minor-release cadence. We took the bet because the measurements were not close and the exit stays cheap: schema never moved, old binary and `axum-main` branch both preserved.
- **Cache budget per connection dropped** from 64 MiB shared-pool to 16 MiB per worker. On memory-tiny VPS sizes, count your workers (`DB_POOL_SIZE`) before blaming SQLite.

## What shipped

`main` is now the ntex build (`ee30c7d`); `axum-main` holds the last Axum commit (`d84ec51`) pushed to origin as the rollback. 187 tests pass, clippy is clean with `-D warnings`, and the [benchmarks page](/benchmarks) carries the re-measured Rust column with its Dec 25 provenance stated — Go and Dulak keep their Dec 13 values, calibration row included.

The pattern this series keeps re-deriving is not framework-specific: SQLite wants concurrent inline readers and one queued writer, and it rewards whoever gives it exactly that shape. ntex is simply the first Rust framework whose execution model makes that shape the natural one instead of a fight against the type system.
