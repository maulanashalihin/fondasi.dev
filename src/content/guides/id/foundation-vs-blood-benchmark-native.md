---
title: "Blood Punya Lawan Serius Bernama Foundation"
description: "Foundation lahir terinspirasi Go, lalu menjadi bahasa sendiri dengan state machine dan dependency injection sebagai konstruksi bahasa. Blood lahir terinspirasi Rust, lalu mengambil jalannya sendiri lewat model store dan capability. Keduanya bertemu pada benchmark yang sama — siapa pemenangnya?"
category: "performance"
publishedAt: "2027-01-01"
readingTime: "9 menit baca"
relatedProject: "fondasi-blood"
---

Foundation dan Blood sama-sama bahasa native tanpa garbage collector. Keduanya memeriksa ownership saat kompilasi, memakai string 24 byte dengan penyimpanan inline untuk teks pendek, dan menghentikan program saat terjadi overflow integer. Foundation adalah bahasa dari Mirko Brombin, berawal dari framework Go untuk routing, auth, dan dependency injection. Blood adalah bahasa dari proyek anomalyco dengan model store dan capability effect.

Pengukuran di tulisan ini memakai Foundation 1.7.11 dan Blood 0.0.30 pada Apple M4, macOS 27.0 arm64, 1 Januari 2027. Versi situs Foundation yang diukur adalah [lang.foundation](https://lang.foundation/); source compiler-nya di [github.com/mirkobrombin/foundation-lang](https://github.com/mirkobrombin/foundation-lang), sedangkan Blood di [github.com/anomalyco/blood](https://github.com/anomalyco/blood).

## Perbedaan yang terlihat di kode

Foundation menambahkan konstruksi bahasa untuk struktur aplikasi. State machine ditulis sebagai deklarasi transisi:

```foundation
state_machine Order {
    state Draft
    state Submitted
    state Paid(receipt i32)

    on Submit from Draft to Submitted
    on Pay(receipt i32) from Submitted to Paid(receipt)
}
```

Memanggil `Pay` saat order masih `Draft` menghasilkan error transisi yang wajib ditangani pemanggil. Compiler juga dapat menggambar tabel transisi ini menjadi diagram lewat `foundationc emit-fsm`.

Blood tidak mempunyai deklarasi state machine. Transisi yang sama ditulis manual sebagai fungsi yang mengembalikan `Result`:

```blood
pub fn pay(o: Order) -> Result<Order, str> {
    match o {
        Order.Submitted => .Ok(Order.Paid { receipt: 42 }),
        _ => .Err("invalid transition"),
    }
}
```

Hasil runtime-nya sama: transisi salah ditolak. Perbedaannya ada pada jaminan. Di Foundation tabel transisi adalah bagian dari bahasa dan diperiksa compiler. Di Blood tabel itu adalah logika program yang harus ditulis dan dirawat sendiri.

Perbedaan serupa terlihat pada dependency injection. Foundation memeriksa service graph saat kompilasi: meminta `String` lewat `@web.Inject()` tanpa provider menghasilkan error sebelum program jalan. Blood memeriksa capability lewat `needs` dan `provide`, misalnya `std.sys.Host` dan `std.tasks.PoolTasks`, tetapi komposisi service aplikasi tetap ditulis manual.

Ownership di kedua bahasa sama-sama ketat, termasuk pesan error yang menunjuk barisnya:

```
error[FDN2065]: use of moved binding message
```

```
[access] rejected use_after_move: use of moved value `s`
```

Overflow juga ditolak runtime di kedua bahasa, bukan dibungkus diam-diam menjadi nilai kecil. Bedanya ada pada jalan keluar: Blood menyediakan `@overflow(wrap)` per fungsi, Foundation menyediakan operasi wrap manual di `std.bits`.

## Cara benchmark dijalankan

Program yang sama ditulis dua kali, sekali dalam Foundation dan sekali dalam Blood. Algoritma, urutan loop, dan aritmetika dibuat identik, lalu kedua program diverifikasi mencetak checksum yang sama untuk setiap workload. Workload-nya adalah loop LCG 300 juta iterasi, sieve Eratosthenes sampai 50 juta, Mandelbrot 2000×1500, perkalian matriks 448×448, sort 1 juta integer acak, hash map 1 juta kunci, loop yang dibagi ke empat task, dan pembangunan string dari 200.000 angka.

Setiap run adalah proses baru. Waktu yang dilaporkan adalah median dari 15 run untuk Foundation backend LLVM dan Blood, serta 7 run untuk Foundation backend Forge dan C. Median adalah nilai tengah dari semua run.

Ada tiga workload yang mengukur pilihan standard library, bukan hanya codegen: sort memperbandingan algoritma sort bawaan kedua bahasa, hashmap memperbandingkan desain tabelnya, dan strings memperbandingkan cara kedua bahasa membangun teks. Workload parloop mencampur jumlah task, thread pool, dan kemampuan vectorizer mengasosiasikan penjumlahan integer.

## Hasil runtime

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

`ms` adalah milidetik. Backend C Foundation menghasilkan angka yang dekat dengan LLVM pada workload yang sama, jadi tabel ini menampilkan LLVM sebagai wakil backend rilisnya.

Komputasi serial seri. Loop praktis sama, Mandelbrot praktis sama, sieve dan matmul sedikit berpihak ke Blood, sort sedikit berpihak ke Foundation. Geomean rasio waktu Blood terhadap Foundation LLVM pada lima workload komputasi murni adalah 0,96. Kedua compiler sama-sama melewati LLVM, dan hasilnya berada di kelas yang sama.

Dua workload tidak seri. Parloop Blood selesai 24,6 ms lawan 80,2 ms di Foundation. Empat task Foundation mencapai sekitar 3,9× lebih cepat daripada loop serialnya sendiri, hampir ideal untuk empat task. Loop di dalam task Blood juga ter-vectorize oleh compiler, sehingga parallelism dan SIMD menumpuk. Strings Blood selesai 3,6 ms lawan 9,1 ms: Blood menulis digit langsung ke buffer string, Foundation memanggil runtime builder miliknya untuk setiap potongan, ditambah format angka per iterasi.

Hashmap berpihak ke Foundation, 19,8 ms lawan 25,9 ms. Foundation memakai tabel hash berkelompok 16 slot dengan tag cepat. `Map` Blood mempertahankan urutan insertion, dan urutan itu dibayar dengan kerja tambahan saat insert dan lookup.

Forge adalah backend tercepat untuk dibangun dan paling lambat untuk dijalankan di pengukuran ini. Mandelbrot Forge 164,5 ms lawan LLVM-nya sendiri 132,0 ms. Parloop Forge 159,7 ms, dua kali lebih lambat dari parloop LLVM. Vendor sendiri menandai Forge di macOS arm64 sebagai eksperimental.

Situs Foundation mengklaim skor agregat 100 untuk Foundation 1.3.0 pada mesin Linux lawan Rust 55, C 53, dan Go 30, dengan source benchmark terbuka per workload di halaman [benchmark](https://lang.foundation/benchmark/). Pengukuran lokal di sini menempatkan Foundation di kelas native C/Rust, yang konsisten dengan klaim itu untuk workload komputasi. Klaim agregat vendor tidak direproduksi di tulisan ini karena versi, mesin, dan workload-nya berbeda.

## Build time, ukuran binary, dan startup

Build diukur pada program bench yang sama. Foundation dibangun tanpa cache, output dihapus sebelum setiap build. Blood cold diukur dengan store segar lewat flag `--db`; build ulang diukur pada output yang sama tanpa perubahan source.

| Build | Waktu median |
|---|---:|
| Foundation Forge, cold | 82,2 ms |
| Foundation C, cold | 235,0 ms |
| Foundation LLVM, cold | 249,0 ms |
| Foundation Forge + incremental-cache, build kedua | 139,7 ms |
| Blood, cold dengan store segar | 429,0 ms |
| Blood, build ulang output sama | 6,3 ms |

Build cold tercepat adalah Forge. Build ulang tercepat adalah Blood, karena store yang content-addressed membuktikan tidak ada yang berubah dan melewatkan kompilasi. Incremental-cache LLVM Foundation membutuhkan clang dan lld dengan versi yang sama; dengan Apple clang stok pada mesin uji, build itu gagal dan hanya jalurnya yang memakai Forge yang berjalan. Pada program sekecil ini cache Forge justru lebih lambat daripada build cold tanpa cache, 139,7 ms lawan 82,2 ms.

Ukuran binary program bench berbanding terbalik dengan ukuran ikon hello. Binary bench berisi delapan workload dan runtime task: Foundation C 210.960 byte, LLVM 217.752 byte, Forge 222.264 byte, Blood 385.400 byte karena runtime `PoolTasks` ikut ter-link. Binary hello-only terbalik: Blood 118.968 byte, Foundation 149.840 byte.

Startup proses baru untuk hello-only adalah 1,90 ms untuk Blood dan 3,00 ms untuk Foundation, median dari 30 run. Compiler-nya sendiri juga berbeda ukuran: `blood` 41 MiB, `foundationc` 119 MiB. Total SDK Foundation di disk 307 MiB termasuk `foundation-ls` sebesar 102 MB; toolchain Blood 222 MiB termasuk std-store binernya.

## Memori runtime

Memori diukur dengan `/usr/bin/time -l` pada binary bench. Kolom di bawah adalah peak RSS, yaitu memori resident terbesar selama proses berjalan, dalam MiB. Tiga run per workload menghasilkan angka yang sama persis, karena alokasi programnya deterministik.

| Workload | Foundation LLVM | Blood 0.0.30 |
|---|---:|---:|
| hello / loop / mandel | 6,2 | 1,8 |
| sieve 50M | 30,6 | 26,3 |
| matmul 448 | 11,0 | 6,6 |
| sort 1 juta | 18,2 | 17,5 |
| hashmap 1 juta | 47,9 | 69,4 |
| parloop | 6,2 | 2,1 |
| strings | 9,5 | 4,3 |

Baseline Foundation sekitar 6,2 MiB bahkan untuk program tanpa alokasi, kira-kira 3,4× baseline Blood sebesar 1,8 MiB. Selisih baseline itu konsisten dengan startup yang lebih lambat dan binary hello yang lebih besar. Pada workload yang didominasi data, selisih menyempit: sieve memakai array 25 MB di kedua bahasa, sort memakai array 8 MB di kedua bahasa.

Hashmap adalah pengecualian yang bergerak ke arah sebaliknya. Blood mencapai 69,4 MiB lawan 47,9 MiB di Foundation untuk 1 juta kunci yang sama, sekitar 45% lebih besar. Penyimpanan entry yang berurutan untuk mempertahankan urutan insertion adalah penyebab yang terlihat dari desainnya.

Memori compiler diukur sekali per konfigurasi, jadi angka ini kasar dibanding tabel runtime di atas. Build bench Foundation memakai peak RSS sekitar 72 MiB untuk backend LLVM maupun Forge. Build cold Blood dengan store segar memakai peak RSS sekitar 256 MiB; build ulang no-op turun ke sekitar 14 MiB.

## Batas hasil ini

Pengukuran ini satu mesin, satu sesi, dan delapan microbenchmark yang ditulis khusus untuk perbandingan ini. Tidak ada HTTP, tidak ada parsing JSON, tidak ada file I/O, dan tidak ada alokasi struktur data rekursif. Tiga workload mengukur standard library, jadi hasil sort, hashmap, dan strings tidak bisa dipindahkan menjadi klaim codegen.

Matmul menunjukkan batas program satu file yang besar. Build Blood sebelum workload parloop ditambahkan terukur sekitar 30 ms untuk matmul yang sama; program final terukur 61,2 ms secara stabil. Tambahan kode `PoolTasks` mengubah keputusan optimizer di dalam satu fungsi raksasa. Angka matmul di tabel adalah program final apa adanya, tetapi rasio tunggal itu tidak cukup kuat untuk menjadi headline.

Foundation dan Blood sama-sama bergerak cepat. Foundation merilis 1.7.8 sampai 1.7.11 dalam dua hari di akhir Desember 2026. Blood 0.0.29 membawa 365 aturan migrasi, lalu 0.0.30 menaikkan `OLDEST_CHECKOUT_PIN` sehingga pin toolchain lama tidak lagi diterima otomatis. Hasil di tulisan ini berlaku untuk versi yang diukur, bukan untuk nama bahasanya secara umum.

Ukuran komunitas pada 1 Januari 2027 juga timpang: repository Blood berumur tiga minggu dengan 33.811 star dan 1.733 fork, repository Foundation berumur sejak Agustus 2026 dengan 67 star dan satu maintainer yang terlihat. Registry paket Foundation berisi 304 nama paket yang dihitung dari katalog GitHub-nya; katalog offline Blood berisi 131 entri. Angka star yang berumur tiga minggu lebih banyak membuktikan viralitas daripada kualitas, tetapi jumlah fork tetap berarti lebih banyak orang yang membaca dan mencoba kode tersebut.

## Memilih di antara keduanya

Untuk komputasi serial, pilihan bahasa tidak ditentukan oleh kecepatan. Loop, sieve, Mandelbrot, dan sort berada dalam selisih satu digit persen. Yang menentukan adalah bentuk program yang kamu tulis setiap hari.

Pilih Foundation bila struktur aplikasi adalah masalah utamanya: lifecycle state yang tidak boleh dilanggar, service graph yang harus lengkap saat kompilasi, atau pipeline dan saga yang perlu digambar langsung dari deklarasi. Hashmap-nya juga lebih hemat waktu dan memori pada pengukuran ini, dan registry publiknya lebih besar.

Pilih Blood bila iterasi harian dan ekosistem yang sudah ada adalah masalah utamanya: build ulang 6,3 ms lewat store, test deterministik lewat VM dengan clock virtual, parloop yang menumpuk SIMD dengan fork, dan katalog paket offline yang sudah dipakai fondasi-blood. Baseline memorinya juga lebih kecil untuk program yang tidak didominasi data.

Kedua bahasa masih pre-1.0 dan semantiknya bergerak antar rilis kecil. Kunci versi toolchain di lockfile adalah bagian dari keputusan itu, bahasa mana pun yang dipilih.
