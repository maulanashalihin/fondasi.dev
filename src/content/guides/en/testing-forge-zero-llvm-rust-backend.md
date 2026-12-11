---
title: "Forge: The Drop-In Cargo Replacement That Fixes Rust's Biggest Pains"
description: "Slow builds, gigabyte target dirs, cross-compile hell, plugin sprawl — Forge attacks every classic Rust pain with a zero-LLVM backend and a shared build store. We benchmarked it, put it in production, and checked the fine print. Here is the full picture."
category: "performance"
publishedAt: "2026-12-06"
readingTime: "10 min read"
featured: true
relatedProject: "fondasi-rust"
---

> **Update (2026-12-11): what the sequel changed.** We re-tested Forge head-to-head against stock cargo and [huacnlee/cargo](https://huacnlee.github.io/cargo/) on two real projects — [full results here](/guides/en/rust-target-4gb-cargo-fork-50mb). Three corrections to this guide: (1) the "zero LLVM" headline describes Forge's codegen path, not its binary — the backend `.dylib` links `libLLVM` 23.1.5 for the fallback path; (2) Forge used the *most* total disk in our two-project test (~7.0 GB — every artifact stored twice, `target/` + store), and store reuse across projects can be zero when profiles differ; (3) our daily setup has since changed — huacnlee is now the system cargo and the Forge-built binary no longer serves production. Every measurement below still stands as measured.

Every Rust developer knows the pains by heart: CI builds that burn minutes and money, a `target/` directory eating gigabytes per checkout, cross-compiling to Linux musl as a weekend project, and a toolbox of plugins (`cargo-watch`, `nextest`, `bloat`, `audit`…) to install and maintain. [Forge](https://forge.prismsdk.dev/) claims to fix all of it with one binary: a from-scratch Rust codegen backend — marketed as zero-LLVM, though as our [follow-up found](/guides/en/rust-target-4gb-cargo-fork-50mb#caught-red-handed-zero-llvm), that describes the codegen path rather than the binary, which links libLLVM for its fallback — a content-addressed build store, and the side tools built in. Same `Cargo.toml`, same `Cargo.lock`, same commands — `forge build --release` where you used to type `cargo`.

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

**Second data point.** We repeated the cross-compile on a sibling codebase, `slugpost-rust` (Axum + SQLite + Sailfish/HTMX — same shape, different template engine), targeting our production VPS (`x86_64-unknown-linux-gnu` via the usual zig-linker wrappers, Apple M4):

| Scenario | Cargo (LLVM) | Forge |
|---|---|---|
| Cross build, wall | 17.3s | 6.7–10.1s (**~2× faster**) |
| Cross build, CPU | ~43.7s | ~9–10.6s (**~4.5× less**) |
| Cached rebuild, wall | — | 1.4s |

Zero `forge: warning:` fallback lines in every build. The gains direction-match the first codebase; absolute numbers move with dependency shape, as expected.

## Pain 2: every checkout rebuilds the world

A second git worktree means a second `target/` dir and a full rebuild — on our machine, 22+ seconds of déjà vu. Forge's shared store (`~/.forge/store`) reuses compiled crates across checkouts: our fresh worktree with an empty target dir rebuilt in **5.9s**, with 207 of 208 units served from the store and zero extra disk. If you live in worktrees or bisect across branches, this alone is worth the install.

One scoping note from our [follow-up](https://fondasi.dev/guides/en/rust-target-4gb-cargo-fork-50mb/): store reuse is keyed on the full profile, so a second *project* with a different dev profile got `0 units from the store` — and total disk for two projects was the highest of the three tools tested (~7.0 GB, `target/` + store duplicated, worse when the store sits on another volume and reflink clones are disabled). Same checkout, same profile: the 5.9s above. Different project, different profile: expect a cold start.

## Pain 3: shipping small binaries and Linux images is work

Release binaries came out smaller with no config changes:

| Binary | Cargo (LLVM) | Forge |
|---|---|---|
| macOS arm64 | 10 MB | 7.6 MB (**−24%**) |
| Linux x86-64 (prod) | 8.6 MB | 8.0 MB (**−7%**) |

Forge also promises zero-setup static musl targets and ~1 MB scratch Docker images from any host — the cross-compile story Rust developers have wanted for a decade. We cross-built our glibc production binary through the normal zig-linker flow with zero Forge-specific friction (one setup note: its pinned toolchain needed the `x86_64` std target installed by hand). The musl/scratch path we have *not* exercised ourselves — counted as promising, not proven.

Size wins shrink with dependency shape: on `slugpost-rust` the same comparison gave Forge 15,528,464 bytes vs Cargo 15,817,104 bytes (**~1.8% smaller** — real, but a far cry from −7%). Template engine differs there (Sailfish vs Askama); LLVM-heavy graphs benefit Forge most. Treat every size claim as workload-dependent.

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
- **Correctness culture is real.** 2,000+ differential programs fuzz-verified against Cargo with zero bugs, `rustc` itself compiled with the backend, and an issue tracker that already hosts honest codegen-gap reports (slower loops, un-reused stack slots, missing AVX-512) — filed and discussed in the open. Since publishing, we added our own differential layer on top (17 business flows + full DB dumps, LLVM vs Forge — see below) and found zero behavioral divergence. A team that publishes its own ~1.07× table is a team that will fix it.
- **The toolbox consolidation is genuinely convenient.** One binary replacing a half-dozen plugins is felt on day one, especially in CI images.

## How we test for miscompiles

The one risk no fallback warning covers is the silent kind: Forge generates wrong machine code without telling you. Upstream's fuzzing is reassuring but generic — so we built a differential ladder on our own codebase (`slugpost-rust`), where a wrong branch in auth or session handling would be a business incident, not a benchmark footnote:

- **L1 — suite parity, dev profile.** `forge test --workspace`: 242 passed, 0 failed, 0 fallback warnings — identical to `cargo test`. `forge clippy` (same flags as the gate): clean, 0 fallbacks. One setup tax: the pinned toolchain ships without the clippy component (`rustup component add --toolchain 1.100.1-aarch64-apple-darwin clippy`).
- **L2 — suite parity, release profile.** Miscompiles hide in optimizer paths, so we ran both suites under `--release` too: 242/242 on both backends, 0 fallbacks. (Side note: our `argon2` crate is pinned to opt-level 3 even in dev via `[profile.dev.package.argon2]`, so the password-hashing path most at risk was already tested optimized in L1.)
- **L3 — behavioral differential.** Two native release binaries (LLVM vs Forge, distinct hashes), two temp databases, identical scripted flows: register (argon2 hash), wrong-password login, login, publish a post, render it, record views twice, slug checks, forgot-password for known + unknown emails, logout, anonymous admin access. **17/17 HTTP responses identical** after normalizing randomness (session cookies, CSRF tokens, edit tokens, timestamps), and **normalized SQLite dumps identical** across every table.
- **What the two apparent diffs turned out to be.** First run showed an extra mail-queue row on one side — an async-worker race at shutdown, gone after a 3-second drain; enqueue behavior itself was identical. The other was the argon2 salt — random per hash by design, with identical `$argon2id$v=19$m=65536,t=3,p=2` params, and the same password verifying on both binaries. Both investigated, both benign, neither hand-waved.
- **L4/L5 — vectors + production watch.** Crypto round-trips are covered by the suite (L1/L2); production anomalies (login failures, 5xx) are the tripwire that testing can't replace, with the previous binary kept as one-command rollback.

Limits stated plainly: the differential ran on native ARM64 release binaries (the x86-64 cross binary can't execute on our Macs) — same Forge backend, different target. And no test ladder proves the *absence* of miscompiles; it only raises the price of one hiding. That is why the ladder ends in rollout design, not in more tests.

## The honest footnotes

Promising projects deserve honest data — including about our own testing:

1. The giant ratios on the landing page (42× worktrees, 3.1× CPU) come from micro-benchmarks plus warm caches — real codebases see our table above: meaningful, not miraculous.
2. The runtime story (−21% to −28% faster binaries) is unproven as a general claim: Forge's own ten-program table averages ~1.07x *slower* than LLVM, with wins in specific workloads (see the full table above). Our app is SQLite- and network-bound, so compiler codegen likely lands in the noise.
3. Our sample was one app on one machine; it is now two sibling apps on one machine. Build numbers vary with dependency shape (LLVM-heavy crates benefit Forge most — compare our −24% macOS binary against slugpost's −1.8% Linux binary), and your mileage will too. Treat our tables as two data points, not a universal constant.
4. Updating Forge can wipe its store: our `v0.1.6 → v0.1.10` upgrade migrated the store format (SHA-256 → BLAKE3 `v2`), leaving 1.3 GB of dead `v1` files awaiting GC and forcing a cold rebuild. Budget one cold build after major updates.

## Why it served our production — and what changed since

Because the risk was capped: atomic-swap deploy, hash verified at every step, previous binary kept as one-command rollback. The full write path through Cloudflare — register with argon2 hashing, session login, HTMX writes — behaved identically to LLVM, with zero fallback warnings across 207 compiled units.

That paragraph has since graduated from observation to procedure: the Forge-built binary now ships through a hash-verified update flow (local md5 = staged md5 = installed md5, `/healthz` 200, hashed-asset URLs all 200, pre-update DB backup retained), and the argon2 path it exercises is differentially proven — same params, same password verifying, on both backends (see L3 above). The repo contract accepts `forge test`/`forge clippy` as gate equivalents alongside cargo, with any fallback warning a reportable event.

That setup has since been retired: after the [two-project comparison](/guides/en/rust-target-4gb-cargo-fork-50mb), huacnlee became the daily driver (smallest disk footprint) and the Forge installation was removed. The Forge numbers above remain valid measurements — speed still belongs to Forge — but the production binary it produced no longer serves traffic.

## What we're watching next

- **Load test: LLVM vs Forge on this app.** Still open. L3 proved behavioral identity; it says nothing about throughput. If codegen is truly in the noise for an SQLite-bound web service, we will show the flat lines and say so.
- **Runtime-table convergence.** The open codegen gaps (vectorizer, stack-slot reuse, x86-64 specifics) are already tracked upstream — we will re-run the ten programs against a newer Forge and update this guide.
- **The musl/scratch path end to end.** Still promising, still not exercised by us.
- **Blaze, evaluated and set aside.** The obvious alternative ([indexable-inc/blaze](https://github.com/indexable-inc/blaze), 3.2k stars, function-level incremental rebuilds) targets our dev-loop pain directly — but its stable and canary binaries both die with SIGILL (exit 132) on our Apple M4 machine, its Linux x86-64 support is untested by its own CI, and C-calling build scripts (which our bundled SQLite needs) are listed under "coming next". Unusable anywhere in our chain today; we will re-evaluate when the binary runs.

One binary. Same commands. Faster builds, smaller artifacts, less disk, fewer plugins. That is not a new compiler — that is a whole category of Rust annoyances quietly disappearing. With the fine print read aloud, the recommendation stands: try it on a branch, keep the rollback handy, and measure your own codebase.
