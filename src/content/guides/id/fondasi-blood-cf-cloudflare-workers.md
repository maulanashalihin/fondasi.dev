---
title: "fondasi-blood-cf: Aplikasi Blood di Cloudflare Workers dan Durable Objects"
description: "fondasi-blood-cf adalah aplikasi fullstack Blood (auth, todos, JSON API) yang di-compile ke WebAssembly dan jalan di Cloudflare Workers. Satu Durable Object menjalankan dispatch penuh per request, SQL berjalan sinkron di DO SQLite storage, dan data persisten melewati redeploy."
category: "architecture"
publishedAt: "2026-12-28"
readingTime: "6 menit baca"
relatedProject: "fondasi-blood-cf"
---

[fondasi-blood-cf](https://github.com/maulanashalihin/fondasi-blood-cf) adalah aplikasi fullstack yang ditulis dalam Blood dan di-deploy ke Cloudflare Workers. Auth, halaman todos, profile, API keys, dan JSON API yang sama seperti aplikasi Blood pada umumnya berjalan sebagai satu modul wasm32 freestanding, dibungkus host JavaScript tipis di dalam satu Durable Object. Demo publiknya jalan di [fondasi-blood.bisnis-maulanashalihin.workers.dev](https://fondasi-blood.bisnis-maulanashalihin.workers.dev) — daftar akun apa pun untuk mencobanya.

## Cara request berjalan

Alurnya selalu sama di setiap request:

```
Browser -> Worker (cf/src/index.js) -> Durable Object "app" -> fondasi_handle (wasm) -> ctx.storage.sql
```

Worker meneruskan request ke satu Durable Object bernama `app`. Host JavaScript meng-marshal env, method, path, header, dan body ke buffer wasm, lalu memanggil satu export sinkron `fondasi_handle`. Di dalam wasm, dispatch aplikasi berjalan penuh: routing, handler, template, validasi, dan query SQL. Hasilnya kembali sebagai status, header, dan body yang ditulis host menjadi Response.

Satu object untuk semua traffic adalah keputusan desain, bukan keterbatasan yang tidak disengaja. Aplikasi ini single-writer sejak awal: semua write melewati satu jalur terurut. Satu Durable Object mempertahankan sifat itu di edge — request terserialisasi oleh input gate DO, dan tidak ada dua writer yang berebut lock.

## Database: DO SQLite storage

Database aplikasi adalah SQLite storage milik Durable Object itu sendiri (`ctx.storage.sql`), diakses sinkron per query melalui satu import host `cf_do_sql`. Tidak ada file database yang disalin masuk-keluar per request.

Dua konsekuensi teknisnya yang penting:

- Transaksi DO SQL bersifat implisit per `exec`. `BEGIN` ditolak oleh API ini; beberapa statement dalam satu `exec` tetap atomik. Migrasi schema memanfaatkan itu: up-SQL satu migrasi dan baris checksum-nya ditulis dalam satu exec multi-statement atomik, jadi crash di tengah migrasi tidak menyisakan schema setengah jadi.
- Setiap query membayar pekerjaan sebanding baris yang disentuh. Di DO SQL, batas yang relevan adalah 100 parameter per query, statement 100 KB, dan presisi integer aman JavaScript (2^53) — kolom aplikasi ini hanya id dan timestamp epoch-ms, jauh di bawah batas itu.

Backup tidak lagi berarti menyalin satu file dari server. SQLite-backed Durable Objects mendukung point-in-time recovery lewat bookmark (30 hari), dan database bisa diunduh sebagai file `.sqlite` utuh dengan `cf durable-objects export` tanpa membangunkan object-nya.

## Develop dan deploy

Installer adalah prasyarat bersama — ia memasang toolchain Blood yang wajib dan CLI `fondasi`:

```sh
curl -fsSL https://fondasi.dev/install.sh | sh -s -- --blood
```

Setelah itu kode didapat dengan salah satu dari dua cara. Scaffold lewat CLI:

```sh
fondasi new blood-cf my-app
cd my-app
```

Atau clone repo:

```sh
git clone https://github.com/maulanashalihin/fondasi-blood-cf.git
cd fondasi-blood-cf
```

Clang + `wasm-ld` dibutuhkan untuk link wasm (macOS: Xcode CLT + `brew install lld`; Linux: clang + lld), dan Bun untuk harness lokal. Build dan uji lokal:

```sh
./tools/fondasi-cf/cf/build.sh && bun tools/fondasi-cf/cf/local-test.mjs
```

Harness lokal menjalankan alur register → sesi → buat todo → restart instance di atas file database yang sama, memakai implementasi host `cf_do_sql` di atas `bun:sqlite`. Kode Blood yang diuji di harness adalah wasm yang sama dengan yang di-deploy. Deploy berarti menjalankan `wrangler deploy` dari `tools/fondasi-cf/cf/`; pemilihan akun memakai env `CLOUDFLARE_ACCOUNT_ID` dan tidak pernah ditulis ke repo. Data di DO storage tidak tersentuh deploy kode — terverifikasi lewat login ulang dan daftar todo yang sama setelah redeploy.

Wasm hasil build berukuran 1,2 MB mentah (435 KB gzip). Argon2id juga berjalan di Workers pada parameter produksi penuh (m=65536, t=3, p=1); login adalah route termahal dari sisi CPU di arsitektur mana pun, termasuk di stack JavaScript.

## Batas v1 yang jujur

- Google OAuth belum ter-wire di Cloudflare. Entry menyediakan HTTP client stub; variabel `GOOGLE_*` dibiarkan kosong.
- File statis dari folder `public/` belum disajikan jalur Blood. Sajikan sebagai Workers Static Assets bila perlu.
- Body request melintasi batas wasm sebagai teks. Seluruh route saat ini teks (form urlencoded dan JSON), tetapi upload biner belum didukung.
- Satu DO berarti satu region dan satu antrean serial. Throughput mentah dibatasi CPU per request, dan user jauh dari region DO membayar latency jarak pada setiap request.
- SSE `/events` belum punya hub/ticker di entry Cloudflare.

fondasi-blood-cf cocok untuk demo, aplikasi kecil, dan tim yang memang ingin satu region dengan konsistensi kuat yang sederhana. Kebutuhan read berskala besar atau multi-region adalah titik di mana D1 dengan read replication menjadi langkah berikutnya — bukan sebelumnya.
