---
title: "SQLite Kalah di Write Murni. Satu Writer Membalikkannya."
description: "Pool SQLite kalah write murni dari Postgres, 16–24rb vs 25,6rb rps. Satu antrean writer membalikkannya jadi 52–58rb — 2,5–3x pool, 3,5x Postgres di traffic campuran. Angka terukur, polanya, dan batas jujur kapan tetap pilih Postgres."
category: "performance"
publishedAt: "2026-12-07"
readingTime: "8 min read"
relatedProject: "rust-sqlite-postgres-bench"
---

Semua benchmark sebelumnya di seri ini polanya sama: SQLite menang read ~2x, lalu kalah write murni. Postgres ~25,6rb write/detik dan stabil. Pool SQLite yang sudah di-tuning cuma ~16-24rb dan goyang. Mesin sama, beban sama, tiga kali run hasilnya sama.

Kekalahan itu punya satu akar — SQLite hanya mengizinkan tepat satu writer dalam satu waktu — jadi kami berhenti melawannya dengan menambah koneksi dan mencoba sebaliknya: tepat satu writer. Hasilnya berbalik total: ~52-58rb write/detik, latensi terburuk turun dari 68 ms ke 5 ms. Di traffic campuran baca+tulis, hybrid pool-untuk-baca plus satu-writer mencapai ~97-108rb req/s, ~3,5x Postgres di satu mesin.

Panduan ini berisi angkanya, polanya, dan batas jujur kapan Postgres tetap menang.

## 1. Kekalahannya: write murni, pool vs Postgres

Setup: 20.000 baris seed, 100 koneksi konkuren, 1.000 request INSERT satuan lewat HTTP asli (Axum). SQLite pakai pool 8 yang sudah di-tuning + WAL. Postgres 19 lokal pakai pool 8. Kode lengkap: `src/bin/axum_rw.rs`.

| | SQLite (WAL + pool 8) | Postgres lokal (pool 8) |
|---|---|---|
| Read (3.000 SELECT satuan) | ~65-68rb rps, p50 1 ms | ~30rb rps, p50 2 ms |
| Write (1.000 INSERT satuan) | ~16-24rb rps, p50 1-2 ms | ~25,6rb rps, p50 3 ms |

Read tidak pernah dekat — SQLite ~2x. Write kebalikannya: Postgres lebih cepat rata-ratanya *dan* lebih stabil (total selalu ~39 ms tiap run, vs SQLite bergoyang 42→64 ms). Goyangan itu petunjuknya. Masalahnya bukan throughput, tapi rebutan.

## 2. Kenapa pool isi 8 tidak bisa menang

Writer SQLite serial dari sananya. Di level lock, pool 8 koneksi yang dibebani write bukanlah 8 pekerja — melainkan 1 writer plus 7 koneksi antre di satu lock, retry lewat `busy_timeout`:

```
sebelum (kalah): handler -> pool isi 8 -> rebutan 1 lock -> retry busy_timeout
```

Tidak ada PRAGMA yang bisa memperbaiki ini. Kami mengukur tangga PRAGMA lengkap secara terpisah (`src/bin/sqlite_tune.rs`): dari default ~4rb write/detik sampai full-tuned ~39-56rb/detik — 12x dari setting saja — tapi pool tetap goyang di bawah konkurensi karena arsitekturnya yang salah. Delapan writer berebut satu lock itu antrean yang dibungkus ribet.

Solusinya: bikin antreannya eksplisit. Satu writer, FIFO, tidak ada lock yang perlu direbutkan.

## 3. Polanya: handler antre, satu thread menulis

```
sesudah (menang): handler -> antrean (mpsc) -> 1 writer -> SQLite
```

Handler tidak pernah menyentuh database. Ia mengirim perintah lewat channel terbatas lalu menunggu balasan via oneshot. Satu thread khusus memegang satu-satunya `Connection`, memakai ulang satu prepared statement, dan menguras antrean secara serial. Read tetap lewat pool — reader WAL tidak pernah diblokir writer, jadi tidak ada alasan me-routing read lewat antrean.

Intinya di Rust (versi lengkap di `src/bin/axum_write_cmp.rs`):

```rust
struct WriteCmd {
    body: String,
    reply: tokio::sync::oneshot::Sender<Result<String, StatusCode>>,
}

// Satu thread memegang satu-satunya koneksi tulis. FIFO, tanpa lock berebut.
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

async fn write(State(s): State<AppState>, body: String) -> Result<String, StatusCode> {
    let (reply_tx, reply_rx) = tokio::sync::oneshot::channel();
    s.write_tx
        .send(WriteCmd { body, reply: reply_tx })
        .await
        .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
    reply_rx.await.map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
}
```

Dua detail yang penting: channel-nya **terbatas** (2048 di sini, 4096 untuk beban campuran), jadi ledakan traffic berubah menjadi backpressure, bukan memori membengkak tanpa batas. Dan thread writer memakai ulang **satu prepared statement**, menghemat parsing SQL per request — bonus gratis karena hanya ada satu tempat yang menulis.

## 4. Rematch write-only: dari kalah jadi 2,5-3x

Beban sama persis seperti kekalahan di atas, plus ronde kedua 5x INSERT per request dalam satu transaksi. 1.000 request, 100 konkuren, tiga run. Kode lengkap: `src/bin/axum_write_cmp.rs`.

| Pola | 1 INSERT/req | 5x INSERT/req |
|---|---|---|
| SQLite satu writer | ~52-58rb rps, max 2-5 ms | ~34-55rb rps, max 2-15 ms |
| SQLite pool 8 | ~14-21rb rps, max 43-68 ms | ~15-23rb rps, max 43-62 ms |
| Postgres pool 8 | ~18-21rb rps, max 12-13 ms | ~9-11rb rps, max 11-13 ms |

Dari **kalah** (16-24rb vs 25,6rb) menjadi **menang ~2,5-3x atas pool dan ~2,5-5x atas Postgres** untuk write kecil di satu mesin. Kolom terpentingnya adalah `max`: spike 43-68 ms di pool — tujuh koneksi timeout berebut satu lock — menjadi flat 2-5 ms.

Ini tidak membuat disk lebih cepat. Ia membuat SQLite mentok di batas serial disk (~50rb write/detik di mesin ini) tanpa kebocoran antrean.

## 5. Traffic campuran: hybrid menyentuh ~100rb req/s

Kasus paling realistis adalah read dan write datang barengan. Hybrid = read via pool 8, write via satu writer, satu file DB yang sama. Beban: 4.000 request campuran (3.000 read + 1.000 write), 100 konkuren, 20rb baris seed. Kode lengkap: `src/bin/axum_mixed_cmp.rs`.

| Pola | Total | Read p95 / max | Write p95 / max |
|---|---|---|---|
| SQLite hybrid (pool untuk read, 1 writer) | ~97-108rb rps | 1 ms / 2-3 ms | 1 ms / 2 ms |
| SQLite full pool | ~39-44rb rps | 5-6 ms / 10-12 ms | 6-7 ms / 62-67 ms |
| Postgres pool 8 | ~29rb rps | 3-5 ms / 12 ms | 3-5 ms / 11-12 ms |

Hybrid **~2,5x pool biasa dan ~3,5x Postgres** di satu mesin. Latensi write terburuk turun dari 62-67 ms ke 2 ms — dan read ikut lebih cepat karena tidak lagi terjebak di belakang antrean write.

## 6. Kapan Postgres tetap menang

Batas jujurnya, tidak berubah oleh angka-angka di atas:

- **Write sustained di atas batas serial satu disk** (~50rb/detik di sini). Satu writer mentok di batas itu dengan bersih, tapi tidak bisa lewat.
- **Multi-server menulis.** Satu writer per node berarti kembali ke banyak writer — itu wilayah Postgres.
- **Transaksi write yang terus membesar.** Gap menyempit saat transaksi makin besar dan makin konkuren; di situlah Postgres menjauh.

Di luar itu, di satu node — read-heavy, campuran, atau write yang bursty — hybrid adalah setup yang harus dikalahkan: WAL + PRAGMA yang di-tuning, read lewat pool secukupnya via `spawn_blocking`, write lewat satu writer antre, plus `wal_checkpoint(TRUNCATE)` berkala supaya file `-wal` tidak membengkak.

## Checklist

- [ ] `journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=5000` di setiap koneksi
- [ ] Read via pool (`max_size` ≈ jumlah CPU), semua yang blocking di `spawn_blocking`
- [ ] Write via satu antrean `mpsc` terbatas + balasan oneshot, satu thread writer
- [ ] Prepared statement dipakai ulang di loop writer
- [ ] Batching di hot path (50 baris per transaksi terukur 6,5x bahkan di default)
- [ ] Tanpa `locking_mode=EXCLUSIVE` bareng pool, tanpa `synchronous=OFF` di SSD
- [ ] Postgres saat write melampaui satu disk atau lintas server

Semua kode benchmark dan angka mentahnya ada di [rust-sqlite-postgres-bench](https://github.com/maulanashalihin/rust-sqlite-postgres-bench): `src/bin/axum_rw.rs` untuk kekalahan awalnya, `src/bin/axum_write_cmp.rs` untuk rematch write-only, `src/bin/axum_mixed_cmp.rs` untuk hybrid. Diukur di Mac aarch64 dengan PostgreSQL 19 lokal — rasionya yang transferable, angka mentahnya tidak.
