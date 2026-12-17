---
title: "Go vs Rust: Perbedaan di Balik Binary, Memori, dan Concurrency"
description: "Go dan Rust sama-sama terkompilasi, tetapi compiler, pengelolaan memori, dan concurrency-nya berbeda jauh. Perbandingan ini menjelaskan perbedaan itu lewat contoh kode dan benchmark nyata."
category: "performance"
publishedAt: "2026-12-17"
readingTime: "9 menit baca"
---

*Sumber tulisan ini: ["Go vs Rust: What happens under the hood"](https://planetscale.com/blog/go-vs-rust) oleh Ahmed Darwich ([@AhmedDarwich](https://x.com/AhmedDarwich)) di PlanetScale, 16 Desember 2026. Tulisan ini adalah penulisan ulang dalam bahasa Indonesia; credit lengkap ada di akhir artikel.*

Dulu, kemudahan bagi programmer hampir selalu didahulukan. Abstraksi ditambah di mana-mana supaya kode terasa sederhana dan tim bisa bergerak cepat. Harga yang dibayar adalah pemakaian memori yang lebih besar dan eksekusi yang lebih lambat.

Keadaannya sekarang berubah. Banyak tim menulis ulang sistem produksi mereka dalam bahasa yang lebih dekat ke mesin, seperti Go dan Rust. Ada yang beralih dari Python, ada yang dari PHP, bahkan ada yang dari Ruby. Bun, misalnya, ditulis ulang dalam Rust.

![Kicauan Jarred Sumner yang mengumumkan "Rewriting Bun in Rust"](https://planetscale-images.imgix.net/assets/bun-rust-rewrite-tweet-BNCvZFhf.png?auto=compress%2Cformat)

*Gambar: screenshot kicauan Jarred Sumner tentang penulisan ulang Bun dalam Rust, seperti ditampilkan di artikel asli PlanetScale.*

Angka yang dilaporkan bukan angka kecil. Anthropic memindahkan Messages API-nya dari Python ke Rust. Hasilnya, CPU yang dibutuhkan untuk setiap request turun sekitar 70%, dan memori per request turun lebih dari 80%. Di benchmark [Laravel Cloud](https://laravel.com/blog/laravel-rust-benchmark), PHP menangani 97 request per detik. Versi Go mencapai 1.294 request per detik, dan versi Rust mencapai 1.774.

Perbaikan sebesar itu tidak muncul begitu saja. Ia berasal dari cara kedua bahasa mengompilasi kode, mengelola memori, dan menangani banyak pekerjaan sekaligus. Tiga hal itulah yang dibandingkan di sini.

## Titik awal yang sama: compiled dan statically typed

Sebagian besar selisih kecepatan itu datang dari dua hal yang dimiliki Go dan Rust bersama-sama: keduanya dikompilasi menjadi kode native, dan keduanya memakai tipe data statis.

### Kode native vs bahasa interpreted

Pada bahasa interpreted seperti Python, CPU tidak menjalankan source code secara langsung. Program Python pertama-tama mengubah kode berikut menjadi *bytecode*, yaitu sekumpulan instruksi perantara yang hanya dimengerti oleh virtual machine Python. Setelah itu, interpreter loop yang ditulis dalam C menjalankan bytecode tersebut.

```python
print("hello world")
```

Pada Go dan Rust, compiler mengubah source code menjadi instruksi mesin sebelum program dijalankan.

```go
package main

import "fmt"

func main() {
    fmt.Println("hello world")
}
```

Saat binary dijalankan, CPU langsung menjalankan instruksi itu dari memori.

Perbedaannya ada pada waktu penerjemahan. Bahasa terkompilasi membayar biayanya sekali saat build, lalu binary yang sama dapat dijalankan berkali-kali tanpa membayar biaya itu lagi. Bahasa interpreted membayar biaya tersebut setiap kali program dieksekusi.

### Tipe statis vs dinamis

Keuntungan kecepatan yang sama juga datang dari tipe data. Python, PHP, dan Ruby memakai tipe dinamis, artinya sebuah variabel tidak memiliki tipe yang tetap.

Perhatikan baris sederhana ini: `user.age + 1`.

Karena `user.age` bisa berisi apa saja, runtime harus memeriksa nilai itu setiap kali baris tersebut berjalan. Runtime memeriksa tipe di kedua sisi, menentukan arti tanda `+`, membuka nilai mentahnya, menjumlahkannya, lalu membungkus hasilnya dalam objek baru. Semua itu adalah pekerjaan tambahan yang dilakukan berulang kali.

Go dan Rust bekerja berbeda karena keduanya statically typed. Kamu mendeklarasikan `age` sebagai integer pada struct `User`. Sejak build time, compiler mengetahui tipenya dan offset byte-nya yang tepat di dalam struct. Saat program berjalan, CPU cukup memuat integer tersebut dan menjalankan satu instruksi `ADD`.

<iframe class="ps-anim" src="/ps-iframe.html#cpu-execution-race" title="Animasi PlanetScale: eksekusi user.age + 1 di Python versus Go dan Rust" loading="lazy"></iframe>

Ada keuntungan lain dari cara struct tersimpan di memori dan cara CPU memakai cache, tetapi keuntungan utamanya di sini sederhana: pekerjaan pemeriksaan yang terus diulang pada bahasa dinamis tidak perlu dilakukan lagi.

## Apa yang dimasukkan compiler ke dalam binary

Meski sama-sama terkompilasi, binary Go dan Rust tidak berperilaku sama. Perbedaannya terlihat jelas dari waktu build Laravel yang disebutkan tadi: cold build Laravel Go selesai dalam 1 menit 4 detik, sedangkan Laravel Rust membutuhkan 3 menit 1 detik.

<iframe class="ps-anim" src="/ps-iframe.html#cold-build-race" title="Animasi PlanetScale: cold build Laravel di Go dan Rust" loading="lazy"></iframe>

Rust melakukan jauh lebih banyak pekerjaan di awal. Compiler-nya menjalankan pemeriksaan keamanan dan optimasi berat sebelum menghasilkan binary. Go melewatkan sebagian besar pekerjaan itu supaya build tetap cepat.

Di Rust, `rustc` lebih dulu memeriksa tipe dan aturan memori lewat borrow checker. Karena semua penggunaan memori heap sudah diperiksa di awal, compiler dapat menyisipkan kode pembersih memori langsung ke dalam executable. Dari sinilah Rust membebaskan memori tanpa garbage collector.

Setelah itu, Rust menyerahkan pekerjaannya kepada LLVM, sebuah optimizer compiler yang juga digunakan oleh C++ dan Swift. LLVM menjalankan banyak putaran optimasi, termasuk meng-inline-kan fungsi, menghapus kode yang tidak terpakai, dan menyetel loop. Setelah selesai, LLVM mengubah hasilnya menjadi kode mesin.

Biaya LLVM itu mudah dilihat sendiri. Jalankan `cargo check` pada proyek Rust. Perintah itu menyelesaikan semua pemeriksaan tipe dan borrow, tetapi melewatkan optimasi LLVM sepenuhnya, sehingga selesai jauh lebih cepat daripada `cargo build`.

Rust juga tidak menyertakan runtime. Binary-nya polos. Karena itu Rust dapat dikompilasi menjadi shared library dan langsung dipakai dari program C seperti Postgres. Framework [pgrx](https://github.com/pgcentralfoundation/pgrx) adalah contohnya.

Go dibangun sebaliknya, dengan fokus pada kecepatan build. Ia tidak memakai LLVM, melainkan compiler-nya sendiri, `cmd/compile`. Grammar-nya juga kecil, sehingga parsing dapat berjalan cepat. Go tetap meng-inline-kan fungsi kecil dan menghapus kode yang tidak terpakai, tetapi melewatkan putaran optimasi yang lebih lambat dan lebih berat milik LLVM. Dave Cheney menulis penjelasan yang bagus tentang cara Go memutuskan fungsi mana yang boleh di-inline, dalam tulisannya tentang [mid-stack inlining di Go](https://dave.cheney.net/2020/05/02/mid-stack-inlining-in-go).

Go juga tidak memiliki borrow checker. Sebaliknya, Go membebaskan memori saat runtime dengan garbage collector yang terhubung ke dalam setiap binary Go.

Runtime Go juga menjadwalkan goroutine ke thread sistem operasi dan menangani signal proses. Itu bekerja dengan baik ketika Go memegang prosesnya sendiri. Pola ini menjadi masalah ketika program lain yang memegang proses. Postgres, misalnya, membuat proses baru untuk setiap koneksi lewat `fork()`. `fork()` hanya menyalin thread yang memanggilnya, sehingga thread-thread latar milik Go runtime tidak ikut tersalin. Hasil salinannya memiliki runtime yang rusak.

Go memang dapat dibangun sebagai C library dengan `-buildmode=c-shared`. Namun cara itu menyalakan seluruh Go runtime di dalam proses host, dan setiap panggilan dari C ke Go harus menyeberangi batas itu. Biayanya besar.

## Cara keduanya mengelola memori

Sebelum melihat perbedaan borrow checker dan garbage collector, ada baiknya mengingat dua tempat utama data program berada.

Stack adalah area berukuran tetap untuk menyimpan variabel lokal dari sebuah fungsi. Data didorong masuk dengan menggeser sebuah pointer. Ketika fungsi selesai, frame stack-nya dilepas dan memorinya bebas kembali.

Heap dipakai untuk data yang ukurannya dapat berubah saat runtime atau harus hidup lebih lama daripada fungsi yang menciptakannya. Heap memerlukan allocator, dan sesuatu harus membebaskannya kembali.

Go dan Rust sama-sama memakai stack dan heap. Perbedaannya adalah kapan memori heap diputuskan boleh dibebaskan.

### Rust: satu pemilik untuk setiap nilai

Perhatikan contoh Rust berikut.

```rust
fn leaves<'a>() -> &'a String {
    let s = String::from("hi");
    &s
}
```

Fungsi ini membuat string lokal bernama `s`, lalu mencoba mengembalikan referensi ke string tersebut kepada pemanggilnya.

Rust tidak memiliki garbage collector. Compiler harus menentukan di titik mana setiap bagian memori heap dapat dibebaskan dan menyisipkan kode pembersihnya sendiri. Di sinilah konsep ownership mulai berlaku. Setiap nilai di Rust memiliki tepat satu pemilik: variabel yang menampungnya.

Pada fungsi `leaves`, `s` adalah pemilik teks `"hi"`. Variabel `String` sendiri hanya berupa header kecil di stack — pointer, panjang, dan kapasitas — yang menunjuk ke teks di heap. Ketika `leaves` selesai, Rust menjalankan kode pembersih milik `s`. Kode itu membebaskan teks `"hi"` di heap.

Mungkin kamu bertanya, bukankah kamu hanya ingin fungsi lain membaca data ini, bukan membebaskannya? Untuk itu Rust menyediakan konsep borrow. Borrow seperti meminjam alamat sebuah variabel tanpa mengambil kepemilikannya. Dalam bahasa seperti C, pinjaman seperti ini berbahaya karena referensinya dapat menunjuk ke memori yang sudah dibebaskan. Masalah itu disebut dangling pointer.

Rust membuat dangling pointer tidak mungkin lolos build. Jika kamu mencoba mengompilasi `leaves`, `rustc` akan menolaknya.

```
error[E0515]: cannot return reference to local variable `s`
```

`s` dibebaskan ketika `leaves` selesai berjalan. `&s` berarti memberikan dangling pointer kepada pemanggil.

### Go: escape analysis dan garbage collector

Versi Go dari fungsi yang sama justru dapat dikompilasi dan berjalan.

```go
func leaves() *string {
    s := "hi"
    return &s
}
```

Penyebabnya adalah escape analysis. Saat compile time, Go memeriksa apakah alamat sebuah variabel keluar dari fungsi yang menciptakannya. Jika alamat itu tetap berada di dalam fungsi, variabel tersebut disimpan di stack. Jika alamatnya keluar, seperti `&s`, Go memindahkan variabel itu ke heap.

Keputusan itu dapat dilihat sendiri. Jalankan `go build -gcflags=-m`. Untuk `leaves`, compiler akan mencetak `moved to heap: s`.

Garbage collector Go kemudian membersihkan memori itu secara otomatis. Mekanismenya disebut concurrent mark-and-sweep. Pertama, GC membekukan kode aplikasi sebentar untuk mulai melacak perubahan pointer saat kode berjalan. Pembekuan ini biasanya berlangsung kurang dari satu milidetik. Setelah itu aplikasi dijalankan lagi, sementara GC memindai stack dan variabel global di background dan mengikuti setiap pointer. Dari pemindaian itu GC mengetahui objek heap mana yang masih hidup. Setelah selesai, GC membekukan aplikasi lagi sebentar untuk menyelesaikan marking, lalu menyapu semua yang tidak ditandai.

Menjalankan proses itu terus-menerus akan membakar CPU. Karena itu Go sengaja membiarkan sampah menumpuk. Secara default, heap dibiarkan tumbuh sampai sekitar dua kali ukuran memori yang masih hidup. Batas itu dapat diubah saat runtime dengan `GOGC`. Di sinilah Go menukar RAM dengan penggunaan CPU yang lebih rendah.

Discord merasakan harga itu ketika [berpindah dari Go 1.9.2 ke Rust](https://discord.com/blog/why-discord-is-switching-from-go-to-rust) pada tahun 2020. Layanan Read States mereka menyimpan cache besar di memori, berisi jutaan entri yang mencatat kanal dan pesan apa yang sudah dibaca setiap pengguna. Setiap dua menit, latency dan penggunaan CPU melonjak seperti jam. Penyebabnya adalah jaring pengaman bawaan garbage collector Go. Sekalipun heap belum dua kali lipat, Go tetap memaksa satu siklus pengumpulan sampah setiap dua menit. Itu berarti memindai kembali semua pointer cache yang masih hidup, berulang kali. Lonjakan latency dan CPU itu mudah dipahami setelah mengetahui penyebabnya.

Tanpa cache raksasa pun hal yang sama dapat terjadi. Jika sebuah aplikasi mengalokasikan memori cukup cepat, Go akan menghentikan sementara kode aplikasi agar garbage collector dapat menandai memori sebelum alokasi berikutnya dilakukan.

<iframe class="ps-anim" src="/ps-iframe.html#memory-heartbeat" title="Animasi PlanetScale: penggunaan memori dan latency request di Rust dan Go" loading="lazy"></iframe>

Itulah perbedaan intinya. Rust membuatmu membayar di awal, saat compile time, dan memastikan setiap referensi terbukti aman. Go tidak mempersoalkannya di awal, tetapi kamu membayarnya belakangan dalam bentuk RAM ekstra dan lonjakan latency sesekali.

## Cara keduanya menangani concurrency

Pola yang sama terlihat lagi pada concurrency. Concurrency berarti program dapat mengerjakan banyak hal sekaligus. Contoh yang paling mudah adalah web server yang menangani ribuan koneksi. Jika setiap koneksi dikerjakan satu per satu, server akan sangat lambat karena setiap koneksi harus menunggu koneksi sebelumnya selesai.

Bagian yang sulit muncul ketika banyak tugas itu berbagi memori. Dua tugas atau lebih yang mengakses memori yang sama pada saat bersamaan, dengan minimal satu tugas menulis, tanpa koordinasi, disebut data race. Data race dapat menyebabkan state yang rusak atau program crash.

Karena itu, setiap bahasa harus menyelesaikan dua masalah. Pertama, bagaimana menjalankan ribuan, bahkan jutaan, tugas sekaligus. Kedua, bagaimana melakukannya tanpa mengizinkan data race.

### Rust: thread OS yang berat, lalu Tokio

Program biasanya menjalankan pekerjaan konkuren pada thread sistem operasi. Thread ini dibuat dan dikelola oleh kernel sistem operasi. Thread tersebut tidak ringan. Masing-masing biasanya memesan stack sebesar 1 MB sampai 8 MB, dan pergantian antar-thread memerlukan campur tangan kernel. Untuk beberapa thread, ini tidak masalah. Dalam skala besar, thread OS dapat memesan banyak gigabita memori dan membanjiri sistem operasi dengan overhead.

Rust tidak memiliki runtime. Secara default, Rust memakai thread OS.

```rust
for i in 0..10_000 {
    std::thread::spawn(move || {
        handle(User { age: i });
    });
}
```

Contoh ini membuat 10.000 thread yang masing-masing menangani sebuah `User`. `std::thread::spawn` secara default memakai stack 2 MB untuk setiap thread. Untuk 10.000 thread, kamu meminta sistem operasi memesan 20 GB ruang stack virtual. Kamu juga sebenarnya tidak akan berhasil melakukannya, karena kamu akan menabrak batas thread sistem operasi. Untuk satu proses, batas itu biasanya hanya beberapa ribu sampai puluhan ribu.

Untuk pekerjaan konkuren, program Rust biasanya memakai library runtime async eksternal seperti Tokio. Tokio menjadwalkan task `async/await` ke sejumlah kecil thread OS dengan biaya hanya beberapa ratus byte untuk setiap task. Ruang stack tidak kelebihan beban dan biaya pergantian tugas jauh lebih murah. Namun kamu tetap harus mengelola `async/await` sendiri.

<iframe class="ps-anim" src="/ps-iframe.html#concurrency-scale" title="Animasi PlanetScale: OS thread versus goroutine dalam skala besar" loading="lazy"></iframe>

Bagaimanapun caranya, baik memakai thread OS maupun Tokio, kamu tetap harus memperhatikan kemungkinan data race.

Berikut adalah dua thread yang mencoba menaikkan `user.age` pada saat yang sama.

```rust
let mut user = User { age: 20 };
std::thread::scope(|s| {
    s.spawn(|| user.age += 1);
    s.spawn(|| user.age += 1);
});
```

`rustc` langsung menolak membangun kode ini.

```
error[E0499]: cannot borrow `user.age` as mutable more than once at a time
```

Borrow checker Rust hanya mengizinkan banyak pembaca atau satu penulis dalam satu waktu. Contoh di atas memiliki dua penulis. Rust memaksamu membungkus nilai itu dengan `Mutex`, yaitu kunci yang hanya mengizinkan satu thread mengakses `user` pada satu waktu.

`std::thread::scope` hanya menjamin kedua thread selesai sebelum blok berakhir.

Rust adalah salah satu dari sedikit bahasa yang mengubah data race menjadi error compile, bukan bug runtime.

### Go: goroutine yang ringan, race yang dibiarkan lolos

Go memiliki scheduler. Kamu tidak memerlukan `async/await`, dan kamu juga tidak memerlukan library eksternal.

```go
for i := 0; i < 10_000; i++ {
    go handle(User{Age: i})
}
```

Ini adalah contoh yang sama dalam Go. Kata kunci `go` di depan panggilan fungsi membuat sebuah goroutine. Goroutine adalah tugas yang jauh lebih ringan daripada thread OS dan dikelola oleh Go runtime. Goroutine mulai dengan stack 2 KB dan dapat tumbuh atau menyusut sesuai kebutuhan. Jumlah stack itu jauh lebih kecil daripada thread OS di Rust. Scheduler Go kemudian memetakan semua goroutine itu ke sejumlah kecil thread OS sehingga overhead pergantian tidak menjadi besar.

Menjalankan ribuan tugas konkuren dengan cara ini terasa sepele di Go. Sekarang lihat bagaimana Go menangani kemungkinan data race.

```go
user := User{Age: 20}
go func() { user.Age++ }()
go func() { user.Age++ }()
```

Kedua goroutine berlomba menulis `user.Age` pada saat yang sama. Go akan mengompilasi dan menjalankan kode ini. Go tidak menghentikanmu membuat data race. Satu-satunya cara menemukannya adalah saat kode itu berjalan, yang sulit karena data race terkenal sulit diidentifikasi, atau dengan pengujian memakai race detector runtime Go melalui `go run -race` atau `go test -race`. Untuk memperbaikinya, kamu menambahkan `sync.Mutex` dan menguncinya.

<iframe class="ps-anim" src="/ps-iframe.html#data-race-collision" title="Animasi PlanetScale: Rust menolak increment konkuren saat compile; Go dapat kehilangan update saat runtime" loading="lazy"></iframe>

Dalam program nyata, kamu akan memakai `sync.WaitGroup` untuk menunggu kedua goroutine selesai sebelum melanjutkan. Fungsinya setara dengan `std::thread::scope` di Rust, meskipun tidak diperlukan untuk contoh ini.

Ini adalah filosofi yang sama seperti pada perbedaan memori. Rust menangkap masalah ini dan membuatmu menanganinya sebelum kode dapat dikompilasi. Go membiarkanmu bergerak cepat dan menyerahkan data race kepadamu untuk ditemukan dalam pengujian. Saran praktisnya: jangan menunggu menemukannya di produksi.

## Kapan memilih yang mana

Tidak ada bahasa yang selalu menang. Masing-masing memiliki tujuan yang berbeda dan sebaiknya dipakai sesuai masalah yang dihadapi.

Pakai Rust ketika kamu memerlukan latency p99 yang ketat atau memiliki batas RAM yang sempit. Rust cocok untuk workload CPU yang berat, atau ketika kode perlu disematkan di dalam program C seperti Postgres. Build yang lebih lambat dan waktu yang habis di compile time menjadi masuk akal untuk kebutuhan itu.

Pakai Go untuk network service, API, CLI, proxy, dan sistem terdistribusi. Concurrency yang mudah dan build yang cepat sepadan dengan keharusan menyediakan ruang RAM ekstra.

Di PlanetScale sendiri, keduanya dipakai. [Neki](https://planetscale.com/blog/announcing-neki) dan [Vitess](https://vitess.io/) ditulis dalam Go. [TIN](https://planetscale.com/blog/introducing-tin), ekstensi pencarian teks penuh untuk Postgres, dan padanannya yang open-source, [Lead](https://planetscale.com/blog/introducing-lead), ditulis dalam Rust. PlanetScale juga memiliki layanan yang ditulis dalam Zig, tetapi itu cerita untuk lain waktu.

Yang lebih penting adalah memahami bahwa kesederhanaan dan abstraksi di dalam kode tidak lagi menjadi keharusan mutlak. Kejar performa. Kejar pengoptimalan. Gunakan alat yang paling sesuai untuk pekerjaan yang dihadapi.

## Credit dan sumber

- **Teks asli:** ["Go vs Rust: What happens under the hood"](https://planetscale.com/blog/go-vs-rust) oleh [Ahmed Darwich](https://planetscale.com/blog/author/ahmed) ([@AhmedDarwich](https://x.com/AhmedDarwich)) di PlanetScale, 16 Desember 2026. Tulisan ini adalah penulisan ulang dalam bahasa Indonesia dari artikel tersebut.
- **Gambar:** screenshot kicauan Jarred Sumner tentang penulisan ulang Bun dalam Rust, sebagaimana ditampilkan di artikel asli PlanetScale. Gambar dihosting di CDN PlanetScale dan ditampilkan dengan credit; sumbernya adalah [artikel asli](https://planetscale.com/blog/go-vs-rust).
- **Animasi:** kelima animasi interaktif di tulisan ini (eksekusi `user.age + 1`, cold build Laravel, memori dan latency, skala OS thread vs goroutine, dan tabrakan data race) adalah animasi asli dari artikel PlanetScale di atas. Karena halaman iframe di domain PlanetScale memasang `X-Frame-Options: SAMEORIGIN` sehingga tidak dapat ditanam langsung dari situs lain, script iframe dan asetnya diunduh dari CDN PlanetScale lalu disajikan dari domain ini (`/ps-iframe.html` dan `/assets/iframe/`), sehingga dapat ditanam secara same-origin. Desain dan kode animasi sepenuhnya milik PlanetScale; halaman aslinya ada di [planetscale.com/blog/go-vs-rust](https://planetscale.com/blog/go-vs-rust).
- **Sumber data yang dikutip artikel asli:** [Anthropic — Migrating the Messages API from Python to Rust](https://www.anthropic.com/research/migrating-api-to-rust), [benchmark Laravel Cloud](https://laravel.com/blog/laravel-rust-benchmark), dan [Discord — Why Discord is switching from Go to Rust](https://discord.com/blog/why-discord-is-switching-from-go-to-rust). Penjelasan inlining Go merujuk tulisan [Dave Cheney](https://dave.cheney.net/2020/05/02/mid-stack-inlining-in-go), dan contoh embedding Rust di Postgres merujuk [pgrx](https://github.com/pgcentralfoundation/pgrx).
