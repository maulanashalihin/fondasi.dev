---
title: "SQLite Fast Without Lockups: A Practical Tuning Guide"
description: "One block of PRAGMAs made SQLite writes 12x faster and lockup-free. A step-by-step guide: which settings, why each one matters, and the rules for concurrent apps."
category: "performance"
publishedAt: "2026-12-07"
readingTime: "6 min read"
relatedProject: "rust-sqlite-postgres-bench"
---

SQLite is fast — until several connections hit it at once. Then writes slow down, requests pile up, and if you're unlucky you get `database is locked`. The good news: nearly all of it is fixed by one block of settings plus three rules. This guide shows both, with measured before-and-after numbers.

## The problem: defaults built for 1999

SQLite's out-of-the-box settings are conservative: `journal_mode=DELETE` (one writer locks everyone else out), `synchronous=FULL` (every commit waits for fsync), a small cache, and `foreign_keys=OFF`. Fine for a one-shot script. A recipe for queues once you serve concurrent requests.

We measured it ourselves: 8 threads × 500 INSERTs into one file. Default settings: ~4,000 writes per second. After tuning: ~55,000 per second. **12x faster**, same database, same code — only the settings changed.

## Step 1: paste this PRAGMA block

Run once per new connection (or put it in your pool's init function):

```sql
PRAGMA journal_mode = WAL;        -- required: readers never blocked by writers
PRAGMA synchronous = NORMAL;      -- fsync only on checkpoint, safe under WAL
PRAGMA busy_timeout = 5000;       -- wait up to 5s in line, instead of erroring
PRAGMA cache_size = -64000;       -- 64 MB cache (negative = KB)
PRAGMA temp_store = MEMORY;       -- sorts and temp tables in RAM
PRAGMA mmap_size = 268435456;     -- memory-mapped reads, 256 MB
PRAGMA foreign_keys = ON;         -- SQLite defaults to OFF!
```

In Rust with an `r2d2` pool:

```rust
let manager = SqliteConnectionManager::file(path).with_init(|c| {
    c.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
        PRAGMA busy_timeout=5000; PRAGMA cache_size=-64000;
        PRAGMA temp_store=MEMORY; PRAGMA mmap_size=268435456;
        PRAGMA foreign_keys=ON;")
});
```

Why each one matters:

- **WAL** is 80% of the win. In DELETE mode, one writer locks the entire database — readers queue behind it. In WAL mode, writers append to a separate file (`-wal`) while readers keep reading old snapshots, unlocked. Measured effect: 3-5x.
- **`synchronous=NORMAL`** cuts fsync-per-commit down to fsync-per-checkpoint. Safe as long as WAL is on, since WAL itself guarantees crash consistency. Measured effect: another ~2x. Don't go to `OFF` — we measured it **no faster** than NORMAL on modern SSDs, but your data can vanish on power loss.
- **`busy_timeout=5000`** turns failure into queuing. Without it (timeout 0), a second writer gets `SQLITE_BUSY` immediately. With it, writers wait their turn up to 5 seconds. Note: `rusqlite` quietly sets 5 seconds by default — so without WAL you won't see `database is locked`, you'll just see latency collapse. No explosion, only slowness — the hardest kind of bug to catch.
- **`cache_size`, `temp_store`, `mmap_size`** cut needless I/O. Small individually, ~20-30% combined.

The full profile shootout:

| Profile | Result |
|---|---|
| Default | ~4,000 writes/s |
| +WAL | ~7,000-23,000 writes/s |
| +WAL + NORMAL | ~36,000-38,000 writes/s |
| Full-tuned (the block above) | ~39,000-55,000 writes/s |

## Step 2: short transactions, batched

This is the biggest factor — larger than all PRAGMAs combined. One autocommit INSERT = one fsync. Fifty INSERTs in one transaction = one fsync. We measured batching 50 rows per transaction at **6.5x faster** (875→135 ms) even on default settings.

In practice: never commit per row in a loop. Accumulate per request, per import batch, or per flush interval — then one `COMMIT`.

## Step 3: three prohibitions

1. **Never `locking_mode=EXCLUSIVE` with a pool.** We proved it the hard way: 8 connections deadlocked completely, every insert waiting out the full 5-second busy timeout until we had to kill the test. EXCLUSIVE is for single-connection apps only.
2. **Never run blocking queries on async threads.** In Axum/Tokio, wrap all SQLite access in `spawn_blocking` (or an adapter like `tokio-rusqlite`). Inline blocking stalls runtime workers — measured 20-25x worse p50 latency.
3. **Never let the `-wal` file grow unbounded.** SQLite auto-checkpoints roughly every 1,000 pages, but for heavy writes run `PRAGMA wal_checkpoint(TRUNCATE)` periodically from a maintenance task.

## Step 4: if writes are truly heavy, use one writer

SQLite writers are serial by design — a pool of 8 connections doesn't run 8 writes in parallel, it runs 8 queues fighting over one lock. For sustained concurrent writes, the fastest pattern is a single writer task fed by a channel:

```
handler → mpsc::channel → single writer task → SQLite
```

Handlers never touch the database directly; they send a command and await the reply. No lock contention, no busy_timeout ever tripping, throughput at the disk's serial maximum. The same pattern as any work queue — except the database is SQLite.

We have since measured this end-to-end over real HTTP: the single writer does ~52-58k writes/sec where the pool of 8 managed ~14-21k and local Postgres ~18-21k — and the hybrid of pool-reads plus one writer reaches ~97-108k req/s on mixed traffic. Full numbers in [SQLite Lost the Write Benchmark. One Writer Won It Back.](/guides/en/sqlite-single-writer-comeback)

## Checklist

- [ ] `journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=5000` on every connection
- [ ] `cache_size`, `temp_store`, `mmap_size` sized to available RAM
- [ ] `foreign_keys=ON` (never trust the default)
- [ ] No per-row commits on hot paths; batch at least dozens of rows
- [ ] All DB access via blocking threads / pool, never inline in async handlers
- [ ] No `locking_mode=EXCLUSIVE` while using a pool
- [ ] Scheduled WAL checkpoints for heavy writes

All benchmark code and raw numbers behind these measurements live in [rust-sqlite-postgres-bench](https://github.com/maulanashalihin/rust-sqlite-postgres-bench) (`src/bin/sqlite_tune.rs` for the PRAGMA shootout). If your numbers differ on your machine — especially on Linux or spinning disks — that's valuable data, not a mistake.
