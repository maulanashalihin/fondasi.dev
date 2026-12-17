---
title: "SQLite Kencang Tanpa Lockup: Panduan Tuning Praktis"
description: "Satu blok PRAGMA membuat write SQLite 12x lebih cepat dan bebas lockup. Panduan praktis: pengaturan yang perlu dipasang, alasannya, dan tiga aturan main di aplikasi konkuren."
category: "performance"
publishedAt: "2026-12-07"
readingTime: "6 menit baca"
relatedProject: "fondasi-rust"
---

SQLite yang melambat pada beban write bersamaan umumnya bukan kekurangan disk atau CPU. Penyebab yang paling sering adalah pengaturan bawaan yang konservatif, ditambah transaksi yang terlalu sering melakukan commit.

Satu blok `PRAGMA` yang dijalankan di setiap koneksi baru, transaksi yang di-batch, dan beberapa disiplin dasar soal thread dan checkpoint sering sudah cukup untuk menghilangkan error `database is locked` dan antrean write. Pada pengukuran dengan 8 thread × 500 INSERT ke satu file SQLite, throughput naik dari ~4.000 write per detik pada pengaturan default menjadi ~55.000 write per detik setelah tuning. Itu 12x lebih cepat pada database dan kode yang sama; hanya pengaturannya yang berbeda.

## Pengaturan bawaan SQLite dan batasnya pada aplikasi konkuren

Pengaturan bawaan SQLite memang dibuat aman untuk skrip sekali jalan: `journal_mode=DELETE` membuat satu writer mengunci seluruh database, `synchronous=FULL` membuat setiap commit menunggu `fsync`, ukuran cache kecil, dan `foreign_keys=OFF`.

Untuk satu proses dengan trafik rendah, pengaturan itu tidak menimbulkan masalah nyata. Begitu aplikasi mulai melayani puluhan request bersamaan, pengaturan yang sama berubah menjadi sumber antrean. Writer saling menunggu, reader ikut tertahan, dan latency naik tanpa perubahan kode sedikit pun.

## Blok PRAGMA yang dipasang di setiap koneksi baru

Jalankan blok berikut setiap kali koneksi baru dibuka, atau letakkan di fungsi `init` connection pool:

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

Berikut peran masing-masing pengaturan berdasarkan pengukuran yang sama.

### `WAL` menyumbang porsi terbesar

`WAL` menyumbang sekitar 80% peningkatan. Di mode `DELETE`, satu writer mengunci seluruh database sehingga reader ikut tertahan. Di mode `WAL`, writer menulis perubahan ke file terpisah (`-wal`), sementara reader tetap dapat membaca snapshot data sebelumnya tanpa terkunci. Dalam pengukuran ini, `WAL` saja menaikkan throughput 3-5x lipat.

### `synchronous=NORMAL` mengurangi frekuensi `fsync`

`synchronous=NORMAL` memindahkan `fsync` dari setiap commit menjadi hanya saat checkpoint. Pengaturan ini tetap aman selama `WAL` aktif, karena mekanisme WAL sendiri menjaga konsistensi data jika aplikasi crash. Tambahan performanya sekitar ~2x lipat.

Jangan ubah ke `OFF`. Hasil pengukuran menunjukkan `OFF` tidak lebih cepat daripada `NORMAL` di SSD modern, tetapi data berisiko hilang jika listrik padam.

### `busy_timeout=5000` mengubah error langsung menjadi waktu tunggu

Tanpa `busy_timeout` (timeout 0), writer kedua langsung menerima error `SQLITE_BUSY`. Dengan nilai 5000, koneksi tersebut menunggu giliran maksimal 5 detik sebelum dinyatakan gagal.

Ada catatan penting untuk `rusqlite`: library ini diam-diam menyetel 5 detik tersebut sebagai default. Akibatnya, jika `WAL` belum aktif, error `database is locked` tidak muncul, tetapi latency tiba-tiba anjlok karena semua koneksi menunggu diam-diam. Bug lambat tanpa error seperti ini paling sulit dilacak karena tidak meninggalkan jejak kegagalan yang jelas.

### `cache_size`, `temp_store`, dan `mmap_size` mengurangi I/O disk

Tiga pengaturan ini mengurangi I/O disk yang tidak perlu. Dampaknya kecil jika dipasang satu per satu, tetapi jika digabung cukup terasa, sekitar ~20-30%. Nilainya perlu disesuaikan dengan kapasitas RAM server.

`foreign_keys=ON` juga perlu dipasang secara eksplisit karena default SQLite adalah `OFF`.

Perbandingan lengkap tiap profil pengaturan:

| Profile | Result |
|---|---|
| Default | ~4,000 writes/s |
| +WAL | ~7,000-23,000 writes/s |
| +WAL + NORMAL | ~36,000-38,000 writes/s |
| Full-tuned (the block above) | ~39,000-55,000 writes/s |

## Batch transaksi lebih menentukan daripada PRAGMA tambahan

Satu INSERT dengan autocommit berarti satu kali `fsync`. Lima puluh INSERT di dalam satu transaksi juga hanya satu kali `fsync`. Dalam pengukuran, menggabungkan 50 baris per transaksi mempercepat proses 6,5x, turun dari 875 ms menjadi 135 ms, bahkan pada pengaturan default.

Praktiknya sederhana: hindari commit per baris di dalam loop. Kumpulkan data per request, per batch impor, atau per interval flush, lalu tutup dengan satu `COMMIT`.

## Tiga kesalahan yang membuat SQLite kembali macet

1. **Menggunakan `locking_mode=EXCLUSIVE` bersama pool.** Pengujian dengan mode ini berakhir fatal: 8 koneksi macet total, setiap insert menunggu hingga batas 5 detik `busy_timeout` sampai proses tes harus dimatikan paksa. Mode `EXCLUSIVE` hanya cocok untuk aplikasi yang memakai satu koneksi tunggal.
2. **Menjalankan query blocking di thread async.** Di Axum atau Tokio, akses SQLite selalu perlu dibungkus dengan `spawn_blocking` (atau adaptor seperti `tokio-rusqlite`). Query blocking yang dijalankan langsung di handler async membuat worker runtime ikut macet; p50 latency terukur 20-25x lebih buruk.
3. **Membiarkan file `-wal` membengkak tanpa batas.** SQLite melakukan checkpoint otomatis setiap ~1.000 halaman. Untuk beban write yang berat, jalankan `PRAGMA wal_checkpoint(TRUNCATE)` secara berkala dari task maintenance.

## Beban write nonstop: pusatkan seluruh write ke satu writer

Dari desainnya, writer di SQLite selalu berjalan berurutan (serial). Pool berisi 8 koneksi tidak membuat 8 write berjalan paralel. Pool itu hanya membuat delapan koneksi menunggu lock yang sama secara bergiliran.

Untuk beban write konkuren yang nonstop, pola tercepat adalah memusatkan seluruh write ke satu thread atau task lewat channel:

```
handler → mpsc::channel → single writer task → SQLite
```

Handler HTTP tidak pernah menyentuh koneksi write secara langsung. Handler cukup mengirim perintah ke channel dan menunggu balasan. Tidak ada lagi persaingan lock, `busy_timeout` tidak pernah terpicu, dan throughput dapat mencapai kecepatan serial maksimal disk.

Pola ini sudah diuji end-to-end lewat HTTP sungguhan: single-writer mencapai ~52-58rb write/detik, sedangkan pool isi 8 hanya ~14-21rb dan Postgres lokal ~18-21rb. Jika digabungkan dengan pool khusus read (hybrid), sistem menembus ~97-108rb req/s pada traffic campuran. Angka lengkapnya dapat dibaca di [SQLite Macet Saat Write Bareng: Penyebab dan Solusi Single-Writer](/guides/id/sqlite-macet-ditulis-bareng-bareng).

Seluruh kode benchmark dan angka mentah dari pengukuran di atas tersedia di [rust-sqlite-postgres-bench](https://github.com/maulanashalihin/rust-sqlite-postgres-bench) (`src/bin/sqlite_tune.rs` untuk perbandingan profil PRAGMA). Jika hasil pengukuran di VPS atau HDD milikmu berbeda, gunakan angka tersebut sebagai patokan karakter mesinmu sendiri.
