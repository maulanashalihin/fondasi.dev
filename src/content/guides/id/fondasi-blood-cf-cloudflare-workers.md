---
title: "fondasi-blood-cf: Aplikasi Fullstack Blood yang Bisa Di-deploy di Cloudflare"
description: "fondasi-blood-cf adalah aplikasi fullstack Blood — auth, todos, profile, dan JSON API — yang bisa di-deploy di Cloudflare Workers dan Durable Objects. Demo live tersedia untuk dicoba langsung."
category: "architecture"
publishedAt: "2026-12-28"
readingTime: "6 menit baca"
relatedProject: "fondasi-blood-cf"
---

fondasi-blood-cf adalah aplikasi fullstack Blood yang bisa di-deploy di Cloudflare.

Fullstack di sini harfiah. Satu codebase Blood menangani semuanya: routing, handler, template halaman, validasi input, dan query SQL. Tidak ada layanan backend terpisah, dan tidak ada frontend yang disajikan server lain. Yang berbeda dari aplikasi Blood biasa hanya tempat menjalankannya — terkompilasi ke WebAssembly di Workers, dengan database di SQLite storage milik Durable Object. Tidak ada server yang menyala menunggu request.

Coba demo publiknya dulu di [fondasi-blood.bisnis-maulanashalihin.workers.dev](https://fondasi-blood.bisnis-maulanashalihin.workers.dev). Daftar dengan email dan password apa pun, buat satu todo, lalu muat ulang halamannya. Todo itu tetap ada. Bagian berikut menjelaskan apa saja isi aplikasinya, lalu bagaimana bentuk deploy di Cloudflare membuatnya bekerja.

## Aplikasi fullstack-nya

Di dalam wasm yang sama berjalan register, login, dan logout. Password di-hash dengan argon2id; cookie session membawa token mentah, sedangkan database hanya menyimpan SHA-256-nya. CSRF enforced di production, auth dibatasi rate limiter, dan login dengan email yang tidak dikenal tetap menjalankan satu verify argon2id penuh terhadap dummy hash, supaya timing-nya tidak membocorkan akun mana yang ada.

Todos-nya per user dan server-rendered, jadi tetap berfungsi tanpa JavaScript. HTMX dan Alpine hanya enhancement di atasnya. Daftar dibaca per halaman, dan scoping kepemilikan (`AND user_id = ?`) ada di SQL-nya, bukan di cek handler. Profile, ganti password, gambaran user untuk admin, dan pengelolaan named API key ikut dalam aplikasi yang sama — raw key hanya ditampilkan sekali.

Untuk mesin, ada JSON API Bearer di `/api/v1/todos` dan `/api/v1/notes`, plus device flow RFC 8628 di `/device` dan `/api/v1/device/*`. CSS, JS, dan favicon ter-fingerprint dan tertanam di binary, jadi tidak ada aset statis yang perlu disajikan terpisah untuk halaman-halaman itu.

## Di-deploy di Cloudflare

Worker menerima request dan meneruskannya ke satu Durable Object bernama `app`. Host JavaScript di dalamnya meng-marshal env, method, path, header, dan body ke buffer wasm, lalu memanggil satu export sinkron `fondasi_handle`. Di dalam wasm itu dispatch berjalan penuh. SQL tidak dijalankan wasm sendiri — setiap query menyeberang lewat satu import host, `cf_do_sql`, dan berjalan sinkron di SQLite storage milik Durable Object itu. Hasilnya kembali ke host sebagai status, header, dan body, lalu ditulis menjadi Response. Satu pengecualian: `/health` dijawab host JavaScript langsung, tanpa wasm dan tanpa database.

```
Browser -> Worker (JS host) -> Durable Object "app" -> fondasi_handle (wasm) -> DO SQLite (ctx.storage.sql)
```

Tiga hal pada alur itu terlihat lebih kaku daripada di native. Ketiganya bukan pilihan gaya, melainkan batas platform yang ditemukan lewat probe.

Write tidak memakai writer actor. Di native, semua write melewati satu actor lewat channel. Di wasm freestanding, task yang di-fork tidak pernah terjadwal dari export biasa — probe atas PoolTasks, Deterministic, `all{}`, dan JSPI semuanya berhenti di situ. Jadi write di Cloudflare dieksekusi sinkron oleh `WriteTransport.Direct`: satu transaksi per job, reply dikirim setelah commit selesai.

Migrasi tidak memakai `BEGIN`. DO SQL menolak `BEGIN` dan `SAVEPOINT`, tetapi setiap `exec` adalah transaksi implisit dan beberapa statement dalam satu `exec` tetap atomik. Migrasi memakai sifat itu: up-SQL satu migrasi dan baris checksumnya di `schema_migrations` ditulis dalam satu exec multi-statement, sehingga crash di tengah jalan tidak menyisakan schema setengah jadi.

Datanya juga tidak disimpan sebagai file image. Itu berarti seluruh database disalin masuk-keluar wasm pada setiap request, dengan plafon nilai 8 MB. DO SQL membayar per query sebanding baris yang disentuh, dengan batas yang relevan di sini: 100 parameter per query, statement 100 KB, dan presisi integer aman JavaScript (2^53). Skema aplikasi hanya memakai id dan timestamp epoch-ms, jauh di bawah batas itu. Backup mengikuti bentuk yang sama — point-in-time recovery lewat bookmark (30 hari), atau export satu perintah ke file `.sqlite` dengan `cf durable-objects export`, tanpa membangunkan object-nya.

Satu Durable Object menerima semua request dan menjalankannya terserialisasi lewat input gate. Itu cocok dengan desain single-writer yang memang sudah dipakai aplikasi ini sejak awal. Konsekuensinya terbuka: throughput dibatasi satu DO di satu region, dan user yang jauh dari region DO membayar latency jarak pada setiap request.

Dua angka dari build yang sama: wasm berukuran 1,2 MB mentah (435 KB gzip), dan argon2id berjalan di Workers pada parameter produksi penuh (m=65536, t=3, p=1). Login adalah route termahal dari sisi CPU, dan itu terverifikasi langsung di Workers. Data di DO storage juga tidak tersentuh redeploy kode — login lama dan daftar todo tetap sama setelah deploy.

## Jalankan versi kamu sendiri

Installer adalah prasyarat bersama. Ia memasang toolchain Blood yang wajib dan CLI `fondasi`:

```sh
curl -fsSL https://fondasi.dev/install.sh | sh -s -- --blood
```

Kode didapat dengan salah satu dari dua cara. Scaffold lewat CLI:

```sh
fondasi new blood-cf my-app
cd my-app
```

Atau clone repo:

```sh
git clone https://github.com/maulanashalihin/fondasi-blood-cf.git
cd fondasi-blood-cf
```

Satu prasyarat lagi dari sistem: clang + `wasm-ld` untuk link wasm (macOS: Xcode CLT + `brew install lld`; Linux: clang + lld), dan Bun untuk harness lokal. Build lalu jalankan harness end-to-end:

```sh
./tools/fondasi-cf/cf/build.sh && bun tools/fondasi-cf/cf/local-test.mjs
```

Harness itu menjalankan alur register → sesi → buat todo → restart instance di atas file database yang sama, dan harus mencetak `LOCALTEST PASS`. Kode yang diuji adalah wasm yang sama dengan yang di-deploy. Deploy ke akunmu sendiri berarti menjalankan `wrangler deploy` dari `tools/fondasi-cf/cf/`, dengan account dipilih lewat `CLOUDFLARE_ACCOUNT_ID` dari environment — tidak pernah ditulis ke repo.

## Yang belum ikut di v1

- Google OAuth belum ter-wire di Cloudflare. Entry menyediakan HTTP client stub; variabel `GOOGLE_*` dibiarkan kosong.
- File statis dari folder `public/` belum disajikan jalur Blood. Sajikan sebagai Workers Static Assets bila perlu.
- Body request melintasi batas wasm sebagai teks. Seluruh route saat ini teks (form urlencoded dan JSON), tetapi upload biner belum didukung.
- SSE `/events` belum punya hub/ticker di entry Cloudflare.

fondasi-blood-cf cocok untuk demo, aplikasi kecil, dan internal tool yang memang ingin satu region dengan konsistensi kuat yang sederhana. Begitu kebutuhan bacanya menuntut multi-region atau scale-out, langkah berikutnya adalah D1 dengan read replication — bukan mengganti DO SQL yang sudah berjalan.
