---
title: "SQLite Macet Saat Write Bareng: Penyebab dan Solusi Single-Writer"
description: "Pool koneksi di SQLite justru bikin write macet saat traffic ramai. Dengan pola satu writer lewat antrean mpsc, write naik dari 16-24rb ke 52-58rb rps dan trafik campuran tembus ~100rb rps di satu VPS."
category: "performance"
publishedAt: "2026-12-07"
readingTime: "9 menit baca"
relatedProject: "rust-sqlite-postgres-bench"
---

Kalau kamu pernah bikin aplikasi lokal seperti absensi sekolah, kasir warung, PPDB, atau sistem antrean puskesmas, ceritanya hampir selalu mirip. Di laptop ngebut. Begitu naik ke VPS Rp150 ribuan sebulan, masih lancar. Masalah baru muncul di hari-H saat dipakai seratusan orang bersamaan: halaman mulai muter lama, log dipenuhi error `database is locked`, lalu ada teman yang nyeletuk, "ganti Postgres aja."

Saran itu tidak sepenuhnya salah, tapi sering terlalu cepat diambil. Postgres itu proses server tersendiri: butuh alokasi RAM sendiri, perlu dikonfigurasi dan dirawat, dan kalau pakai layanan managed (Supabase, Neon, RDS) biayanya langsung pakai dolar. Padahal aplikasimu masih jalan di satu VPS dengan satu file SQLite, yang kalau mau backup tinggal copy file. Sayang kalau harus pindah hanya karena satu masalah yang sebenarnya bisa dibereskan di arsitektur aplikasinya.

Di seri benchmark yang kami jalankan, polanya selalu konsisten: SQLite unggul jauh untuk operasi read (~2x lipat Postgres), tapi kalah di operasi write. Postgres stabil di kisaran ~25,6rb write per detik, sedangkan pool SQLite yang sudah di-tuning mentok di ~16-24rb dengan angka yang naik-turun tiap kali diuji ulang. Mesinnya sama, bebannya sama, diulang tiga kali hasilnya tetap begitu.

Ternyata obatnya bukan menambah koneksi, melainkan sebaliknya: jalur write-nya cukup satu. Begitu diubah, hasilnya langsung berbalik. Throughput write naik ke ~52-58rb per detik, dan latency terburuk turun dari 68 ms menjadi 5 ms. Saat diuji dengan beban realistis (read dan write datang bersamaan), sistem ini menembus ~97-108rb request per detik, sekitar 3,5x lipat lebih cepat dari Postgres di satu mesin yang sama.

## 1. Akar masalahnya: baca boleh bareng, nulis harus gantian

Bayangkan sebuah warung makan. Papan menunya boleh dibaca 20 pengunjung sekaligus tanpa ada yang saling tunggu. Tapi buku kasnya cuma satu: kalau dua orang mau mencatat transaksi di halaman yang sama, mau tidak mau harus gantian.

Cara kerja SQLite memang seperti itu. Dari desain aslinya, **banyak koneksi boleh melakukan read bersamaan, tapi hanya satu yang boleh melakukan write dalam satu waktu.** Ini bukan bug, melainkan aturan main di level storage engine-nya.

Kondisi ini terlihat jelas di benchmark awal kami (`src/bin/axum_rw.rs`). Skenario ujinya: 20.000 baris data awal, 100 koneksi bersamaan lewat HTTP sungguhan (Axum). SQLite memakai pool isi 8 koneksi dengan mode WAL dan PRAGMA yang sudah di-tuning, sementara Postgres 19 lokal juga memakai pool isi 8 koneksi.

| | SQLite (WAL + pool of 8) | Local Postgres (pool of 8) |
|---|---|---|
| Reads (3,000 point SELECTs) | ~65-68k rps, p50 1 ms | ~30k rps, p50 2 ms |
| Writes (1,000 single INSERTs) | ~16-24k rps, p50 1-2 ms | ~25.6k rps, p50 3 ms |

Angka `rps` (requests per second) menunjukkan berapa banyak request yang selesai dilayani dalam satu detik, sedangkan `p50` adalah nilai tengah latency (separuh request tercepat selesai di bawah angka tersebut).

Untuk urusan read, SQLite unggul dua kali lipat atas Postgres. Di mode WAL, query SELECT cukup membaca snapshot data yang ada tanpa perlu menunggu writer selesai menulis ke file `-wal`.

Tapi di operasi write, keadaannya terbalik. Postgres bukan cuma lebih cepat (~25,6rb rps), tapi juga konsisten di setiap pengujian (total waktu untuk 1.000 request selalu sekitar ~39 ms). Sebaliknya, SQLite hanya mencapai ~16-24rb rps dengan total waktu yang loncat-loncat antara 42 sampai 64 ms. Meski `p50` SQLite terlihat kecil (1-2 ms), yang membuat user merasa aplikasi macet adalah ekor latency-nya saat request saling bertabrakan. Angka yang tidak stabil dari satu pengujian ke pengujian lain itu petunjuk jelasnya: bukan disknya yang lambat, melainkan koneksinya yang saling berebut lock.

## 2. Kenapa menambah koneksi justru bikin macet

Saat database terasa lambat, refleks pertama developer biasanya memperbesar ukuran pool, misalnya dari 1 menjadi 8 koneksi. Di Postgres, langkah itu masuk akal karena kedelapan koneksi bisa menulis secara paralel. Di SQLite, 8 koneksi write di dalam pool itu seperti **8 kasir yang berebut 1 pulpen**: yang menulis tetap cuma satu, sementara 7 koneksi lainnya mengantre di depan lock yang sama lalu mencoba ulang lewat mekanisme `busy_timeout`.

```
before (loses): handler -> pool of 8 -> fight over 1 lock -> busy_timeout retries
```

Tidak ada setting `PRAGMA` yang bisa menambal masalah ini. Dalam pengujian PRAGMA terpisah (`src/bin/sqlite_tune.rs`), tuning setting memang berhasil menaikkan kecepatan dari ~4rb write/detik (setting default) menjadi ~39-56rb write/detik. Namun begitu berhadapan dengan 100 request konkuren lewat pool, performanya tetap goyang karena arsitekturnya keliru. Membiarkan 8 koneksi berebut satu lock sebenarnya sama saja dengan bikin antrean yang tidak tertib.

Solusinya sederhana: buat antreannya secara eksplisit di kode aplikasi. Cukup satu jalur write yang melayani sesuai urutan masuk (FIFO), tanpa perlu ada yang rebutan lock.

## 3. Polanya: handler titip ke antrean, satu thread yang menulis

```
after (wins): handler -> queue (mpsc) -> 1 writer -> SQLite
```

Alurnya mirip sistem loket. Handler HTTP di depan tidak pernah menyentuh koneksi write SQLite secara langsung. Ketika ada request write masuk, handler cukup menaruh perintahnya ke antrean `mpsc` beserta channel balasan (`oneshot`) sebagai nomor panggil, lalu menunggu hasilnya secara async.

Di belakang, ada satu thread khusus yang memegang satu-satunya koneksi write. Thread ini mengambil perintah dari antrean satu per satu sesuai urutan masuk, mengeksekusinya ke SQLite, lalu mengirim hasilnya kembali lewat `oneshot`. Sementara itu, query read tetap memakai connection pool seperti biasa karena di mode WAL operasi read tidak terblokir oleh satu writer.

Dalam Rust, inti implementasinya cukup ringkas (kode lengkapnya ada di `src/bin/axum_write_cmp.rs`):

```rust
// Paket perintah write beserta channel oneshot untuk mengirim balik hasilnya ke handler.
struct WriteCmd {
    body: String,
    reply: tokio::sync::oneshot::Sender<Result<String, StatusCode>>,
}

// Satu thread khusus pemegang koneksi write. Jalan berurutan (FIFO) tanpa rebutan lock.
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
        // Disiapkan sekali sebelum loop agar query tidak perlu di-parse ulang tiap request.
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

// Handler HTTP: titip perintah ke antrean, lalu tunggu balasan tanpa memblokir worker async.
async fn write(State(s): State<AppState>, body: String) -> Result<String, StatusCode> {
    let (reply_tx, reply_rx) = tokio::sync::oneshot::channel();
    s.write_tx
        .send(WriteCmd { body, reply: reply_tx })
        .await
        .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
    reply_rx.await.map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
}
```

Ada dua detail penting yang membuat pola ini aman dipakai di produksi:

1. **Kapasitas antreannya dibatasi** (`2048` di benchmark write, `4096` untuk beban campuran). Saat traffic tiba-tiba melonjak, misalnya waktu pendaftaran PPDB baru dibuka, handler yang mengirim ke antrean penuh akan otomatis tertahan (backpressure) sehingga memori server tidak ikut membengkak sampai habis. Analoginya seperti satpam yang menahan pengunjung di luar pintu saat ruangan loket penuh: masuknya memang melambat, tapi sistem di dalam tetap aman dan tidak roboh.
2. **Prepared statement dipakai berulang kali.** Karena seluruh operasi write lewat di satu tempat, `stmt` cukup disiapkan sekali di awal sebelum loop berjalan. Setiap request tinggal memasukkan parameternya tanpa biaya parsing SQL ulang.

## 4. Hasil setelah ganti pola: dari kalah jadi unggul jauh

Skenario ujinya dibuat persis sama dengan benchmark awal (1.000 request, 100 koneksi bersamaan, diulang tiga kali), ditambah ronde kedua yang lebih berat: 5x INSERT per request dalam satu transaksi (mirip proses checkout yang mencatat order, daftar item, dan data pembayaran sekaligus). Kode lengkapnya ada di `src/bin/axum_write_cmp.rs`.

| Pattern | 1 INSERT/req | 5x INSERTs/req |
|---|---|---|
| SQLite single-writer | ~52-58k rps, max 2-5 ms | ~34-55k rps, max 2-15 ms |
| SQLite pool of 8 | ~14-21k rps, max 43-68 ms | ~15-23k rps, max 43-62 ms |
| Postgres pool of 8 | ~18-21k rps, max 12-13 ms | ~9-11k rps, max 11-13 ms |

Hasilnya berbalik tajam: dari sebelumnya kalah, pola single-writer kini unggul ~2,5-3x lipat atas pool SQLite dan ~2,5-5x lipat atas Postgres untuk transaksi write kecil hingga menengah di satu mesin.

Hal yang paling terasa bagi pengguna ada di kolom `max`. Pada pool berisi 8 koneksi, selalu ada request yang bernasib sial menunggu 43-68 ms karena benturan lock dan retry `busy_timeout`. Dengan single-writer, latency paling lambat turun menjadi hanya 2-5 ms (untuk 1 INSERT). Di sisi layar pengguna, jeda seperti itu hampir tidak terasa sama sekali.

Pola ini tentu tidak menyulap SSD menjadi lebih cepat. Batas kemampuan disk di mesin uji tetap berada di sekitar ~50rb write per detik. Bedanya, satu writer bisa menyentuh batas maksimal tersebut tanpa ada waktu terbuang untuk rebutan kunci, sedangkan pool mentok jauh di bawahnya karena sibuk mengatasi lock contention.

## 5. Ujian sebenarnya: read dan write datang bersamaan

Aplikasi sungguhan jarang sekali hanya berisi operasi write. Pada jam sibuk, request read dan write datang bercampur secara bersamaan. Untuk menyimulasikan kondisi itu, kami menguji 4.000 request campuran (3.000 read + 1.000 write) dengan 100 koneksi bersamaan pada 20.000 baris data (`src/bin/axum_mixed_cmp.rs`). Pola hybrid di sini berarti semua read lewat pool isi 8 koneksi dan semua write lewat satu thread writer ke file database yang sama.

| Pattern | Total | Read p95 / max | Write p95 / max |
|---|---|---|---|
| SQLite hybrid (pool reads, 1 writer) | ~97-108k rps | 1 ms / 2-3 ms | 1 ms / 2 ms |
| SQLite all-pool | ~39-44k rps | 5-6 ms / 10-12 ms | 6-7 ms / 62-67 ms |
| Postgres pool of 8 | ~29k rps | 3-5 ms / 12 ms | 3-5 ms / 11-12 ms |

Pola hybrid menembus ~97-108rb rps, sekitar ~2,5x lipat lebih cepat dari SQLite all-pool dan ~3,5x lipat lebih cepat dari Postgres di satu mesin.

Yang menarik, bukan hanya latency write terburuk yang turun dari 62-67 ms ke 2 ms, performa read juga ikut melesat (`p95` turun dari 5-6 ms ke 1 ms). Karena koneksi write tidak lagi membuat antrean liar di dalam pool, jalur read bisa berjalan mulus di mode WAL.

Sebagai gambaran skala, traffic PPDB satu sekolah, absensi satu perusahaan, atau sistem kasir belasan cabang yang melapor ke satu VPS masih jauh di bawah angka 100rb request per detik. Satu VPS dengan satu file SQLite dan pola ini masih punya ruang napas yang sangat lega.

## 6. Batasan yang perlu dipahami

Benchmark ini menguji transaksi singkat (1x dan 5x INSERT per request) dengan 100 koneksi bersamaan di satu mesin. Untuk skenario transaksi kecil hingga menengah di satu node, pola hybrid SQLite memang unggul jauh, tapi tetap ada batas arsitektur yang wajib dipegang:

- **SQLite terikat pada satu file di satu mesin.** Begitu arsitektur sistemmu menuntut beberapa server aplikasi sekaligus yang semuanya perlu menulis ke database yang sama, SQLite bukan tempatnya, seberapa pun tinggi angka benchmark-nya di satu mesin. Ini batas desain, bukan soal cepat atau lambat.
- **Beban write nonstop yang melampaui batas satu disk** (~50rb write/detik pada mesin uji ini). Single-writer hanya memaksimalkan kemampuan satu disk tanpa contention, bukan menembus batas fisiknya. Pindah ke Postgres di disk yang sama pun tidak akan menembus batas fisik disk tersebut; di titik itu kamu butuh arsitektur multi-disk atau sharding, dan di situlah Postgres mulai relevan.
- **Transaksi besar dan karakteristik mesin lain perlu diukur ulang.** Jika aplikasimu sering menjalankan transaksi berukuran besar atau berjalan di VPS Linux dengan karakteristik storage tertentu, lakukan benchmark sendiri dengan pola beban kerjamu.

Patokannya sederhana: **selama aplikasimu cukup jalan di satu VPS, pola hybrid SQLite ini sulit dikalahkan.** Baru pertimbangkan pindah ke Postgres ketika sistemmu sudah menuntut multi-server yang sama-sama melakukan write atau butuh fitur khusus server database terpusat. Tidak perlu menambah biaya dan kerumitan operasional sebelum benar-benar dibutuhkan.

## Checklist penerapan di VPS

- [ ] Aktifkan `journal_mode=WAL`, `synchronous=NORMAL`, dan `busy_timeout=5000` di setiap koneksi (penyumbang terbesar stabilitas dan performa)
- [ ] Jalankan operasi read lewat connection pool (`max_size` sekitar jumlah core CPU), dan bungkus semua panggilan blocking dengan `spawn_blocking`
- [ ] Arahkan semua operasi write lewat satu bounded `mpsc` channel + balasan `oneshot` ke satu thread writer
- [ ] Siapkan `prepared statement` sekali di luar loop writer agar dipakai ulang di setiap perintah
- [ ] Lakukan batching di jalur write yang padat (50 baris per transaksi terbukti ~6,5x lebih cepat bahkan pada setting default)
- [ ] Jangan pakai `locking_mode=EXCLUSIVE` selama masih memakai pool, dan hindari `synchronous=OFF` di SSD demi keamanan data
- [ ] Jadwalkan `PRAGMA wal_checkpoint(TRUNCATE)` secara berkala pada beban write tinggi agar ukuran file `-wal` tidak membengkak terus
- [ ] Pindah ke Postgres hanya jika arsitektur sudah membutuhkan banyak server yang sama-sama melakukan write

Seluruh kode benchmark dan angka mentahnya tersedia di [rust-sqlite-postgres-bench](https://github.com/maulanashalihin/rust-sqlite-postgres-bench): `src/bin/axum_rw.rs` untuk benchmark awal, `src/bin/axum_write_cmp.rs` untuk perbandingan single-writer, dan `src/bin/axum_mixed_cmp.rs` untuk skenario hybrid. Semua angka diukur di Mac aarch64 dengan PostgreSQL 19 lokal. Angka mentah di VPS Linux milikmu pasti berbeda tergantung spesifikasi CPU dan disk, tapi rasio perbandingannya tetap bisa dijadikan patokan.
