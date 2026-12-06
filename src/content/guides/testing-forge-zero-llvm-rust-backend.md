---
title: "Forge: The Drop-In Cargo Replacement That Fixes Rust's Biggest Pains"
description: "Slow builds, gigabyte target dirs, cross-compile hell, plugin sprawl — Forge attacks every classic Rust pain with a zero-LLVM backend and a shared build store. We benchmarked it and put it in production."
category: "performance"
publishedAt: "2026-12-06"
readingTime: "6 min read"
featured: true
relatedProject: "fondasi-rust"
---

Every Rust developer knows the pains by heart: CI builds that burn minutes and money, a `target/` directory eating gigabytes per checkout, cross-compiling to Linux musl as a weekend project, and a toolbox of plugins (`cargo-watch`, `nextest`, `bloat`, `audit`…) to install and maintain. [Forge](https://forge.prismsdk.dev/) claims to fix all of it with one binary: a from-scratch Rust codegen backend with zero LLVM, a content-addressed build store, and the side tools built in. Same `Cargo.toml`, same `Cargo.lock`, same commands — `forge build --release` where you used to type `cargo`.

We benchmarked every claim on [`fondasi-rust`](/projects/fondasi-rust), then deployed the Forge-built binary to production. Here is the pain-by-pain report, with all the data.

> **The test bed.** All numbers below come from one real project: `fondasi-rust` — an Axum + SQLite + Askama/HTMX web app (~200 dependency units, release profile) — built with stock `cargo` and with `forge` on the same Apple M4 machine, same repo, same flags. No micro-benchmarks, no cherry-picked crates.

## Pain 1: builds are slow and burn CI money

This is the headline pain, and the one Forge hits hardest. On our app (Apple M4, `--release`):

| Scenario | Cargo (LLVM) | Forge |
|---|---|---|
| Cold build, wall | 27.0s | 22.3s (**17% faster**) |
| Cold build, CPU | 169s | 80s (**2.1x less**) |
| Incremental crate, wall / CPU | ~4.2s / ~20s | ~2.0s / ~4s (**~2x / ~5x**) |

Wall-clock gains are solid; CPU savings are dramatic — and CPU time is literally what CI bills you for. The mechanism is simple: LLVM is a general-purpose giant, while Forge only implements what Rust's MIR needs, so there is far less work per crate.

## Pain 2: every checkout rebuilds the world

A second git worktree means a second `target/` dir and a full rebuild — on our machine, 22+ seconds of déjà vu. Forge's shared store (`~/.forge/store`) reuses compiled crates across checkouts: our fresh worktree with an empty target dir rebuilt in **5.9s**, with 207 of 208 units served from the store and zero extra disk. If you live in worktrees or bisect across branches, this alone is worth the install.

## Pain 3: shipping small binaries and Linux images is work

Release binaries came out smaller with no config changes:

| Binary | Cargo (LLVM) | Forge |
|---|---|---|
| macOS arm64 | 10 MB | 7.6 MB (**−24%**) |
| Linux x86-64 (prod) | 8.6 MB | 8.0 MB (**−7%**) |

Forge also promises zero-setup static musl targets and ~1 MB scratch Docker images from any host — the cross-compile story Rust developers have wanted for a decade. We cross-built our glibc production binary through the normal zig-linker flow with zero Forge-specific friction (one setup note: its pinned toolchain needed the `x86_64` std target installed by hand).

## Pain 4: half your toolchain is plugins

`watch`, `test --fast`, `size`/`bloat`, `timings`, `audit`, `unused`, `outdated`, `dist`, `cross`, `doctor` — Forge ships them all in the one binary. Fewer tools to install in CI images, fewer versions to drift between teammates.

## The honest footnotes

Promising projects deserve honest data. Two caveats from our testing:

1. The giant ratios on the landing page (42x worktrees, 3.1x CPU) come from micro-benchmarks plus warm caches — real codebases see our table above: meaningful, not miraculous.
2. The runtime story (−21% to −28% faster binaries) is unproven for web apps: Forge's own ten-program table averages ~1.07x *slower* than LLVM, with wins in specific workloads. Our app is SQLite- and network-bound, so compiler codegen likely lands in the noise. Load test is next, and we will publish whatever it says.

## Why it is already serving our production

Because the risk was capped: atomic-swap deploy, hash verified at every step, previous binary kept as one-command rollback. The full write path through Cloudflare — register with argon2 hashing, session login, HTMX writes — behaved identically to LLVM, with zero fallback warnings across 207 compiled units.

One binary. Same commands. Faster builds, smaller artifacts, less disk, fewer plugins. That is not a new compiler — that is a whole category of Rust annoyances quietly disappearing.
