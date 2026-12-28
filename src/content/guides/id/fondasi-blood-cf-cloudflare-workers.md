---
title: "Produk Baru: fondasi-blood-cf, Aplikasi Blood di Cloudflare Workers dan Durable Objects"
description: "Produk baru dari keluarga fondasi: aplikasi Blood fullstack — auth, todos, profile, JSON API — terkompilasi ke WebAssembly dan berjalan di Cloudflare Workers + Durable Objects. Demo live tersedia; mulai lewat fondasi new blood-cf."
category: "architecture"
publishedAt: "2026-12-28"
readingTime: "6 menit baca"
relatedProject: "fondasi-blood-cf"
---

Kami merilis [fondasi-blood-cf](https://github.com/maulanashalihin/fondasi-blood-cf): aplikasi Blood fullstack yang berjalan di Cloudflare Workers dan Durable Objects. Bukan contoh kecil — ini aplikasi yang sama bentuknya dengan aplikasi Blood lain: register dan login, halaman todos, profile, pengelolaan API key, sampai JSON API untuk mesin. Bedanya hanya tempat menjalankannya. Seluruh aplikasi terkompilasi ke WebAssembly dan dilayani dari edge Cloudflare.

Demo publiknya sudah jalan di [fondasi-blood.bisnis-maulanashalihin.workers.dev](https://fondasi-blood.bisnis-maulanashalihin.workers.dev). Daftar dengan email dan password apa pun, buat todo pertama Anda, lalu muat ulang halamannya — data tetap ada karena tersimpan di Durable Object yang sama.

## Apa yang sudah bisa dipakai

- **Auth lengkap**: register, login, logout, password argon2id, remember-me session (yang tersimpan di database hanya SHA-256 tokennya), CSRF yang enforced di production, rate limiting, dan timing yang diseragamkan untuk email yang tidak dikenal.
- **Todos per user**: server-rendered dan tetap berfungsi tanpa JavaScript, dengan enhancement HTMX/Alpine, pagination, dan scoping kepemilikan langsung di SQL.
- **Profile dan administrasi**: ganti password, gambaran user untuk admin, dan pengelolaan named API key — raw key hanya ditampilkan sekali.
- **Machine API**: JSON API Bearer untuk todos dan notes, plus device flow RFC 8628 di `/device` dan `/api/v1/device/*`.
- **Aset tertanam**: CSS, JS, dan favicon ter-fingerprint langsung di binary wasm. Endpoint `/health` dan `/healthz` ikut tersedia.

## Mulai dalam beberapa menit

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

Clang + `wasm-ld` dibutuhkan untuk link wasm (macOS: Xcode CLT + `brew install lld`; Linux: clang + lld), dan Bun untuk harness lokal. Build dan uji end-to-end di mesin Anda sendiri:

```sh
./tools/fondasi-cf/cf/build.sh && bun tools/fondasi-cf/cf/local-test.mjs
```

Harness itu menjalankan alur register → sesi → buat todo → restart instance di atas file database yang sama, dan harus mencetak `LOCALTEST PASS`. Deploy ke akun Anda sendiri berarti menjalankan `wrangler deploy` dari `tools/fondasi-cf/cf/` dengan `CLOUDFLARE_ACCOUNT_ID` dari environment — account id dan secret tidak pernah ditulis ke repo.

## Cara kerjanya, singkat

Worker meneruskan setiap request ke satu Durable Object bernama `app`. Host JavaScript di dalamnya memanggil satu export wasm sinkron, `fondasi_handle`, dan seluruh aplikasi berjalan di dalam wasm itu: routing, handler, template, validasi, dan query SQL. Database-nya adalah SQLite storage milik Durable Object itu sendiri, diakses lewat import host `cf_do_sql` — tidak ada file database yang disalin masuk-keluar per request.

Dua keputusan lahir dari batas nyata platform. Task Blood yang di-fork tidak terjadwal dari export wasm biasa, jadi write dieksekusi sinkron per job lewat `WriteTransport.Direct`. DO SQL menolak `BEGIN`, jadi setiap `exec` adalah transaksi implisit dan migrasi menulis up-SQL beserta baris checksumnya dalam satu exec atomik.

Hasilnya kecil dan persisten: wasm 1,2 MB mentah (435 KB gzip), argon2id tetap berjalan di Workers pada parameter produksi penuh (m=65536, t=3, p=1), dan data di DO storage tidak tersentuh redeploy kode — terverifikasi lewat login ulang dan daftar todo yang sama setelah deploy. Backup mengikuti bentuk yang sama: point-in-time recovery lewat bookmark (30 hari), atau export satu perintah ke file `.sqlite` dengan `cf durable-objects export`.

## Batas v1

Supaya jelas sejak awal:

- Google OAuth belum ter-wire di Cloudflare; entry menyediakan HTTP client stub dan variabel `GOOGLE_*` dibiarkan kosong.
- File statis dari folder `public/` belum disajikan jalur Blood — sajikan sebagai Workers Static Assets bila perlu.
- Body request melintasi batas wasm sebagai teks, jadi upload biner belum didukung.
- SSE `/events` belum punya hub/ticker di entry Cloudflare.
- Satu Durable Object berarti satu region dan antrean serial: throughput dibatasi satu DO, dan user yang jauh dari region DO membayar latency jarak pada setiap request.

fondasi-blood-cf cocok untuk demo, aplikasi kecil, dan internal tool yang memang ingin satu region dengan konsistensi kuat yang sederhana. Kebutuhan baca multi-region atau scale-out adalah titik di mana D1 dengan read replication menjadi langkah berikutnya.

Coba demonya, atau scaffold aplikasi Anda sendiri — `fondasi new blood-cf my-app` — lalu deploy ke akun Cloudflare Anda.
