---
title: "SQLite Lost the Write Benchmark. One Writer Won It Back."
description: "SQLite's pool lost pure writes to Postgres, 16–24k vs 25.6k rps. A single-writer queue flipped it to 52–58k — 2.5–3x the pool, 3.5x Postgres on mixed traffic. Measured numbers, the pattern, and when Postgres still wins."
category: "performance"
publishedAt: "2026-12-07"
readingTime: "8 min read"
relatedProject: "rust-sqlite-postgres-bench"
---

Every earlier benchmark in this series had the same shape: SQLite wins reads by ~2x, then loses pure writes. Postgres did ~25.6k writes/sec and stayed flat. A tuned SQLite pool managed ~16-24k and wobbled. Same machine, same workload, three runs in a row.

That defeat had a single root cause — SQLite allows exactly one writer at a time — so we stopped fighting it with more connections and tried the opposite: exactly one writer. The result flipped completely: ~52-58k writes/sec, worst-case latency down from 68 ms to 5 ms. On mixed read+write traffic, the hybrid of pool-reads plus one writer reached ~97-108k req/s, ~3.5x Postgres on one node.

This guide has the numbers, the pattern, and the honest boundary where Postgres still wins.

## 1. The defeat: pure writes, pool vs Postgres

Setup: 20,000 seeded rows, 100 concurrent connections, 1,000 single-INSERT requests over real HTTP (Axum). SQLite ran a tuned pool of 8 with WAL. Postgres 19 ran locally with a pool of 8. Full code: `src/bin/axum_rw.rs`.

| | SQLite (WAL + pool of 8) | Local Postgres (pool of 8) |
|---|---|---|
| Reads (3,000 point SELECTs) | ~65-68k rps, p50 1 ms | ~30k rps, p50 2 ms |
| Writes (1,000 single INSERTs) | ~16-24k rps, p50 1-2 ms | ~25.6k rps, p50 3 ms |

Reads were never close — SQLite at ~2x. Writes were the mirror image: Postgres faster on average *and* steadier (same ~39 ms total every run, vs SQLite swinging 42→64 ms). The wobble is the tell. Throughput wasn't the problem; contention was.

## 2. Why a pool of 8 can't win this

SQLite writers are serial by design. At the lock level, a pool of 8 connections under write load is not 8 workers — it is 1 writer plus 7 connections queued on one lock, retrying through `busy_timeout`:

```
before (loses): handler -> pool of 8 -> fight over 1 lock -> busy_timeout retries
```

No PRAGMA fixes this. We measured the full PRAGMA ladder separately (`src/bin/sqlite_tune.rs`): defaults at ~4k writes/sec up to a full-tuned ~39-56k/sec — a 12x win from settings alone — but the pool still wobbles under concurrency because the architecture is wrong. Eight writers competing for one lock is a queue with extra steps.

The fix is to make the queue explicit: one writer, first-in first-out, no lock to fight over.

## 3. The pattern: handlers queue, one thread writes

```
after (wins): handler -> queue (mpsc) -> 1 writer -> SQLite
```

Handlers never touch the database. They send a command down a bounded channel and await the reply on a oneshot. One dedicated thread owns the single `Connection`, reuses one prepared statement, and drains the queue serially. Reads keep using the pool — WAL readers are never blocked by the writer, so there is no reason to route reads through the queue.

The essence in Rust (full version in `src/bin/axum_write_cmp.rs`):

```rust
struct WriteCmd {
    body: String,
    reply: tokio::sync::oneshot::Sender<Result<String, StatusCode>>,
}

// One thread owns the only write connection. FIFO, no lock to fight over.
fn spawn_writer(path: &str) -> tokio::sync::mpsc::Sender<WriteCmd> {
    let (tx, mut rx) = tokio::sync::mpsc::channel::<WriteCmd>(2048);
    let path = path.to_string();
    std::thread::spawn(move || {
        let conn = rusqlite::Connection::open(&path).unwrap();
        conn.execute_batch(
            "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
             PRAGMA busy_timeout=5000; PRAGMA cache_size=-64000;
             PRAGMA temp_store=MEMORY; PRAGMA mmap_size=268435456;",
        ).unwrap();
        let mut stmt = conn
            .prepare("INSERT INTO items(name, val) VALUES (?1, ?2) RETURNING id")
            .unwrap();
        while let Some(cmd) = rx.blocking_recv() {
            let out = match stmt.query_row((&cmd.body, 1i64), |r| r.get::<_, i64>(0)) {
                Ok(id) => Ok(id.to_string()),
                Err(_) => Err(StatusCode::INTERNAL_SERVER_ERROR),
            };
            let _ = cmd.reply.send(out);
        }
    });
    tx
}

async fn write(State(s): State<AppState>, body: String) -> Result<String, StatusCode> {
    let (reply_tx, reply_rx) = tokio::sync::oneshot::channel();
    s.write_tx
        .send(WriteCmd { body, reply: reply_tx })
        .await
        .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
    reply_rx.await.map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
}
```

Two details matter: the channel is **bounded** (2048 here, 4096 for mixed load), so bursts apply backpressure instead of growing memory without limit. And the writer thread reuses **one prepared statement**, skipping per-request SQL parsing — a free bonus of having exactly one place that writes.

## 4. Write-only rematch: from losing to 2.5-3x

Same workload as the defeat, plus a second round of 5x INSERTs per request in one transaction. 1,000 requests, 100 concurrent, three runs. Full code: `src/bin/axum_write_cmp.rs`.

| Pattern | 1 INSERT/req | 5x INSERTs/req |
|---|---|---|
| SQLite single-writer | ~52-58k rps, max 2-5 ms | ~34-55k rps, max 2-15 ms |
| SQLite pool of 8 | ~14-21k rps, max 43-68 ms | ~15-23k rps, max 43-62 ms |
| Postgres pool of 8 | ~18-21k rps, max 12-13 ms | ~9-11k rps, max 11-13 ms |

From **losing** (16-24k vs 25.6k) to **winning by 2.5-3x over the pool and 2.5-5x over Postgres** on small single-node writes. The most important column is `max`: the pool's 43-68 ms spikes — seven connections timing out against one lock — compress to a flat 2-5 ms.

This doesn't make the disk faster. It lets SQLite reach the disk's serial limit (~50k writes/sec on this machine) with zero contention waste.

## 5. Mixed traffic: the hybrid hits ~100k req/s

The realistic case is reads and writes arriving together. Hybrid = reads via pool of 8, writes via the single writer, same DB file. Workload: 4,000 mixed requests (3,000 reads + 1,000 writes), 100 concurrent, 20k seeded rows. Full code: `src/bin/axum_mixed_cmp.rs`.

| Pattern | Total | Read p95 / max | Write p95 / max |
|---|---|---|---|
| SQLite hybrid (pool reads, 1 writer) | ~97-108k rps | 1 ms / 2-3 ms | 1 ms / 2 ms |
| SQLite all-pool | ~39-44k rps | 5-6 ms / 10-12 ms | 6-7 ms / 62-67 ms |
| Postgres pool of 8 | ~29k rps | 3-5 ms / 12 ms | 3-5 ms / 11-12 ms |

Hybrid is **~2.5x a plain pool and ~3.5x Postgres** on one node. Worst-case write latency falls from 62-67 ms to 2 ms — and reads get faster too, because they no longer wait behind write contention.

## 6. When Postgres still wins

The honest boundary, unchanged by these numbers:

- **Sustained writes above one disk's serial limit** (~50k/sec here). One writer hits the ceiling cleanly but cannot pass it.
- **Multiple servers writing.** One writer per node means multiple writers again — that is Postgres territory.
- **Write transactions that keep growing.** The gap narrows as transactions get larger and more concurrent; Postgres pulls away.

For everything else on one node — read-heavy, mixed, or bursty writes — the hybrid is the setup to beat: WAL + tuned PRAGMAs, reads through a right-sized pool via `spawn_blocking`, writes through one queued writer, periodic `wal_checkpoint(TRUNCATE)` so the `-wal` file doesn't grow unbounded.

## Checklist

- [ ] `journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=5000` on every connection
- [ ] Reads via pool (`max_size` ≈ CPU count), all blocking calls in `spawn_blocking`
- [ ] Writes via one bounded `mpsc` queue + oneshot replies, one writer thread
- [ ] Prepared statement reused in the writer loop
- [ ] Batching on hot paths (50 rows per transaction measured 6.5x even on defaults)
- [ ] No `locking_mode=EXCLUSIVE` with a pool, no `synchronous=OFF` on SSDs
- [ ] Postgres when writes exceed one disk or span servers

All benchmark code and raw numbers live in [rust-sqlite-postgres-bench](https://github.com/maulanashalihin/rust-sqlite-postgres-bench): `src/bin/axum_rw.rs` for the original defeat, `src/bin/axum_write_cmp.rs` for the write-only rematch, `src/bin/axum_mixed_cmp.rs` for the hybrid. Measured on a Mac aarch64 with local PostgreSQL 19 — ratios transfer, absolute numbers won't.
