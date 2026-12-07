---
title: "SQLite Kencang Tanpa Lockup: Panduan Tuning Praktis"
description: "Satu blok PRAGMA membuat write SQLite 12x lebih cepat dan bebas lockup. Panduan praktis: pengaturan yang perlu dipasang, alasannya, dan tiga aturan main di aplikasi konkuren."
category: "performance"
publishedAt: "2026-12-07"
readingTime: "6 menit baca"
relatedProject: "rust-sqlite-postgres-bench"
---

SQLite itu kencang, sampai kamu mengaksesnya dari banyak koneksi sekaligus. Tiba-tiba operasi write melambat, request mulai mengantre, dan ujung-ujungnya muncul error `database is locked`. Kabar baiknya, hampir semua masalah itu beres dengan satu blok pengaturan `PRAGMA` dan beberapa aturan dasar. Panduan ini merangkum keduanya, lengkap dengan angka sebelum dan sesudah yang kami ukur langsung.

## Masalahnya: default SQLite dibuat untuk 1999

Pengaturan bawaan SQLite terbilang konservatif: `journal_mode=DELETE` (satu writer mengunci seluruh database), `synchronous=FULL` (setiap commit menunggu `fsync`), ukuran cache kecil, dan `foreign_keys=OFF`. Untuk skrip sekali jalan, itu tidak masalah. Tapi begitu aplikasi melayani puluhan request bersamaan, pengaturan bawaan ini jadi sumber antrean.

Kami mengukurnya langsung dengan skenario 8 thread × 500 INSERT ke satu file SQLite. Pada setting default, hasilnya hanya ~4.000 write per detik. Setelah di-tuning, angkanya naik menjadi ~55.000 write per detik. **12x lebih cepat** pada database dan kode yang sama, hanya pengaturannya yang diubah.

## Langkah 1: pasang blok PRAGMA ini

Jalankan sekali setiap koneksi baru dibuka, atau taruh di fungsi `init` connection pool kamu:

```sql
PRAGMA journal_mode = WAL;        -- wajib: reader tidak diblokir writer
PRAGMA synchronous = NORMAL;      -- fsync hanya saat checkpoint, aman di mode WAL
PRAGMA busy_timeout = 5000;       -- antre maks 5 detik, bukan langsung error
PRAGMA cache_size = -64000;       -- cache 64 MB (nilai negatif = kilobyte)
PRAGMA temp_store = MEMORY;       -- operasi sort/join sementara di RAM
PRAGMA mmap_size = 268435456;     -- baca via memory-mapped I/O 256 MB
PRAGMA foreign_keys = ON;         -- default SQLite itu OFF!
```

Contohnya di Rust dengan pool `r2d2`:

```rust
let manager = SqliteConnectionManager::file(path).with_init(|c| {
    c.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
        PRAGMA busy_timeout=5000; PRAGMA cache_size=-64000;
        PRAGMA temp_store=MEMORY; PRAGMA mmap_size=268435456;
        PRAGMA foreign_keys=ON;")
});
```

Kenapa masing-masing pengaturan ini penting:

- **`WAL`** menyumbang porsi terbesar (sekitar 80% peningkatannya). Di mode `DELETE`, satu writer mengunci seluruh database sehingga reader ikut tertahan. Di mode `WAL`, writer menulis perubahan ke file terpisah (`-wal`) sementara reader tetap bisa membaca snapshot data sebelumnya tanpa terkunci. Di pengukuran kami, fitur ini saja mendongkrak throughput 3-5x lipat.
- **`synchronous=NORMAL`** memangkas `fsync` dari setiap commit menjadi hanya saat checkpoint. Ini tetap aman selama `WAL` aktif, karena mekanisme WAL sendiri menjaga konsistensi data jika aplikasi crash. Tambahan performanya sekitar ~2x lipat. Jangan ubah ke `OFF`: hasil ukur kami menunjukkan `OFF` **tidak lebih cepat** daripada `NORMAL` di SSD modern, tapi datamu berisiko hilang kalau listrik padam.
- **`busy_timeout=5000`** mengubah kegagalan langsung menjadi antrean. Tanpa pengaturan ini (timeout 0), writer kedua langsung mendapat error `SQLITE_BUSY`. Dengan nilai 5000, ia menunggu giliran maksimal 5 detik. Catatan penting: `rusqlite` diam-diam menyetel 5 detik ini sebagai default. Akibatnya, kalau `WAL` belum aktif, kamu tidak akan melihat error `database is locked`, tapi latency tiba-tiba anjlok karena semua koneksi mengantre diam-diam. Jenis bug lambat tanpa error seperti ini paling susah dilacak.
- **`cache_size`, `temp_store`, `mmap_size`** mengurangi I/O disk yang tidak perlu. Dampaknya kecil jika dipasang satu per satu, tapi kalau digabung cukup terasa (~20-30%).

Berikut perbandingan lengkap tiap profil pengaturan:

| Profile | Result |
|---|---|
| Default | ~4,000 writes/s |
| +WAL | ~7,000-23,000 writes/s |
| +WAL + NORMAL | ~36,000-38,000 writes/s |
| Full-tuned (the block above) | ~39,000-55,000 writes/s |

## Langkah 2: transaksi singkat dan di-batch

Faktor ini dampaknya lebih besar daripada semua `PRAGMA` digabung. Satu INSERT dengan autocommit berarti satu kali `fsync`. Lima puluh INSERT di dalam satu transaksi juga cuma satu kali `fsync`. Di pengukuran kami, menggabungkan 50 baris per transaksi mempercepat proses **6,5x** (turun dari 875 ms menjadi 135 ms) bahkan pada setting default.

Praktiknya: hindari commit per baris di dalam loop. Kumpulkan dulu per request, per batch impor data, atau per interval flush, lalu tutup dengan satu `COMMIT`.

## Langkah 3: tiga hal yang harus dihindari

1. **Jangan pakai `locking_mode=EXCLUSIVE` bersama pool.** Kami sempat mengujinya dan hasilnya fatal: 8 koneksi macet total, setiap insert menunggu habis batas 5 detik `busy_timeout` sampai proses tes harus dimatikan paksa. Mode `EXCLUSIVE` hanya cocok untuk aplikasi yang memakai satu koneksi tunggal.
2. **Jangan jalankan query blocking di thread async.** Di Axum atau Tokio, selalu bungkus akses SQLite dengan `spawn_blocking` (atau adaptor seperti `tokio-rusqlite`). Query blocking yang dijalankan langsung di handler async membuat worker runtime ikut macet; p50 latency terukur 20-25x lebih buruk.
3. **Jangan biarkan file `-wal` membengkak tanpa batas.** SQLite melakukan checkpoint otomatis tiap ~1.000 halaman. Namun untuk beban write yang berat, jalankan `PRAGMA wal_checkpoint(TRUNCATE)` secara berkala dari task maintenance.

## Langkah 4: jika beban write sangat padat, pakai satu writer

Dari desainnya, writer di SQLite selalu berjalan berurutan (serial). Memakai pool 8 koneksi tidak membuat 8 write berjalan paralel, melainkan hanya membuat 8 koneksi berebut satu lock yang sama. Untuk beban write konkuren yang nonstop, pola paling kencang adalah memusatkan seluruh write ke satu thread/task lewat channel:

```
handler → mpsc::channel → single writer task → SQLite
```

Handler HTTP tidak pernah menyentuh koneksi write secara langsung; ia cukup mengirim perintah ke channel dan menunggu balasan. Tidak ada lagi rebutan lock, `busy_timeout` tidak pernah terpicu, dan throughput bisa menyentuh kecepatan serial maksimal disk. Ini pola antrean kerja biasa, bedanya database-nya adalah SQLite.

Pola ini sudah kami uji end-to-end lewat HTTP sungguhan: single-writer mencapai ~52-58rb write/detik, sedangkan pool isi 8 hanya ~14-21rb dan Postgres lokal ~18-21rb. Jika digabungkan dengan pool khusus read (hybrid), sistem menembus ~97-108rb req/s pada traffic campuran. Angka lengkapnya bisa dibaca di [SQLite Macet Saat Write Bareng: Penyebab dan Solusi Single-Writer](/guides/id/sqlite-macet-ditulis-bareng-bareng).

## Checklist

- [ ] Aktifkan `journal_mode=WAL`, `synchronous=NORMAL`, dan `busy_timeout=5000` di setiap koneksi
- [ ] Sesuaikan `cache_size`, `temp_store`, dan `mmap_size` dengan kapasitas RAM server
- [ ] Pastikan `foreign_keys=ON` aktif (jangan andalkan default SQLite)
- [ ] Hindari commit per baris di jalur write yang padat; batch minimal puluhan baris per transaksi
- [ ] Jalankan akses database lewat thread blocking / pool, jangan pernah inline di handler async
- [ ] Jangan gunakan `locking_mode=EXCLUSIVE` selama masih memakai connection pool
- [ ] Jadwalkan checkpoint WAL secara berkala untuk aplikasi dengan beban write tinggi

Seluruh kode benchmark dan angka mentah dari pengukuran di atas tersedia di [rust-sqlite-postgres-bench](https://github.com/maulanashalihin/rust-sqlite-postgres-bench) (`src/bin/sqlite_tune.rs` untuk perbandingan profil PRAGMA). Jika hasil pengukuran di VPS atau HDD milikmu berbeda, gunakan angka tersebut sebagai patokan karakter mesinmu sendiri.
