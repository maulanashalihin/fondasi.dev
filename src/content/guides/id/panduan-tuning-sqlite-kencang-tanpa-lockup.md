---
title: "SQLite Kencang Tanpa Lockup: Panduan Tuning Praktis"
description: "Satu file PRAGMA membuat write SQLite 12x lebih cepat dan bebas lockup. Panduan langkah-demi-langkah: setting apa, kenapa, dan aturan mainnya di aplikasi konkuren."
category: "performance"
publishedAt: "2026-12-07"
readingTime: "7 min read"
relatedProject: "rust-sqlite-postgres-bench"
---

SQLite itu cepat — sampai kamu akses dari banyak koneksi sekaligus. Tiba-tiba write melambat, request antre, dan kalau apes muncul `database is locked`. Kabar baiknya: hampir semua masalah itu sembuh dengan satu blok pengaturan dan tiga aturan main. Panduan ini menunjukkan keduanya, lengkap dengan angka sebelum-sesudah yang kami ukur langsung.

## Masalahnya: default SQLite dibuat untuk 1999

Pengaturan bawaan SQLite itu konservatif: `journal_mode=DELETE` (satu writer mengunci semua yang lain), `synchronous=FULL` (setiap commit menunggu fsync), cache kecil, dan `foreign_keys=OFF`. Untuk skrip sekali jalan tidak masalah. Untuk aplikasi yang melayani puluhan request bersamaan, ini resep antrean.

Buktinya kami ukur sendiri: 8 thread × 500 INSERT ke satu file. Setting default hanya ~4.000 writes per detik. Setelah tuning: ~55.000 per detik. **12x lebih cepat**, database dan kode yang sama — hanya pengaturannya beda.

## Langkah 1: tempel blok PRAGMA ini

Jalankan sekali setiap koneksi baru dibuka (atau taruh di fungsi init pool-mu):

```sql
PRAGMA journal_mode = WAL;        -- wajib: reader tak diblokir writer
PRAGMA synchronous = NORMAL;      -- fsync hanya di checkpoint, aman di WAL
PRAGMA busy_timeout = 5000;       -- antre maks 5 dtk, bukan error/lockup
PRAGMA cache_size = -64000;       -- cache 64 MB (negatif = KB)
PRAGMA temp_store = MEMORY;       -- sort/join sementara di RAM
PRAGMA mmap_size = 268435456;     -- baca via mmap 256 MB
PRAGMA foreign_keys = ON;         -- SQLite default-nya OFF!
```

Di Rust dengan pool `r2d2`:

```rust
let manager = SqliteConnectionManager::file(path).with_init(|c| {
    c.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
        PRAGMA busy_timeout=5000; PRAGMA cache_size=-64000;
        PRAGMA temp_store=MEMORY; PRAGMA mmap_size=268435456;
        PRAGMA foreign_keys=ON;")
});
```

Kenapa masing-masing penting:

- **WAL** adalah 80% kemenangan. Di mode DELETE, satu writer mengunci seluruh database — reader pun ikut antre. Di WAL, writer menulis ke file terpisah (`-wal`) sementara reader tetap membaca snapshot lama tanpa terkunci. Efek terukur: 3-5x lipat.
- **`synchronous=NORMAL`** memangkas fsync per-commit menjadi fsync per-checkpoint. Aman selama WAL aktif, karena WAL sendiri yang menjamin konsistensi saat crash. Efek terukur: tambahan ~2x. Jangan naik ke `OFF` — kami ukur **tidak lebih cepat** dari NORMAL di SSD modern, tapi datamu bisa hilang saat mati lampu.
- **`busy_timeout=5000`** mengubah kegagalan menjadi antrean. Tanpa ini (timeout 0), writer kedua langsung dapat error `SQLITE_BUSY`. Dengan ini, ia menunggu giliran maksimal 5 detik. Catatan: `rusqlite` diam-diam sudah menyetel 5 detik ini sebagai default — jadi kalau aplikasimu "tidak error tapi lambat", ini sebabnya: antrean, bukan lockup.
- **`cache_size`, `temp_store`, `mmap_size`** mengurangi I/O yang tidak perlu. Kecil sendiri-sendiri, lumayan digabung (~20-30%).

Angka lengkap adu profilnya:

| Profil | Hasil |
|---|---|
| Default | ~4.000 writes/s |
| +WAL | ~7.000-23.000 writes/s |
| +WAL + NORMAL | ~36.000-38.000 writes/s |
| Full-tuned (blok di atas) | ~39.000-55.000 writes/s |

## Langkah 2: transaksi pendek dan di-batch

Ini faktor terbesar — lebih besar dari semua PRAGMA digabung. Satu INSERT autocommit = satu fsync. Lima puluh INSERT dalam satu transaksi = satu fsync. Kami ukur: batching 50 row per transaksi mempercepat **6,5x** bahkan di setting default.

Praktiknya: jangan commit per row di loop. Kumpulkan per request, per batch import, atau per flush interval — lalu satu `COMMIT`.

## Langkah 3: tiga larangan

1. **Jangan `locking_mode=EXCLUSIVE` kalau pakai pool.** Kami membuktikan dengan cara keras: 8 koneksi macet total, tiap insert antre 5 detik sampai test harus di-kill paksa. EXCLUSIVE hanya untuk aplikasi satu koneksi.
2. **Jangan query blocking di thread async.** Di Axum/Tokio, bungkus akses SQLite dengan `spawn_blocking` (atau adaptor seperti `tokio-rusqlite`). Blocking inline bikin worker runtime ikut macet — terukur 20-25x lebih buruk di p50 latency.
3. **Jangan biarkan file `-wal` membengkak tanpa batas.** Checkpoint otomatis SQLite jalan tiap ~1.000 halaman, tapi untuk write berat jalankan `PRAGMA wal_checkpoint(TRUNCATE)` berkala dari task maintenance.

## Langkah 4: kalau write-mu benar-benar berat, satu writer saja

Writer SQLite memang serial dari sononya — pool 8 koneksi tidak membuat 8 write berjalan paralel, hanya membuat 8 antrean berebut satu lock. Untuk write konkuren yang sustained, pola tercepat adalah satu task writer + channel:

```
handler → mpsc::channel → satu task writer → SQLite
```

Handler tidak pernah menyentuh database langsung; ia mengirim perintah dan menunggu balasan. Tidak ada lock contention, tidak ada busy_timeout yang tersentuh, throughput = kecepatan serial maksimal disk. Ini pola yang sama dipakai antrean kerja pada umumnya — hanya saja databasenya SQLite.

Pola ini sudah kami ukur end-to-end lewat HTTP asli: satu writer mencapai ~52-58rb write/detik, sementara pool isi 8 hanya ~14-21rb dan Postgres lokal ~18-21rb — dan hybrid pool-untuk-read plus satu writer menyentuh ~97-108rb req/s di traffic campuran. Angka lengkapnya di [SQLite Macet Saat Ditulis Bareng-bareng: Sebab dan Solusinya](/guides/id/sqlite-macet-ditulis-bareng-bareng)

## Checklist

- [ ] `journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=5000` di setiap koneksi
- [ ] `cache_size`, `temp_store`, `mmap_size` sesuai RAM yang tersedia
- [ ] `foreign_keys=ON` (jangan percaya default)
- [ ] Tidak ada commit-per-row di hot path; batch minimal puluhan row
- [ ] Akses DB selalu lewat thread blocking / pool, tidak pernah inline di handler async
- [ ] Tanpa `locking_mode=EXCLUSIVE` selama masih pakai pool
- [ ] Checkpoint WAL terjadwal untuk write berat

Kode benchmark dan angka mentah semua pengukuran di atas ada di [rust-sqlite-postgres-bench](https://github.com/maulanashalihin/rust-sqlite-postgres-bench) (`src/bin/sqlite_tune.rs` untuk adu PRAGMA). Kalau angkamu beda di mesinmu — apalagi di Linux atau HDD — itu data yang berharga, bukan kesalahan.
