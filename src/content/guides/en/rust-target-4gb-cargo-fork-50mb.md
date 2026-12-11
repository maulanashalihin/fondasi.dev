---
title: "Your Rust target/ Is 4 GB. Use This Cargo Fork and Keep It Under 50 MB"
description: "Stock Cargo, huacnlee/cargo, and Forge put through the same workflow on two real projects: cold builds, 5x dev + 2x release loops, cross-project cache sharing, and twin boilerplate projects. Measured numbers, one false marketing claim caught red-handed, and a verdict matrix."
category: "performance"
publishedAt: "2026-12-11"
readingTime: "12 min read"
featured: false
relatedProject: "fondasi-rust"
---

Rust developers with full disks generally meet three tools: stock `cargo`, [`huacnlee/cargo`](https://huacnlee.github.io/cargo/) (a fork that promises to keep `target/` small on its own), and [`Forge`](https://forge.prismsdk.dev/) (a from-scratch codegen backend plus shared build store — see also our [Forge deep-dive](/guides/en/testing-forge-zero-llvm-rust-backend)). All three claim to be drop-in. All three publish impressive numbers. We stopped reading landing pages and measured instead: same machines, same projects, `rm -rf target`, stopwatch running.

> **The test beds.** Two real codebases, one Apple Silicon Mac.
>
> |  | Project 1 | Project 2 |
> |---|---|---|
> | Codebase | `fondasi-rust` — Axum + SQLite + Askama/HTMX web app | `laravel-rust-skeleton` — Laravel-style Rust app with local path dependencies on a framework checkout |
> | Fresh `target/` | ~1.3 GB | ~2.9 GB |
>
> Tools: stock `cargo 1.100.1`, `huacnlee/cargo 0.103.0-2` (release binary, checksum-verified, run from `/tmp` so the real toolchain was never touched), and `forge v0.1.10` (updated mid-research from v0.1.6 via `forge self-update`).
>
> Timing: wall seconds per build via `/usr/bin/time -p`; disk via `du -sh`. Every source edit was reverted with `git checkout` after each run.

## Round 1: cold dev build, one project

`rm -rf target` (plus each tool's external cache for the fair runs), then `cargo build` / `forge build`:

|  | Cold dev build | `target/` after | External cache |
|---|---|---|---|
| cargo | 19.2s | 1.3 GB | — |
| huacnlee | 14.8s | **44 MB** | `~/.cargo/targets` 974 MB |
| forge | 23.6s | 1.0 GB | `~/.forge/store` 958 MB |

Two observations before the headline numbers. First, huacnlee is the only tool that shrinks the `target/` folder itself (1.3 GB → 44 MB — intermediates live in `~/.cargo/targets/`, binaries stay in `./target`). We verified the mechanism directly: setting `CARGO_TARGET_DIR=/tmp/custom-target` prints `warning: ignoring the configured target directory…; this cargo always uses ./target` and the custom dir is never created. Second, Forge is *slowest* cold — a new backend writing a new store pays upfront. Its own docs would predict this; the landing page wouldn't.

## Round 2: a realistic week in 7 builds

Cold builds happen once. Daily life is edit → build → repeat, plus the occasional release. Per tool, from zero: 5× dev builds (each preceded by a one-line comment edit to force a real recompile), then 1× release with an edit, then 1× release no-op.

**Project 1 (fondasi-rust), seconds:**

|  | dev1 | dev2 | dev3 | dev4 | dev5 | rel1 | rel2 noop | **Total** |
|---|---|---|---|---|---|---|---|---|
| cargo | 19.2 | 2.8 | 1.3 | 0.6 | 0.6 | 28.5 | 4.6 | **57.5** |
| huacnlee | 14.8 | 1.7 | 0.7 | 0.8 | 1.2 | 28.9 | 5.6 | **53.7** |
| forge | 23.6 | 0.8 | 0.6 | 0.6 | 0.6 | 15.9 | 0.36 | **42.5** |

Forge wins the loop despite losing the cold start: its release build is nearly twice as fast (15.9s vs ~29s — the backend's optimizer advantage at `opt-level`) and its no-op rebuild is instant (0.36s vs ~5s — the store already knows the answer). Incremental dev edits are a wash (~0.6–1.2s for everyone).

## Round 3: a second, different project

Real shops have more than one checkout. We ran the identical 7-build loop on Project 2 *without* clearing external caches — exactly the state a developer is in on a Monday morning. This is where sharing either pays or doesn't.

**Project 2 (laravel-rust-skeleton), seconds:**

|  | dev1 | dev2 | dev3 | dev4 | dev5 | rel1 | rel2 noop | **Total** | **Both projects** |
|---|---|---|---|---|---|---|---|---|---|
| cargo | 55.7 | 2.6 | 3.2 | 9.2 | 16.8 | 165.9 | 1.5 | **254.9** | **312.4 (~5.2 min)** |
| huacnlee | 38.5 | 1.8 | 0.9 | 1.1 | 1.0 | 98.2 | 0.8 | **142.3** | **196.0 (~3.3 min)** |
| forge | 43.2 | 1.2 | 0.8 | 0.9 | 0.9 | 67.5 | 0.5 | **115.1** | **157.6 (~2.6 min)** |

Cross-project sharing is real in huacnlee: `dev1` dropped 55.7s → 38.5s and `rel1` 165.9s → 98.2s, because common dependencies (serde, tokio, …) were already compiled for Project 1 in `shared-deps/`. Forge's log told a subtler story: `0 units from the store, 422 compiled` — *zero* reuse, because this project's dev profile (`line-tables-only`, `debug = false` for deps) differs from Project 1's, and the store key includes the profile. It still won the round on raw backend speed (67.5s release vs 98–166s).

And the anomaly worth flagging: cargo's incremental dev builds on Project 2 got *slower every iteration* (2.6 → 3.2 → 9.2 → 16.8s) while both forks stayed flat at ~1s. Same edits, same machine, interleaved nothing — the pattern is consistent with incremental-cache accumulation that the forks' right-away GC avoids, but we have not root-caused it. Treat it as a reported observation, not a conclusion.

## Round 4: twin projects from the same boilerplate

What if the two projects share *all* dependencies — e.g. two apps scaffolded from the same `new` template, identical `Cargo.toml` + `Cargo.lock`, different repos? We built exactly that:

* **huacnlee, twin #2: 0.32s, shared cache +3 MB.** Dependencies 100% reused; only the twin's own crates were compiled into its own project dir. Each `target/` stayed at 2.2 MB.
* **forge, twin #2: 0.15s, `13 units from the store, 0 compiled`, store +0 bytes.** Perfect reuse. Each `target/` is still a 34 MB full copy (see the reflink caveat below).

So no, the external cache does not double: projects N+1 from the same boilerplate cost megabytes, not gigabytes — provided versions, features, profile, and toolchain are identical.

## The disk ledger for two projects

|  | target p1 | target p2 | External cache (both projects) | **Total** | Binaries (dev / release) |
|---|---|---|---|---|---|
| cargo | 1.3 GB | 2.9 GB | — | **4.2 GB** | 38 MB / 12 MB · 128 MB / 50 MB |
| huacnlee | 44 MB | 179 MB | shared 3.4 GB | **~3.6 GB** | 33 MB / 12 MB · 129 MB / 50 MB |
| forge | 1.0 GB | 2.7 GB | store 3.3 GB | **~7.0 GB** | **30 MB / 8.4 MB · 98 MB / 28 MB** |

Forge has the smallest binaries on every profile and the fastest total time, but the largest total disk: every artifact is stored twice (`target/` + store), and on our machine the store sits on a different filesystem than the projects, so APFS reflink clones are disabled (`forge du: 2.63 GB exclusive of 2.92 GB` — sharing that isn't sharing). Moving the store onto the same volume (`forge store config set --project . /Volumes/data/.forge-store`) is step zero of any Forge disk diet; bounding it (`forge store gc --max-size`) is step one.

## Caught red-handed: "zero LLVM"

Forge's headline is a zero-LLVM backend with "0 MB of libLLVM linked." Direct check on the installed `v0.1.10` backend:

```
$ otool -L librustc_codegen_forge.dylib
@rpath/libLLVM.dylib (compatibility version 1.0.0, current version 23.1.5)  # LC_LOAD_DYLIB — a hard link-time dependency
```

The plugin links LLVM 23.1.5 (needed for the per-crate LLVM fallback path), so "zero LLVM" describes the codegen path, not the binary. The `forge` CLI itself is clean; the backend is not LLVM-free. Marketing, not engineering.

Three more honest footnotes from the lab notebook:

1. **Updating Forge wiped its store.** `v0.1.6 → v0.1.10` migrated the store format (SHA-256 → BLAKE3 `v2`); the new version reported `0 units` while 1.3 GB of dead `v1` files still sat on disk awaiting GC. Budget one cold rebuild after major updates.
2. **huacnlee is intrusive by design.** The installer adds a launchd agent (macOS) that reinstalls the fork if `rustup self update` restores the proxy, and it disables rustup's auto-self-update. Reversible (`--uninstall`, `--no-guard`), documented — but know it before you pipe to shell. Its bundled `cargo` (1.102) also ran slightly ahead of our toolchain's (1.100) with no issues observed.
3. **Sample limits.** Two apps, one Mac, wall-clock seconds with normal run-to-run variance (±2s on cold builds in our repeats). Thermal state favored whoever ran first; we rotated nothing. These are three data points per scenario, not universal constants — which is exactly why every command above is reproducible on your machine.

## Verdict matrix

| Your priority | Pick | Why (measured) |
|---|---|---|
| Smallest disk, many projects/worktrees | **huacnlee** | 3.6 GB total for two projects; `target/` stays at tens of MB; self-maintaining GC |
| Fastest loop, smallest binaries | **forge** | 158s vs 312s across two projects; release 2× faster; binaries −25–44%; no-op rebuilds instant |
| Zero surprises | **cargo** | No proxies, no daemons, no second compiler; you pay in gigabytes and minutes |

Our setup, for the record: both. huacnlee owns the disk problem (it is the only tool that actually shrinks `target/`), Forge owns the speed problem — with its store moved onto the project volume and `cargo` kept as the fallback for anything that smells off. Measure your own repo; the commands are all above.

> **Update — author's setup today.** After this research I standardized on huacnlee for every Rust project: it is now the system `cargo`, all `target/` folders were wiped (~25 GB reclaimed across 14 checkouts), and Forge was fully uninstalled (`~/.forge`, 3.4 GB, gone). The tables above stand as measured — speed still belongs to Forge — but for day-to-day work on a full disk, huacnlee's trade-off won.
