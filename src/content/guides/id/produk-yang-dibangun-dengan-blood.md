---
title: "Awesome Blood: Produk yang Dibangun dengan Blood"
description: "Kurasi produk yang kode intinya ditulis dengan Blood dan sudah dicoba langsung: aplikasi desktop, developer tools, creative tools, UI kits, starter web, dan tempat belajar. Tiap entri dilengkapi lisensi, platform, dan versi Blood yang dipin."
category: "architecture"
publishedAt: "2026-12-28"
readingTime: "5 menit baca"
relatedProject: "fondasi-blood"
---

[Blood](https://blood-lang.org) adalah bahasa pemrograman dari Anomaly. Programnya terkompilasi ke kode native atau WebAssembly.

Ia memory-safe tanpa garbage collector. Compiler memeriksa ownership dan borrowing untuk membuktikan data tidak disalahgunakan, tanpa anotasi lifetime. Fungsi menyatakan service yang dipakainya lewat typed effects — misalnya `needs { std.sys.Fs, std.sys.Clock }` — sehingga test bisa mengganti service itu dengan implementasi palsu.

Dukungan bahasanya menyertakan property test yang mencari input gagal paling kecil, model checking yang menjelajah state sampai menemukan pelanggaran aturan, dan library UI native yang menjalankan kode yang sama di macOS, Linux, dan browser.

Daftar ini berisi produk yang kode intinya ditulis dengan Blood dan sudah saya cobain langsung. Tiap proyek mem-pin versinya sendiri (0.0.19–0.0.25); build dari source pakai versi pin-nya.

## Aplikasi desktop

- **[Hex](https://anoma.ly/hex/blood/)** — Dictation suara lokal, penulisan ulang dari Rust. Binary utama turun dari 124,1 MB ke 16,1 MB. `macOS 15+ Apple Silicon · Windows 10/11 x64 · Linux x64/ARM64 · early beta 4.0.0-beta.10 · lisensi beta tidak dinyatakan · source Blood tidak publik`
- **[Zipper B](https://github.com/maulanashalihin/zipperb)** — Archive utility macOS, preview isi arsip sebelum ekstrak, plus CLI JSON buat script/agent. `macOS 11+ Apple Silicon · GPL-3.0 · Blood 0.0.25 · v0.1.0`

## Developer tools

- **[BloodQL](https://bloodql.com)** — Database GUI untuk PostgreSQL, MySQL, SQL Server, SQLite, ClickHouse, dan Cloudflare D1. Dashboard dari SQL, banding schema, MCP buat agent dengan approval. `macOS Apple Silicon · Linux x86-64 · MIT · Blood 0.0.19`
- **[Blood Browser](https://bloodbrowser.context.dev)** — Headless browser dari nol, tanpa Chromium. CLI, HTTP, CDP/Playwright, Puppeteer, Selenium, MCP dalam satu binary 26 MB. `Linux x64/ARM64 · macOS Apple Silicon · MIT · v0.1.12` — pengujian langsungnya ada di [Browser untuk AI Agent](/guides/id/browser-ai-agent-blood-browser-bonker-playwright).

## Creative tools

- **[Bediz](https://github.com/code-a-man/bediz)** — 2D graphics engine, Canvas API di Node.js, render PNG di CPU. `npm install @code-a-man/bediz · Node 18+ · MPL-2.0 · Blood 0.0.22 · 0.0.2`
- **[Arteria](https://github.com/regueiroangel/arteria)** — Motion graphics buat agent: JSON scene masuk, MP4 keluar. `check`/`sheet`/`render`, satu binary 3,8 MB + ffmpeg. `Linux · macOS · Windows · MIT · Blood 0.0.19 · v0.2.0`
- **[Bloodshot](https://github.com/anomalyco/bloodshot)** — Film studio code-first: 3D, path tracing, simulasi, compositing, editing, sound. Satu film satu binary deterministik. `macOS ARM64 · Linux x86-64 · MIT · Blood 0.0.23 · early 0.1.x`

## Mobile

- **[Blood Native](https://github.com/erkamyaman/blood-native)** — App iOS dan Android seluruhnya dengan Blood lewat Expo/Fabric, tanpa React di jalur render. `iOS 17+ · Android 9+ · MIT · Blood 0.0.23 · early alpha`

## UI
- **[BloodHeroUI](https://porabuild.com/bloodheroui)** — Design system HeroUI v3 di atas `pkg/ui`: 82 kontrol typed, 245 ikon Lucide, chart, tema lintas platform. `macOS · Windows · Linux · web · Apache-2.0 · Blood 0.0.25 · v0.2.0`
- **[BloodKit](https://rastreus.com/bloodkit/)** — UI direct-to-Metal di macOS, dari aurora/particle demo sampai HUD game. `macOS 15+ Apple Silicon · iOS Simulator · MIT · Blood 0.0.25 · build dari source`

## Web

- **[fondasi-blood](https://github.com/maulanashalihin/fondasi-blood)** — Starter web app: auth, todos CRUD, JSON API, device flow, SQLite, 74 test, satu binary statis. `Linux VPS · MIT · Blood 0.0.25`
- **[fondasi-blood-cf](https://github.com/maulanashalihin/fondasi-blood-cf)** — Aplikasi yang sama di Cloudflare Workers + Durable Objects (wasm + `cf_do_sql`), 75 test. `MIT · Blood 0.0.25 · v1` — bedahnya ada di [fondasi-blood-cf di Cloudflare](/guides/id/fondasi-blood-cf-cloudflare-workers), demo live di [fondasi-blood.bisnis-maulanashalihin.workers.dev](https://fondasi-blood.bisnis-maulanashalihin.workers.dev).
## Belajar

- **[Bloodletter](https://blood.fondasi.dev)** — Belajar Blood di browser: 63 lesson, 84 exercise diperiksa compiler asli, spaced review, AI tutor opsional. Core-nya Blood, shell web-nya Svelte/Monaco. `Web · Linux desktop · MIT · Blood 0.0.23`

Katalog ekosistem yang lebih luas (docs, package, editor support) ada di [hashgraph-online/awesome-blood](https://github.com/hashgraph-online/awesome-blood).
