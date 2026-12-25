---
title: "fondasi-go Got 8.7× Faster Writes Without Changing a Single Framework"
description: "On Dec 25, 2026 fondasi-go kept chi, modernc SQLite, templ and sqlc — and changed three patterns instead: group-commit writes (5.6k → 49.0k inserts/s count-verified), cached prepared statements (bench-read 77k → 88k), and in-memory static assets (81k → 106k). Same protocol as the Dec 13 benchmark; the Dec 13 Go column is replaced with the integrated re-measure."
category: "performance"
publishedAt: "2026-12-25"
readingTime: "9 min read"
relatedProject: "fondasi-go"
---

On December 25, 2026, fondasi-go got a performance integration — and deliberately did **not** get a new framework. Chi stays. modernc.org/sqlite (pure Go, no CGO) stays. templ and sqlc stay. No new dependencies, no new config, no schema change. What changed is three patterns in how the stack talks to SQLite and the filesystem, isolated first in research prototypes and then integrated (commit `6f42963` on `main`, full test suite green):

- **Group-commit writes.** Notes/todos inserts now queue into a single writer goroutine that drains them into one transaction and replies only after COMMIT.
- **Cached prepared statements.** A DBTX wrapper caches one `*sql.Stmt` per SQL text under the existing slow-query logger — sqlc's generated code is untouched.
- **In-memory static assets.** In production (manifest present), hashed assets are served from a memory cache instead of `os.Stat` + `http.ServeFile` per request. Dev mode keeps the disk path.

Re-measured under the exact protocol on the [benchmarks page](/benchmarks) (Apple M4, `wrk -t4 -c100 -d10s`, 100 seeded rows, login-once cookie, access log on), the same-day before/after on the real binary is:

| Endpoint | Before (Dec 25, pre-integration) | After (Dec 25, integrated) |
|---|---:|---:|
| GET /healthz | 114k | 110k |
| GET / (SSR home) | 53k | 49k |
| GET /login | 76k | 74k |
| GET /todos (cookie) | — | 22k |
| POST /logout (cookie) | — | 43k |
| GET /static/favicon.svg | 81k | **106k** |
| GET /bench/notes | 77k | **88k** |
| POST /bench/notes (count-verified) | ~5.6k/s | **~49.0k/s** |

Writes are count-verified by row delta (100 → 490,341 rows), not just wrk's number. The [benchmarks page](/benchmarks) Go column now carries these Dec 25 integrated values instead of the Dec 13 ones.

## Why revisit a stack that looked beaten

In the Dec 13 column, Go sat at 39k healthz, 41k home, ~8.0k writes/s while the Rust column sat at 116k / 101k / ~77.9k. Two questions followed: is that Go, or is that fondasi-go's specific patterns? And does the Dec 13 column even reproduce?

The second question answered itself first. The pre-integration binary, re-run Dec 25 under the identical protocol, measured healthz 114k, home 53k, login 76k — far above the published 39k/41k/41k — while bench-read (77k), static (81k) and writes (5.6k/s) stayed in their Dec 13 bands. So the Dec 13 Go column was partly an artifact of that day's run conditions on the HTML/health endpoints, not a Go ceiling. net/http with no middleware at all tops out around 145k rps on this box (research ceiling mode). The one number that was structurally real is the write path — and that's fixable without touching the framework.

## Finding 1: writes want one writer and batched commits

fondasi-go already serialized writes through a single connection (`MaxOpenConns(1)`) — correct instinct, incomplete shape. Every INSERT still paid its own autocommit through `database/sql`, plus a `RETURNING` row scan, per request: 5.6k/s.

The integrated writer mirrors the shape SQLite keeps rewarding: handlers enqueue single-row INSERTs (notes, todos, bench) on a buffered channel; one goroutine drains the queue (non-blocking, up to 1024 jobs), runs them in a single transaction with a prepared INSERT per statement, and replies **after COMMIT** — so a handler that returns always reads its own row back on any connection. If any job in a batch fails, the batch rolls back and each job is retried alone (autocommit), so one bad row (e.g. an FK violation) reports its own error without sinking its neighbours.

Two integration details mattered and were both caught the hard way:

- The writer must **not** hold the pool's only connection while idle. The first cut held it for the goroutine's lifetime — which starved every direct `WQ` write sharing that handle and hung the handler test suite. Now the connection is acquired per batch and released between batches.
- Per-job SAVEPOINTs looked like the safe isolation mechanism (the Rust port uses them), but in Go they cost two extra statement execs per row (~39k/s → 47k/s when prepared once per batch). The shipped design drops them from the fast path and keeps isolation via the rollback-and-retry slow path.

Integrated writes land at **49.0k inserts/s** count-verified — 8.7× the pre-integration binary, 6× the Dec 13 published number. The standalone research prototype (stdlib mux, no chi, dedicated writer handle) reached 114k/s with the same driver; the remaining integrated-vs-prototype gap was chased through access-log on/off (no change, 48k), driver version v1.63 vs v1.64 (no change, prototype still 110k on v1.63), savepoints (partial), and a batch-collection window (made it worse, 42k, reverted). The likely remainder is cumulative handler-side cost (chi chain, RequestID, validate, map JSON) plus per-batch connection checkout on the shared writer pool — left as a documented follow-up, not a blocker.

## Finding 2: reads want prepared statements, cached once

sqlc's generated queries call `QueryRowContext`/`QueryContext` per request, and `database/sql` re-prepares the SQL text on every call. The integration adds a `Prepared` DBTX wrapper — the same wrapper pattern as the existing slow-query `Logged` type, composed underneath it at every `gen.New` site (App read/write handles, jobs, purges) — that caches one `*sql.Stmt` per SQL string. No sqlc output changes; new queries are cached automatically by their SQL text. `PrepareContext` itself still delegates uncached, because callers that prepare own (and close) their statements.

Bench-read moves 77k → **88k rps** on the real binary. (The replica prototype, with a lighter handler around it, showed 67.6k → 101.3k for the same change.)

## Finding 3: static assets want memory, in prod only

The static handler stat'ed and opened the file on every request. Production assets are content-hashed — immutable by filename — so they are now loaded into a bounded in-memory cache (64 MiB cap) keyed by name and served with `http.ServeContent` semantics (ranges and conditional requests preserved). The gate is the presence of `manifest.json`: production gets memory, dev (plain names, files changing under `air`) keeps the exact disk path from before, traversal handling and no-store 404s included. Static moves 81k → **106k rps** on the real binary.

## What turned out not to matter

- **Driver: modernc vs CGO is a wash here.** With group commit + prepared statements, mattn/go-sqlite3 (CGO) writes 109k/s vs modernc 114k/s in the prototype, reads identical at ~101k. The first CGO run looked slower only because mattn silently ignores modernc's `_pragma=...` DSN keys and stayed in `journal_mode=delete`; with mattn's own params it matched. fondasi-go keeps modernc and its no-CGO cross-compile deploy story.
- **Access log:** slog JSON per request costs ~5–10% with stdout discarded (log on/off measured both ways, twice). Not the Dec 13 gap.
- **RequestID's `crypto/rand` per request:** small, bundled into a ~5–8% baseline-vs-ceiling delta.
- **Chi:** not the bottleneck. The ceiling-to-baseline delta is mostly the middleware above, not the router.

## What it costs, and what remains

Honesty section:

- **Group writer scope is deliberately narrow.** Only single-row INSERTs (notes/todos) batch. Updates, deletes, session churn and multi-statement flows still go through the single-writer pool directly — correct as before, just unbatched. A cancelled INSERT context can still land its row (documented on the API); the reply channel is buffered so the loop never blocks on an abandoned job.
- **Prepared cache assumes a static schema per binary.** Statements are prepared lazily against the post-migration schema (wiring happens after `Migrate`), which is how fondasi boots; runtime schema mutation doesn't exist in this design.
- **HTML pages are still templ-bound.** Home (20.2KB) runs ~49k and the 100-row authed todos page ~22k, unchanged by this integration — those paths were not touched. Rendering into pooled buffers and caching anonymous layout fragments is the next measured experiment, not this one.

## What shipped

`main` is the integrated build (`6f42963`): `internal/db/prepared.go`, `internal/db/groupwriter.go`, handler wiring for notes/todos/bench inserts, `internal/handler/staticcache.go`, and regression tests for all three (including the starved-writer-pool deadlock the first cut shipped into the test suite). `go test ./...` and `go vet` pass; schema, routes, templates, env and deploy flow are unchanged, so rollback is the previous binary.

The pattern this series keeps re-deriving is not Rust- or Go-specific: SQLite wants concurrent prepared readers and one queued writer whose commits are batched, and it rewards whoever gives it exactly that shape. Go had that shape available all along — it just wasn't in fondasi-go's write and read paths yet.
