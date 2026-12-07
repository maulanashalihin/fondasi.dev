---
title: "SQLite Macet Saat Ditulis Bareng-bareng: Sebab dan Solusinya"
description: "Cerita umum di VPS murah: SQLite ngebut pas sepi, ngadat pas dipakai bareng. Diukur langsung: pool isi 8 cuma 16–24rb tulis per detik dan goyang, kalah dari Postgres. Dengan satu penulis antre, tembus 52–58rb — dan 97–108rb di beban campuran. Ini kenapa bisa begitu, polanya, dan kapan kamu memang butuh Postgres."
category: "performance"
publishedAt: "2026-12-07"
readingTime: "10 menit baca"
relatedProject: "rust-sqlite-postgres-bench"
---

Kalau kamu pernah bikin aplikasi untuk dipakai orang sekampung — absensi sekolah, kasir warung, PPDB, sistem antre puskesmas — alurnya biasanya sama. Awalnya di laptop ngebut. Naik ke VPS Rp150 ribu sebulan, masih ngebut. Lalu hari-H dipakai 100 orang bareng, tiba-tiba loading muter, muncul `database is locked`, dan ada yang nyeletuk: "ganti Postgres aja."

Saran itu tidak salah, tapi sering terlalu cepat. Postgres itu server sendiri: perlu RAM sendiri, perlu dirawat, dan kalau pakai managed (Supabase, Neon, RDS) bayarnya dolar. Sementara aplikasimu masih satu VPS, satu file SQLite, backup tinggal copy file. Sayang kalau langsung pindah cuma karena satu masalah yang sebenarnya bisa dibereskan.

Seri benchmark kami polanya selalu sama: SQLite menang telak di baca (~2x lipat Postgres), lalu kalah di tulis. Postgres stabil di ~25,6rb tulis per detik. Pool SQLite yang sudah di-tuning cuma ~16-24rb, angkanya loncat-loncat tiap run. Mesin sama, beban sama, diulang tiga kali tetap begitu.

Ternyata obatnya bukan nambah koneksi, melainkan sebaliknya: penulisnya cukup satu. Hasilnya berbalik — ~52-58rb tulis per detik, yang paling apes nunggunya turun dari 68 ms ke 5 ms. Dan di beban yang realistis (baca+tulis campur), tembus ~97-108rb request per detik, ~3,5x lipat Postgres di satu mesin.

Artikel ini menjelaskan kenapanya dengan bahasa manusia, bukan cuma angkanya.

## 1. Duduk perkaranya: baca boleh bareng, nulis harus gantian

Bayangkan warung makan. Papan menunya boleh dibaca 20 orang sekaligus, tidak ada yang ribut. Tapi buku kasnya cuma satu, pulpennya cuma satu — kalau dua orang nulis bareng di halaman yang sama, tulisannya tabrakan. Jadi aturannya: yang mau nulis harus gantian.

SQLite begitu. Sejak lahir aturannya: **yang baca boleh banyak, yang nulis cuma satu dalam satu waktu.** Ini bukan bug, ini desainnya.

Makanya hasil ukurnya terbelah dua. Kondisi tesnya: 20.000 baris data, 100 pengunjung bareng, 1.000 request lewat HTTP beneran (Axum). SQLite pakai pool isi 8 + WAL. Postgres 19 lokal pakai pool 8. Kode: `src/bin/axum_rw.rs`.

| | SQLite (WAL + pool of 8) | Local Postgres (pool of 8) |
|---|---|---|
| Reads (3,000 point SELECTs) | ~65-68k rps, p50 1 ms | ~30k rps, p50 2 ms |
| Writes (1,000 single INSERTs) | ~16-24k rps, p50 1-2 ms | ~25.6k rps, p50 3 ms |

Cara bacanya buat orang awam: angka "rb/detik" itu berapa pengunjung yang bisa dilayani per detik. Kolom "p50 1 ms" artinya separuh pengunjung dilayani di bawah 1 milidetik — tidak kerasa. Yang bikin aplikasi terasa ngadat bukan rata-rata, tapi yang paling apes: satu request nyangkut 60 ms lebih, loading muter, orang mengira aplikasinya hang.

Di baca, SQLite tidak pernah dekat — 2x lipat Postgres. Soalnya baca di mode WAL itu seperti baca fotokopian buku kas: penulis lagi nulis di buku asli, pembaca tetap bisa baca salinannya tanpa nunggu. Di tulis, kebalikannya: Postgres lebih cepat *dan* stabil (totalnya selalu ~39 ms tiap run, SQLite loncat 42→64 ms). Goyangan itu petunjuknya — masalahnya bukan mesinnya lambat, tapi pengunjungnya saling sikut.

## 2. Kenapa nambah koneksi malah bikin macet

Insting kita kalau aplikasi macet: tambah koneksi, dari 1 jadi 8 (pool). Masuk akal di Postgres — di sana 8 koneksi artinya 8 penulis beneran kerja paralel. Di SQLite, 8 koneksi tulis itu seperti **8 kasir berebut 1 pulpen**: yang nulis tetap satu, 7 sisanya cuma antre + saling sikut, lalu coba lagi lewat `busy_timeout`.

```
before (loses): handler -> pool of 8 -> fight over 1 lock -> busy_timeout retries
```

Tidak ada setting PRAGMA yang bisa menambal ini. Kami sudah mengukur tangga setting lengkap (`src/bin/sqlite_tune.rs`): dari default ~4rb tulis per detik sampai full-tuned ~39-56rb per detik — 12x lipat cuma dari setting — tapi begitu kena 100 pengunjung bareng, pool tetap goyang. Karena yang salah bukan settingnya, tapi arsitekturnya: antrean yang tidak diakui sebagai antrean.

Analoginya di dunia nyata: 8 motor maksa masuk 1 pintu parkir bareng itu lebih lambat daripada 8 motor antre tertib lewat 1 pintu yang dijaga tukang parkir. Yang kedua terdengar lebih lambat ("cuma satu pintu!"), tapi justru lebih cepat karena tidak ada yang saling serempet.

Solusinya: bikin antreannya sekalian resmi. Satu penulis, siapa datang duluan dilayani duluan, tidak ada yang perlu rebutan.

## 3. Polanya: handler cuma nitip, satu thread yang nulis

```
after (wins): handler -> queue (mpsc) -> 1 writer -> SQLite
```

Cara kerjanya seperti loket: handler (pelayan) tidak pernah pegang buku kas. Ia terima pesanan, tulis di kertas, taruh di tumpukan antrean, lalu kasih nomor antrean ke pengunjung. Satu tukang tulis duduk di belakang, ambil kertas satu per satu, tulis ke buku, lalu panggil nomornya. Baca? Tetap lewat jalur bebas (pool) — pembaca fotokopian tidak perlu ikut antre.

Dalam Rust intinya begini (lengkap di `src/bin/axum_write_cmp.rs`):

```rust
// Amplop titipan: isinya pesanan + nomor antrean buat manggil balik.
struct WriteCmd {
    body: String,
    reply: tokio::sync::oneshot::Sender<Result<String, StatusCode>>,
}

// Tukang tulisnya: satu thread, satu koneksi, kerja FIFO sampai antrean habis.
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
        // disiapkan sekali, dipakai berkali-kali — tidak perlu baca resep tiap pesanan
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

// Pelayan: terima pesanan, taruh di antrean, tunggu dipanggil.
async fn write(State(s): State<AppState>, body: String) -> Result<String, StatusCode> {
    let (reply_tx, reply_rx) = tokio::sync::oneshot::channel();
    s.write_tx
        .send(WriteCmd { body, reply: reply_tx })
        .await
        .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
    reply_rx.await.map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
}
```

Dua detail yang bikin pola ini aman di produksi:

1. **Antreannya ada batasnya** (2048 di sini, 4096 untuk beban campuran). Kalau yang datang membludak — misalnya PPDB dibuka jam 8 pagi — handler ikut melambat (backpressure), bukan memori server yang jebol diam-diam. Ini seperti satpam yang menahan orang di luar kalau ruangan sudah penuh: tidak enak, tapi gedungnya tidak roboh.
2. **Resep SQL-nya disiapkan sekali** (prepared statement), dipakai berkali-kali. Karena yang nulis cuma satu tempat, tidak perlu baca resep tiap ada pesanan — gratisan yang lumayan.

## 4. Tanding ulang khusus tulis

Bebannya sama persis seperti kekalahan di atas, plus ronde kedua yang lebih berat: 5x INSERT per request dalam satu transaksi (mirip checkout yang nulis order + item + pembayaran sekaligus). 1.000 request, 100 barengan, tiga kali run. Kode: `src/bin/axum_write_cmp.rs`.

| Pattern | 1 INSERT/req | 5x INSERTs/req |
|---|---|---|
| SQLite single-writer | ~52-58k rps, max 2-5 ms | ~34-55k rps, max 2-15 ms |
| SQLite pool of 8 | ~14-21k rps, max 43-68 ms | ~15-23k rps, max 43-62 ms |
| Postgres pool of 8 | ~18-21k rps, max 12-13 ms | ~9-11k rps, max 11-13 ms |

Dari **kalah** (16-24rb vs 25,6rb) jadi **menang ~2,5-3x lipat atas pool dan ~2,5-5x lipat atas Postgres** untuk tulis kecil di satu mesin. Perhatikan kolom "paling apes" (max): di pool, ada pengunjung yang nunggu 43-68 ms — itu yang bikin loading muter. Di satu penulis, yang paling apes pun cuma 2-5 ms — tidak kerasa manusia.

Ini bukan sulap yang bikin disk lebih cepat. Batas disknya tetap ~50rb tulis per detik di mesin ini. Bedanya: satu penulis mentok di batas itu dengan bersih, pool mentok jauh di bawahnya karena sibuk sikut-sikutan.

## 5. Ujian sebenarnya: baca dan tulis datang barengan

Aplikasi beneran tidak pernah isinya tulis semua. Warung saat jam makan siang: ada yang lihat menu (baca) dan ada yang pesan (tulis), barengan. Makanya kami uji 4.000 request campuran (3.000 baca + 1.000 tulis), 100 barengan, 20rb baris data. Pola hybrid = baca lewat pool isi 8, tulis lewat satu penulis, file DB-nya tetap satu. Kode: `src/bin/axum_mixed_cmp.rs`.

| Pattern | Total | Read p95 / max | Write p95 / max |
|---|---|---|---|
| SQLite hybrid (pool reads, 1 writer) | ~97-108k rps | 1 ms / 2-3 ms | 1 ms / 2 ms |
| SQLite all-pool | ~39-44k rps | 5-6 ms / 10-12 ms | 6-7 ms / 62-67 ms |
| Postgres pool of 8 | ~29k rps | 3-5 ms / 12 ms | 3-5 ms / 11-12 ms |

Hybrid **~2,5x lipat pool biasa dan ~3,5x lipat Postgres** di satu mesin. Yang paling penting buat pengalaman pengguna: tulis paling apes turun dari 62-67 ms ke 2 ms — dan bacanya ikut lebih cepat, karena pembaca fotokopian tidak lagi kejebak di belakang keributan penulis.

Buat gambaran: traffic PPDB satu sekolah, absensi satu pabrik, atau kasir belasan cabang yang lapor ke satu VPS — semuanya masih jauh di bawah 100rb request per detik. Satu VPS + satu file SQLite + pola ini masih ketawa.

## 6. Batas klaim artikel ini

Jujur dulu: yang kami uji cuma transaksi kecil (1x dan 5x INSERT per request), 100 koneksi bareng, satu mesin. Justru di 5x INSERT, satu penulis menangnya makin telak (~34-55rb vs ~9-11rb) — jadi tidak ada data kami yang bilang "transaksi besar Postgres menjauh". Bagian ini batas klaim, bukan vonis:

- **Satu-satunya batas yang pasti tanpa perlu diukur: SQLite itu satu file di satu mesin.** Begitu arsitekturmu butuh banyak server yang semuanya nulis, itu memang bukan tempatnya SQLite, mau angkanya sebagus apa pun. Ini batas desain, bukan batas performa.
- **Tulis nonstop di atas kemampuan satu disk** (~50rb/detik di mesin ini). Satu penulis memang mentok di situ. Tapi pindah ke Postgres di disk yang sama tidak menembus fisika disk — yang menembus butuh arsitektur storage lain (banyak disk, sharding), dan di situlah Postgres yang multi-node jadi relevan.
- **Transaksi besar dan mesin lain belum kami uji.** Kalau kamu mengukur di VPS-mu dan angkanya beda, itu data yang berharga, bukan kesalahan.

Patokannya sederhana: **selama masih satu VPS, SQLite + hybrid belum ada lawan.** Begitu butuh banyak server yang semuanya nulis — baru Postgres. Jangan keluar ongkos — uang maupun keribetan — sebelum waktunya.

## Checklist buat VPS-mu

- [ ] `journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=5000` di setiap koneksi (wajib, ini 80% kemenangan)
- [ ] Baca lewat pool (`max_size` ≈ jumlah CPU), semua yang blocking lewat `spawn_blocking`
- [ ] Tulis lewat satu antrean `mpsc` berbatas + jawaban oneshot, satu thread penulis
- [ ] Statement SQL disiapkan sekali, dipakai ulang di loop penulis
- [ ] Batching di jalur panas (50 baris per transaksi terukur 6,5x lipat bahkan di setting default)
- [ ] Jangan `locking_mode=EXCLUSIVE` selama masih pakai pool, jangan `synchronous=OFF` di SSD
- [ ] Postgres kalau butuh banyak server yang semuanya nulis (batas desain SQLite)

Semua kode dan angka mentahnya ada di [rust-sqlite-postgres-bench](https://github.com/maulanashalihin/rust-sqlite-postgres-bench): `src/bin/axum_rw.rs` untuk kekalahan awalnya, `src/bin/axum_write_cmp.rs` untuk tanding ulang khusus tulis, `src/bin/axum_mixed_cmp.rs` untuk hybrid. Diukur di Mac aarch64 dengan PostgreSQL 19 lokal — rasionya yang bisa kamu bawa ke VPS-mu, angka mentahnya pasti beda, dan itu wajar.
