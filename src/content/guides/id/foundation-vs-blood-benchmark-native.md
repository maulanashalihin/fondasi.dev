---
title: "Parloop Selisih 3×, Hashmap Terbalik: Saya Mengukur Foundation vs Blood di Satu Program yang Sama"
description: "Saya menulis program yang sama dalam Foundation 1.7.11 dan Blood 0.0.30, lalu mengukurnya di Apple M4. Komputasi serial seri — tetapi parloop selisih 3×, hashmap berpihak sebaliknya, dan build, binary, serta memori tidak punya pemenang yang sama."
category: "performance"
publishedAt: "2027-01-01"
readingTime: "9 menit baca"
relatedProject: "fondasi-blood"
---

[lang.foundation](https://lang.foundation/) muncul sebagai penantang langsung Blood: bahasa native, tanpa garbage collector, ownership yang diperiksa compiler, state machine dan dependency injection yang dinyatakan di kode. Situsnya mengklaim skor agregat mengungguli Rust, C, dan Go. Blood tidak kalah berisik: 33.811 star dalam tiga minggu sejak repository-nya dibuat.

Saya tidak mengukur klaim siapa pun. Saya instal Foundation 1.7.11, menaikkan Blood lokal ke 0.0.30, menulis satu program delapan workload sebanyak dua kali — sekali dalam Foundation, sekali dalam Blood — memaksa kedua program mencetak checksum yang identik, lalu menjalankan keduanya di Apple M4 yang sama.

Hasilnya menolak pemenang bersih. Loop 300 juta iterasi: 314,4 ms lawan 316,3 ms, seri. Mandelbrot: 132,0 lawan 128,9 ms, seri. Lalu sisanya berantakan ke arah yang berbeda-beda:

- Parloop Blood **24,6 ms** lawan Foundation **80,2 ms** — selisih 3,3× pada pekerjaan yang sama.
- Hashmap justru terbalik: Foundation **19,8 ms**, Blood **25,9 ms**, dan memori Blood 45% lebih besar.
- Backend Forge Foundation membangun program ini dalam **82 ms**, tercepat dari semua konfigurasi, tetapi parloop-nya **159,7 ms** — dua kali lebih lambat dari backend LLVM-nya sendiri.
- Blood membangun ulang program yang sama dalam **6,3 ms** saat tidak ada perubahan, karena store-nya membuktikan pekerjaan itu sudah selesai.
- Strings Blood **3,6 ms** lawan **9,1 ms**, sementara sort praktis seri.

Itu yang saya kejar di bawah ini: bukan bahasa mana yang menang, melainkan di titik mana masing-masing menang dan kalah, diukur pada program yang sama.

## Dua bahasa ini sama-sama menolak bug yang sama

Sebelum angkanya, ada kesamaan yang membuat perbandingan ini adil. Keduanya native tanpa garbage collector. Keduanya memakai string 24 byte dengan penyimpanan inline sampai 23 byte. Keduanya memeriksa ownership saat kompilasi dan menghentikan program saat integer overflow, bukan membungkus nilainya diam-diam.

Saya menulis probe use-after-move di kedua bahasa. Foundation menjawab:

```
error[FDN2065]: use of moved binding message
```

Blood menjawab:

```
[access] rejected use_after_move: use of moved value `s`
```

Dua-duanya menolak sebelum program jalan dan menunjuk baris persisnya. Overflow juga sama-sama trap saat runtime. Bedanya hanya jalan keluarnya: Blood punya `@overflow(wrap)` per fungsi; Foundation punya operasi wrap manual di `std.bits`.

## Senjata Foundation yang tidak dimiliki Blood

Foundation lahir dari framework Go untuk routing, auth, dan dependency injection, lalu menjadi bahasa. Jati dirinya terlihat di satu konstruksi ini:

```foundation
state_machine Order {
    state Draft
    state Submitted
    state Paid(receipt i32)

    on Submit from Draft to Submitted
    on Pay(receipt i32) from Submitted to Paid(receipt)
}
```

Memanggil `Pay` saat order masih `Draft` menghasilkan error transisi yang wajib ditangani pemanggil, dan `foundationc emit-fsm` menggambar tabel transisi ini menjadi diagram mermaid langsung dari deklarasi yang sama. DI-nya juga diperiksa compiler: meminta service lewat `@web.Inject()` tanpa provider yang memasok adalah error kompilasi, bukan kegagalan saat request pertama masuk. Pipeline dengan retry dan saga dengan kompensasi juga deklaratif.

Blood tidak punya satu pun dari itu sebagai konstruksi bahasa. Transisi order yang sama adalah fungsi buatan tangan:

```blood
pub fn pay(o: Order) -> Result<Order, str> {
    match o {
        Order.Submitted => .Ok(Order.Paid { receipt: 42 }),
        _ => .Err("invalid transition"),
    }
}
```

Hasil runtime-nya sama persis — transisi salah ditolak. Bedanya siapa yang menjamin tabelnya. Di Foundation, compiler. Di Blood, programmer, setiap hari, di setiap proyek.

Balasan Blood bukan di sintaks aplikasi, melainkan di mesin di belakangnya: store yang content-addressed untuk build, capability effect `needs`/`provide` yang diperiksa compiler, dan engine VM deterministik untuk test — clock virtual, tape replay — yang tidak punya padanan di Foundation. Itu yang membuat build ulang bisa 6,3 ms.

## Cara saya mengukur, dan apa yang saya akui bias

Delapan workload, algoritma dan aritmetika dibuat identik: loop LCG 300 juta iterasi, sieve sampai 50 juta, Mandelbrot 2000×1500, matriks 448×448, sort 1 juta integer, hashmap 1 juta kunci, loop dibagi empat task, dan string dari 200.000 angka. Setiap run adalah proses baru; angkanya median dari 15 run untuk Foundation-LLVM dan Blood, 7 run untuk Forge dan C.

Tiga hasil saya tandai sejak awal sebagai pengukuran standard library, bukan codegen: sort membandingkan algoritma sort bawaan masing-masing, hashmap membandingkan desain tabelnya, strings membandingkan cara membangun teks. Parloop juga tidak murni: ia mencampur jumlah task, thread pool, dan kemampuan vectorizer mengubah penjumlahan integer menjadi instruksi SIMD. Angka-angka itu tetap nyata bagi pemakai, tetapi penyebabnya bukan satu hal.

## Angkanya

| Workload | Foundation LLVM | Foundation Forge | Blood 0.0.30 |
|---|---:|---:|---:|
| loop 300M | 314,4 ms | 327,1 ms | 316,3 ms |
| sieve 50M | 83,8 ms | 87,8 ms | 77,2 ms |
| mandel 2000×1500 | 132,0 ms | 164,5 ms | 128,9 ms |
| matmul 448 | 74,3 ms | 95,1 ms | 61,2 ms |
| sort 1 juta | 49,3 ms | 63,5 ms | 52,5 ms |
| hashmap 1 juta | 19,8 ms | 30,7 ms | 25,9 ms |
| parloop 300M / 4 task | 80,2 ms | 159,7 ms | 24,6 ms |
| strings 200 ribu | 9,1 ms | 9,1 ms | 3,6 ms |

Komputasi serial seri. Geomean rasio waktu Blood terhadap Foundation-LLVM pada lima workload murni adalah 0,96 — selisih satu digit persen, dari compiler yang sama-sama melewati LLVM. Klaim vendor Foundation di situsnya (skor 100 lawan Rust 55 dan C 53 pada Foundation 1.3.0, Linux) menempatkannya di kelas yang sama dengan yang saya lihat lokal: native kelas C/Rust. Bukan dua kali lebih cepat dari semua orang.

Parloop adalah selisih terbesar dan paling mudah disalahartikan. Empat task Foundation melakukan tugasnya dengan benar: 80,2 ms adalah 3,9× lebih cepat daripada loop serialnya sendiri, hampir ideal untuk empat task. Blood menang karena dua hal menumpuk sekaligus: empat fork berjalan paralel *dan* loop di dalamnya ter-vectorize menjadi instruksi SIMD. Foundation tidak mem-vectorize akumulator integer itu dengan cara yang sama. Jadi 3,3× itu bukan "task Blood 3,3× lebih baik" — itu parallelism dikali vectorisasi, dan hanya separuhnya yang bisa diambil sebagai pelajaran concurrency.

Strings menunjukkan hal yang lebih sederhana. Blood selesai 3,6 ms karena `push_u64` menulis digit langsung ke buffer string. Foundation memanggil runtime builder-nya untuk setiap potongan dan memformat setiap angka menjadi string baru terlebih dahulu. 9,1 ms bukan kegagalan compiler; itu desain standard library yang membayar satu panggilan runtime per append kecil.

Hashmap adalah satu-satunya workload inti yang dimenangi Foundation dengan jelas. Tabel hash-nya berkelompok 16 slot dengan tag, dirancang persis untuk insert dan lookup massal. `Map` Blood mempertahankan urutan insertion — fitur yang saya pakai di dunia nyata — dan fitur itu dibayar di setiap insert.

Forge layak disebut terpisah karena profilnya ekstrem: build tercepat di tabel (82,2 ms, lihat bagian build), runtime paling lambat di hampir semua baris. Vendor sendiri menandainya eksperimental di macOS arm64. Untuk memeriksa kode dengan cepat Forge berguna. Untuk binary rilis yang performanya diklaim, LLVM-nya yang dipakai.

## Build, binary, dan memori

Build cold tercepat dan build ulang tercepat adalah dua bahasa yang berbeda.

| Build | Waktu median |
|---|---:|
| Foundation Forge, cold | 82,2 ms |
| Foundation C, cold | 235,0 ms |
| Foundation LLVM, cold | 249,0 ms |
| Foundation Forge + incremental-cache, build kedua | 139,7 ms |
| Blood, cold dengan store segar | 429,0 ms |
| Blood, build ulang output sama | 6,3 ms |

Foundation membangun dari file, tanpa cache secara default, dan Forge melakukannya dalam 82 ms untuk program ini. Incremental-cache LLVM-nya bahkan tidak berjalan di mesin saya — ia menuntut clang dan lld dengan versi yang sama, yang tidak disediakan Apple clang stok. Cache Forge pada program sekecil ini malah lebih lambat dari build cold-nya (139,7 ms lawan 82,2 ms); cache seperti itu baru masuk akal pada proyek yang jauh lebih besar.

Blood membangun dari store. Cold dengan store segar adalah yang paling lambat di tabel, 429 ms, karena seluruh isi program masuk ke store. Setelah itu, build ulang pada source yang tidak berubah selesai dalam 6,3 ms: tidak ada yang dikompilasi ulang. Harga model ini muncul di tempat lain — setiap kenaikan format store antar rilis menginvalidasi cache dan memaksa `blood load` ulang. Blood 0.0.29 menaikkan CACHE_FORMAT dari 47 ke 52, dan 0.0.30 menaikkan pin toolchain tertua yang masih diterima ke 0.0.30. Proyek saya yang ditulis untuk 0.0.26 langsung gagal di pin `package.lock` pada 0.0.30.

Ukuran binary membalik sekali lagi. Binary bench delapan workload: Foundation C 210.960 byte, LLVM 217.752 byte, Forge 222.264 byte, Blood 385.400 byte — runtime `PoolTasks` ikut ter-link ke dalamnya. Binary hello-only: Blood 118.968 byte, Foundation 149.840 byte. Startup proses baru hello-only: Blood 1,90 ms, Foundation 3,00 ms, median dari 30 run.

Memori runtime, peak RSS dalam MiB dari `/usr/bin/time -l`, tiga run per workload:

| Workload | Foundation LLVM | Blood 0.0.30 |
|---|---:|---:|
| hello / loop / mandel | 6,2 | 1,8 |
| sieve 50M | 30,6 | 26,3 |
| matmul 448 | 11,0 | 6,6 |
| sort 1 juta | 18,2 | 17,5 |
| hashmap 1 juta | 47,9 | 69,4 |
| parloop | 6,2 | 2,1 |
| strings | 9,5 | 4,3 |

Foundation membawa baseline sekitar 6,2 MiB bahkan untuk program yang tidak mengalokasi apa pun — kira-kira 3,4× baseline Blood. Itu konsisten dengan startup-nya yang lebih lambat. Pada workload yang didominasi data, selisihnya menyusut sampai hilang: sieve memakai array 25 MB dan sort memakai array 8 MB di kedua bahasa.

Hashmap kembali membalik: Blood 69,4 MiB lawan Foundation 47,9 MiB untuk satu juta kunci yang sama. Entry yang disimpan berurutan demi urutan insertion itu terlihat langsung di angka memori, bukan hanya di waktu.

Memori compiler saya ukur sekali per konfigurasi, jadi ini angka kasar: build bench Foundation sekitar 72 MiB peak RSS, build cold Blood sekitar 256 MiB, build ulang no-op Blood sekitar 14 MiB.

## Yang tidak bisa disimpulkan dari pengukuran ini

Satu mesin, satu sesi, delapan microbenchmark yang saya tulis untuk perbandingan ini. Tidak ada HTTP, tidak ada JSON, tidak ada file I/O, tidak ada alokasi pohon. Siapa pun yang memindahkan angka ini menjadi klaim "bahasa X lebih cepat" tanpa menyebut workload-nya sedang menipu.

Matmul memberi contoh kenapa. Build Blood sebelum workload parloop saya tambahkan terukur sekitar 30 ms untuk matmul yang sama; program finalnya stabil di 61,2 ms. Menambah kode `PoolTasks` mengubah keputusan optimizer di dalam satu fungsi raksasa. Angka di tabel adalah program final apa adanya — tetapi rasio matmul tunggal tidak cukup kuat untuk headline, dan saya tidak memakainya sebagai headline di atas.

Kedua bahasa juga bergerak terlalu cepat untuk hasil ini bertahan lama. Foundation merilis 1.7.8, 1.7.9, 1.7.10, dan 1.7.11 dalam rentang 30–31 Desember 2026. Blood 0.0.29 membawa 365 aturan migrasi, disusul 0.0.30 yang diff API publiknya nol. Angka di tulisan ini berlaku untuk Foundation 1.7.11 dan Blood 0.0.30 pada 1 Januari 2027, bukan untuk nama bahasanya selamanya.

Di luar angka, umur dan komunitasnya juga timpang dengan cara yang layak disebut apa adanya. Repository Blood dibuat 12 Desember 2026 dan sudah 33.811 star dengan 1.733 fork pada 1 Januari 2027 — itu viralitas tiga minggu, bukan bukti kualitas, tetapi ribuan orang jelas sedang membaca kodenya. Foundation dibuat Agustus 2026, berumur lebih tua, dengan 67 star dan satu maintainer yang terlihat jelas. Registry paket Foundation berisi 304 nama paket; katalog offline Blood 131 entri. Keduanya masih pre-1.0.

## Jadi saya pilih apa

Saya tetap di Blood untuk pekerjaan saya hari ini, dan alasannya bukan tabel runtime. Alasannya adalah segala sesuatu di sekeliling tabel itu: build ulang 6,3 ms yang membuat loop edit menjadi pendek, test deterministik lewat VM, katalog paket yang sudah terpakai di proyek-proyek saya, dan komunitas yang menjawab issue. Parloop 3,3× itu bonus nyata, tetapi bukan alasannya.

Foundation saya catat dengan serius untuk satu kelas masalah yang Blood tidak bisa jawab tanpa menulisnya sendiri: aplikasi yang struktur lifecycle-nya adalah inti masalahnya. State machine yang mustahil dilanggar, service graph yang harus lengkap sebelum program jalan, saga yang bisa digambar dari deklarasi — itu bukan fitur kosmetik, dan tidak ada padanannya di Blood. Hashmap dan registry publiknya juga nyata. Kalau proyek berikutnya saya adalah sistem order/payment yang lifecycle-nya rumit, Foundation adalah kandidat pertama yang saya uji lagi — dengan versi yang lebih baru dari pengukuran ini.

Komputasinya seri. Keputusan di antara keduanya bukan soal kecepatan, melainkan soal apa yang ingin kamu serahkan ke compiler: tabel transisi dan graf service-mu, atau build dan test deterministik-mu.
