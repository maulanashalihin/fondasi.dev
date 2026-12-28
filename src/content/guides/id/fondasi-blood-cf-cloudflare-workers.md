---
title: "Aplikasi Blood di Cloudflare Workers: Satu Fungsi Wasm Sinkron, Satu Durable Object"
description: "Satu export wasm sinkron di dalam satu Durable Object menangani semua request: SQL di DO SQLite storage, migrasi atomik per exec, wasm 435 KB gzip, dan argon2id berparameter penuh di Workers."
category: "architecture"
publishedAt: "2026-12-28"
readingTime: "6 menit baca"
relatedProject: "fondasi-blood-cf"
---

Aplikasi ini tidak punya server yang menyala terus. Worker menerima request dan meneruskannya ke satu Durable Object bernama `app`. Host JavaScript di dalamnya memanggil satu export wasm sinkron, `fondasi_handle`. Di dalam wasm itu berjalan seluruh aplikasi: routing, handler, template, validasi, dan query SQL. Hasilnya kembali ke host sebagai status, header, dan body, lalu ditulis menjadi Response.

Database-nya adalah SQLite storage milik Durable Object itu sendiri, diakses lewat satu import host `cf_do_sql`. Demo publiknya bisa langsung dicoba di [fondasi-blood.bisnis-maulanashalihin.workers.dev](https://fondasi-blood.bisnis-maulanashalihin.workers.dev) — daftar dengan email dan password apa pun.

## Bentuk ini dipaksa oleh tiga batas

Pertama, task Blood tidak terjadwal dari export wasm biasa. Writer yang di-fork tidak pernah jalan pada probe PoolTasks, Deterministic, `all{}`, sampai JSPI. Karena itu write di Cloudflare tidak memakai writer actor. Setiap write dieksekusi sinkron oleh `WriteTransport.Direct`, satu transaksi per job, dan reply dikirim setelah commit selesai.

Kedua, DO SQL menolak `BEGIN` dan `SAVEPOINT`. Setiap `exec` adalah transaksi implisit, dan beberapa statement dalam satu `exec` tetap atomik. Migrasi memakai sifat itu: up-SQL satu migrasi dan baris checksum di `schema_migrations` ditulis dalam satu exec multi-statement, sehingga crash di tengah migrasi tidak menyisakan schema setengah jadi.

Ketiga, alternatifnya lebih mahal. Menyimpan seluruh image database di DO storage berarti menyalin DB masuk-keluar pada setiap request, dengan plafon nilai 8 MB. DO SQL membayar per query sebanding baris yang disentuh. Batas yang relevan di sini: 100 parameter per query, statement 100 KB, dan presisi integer aman JavaScript (2^53). Skema aplikasi hanya memakai id dan timestamp epoch-ms, jauh di bawah batas itu.

Backup mengikuti bentuk yang sama: point-in-time recovery lewat bookmark (30 hari), atau export satu perintah ke file `.sqlite` utuh dengan `cf durable-objects export`, tanpa membangunkan object-nya.

## Satu object untuk semua traffic

Satu Durable Object menerima semua request dan menjalankannya terserialisasi lewat input gate. Itu cocok dengan desain aplikasi yang sejak awal single-writer: semua write melewati satu jalur terurut, jadi tidak ada dua writer yang merebut lock SQLite.

Konsekuensinya juga terbuka. Throughput dibatasi satu DO di satu region, dan user yang jauh dari region DO membayar latency jarak pada setiap request. Selama satu region cukup, bentuk ini sederhana dan konsistennya kuat.

Angka yang terukur dari build yang sama: wasm 1,2 MB mentah (435 KB gzip), dan argon2id berjalan di Workers pada parameter produksi penuh (m=65536, t=3, p=1). Login adalah route termahal dari sisi CPU, dan biayanya tetap terjangkau pada parameter itu — terverifikasi langsung di Workers, bukan diteruskan dari benchmark lokal.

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

## Batas v1

- Google OAuth belum ter-wire di Cloudflare. Entry menyediakan HTTP client stub; variabel `GOOGLE_*` dibiarkan kosong.
- File statis dari folder `public/` belum disajikan jalur Blood. Sajikan sebagai Workers Static Assets bila perlu.
- Body request melintasi batas wasm sebagai teks. Seluruh route saat ini teks (form urlencoded dan JSON), tetapi upload biner belum didukung.
- SSE `/events` belum punya hub/ticker di entry Cloudflare.

Pola ini cocok selama satu region dengan konsistensi kuat adalah kebutuhan utamanya: demo publik, aplikasi kecil, internal tool. Begitu kebutuhan bacanya menuntut multi-region atau scale-out, langkah berikutnya adalah D1 dengan read replication — bukan mengganti DO SQL yang sudah berjalan.
