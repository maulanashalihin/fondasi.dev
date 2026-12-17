---
title: "SQLite Macet Saat Write Bareng: Penyebab dan Solusi Single-Writer"
description: "Pool koneksi di SQLite justru bikin write macet saat traffic ramai. Dengan pola satu writer lewat antrean mpsc, write naik dari 16-24rb ke 52-58rb rps dan trafik campuran tembus ~100rb rps di satu VPS."
category: "performance"
publishedAt: "2026-12-07"
readingTime: "9 menit baca"
relatedProject: "fondasi-rust"
---

SQLite mengizinkan banyak koneksi melakukan read secara bersamaan, tetapi hanya satu koneksi yang boleh melakukan write dalam satu waktu. Aturan ini diterapkan di level storage engine. Konsekuensinya terlihat saat beban write naik: koneksi yang tidak sedang memegang lock harus menunggu, lalu mencoba lagi lewat `busy_timeout`. Di bawah beban konkuren, mekanisme tersebut menghasilkan error `database is locked` dan latency yang tidak stabil.

Masalahnya bukan throughput disk. Masalahnya adalah banyak koneksi write yang berebut satu lock. Memperbesar pool tidak menyelesaikan masalah tersebut di SQLite. Sebaliknya, jalur write perlu dibuat tunggal dan terurut.

Hasil benchmark yang dibahas di bawah konsisten menunjukkan pola itu. Untuk read, SQLite sekitar dua kali lebih cepat dari Postgres. Untuk write, pool SQLite tertinggal dan tidak stabil. Setelah write diarahkan ke satu writer, throughput write naik dari ~16-24rb menjadi ~52-58rb per detik, dan latency maksimum turun dari 68 ms menjadi 5 ms. Pada beban campuran read dan write, pola hybrid mencapai ~97-108rb request per detik di satu mesin.

## Kenapa read dan write berperilaku berbeda di SQLite

Di mode WAL, query `SELECT` membaca snapshot data yang tersedia. Read dari banyak koneksi dapat berjalan bersamaan tanpa menunggu writer selesai. Write berbeda. Hanya satu writer yang boleh aktif pada satu waktu, untuk menjaga konsistensi file database dan file `-wal`.

Benchmark awal (`src/bin/axum_rw.rs`) menguji kondisi tersebut dengan 20.000 baris data awal dan 100 koneksi bersamaan lewat HTTP Axum. SQLite memakai pool berisi 8 koneksi dengan mode WAL dan PRAGMA yang sudah di-tuning. Postgres 19 lokal juga memakai pool berisi 8 koneksi.

| | SQLite (WAL + pool of 8) | Local Postgres (pool of 8) |
|---|---|---|
| Reads (3,000 point SELECTs) | ~65-68k rps, p50 1 ms | ~30k rps, p50 2 ms |
| Writes (1,000 single INSERTs) | ~16-24k rps, p50 1-2 ms | ~25.6k rps, p50 3 ms |

`rps` adalah jumlah request yang selesai per detik. `p50` adalah median latency: separuh request selesai di bawah nilai tersebut.

Untuk read, SQLite mencapai ~65-68k rps dengan p50 1 ms, sekitar dua kali Postgres pada ~30k rps dengan p50 2 ms. Untuk write, keadaannya berbalik. Postgres mencapai ~25.6k rps dan konsisten, dengan total waktu sekitar ~39 ms untuk 1.000 request pada setiap pengujian. SQLite hanya mencapai ~16-24k rps, dengan total waktu 42 sampai 64 ms.

p50 SQLite untuk write memang terlihat rendah, yaitu 1-2 ms. Masalahnya ada pada ekor latency ketika banyak request bersamaan harus menunggu lock yang sama. Variasi antar-pengujian yang besar menunjukkan contention pada lock, bukan batas throughput disk.

## Kenapa memperbesar pool memperburuk write

Memperbesar pool dari 1 menjadi 8 koneksi masuk akal di Postgres, karena beberapa koneksi dapat menulis secara paralel. Di SQLite, delapan koneksi write dalam satu pool tetap harus berbagi satu lock. Satu koneksi menulis, tujuh koneksi lainnya menunggu dan mencoba ulang lewat `busy_timeout`.

```
before (loses): handler -> pool of 8 -> fight over 1 lock -> busy_timeout retries
```

PRAGMA tidak dapat mengubah batas arsitektur tersebut. Pada pengujian terpisah (`src/bin/sqlite_tune.rs`), tuning PRAGMA menaikkan write dari ~4rb per detik pada setting default menjadi ~39-56rb per detik untuk operasi sekuensial. Hasil yang jauh lebih rendah dan tidak stabil tetap muncul ketika 100 request konkuren masuk lewat pool, karena banyak koneksi write masih berebut lock yang sama.

Solusinya adalah memindahkan urutan write ke kode aplikasi. Semua perintah write masuk ke satu queue `mpsc`, diproses secara FIFO oleh satu thread, dan tidak ada koneksi write lain yang bersaing untuk lock.

## Pola single-writer dengan mpsc dan oneshot

```
after (wins): handler -> queue (mpsc) -> 1 writer -> SQLite
```

Handler HTTP tidak lagi membuka koneksi write SQLite secara langsung. Handler mengirim `WriteCmd` ke channel `mpsc`, menyertakan channel balasan `oneshot`, lalu menunggu hasil secara async. Satu thread khusus memegang satu-satunya koneksi write, mengambil perintah dari queue satu per satu, mengeksekusi perintah tersebut, dan mengirim hasilnya lewat `oneshot`.

Read tetap menggunakan connection pool. Di mode WAL, read tidak terblokir oleh writer tunggal selama writer dan pool mengakses file database yang sama dengan benar.

Implementasi intinya di Rust terlihat ringkas. Kode lengkapnya tersedia di `src/bin/axum_write_cmp.rs`:

```rust
// Write command with a oneshot channel for the result.
struct WriteCmd {
    body: String,
    reply: tokio::sync::oneshot::Sender<Result<String, StatusCode>>,
}

// Dedicated writer thread holding the only write connection. Processes commands in FIFO order.
fn spawn_writer(path: &str) -> tokio::sync::mpsc::Sender<WriteCmd> {
    let (tx, mut rx) = tokio::sync::mpsc::channel::<WriteCmd>(2048);
    let path = path.to_string();
    std::thread::spawn(move || {
        let conn = rusqlite::Connection::open(&path).unwrap();
        conn.execute_batch(
            "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
             PRAGMA busy_timeout=5000; PRAGMA cache_size=-64000;
             PRAGMA temp_store=MEMORY; PRAGMA mmap_size=268435456;",
        ).unwrap();
        // Prepared once before the loop and reused for every command.
        let mut stmt = conn
            .prepare("INSERT INTO items(name, val) VALUES (?1, ?2) RETURNING id")
            .unwrap();
        while let Some(cmd) = rx.blocking_recv() {
            let out = match stmt.query_row((&cmd.body, 1i64), |r| r.get::<_, i64>(0)) {
                Ok(id) => Ok(id.to_string()),
                Err(_) => Err(StatusCode::INTERNAL_SERVER_ERROR),
            };
            let _ = cmd.reply.send(out);
        }
    });
    tx
}

// HTTP handler sends a command to the writer and awaits the oneshot reply.
async fn write(State(s): State<AppState>, body: String) -> Result<String, StatusCode> {
    let (reply_tx, reply_rx) = tokio::sync::oneshot::channel();
    s.write_tx
        .send(WriteCmd { body, reply: reply_tx })
        .await
        .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
    reply_rx.await.map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
}
```

Ada dua detail yang menentukan apakah pola ini aman digunakan.

Pertama, kapasitas queue dibatasi. Benchmark write memakai 2048, dan skenario beban campuran memakai 4096. Saat traffic melonjak dan queue penuh, pengirim tertahan dan terjadi backpressure. Handler tidak terus menerus menambah pekerjaan yang belum diproses, sehingga memori server tetap terkendali dan kelebihan beban terlihat sebagai penundaan di pengirim, bukan penumpukan tanpa batas di dalam proses.

Kedua, prepared statement disiapkan sekali sebelum loop writer berjalan. Setiap perintah write kemudian hanya mengirim parameter. Biaya parse SQL tidak dibayar ulang pada setiap request.

## Hasil single-writer dibanding pool dan Postgres

Pengujian write memakai skenario yang sama dengan benchmark awal: 1.000 request, 100 koneksi bersamaan, diulang tiga kali. Ronde kedua memakai 5x INSERT per request dalam satu transaksi, untuk transaksi kecil sampai menengah yang mencatat beberapa baris sekaligus. Kode lengkapnya ada di `src/bin/axum_write_cmp.rs`.

| Pattern | 1 INSERT/req | 5x INSERTs/req |
|---|---|---|
| SQLite single-writer | ~52-58k rps, max 2-5 ms | ~34-55k rps, max 2-15 ms |
| SQLite pool of 8 | ~14-21k rps, max 43-68 ms | ~15-23k rps, max 43-62 ms |
| Postgres pool of 8 | ~18-21k rps, max 12-13 ms | ~9-11k rps, max 11-13 ms |

Single-writer mencapai ~52-58k rps untuk 1 INSERT per request, sekitar ~2,5-3x pool SQLite dan ~2,5-5x Postgres pada pengujian yang sama. Untuk 5x INSERT per request, single-writer tetap unggul pada ~34-55k rps.

Perbedaan yang paling berdampak ada pada kolom `max`. Pool berisi 8 koneksi secara rutin menghasilkan request dengan latency 43-68 ms karena menunggu lock dan retry `busy_timeout`. Single-writer menurunkan latency maksimum untuk 1 INSERT menjadi 2-5 ms. Batas disk pada mesin uji berada di sekitar ~50rb write per detik. Single-writer mencapai batas tersebut tanpa contention, sedangkan pool berhenti jauh di bawahnya karena waktu habis untuk lock contention.

## Read dan write bersamaan dengan pola hybrid

Aplikasi nyata mencampur read dan write. Pengujian campuran memakai 4.000 request, terdiri dari 3.000 read dan 1.000 write, dengan 100 koneksi bersamaan pada 20.000 baris data (`src/bin/axum_mixed_cmp.rs`). Pola hybrid di sini memakai pool berisi 8 koneksi untuk semua read dan satu thread writer untuk semua write ke file database yang sama.

| Pattern | Total | Read p95 / max | Write p95 / max |
|---|---|---|---|
| SQLite hybrid (pool reads, 1 writer) | ~97-108k rps | 1 ms / 2-3 ms | 1 ms / 2 ms |
| SQLite all-pool | ~39-44k rps | 5-6 ms / 10-12 ms | 6-7 ms / 62-67 ms |
| Postgres pool of 8 | ~29k rps | 3-5 ms / 12 ms | 3-5 ms / 11-12 ms |

Pola hybrid mencapai ~97-108k rps, sekitar ~2,5x SQLite all-pool dan ~3,5x Postgres di satu mesin. Write `max` turun dari 62-67 ms menjadi 2 ms. Read ikut membaik: `p95` turun dari 5-6 ms menjadi 1 ms. Tanpa koneksi write yang berebut lock di dalam pool, jalur read di mode WAL berjalan tanpa gangguan dari retry `busy_timeout`.

Angka tersebut jauh di atas kebutuhan banyak aplikasi satu server. Satu VPS dengan satu file SQLite masih memiliki ruang besar selama semua write melewati satu writer dan beban write tetap berada dalam batas satu disk.

## Batasan pola hybrid

Pengujian ini mencakup transaksi singkat berupa 1x dan 5x INSERT per request, dengan 100 koneksi bersamaan di satu mesin. Untuk ruang lingkup tersebut, pola hybrid unggul jauh. Batas arsitekturnya tetap perlu dicatat.

SQLite terikat pada satu file di satu mesin. Jika beberapa server aplikasi harus menulis ke database yang sama, batas tersebut menjadi penentu dan SQLite bukan pilihan yang tepat, berapa pun angka benchmark satu mesinnya. Ini batas desain, bukan soal cepat atau lambat.

Beban write terus-menerus juga tidak dapat melampaui batas satu disk, yang pada mesin uji berada di sekitar ~50rb write per detik. Single-writer menghilangkan contention sehingga satu disk dapat dipakai secara penuh, tetapi tidak menembus batas fisik disk. Postgres di disk yang sama juga tidak menembus batas tersebut. Melewati batas itu membutuhkan arsitektur multi-disk atau sharding.

Transaksi yang lebih besar dan karakteristik storage yang berbeda juga dapat menghasilkan rasio yang berbeda. Aplikasi dengan transaksi besar, atau yang berjalan di VPS Linux dengan storage tertentu, perlu diukur ulang dengan pola bebannya sendiri.

Patokannya tetap sederhana. Selama aplikasi cukup berjalan di satu VPS, pola hybrid SQLite sulit dikalahkan pada beban yang diuji di sini. Pertimbangkan Postgres ketika sistem membutuhkan banyak server yang sama-sama menulis, atau membutuhkan fitur server database terpusat. Biaya dan kompleksitas operasional tambahan itu belum perlu diambil sebelum kebutuhan tersebut muncul.

## Penerapan praktisnya

Aktifkan `journal_mode=WAL`, `synchronous=NORMAL`, dan `busy_timeout=5000` pada setiap koneksi. Jalankan read lewat connection pool dengan `max_size` di sekitar jumlah core CPU, dan bungkus panggilan blocking dengan `spawn_blocking`. Arahkan semua write lewat satu bounded `mpsc` channel dengan balasan `oneshot` ke satu thread writer, dan siapkan prepared statement sekali di luar loop writer untuk dipakai ulang.

Batching tetap penting pada jalur write yang padat. Batch 50 baris per transaksi terbukti ~6,5x lebih cepat bahkan pada setting default. Selama pool masih dipakai, hindari `locking_mode=EXCLUSIVE`, dan hindari `synchronous=OFF` di SSD demi keamanan data. Pada beban write tinggi, jadwalkan `PRAGMA wal_checkpoint(TRUNCATE)` secara berkala agar file `-wal` tidak terus membesar. Pindah ke Postgres hanya ketika arsitektur sudah membutuhkan banyak server yang sama-sama melakukan write.

Seluruh kode benchmark dan angka mentahnya tersedia di [rust-sqlite-postgres-bench](https://github.com/maulanashalihin/rust-sqlite-postgres-bench): `src/bin/axum_rw.rs` untuk benchmark awal, `src/bin/axum_write_cmp.rs` untuk perbandingan single-writer, dan `src/bin/axum_mixed_cmp.rs` untuk skenario hybrid. Semua angka diukur di Mac aarch64 dengan PostgreSQL 19 lokal. Angka mentah di VPS Linux akan berbeda menurut CPU dan disk yang dipakai, tetapi rasio perbandingannya tetap dapat dipakai sebagai patokan awal.
