---
title: "Awesome Blood: Products Built with Blood"
description: "A curated list of products whose core code is written in Blood and tried firsthand: desktop apps, developer tools, databases, creative tools, libraries and engines, mobile and UI frameworks, web starters, and a place to learn. Each entry lists license, platforms, and pinned Blood version."
category: "architecture"
publishedAt: "2026-12-28"
readingTime: "6 min read"
relatedProject: "fondasi-blood"
---

[Blood](https://blood-lang.org) is a programming language from Anomaly. Programs compile to native code or WebAssembly.

It is memory-safe with no garbage collector. The compiler checks ownership and borrowing to prove data is not misused, with no lifetime annotations. Functions declare the services they use through typed effects — for example `needs { std.sys.Fs, std.sys.Clock }` — so tests can swap those services for fakes.

Built into the language are property tests that shrink failing inputs, model checking that explores states until it finds a violated rule, and a native UI library that runs the same code on macOS, Linux, and in the browser.

This list contains products whose core code is written in Blood and that I have tried firsthand. Each project pins its own version (0.0.19–0.0.25); build from source with the pinned version.

## Desktop apps

- **[BloodDesk](https://github.com/Dafenxz0/blooddesk)** — Remote desktop in the AnyDesk/RustDesk mold: a 1.54 MiB Windows host, a 145 KB Android APK, a browser viewer embedded in the binary, and a single-binary rendezvous+relay server. `Windows · Android · Linux CLI/server · MIT · v0.9.1 · Blood version not stated`
- **[Bloodscreen](https://github.com/tuancookiez-hub/bloodscreen)** — Screen recorder and demo editor for Windows 11, a rewrite of OpenScreen: automatic zoom following the pointer, local Whisper captions, MP4/GIF export, no Electron or ffmpeg. `Windows 11 · MIT · Blood 0.0.25 · v0.2.1 · unsigned`
- **[Hex](https://anoma.ly/hex/blood/)** — Local voice dictation, rewritten from Rust. The main binary drops from 124.1 MB to 16.1 MB. `macOS 15+ Apple Silicon · Windows 10/11 x64 · Linux x64/ARM64 · early beta 4.0.0-beta.10 · beta license not stated · Blood source not public`
- **[Zipper B](https://github.com/maulanashalihin/zipperb)** — macOS archive utility with a contents preview before extraction, plus a JSON CLI for scripts and agents. `macOS 11+ Apple Silicon · GPL-3.0 · Blood 0.0.25 · v0.1.0`

## Developer tools

- **[BloodQL](https://bloodql.com)** — Database GUI for PostgreSQL, MySQL, SQL Server, SQLite, ClickHouse, and Cloudflare D1. SQL dashboards, schema comparison, agent MCP with approval. `macOS Apple Silicon · Linux x86-64 · MIT · Blood 0.0.19`
- **[Blood Browser](https://bloodbrowser.context.dev)** — A headless browser written from scratch, no Chromium inside. CLI, HTTP, CDP/Playwright, Puppeteer, Selenium, and MCP in one 26 MB binary. `Linux x64/ARM64 · macOS Apple Silicon · MIT · v0.1.12` — hands-on testing is in [Browser untuk AI Agent](/guides/id/browser-ai-agent-blood-browser-bonker-playwright).
- **[Bloodman](https://github.com/javadroid/Bloodman)** — Clean-room Postman-compatible API client: native desktop GUI plus CLI runner, HTTP/HTTPS, WebSocket, Socket.IO, raw TCP/TLS, SSE, gRPC, Postman v2.1 and cURL import/export. `Windows · MIT · Blood 0.0.23 · v0.3.1`
- **[blood-phone](https://github.com/lusor-ai/blood-phone)** — Control Android and iPhone phones from the terminal or MCP: one 1.53 MiB binary, 1.17 ms cold start, zero external dependencies. `Linux x86_64 · npm blood-phone · MIT · Blood 0.0.22 · 0.2.0`
- **[bloodyhell](https://github.com/chunkzero/bloodyhell)** — A Minecraft server framework: Java and Bedrock players in one world, game code hot-reloaded in about a second with nobody disconnected. `Java 26.4.1 · Bedrock 1.26.70 · MIT · Blood 0.0.25 · early — Bedrock so far tested with bots only`

## Databases

- **[BloodDB](https://github.com/0xkernveil/BloodDB)** — Embedded, single-file, versioned database: branches for agents, diff and 3-way merge, vector search plus knowledge graph, 4.5 KiB snapshots per 1 GiB database. `CLI · C · Python · WASM · Node · MCP · MIT · Blood 0.0.25 · v0.8.0 experimental`
- **[bloodgres](https://github.com/bloodgres/bloodgres)** — Embeddable PostgreSQL-dialect database, clean-room: PG v3 wire protocol, built-in pgvector, sub-ms branching, <1 MiB gzipped WASM with zero imports; link in-process or run it as a server. `MIT · release v0.5.0 · official benchmarks measured with Blood 0.0.23`
- **[bloodkey](https://github.com/mcroydon/bloodkey)** — Clean-room Redis/Valkey 8.x compatible server: 228 of 243 commands (100% of single-node 8.1), RESP2/RESP3, RDB+AOF persistence, built-in CLI/TUI/bench. `build from source · MIT · Blood 0.0.25`

## Creative tools

- **[Bediz](https://github.com/code-a-man/bediz)** — 2D graphics engine with a Canvas API in Node.js, rendering PNGs on the CPU. `npm install @code-a-man/bediz · Node 18+ · MPL-2.0 · Blood 0.0.22 · 0.0.2`
- **[Arteria](https://github.com/regueiroangel/arteria)** — Motion graphics for agents: one JSON scene file in, one MP4 out. `check`/`sheet`/`render`, one 3.8 MB binary plus ffmpeg. `Linux · macOS · Windows · MIT · Blood 0.0.19 · v0.2.0`
- **[Bloodshot](https://github.com/anomalyco/bloodshot)** — A code-first film studio: 3D, path tracing, simulation, compositing, editing, sound. One deterministic binary per film. `macOS ARM64 · Linux x86-64 · MIT · Blood 0.0.23 · early 0.1.x`

## Libraries and engines

- **[BloodJS](https://github.com/aperturerobotics/BloodJS)** — A confined JavaScript engine for running untrusted JS: no ambient access to files, network, or timers, `caps: []` enforced by the compiler, configurable step/memory/time limits, sessions, snapshots, and ES modules. `pure Blood, no C code · license not stated · Blood version not stated · package js 0.1.0`

## Mobile

- **[Blood Native](https://github.com/erkamyaman/blood-native)** — iOS and Android apps written entirely in Blood through Expo/Fabric, with no React in the render path. `iOS 17+ · Android 9+ · MIT · Blood 0.0.23 · early alpha`

## UI
- **[BloodHeroUI](https://porabuild.com/bloodheroui)** — The HeroUI v3 design system on top of `pkg/ui`: 82 typed controls, 245 Lucide icons, charts, shared themes across platforms. `macOS · Windows · Linux · web · Apache-2.0 · Blood 0.0.25 · v0.2.0`
- **[BloodKit](https://rastreus.com/bloodkit/)** — Direct-to-Metal UI on macOS, from particle demos to game HUDs. `macOS 15+ Apple Silicon · iOS Simulator · MIT · Blood 0.0.25 · build from source`

## Web

- **[fondasi-blood](https://github.com/maulanashalihin/fondasi-blood)** — Web app starter: auth, todos CRUD, JSON API, device flow, SQLite, 74 tests, one static binary. `Linux VPS · MIT · Blood 0.0.25`
- **[fondasi-blood-cf](https://github.com/maulanashalihin/fondasi-blood-cf)** — The same app on Cloudflare Workers + Durable Objects (wasm + `cf_do_sql`), 75 tests. `MIT · Blood 0.0.25 · v1` — the breakdown is in [fondasi-blood-cf di Cloudflare](/guides/id/fondasi-blood-cf-cloudflare-workers), live demo at [fondasi-blood.bisnis-maulanashalihin.workers.dev](https://fondasi-blood.bisnis-maulanashalihin.workers.dev).
## Learning

- **[Bloodletter](https://blood.fondasi.dev)** — Learn Blood in the browser: 63 lessons, 84 exercises checked by the real compiler, spaced review, optional AI tutor. Its core is Blood; its web shell is Svelte/Monaco. `Web · Linux desktop · MIT · Blood 0.0.23`

The broader ecosystem catalog (docs, packages, editor support) is at [hashgraph-online/awesome-blood](https://github.com/hashgraph-online/awesome-blood).
