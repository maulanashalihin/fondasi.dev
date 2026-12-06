---
title: "Forge: The Drop-In Cargo Replacement That Fixes Rust's Biggest Pains"
description: "Slow builds, gigabyte target dirs, cross-compile hell, plugin sprawl — Forge attacks every classic Rust pain with a zero-LLVM backend and a shared build store. We benchmarked it, put it in production, and checked the fine print. Here is the full picture."
category: "performance"
publishedAt: "2026-12-06"
readingTime: "10 min read"
featured: true
relatedProject: "fondasi-rust"
---

Every Rust developer knows the pains by heart: CI builds that burn minutes and money, a `target/` directory eating gigabytes per checkout, cross-compiling to Linux musl as a weekend project, and a toolbox of plugins (`cargo-watch`, `nextest`, `bloat`, `audit`…) to install and maintain. [Forge](https://forge.prismsdk.dev/) claims to fix all of it with one binary: a from-scratch Rust codegen backend with zero LLVM, a content-addressed build store, and the side tools built in. Same `Cargo.toml`, same `Cargo.lock`, same commands — `forge build --release` where you used to type `cargo`.

We benchmarked every claim on [`fondasi-rust`](/projects/fondasi-rust), deployed the Forge-built binary to production, and then did the part most reviews skip: we read Forge's *own* benchmark docs to check what the landing page leaves out. Here is the pain-by-pain report — the wins, the caveats, and the full data.

> **The test bed.** All "we measured" numbers below come from one real project: `fondasi-rust` — an Axum + SQLite + Askama/HTMX web app (~200 dependency units, release profile) — built with stock `cargo` and with `forge` on the same Apple M4 machine, same repo, same flags, interleaved runs. No micro-benchmarks, no cherry-picked crates. Everything Forge itself publishes is linked inline so you can check our reading of it.

## Pain 1: builds are slow and burn CI money

This is the headline pain, and the one Forge hits hardest. On our app (Apple M4, `--release`):

| Scenario | Cargo (LLVM) | Forge |
|---|---|---|
| Cold build, wall | 27.0s | 22.3s (**17% faster**) |
| Cold build, CPU | 169s | 80s (**2.1x less**) |
| Incremental crate, wall / CPU | ~4.2s / ~20s | ~2.0s / ~4s (**~2x / ~5x**) |

Wall-clock gains are solid; CPU savings are dramatic — and CPU time is what CI bills you for. (Wall = stopwatch time you wait; CPU = core-time summed across all cores, so parallelism makes it larger than wall.) The mechanism is simple: LLVM is a general-purpose giant, while Forge only implements what Rust's MIR needs, so there is far less work per crate.

## Pain 2: every checkout rebuilds the world

A second git worktree means a second `target/` dir and a full rebuild — on our machine, 22+ seconds of déjà vu. Forge's shared store (`~/.forge/store`) reuses compiled crates across checkouts: our fresh worktree with an empty target dir rebuilt in **5.9s**, with 207 of 208 units served from the store and zero extra disk. If you live in worktrees or bisect across branches, this alone is worth the install.

## Pain 3: shipping small binaries and Linux images is work

Release binaries came out smaller with no config changes:

| Binary | Cargo (LLVM) | Forge |
|---|---|---|
| macOS arm64 | 10 MB | 7.6 MB (**−24%**) |
| Linux x86-64 (prod) | 8.6 MB | 8.0 MB (**−7%**) |

Forge also promises zero-setup static musl targets and ~1 MB scratch Docker images from any host — the cross-compile story Rust developers have wanted for a decade. We cross-built our glibc production binary through the normal zig-linker flow with zero Forge-specific friction (one setup note: its pinned toolchain needed the `x86_64` std target installed by hand). The musl/scratch path we have *not* exercised ourselves — counted as promising, not proven.

## Pain 4: half your toolchain is plugins

`watch`, `test --fast`, `size`/`bloat`, `timings`, `audit`, `unused`, `outdated`, `dist`, `cross`, `doctor` — Forge ships them all in the one binary. Fewer tools to install in CI images, fewer versions to drift between teammates.

## What the landing page doesn't show

Credit where it is due: Forge's own repo docs ([`docs/benchmarks.md`](https://github.com/0xtlt/forge/blob/main/docs/benchmarks.md), with method, interleaved runs, and reproduce scripts) publish the *complete* tables. The landing page, understandably, advertises only the wins. Since this guide promises no cherry-picking, here is the full runtime picture from Forge's own ten-program table (ratio of Forge run time to LLVM run time — below 1.0 means Forge is faster):

| Program | Forge / LLVM |
|---|---:|
| `binary_trees` | 0.83–0.99× |
| `hashmap` | 0.90–0.97× |
| `matmul` | 0.99–1.06× |
| `spectral_norm` | 1.03–1.05× |
| `mandelbrot` | 1.04–1.06× |
| `nbody` | 1.09–1.21× |
| `fannkuch` | 1.09–1.13× |
| `sieve` | 1.10–1.16× |
| `strings` | 1.19–1.20× |
| `sort` | 1.19–1.26× |
| **geometric mean** | **≈1.07×** |

Read it plainly: 2 of 10 programs run faster under Forge, 1 is a wash, 7 run slower — up to ~26% slower on `sort` — for a geomean of ~7% slower than LLVM. The landing page's "Runtime vs Cargo" strip (`hashmap` −28%, `synbench` −25%, `realworld` −21%) is exactly the top of this distribution with the bottom cropped off. The −21% to −28% "faster binaries" claim is therefore unproven as a general statement — and for a web app like ours it likely lands in the noise anyway, since our bottleneck is SQLite and network I/O, not codegen. A load test of LLVM-vs-Forge on this app is next on our list, and we will publish whatever it says.

None of this diminishes the build-time story above, which we measured ourselves on a real codebase. It only scopes the runtime story to what the data supports.

## What's genuinely excellent

A critical review still has to say this clearly: Forge is a good project, built with unusual rigor for its age.

- **The store is the killer feature.** Cross-checkout reuse that actually works, content-addressed and verifiable (`forge store verify`), turning worktree rebuilds from minutes into seconds.
- **Binary sizes are uniformly better.** −20% to −52% across every published binary comparison, with zero config changes on our side.
- **The docs are exemplary.** Full tables, stated method (machine, toolchain, interleaved medians), per-change measurement logs in the engineering notes, and reproduce scripts for everything. The cherry-picking lives on the marketing page, not in the repo — that distinction matters, and it is why we trust the project.
- **Correctness culture is real.** 2,000+ differential programs fuzz-verified against Cargo with zero bugs, `rustc` itself compiled with the backend, and an issue tracker that already hosts honest codegen-gap reports (slower loops, un-reused stack slots, missing AVX-512) — filed and discussed in the open. A team that publishes its own ~1.07× table is a team that will fix it.
- **The toolbox consolidation is genuinely convenient.** One binary replacing a half-dozen plugins is felt on day one, especially in CI images.

## The honest footnotes

Promising projects deserve honest data — including about our own testing:

1. The giant ratios on the landing page (42× worktrees, 3.1× CPU) come from micro-benchmarks plus warm caches — real codebases see our table above: meaningful, not miraculous.
2. The runtime story (−21% to −28% faster binaries) is unproven as a general claim: Forge's own ten-program table averages ~1.07x *slower* than LLVM, with wins in specific workloads (see the full table above). Our app is SQLite- and network-bound, so compiler codegen likely lands in the noise.
3. Our sample is one app on one machine. Build numbers vary with dependency shape (LLVM-heavy crates benefit Forge most), and your mileage will too. Treat our tables as one data point, not a universal constant.

## Why it is already serving our production

Because the risk was capped: atomic-swap deploy, hash verified at every step, previous binary kept as one-command rollback. The full write path through Cloudflare — register with argon2 hashing, session login, HTMX writes — behaved identically to LLVM, with zero fallback warnings across 207 compiled units.

## What we're watching next

- **Load test: LLVM vs Forge on this app.** If codegen is truly in the noise for an SQLite-bound web service, we will show the flat lines and say so.
- **Runtime-table convergence.** The open codegen gaps (vectorizer, stack-slot reuse, x86-64 specifics) are already tracked upstream — we will re-run the ten programs against a newer Forge and update this guide.
- **The musl/scratch path end to end.** Promising, not yet exercised by us.

One binary. Same commands. Faster builds, smaller artifacts, less disk, fewer plugins. That is not a new compiler — that is a whole category of Rust annoyances quietly disappearing. With the fine print read aloud, the recommendation stands: try it on a branch, keep the rollback handy, and measure your own codebase.
