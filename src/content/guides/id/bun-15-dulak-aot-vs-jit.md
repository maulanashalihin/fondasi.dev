---
title: "Bun 1.5, Dulak, JIT, dan AOT: Hasil Uji Deploy Langsung"
description: "Bun 1.5 membawa compiler AOT, encoder Brotli/gzip baru, dan bun check incremental. Artikel ini mengukur dampaknya di Dulak, menguji deploy binary ke VPS tanpa Bun, dan menjelaskan kenapa default deployment tetap JIT."
category: "architecture"
publishedAt: "2026-12-20"
readingTime: "8 menit baca"
relatedProject: "dulak"
---

Bun 1.5 menambahkan ahead-of-time (AOT) compiler: `bun compile` mengubah TypeScript dan JavaScript menjadi machine code saat build, bukan saat proses pertama kali menjalankan kode panasnya. Rilis yang sama juga membawa type checker bawaan yang lebih baru, encoder kompresi Rust, dan perbaikan besar pada beban idle server.

[dulak](https://github.com/maulanashalihin/dulak) adalah boilerplate full-stack yang seluruh runtime-nya berjalan di Bun: Hono, `bun:sqlite`, Inertia dengan SSR in-process, dan test runner `bun:test`. Karena itu Bun 1.5 bukan sekadar upgrade versi untuk Dulak. Ia mengubah tiga hal sekaligus: cara aplikasi dikompresi, cara migrasi dibaca, dan cara aplikasi dapat dideploy sebagai binary.

Artikel ini berdasarkan tiga pengujian langsung: benchmark lokal di Apple silicon, typecheck dan test suite di repositori, dan deploy AOT ke VPS Ubuntu x86_64 yang sama sekali tidak memiliki Bun terpasang.

## JIT dan AOT mengompilasi pada waktu yang berbeda

Mode normal Bun adalah JIT (*just-in-time*). Saat proses berjalan, Bun membaca source, menjalankan bagian yang belum panas sebagai interpreted code, lalu mengompilasi fungsi-fungsi yang panas menjadi machine code. Kompilasi itu menguntungkan proses yang hidup lama karena compiler JIT dapat mengoptimalkan bentuk data yang benar-benar muncul saat runtime.

AOT (*ahead-of-time*) memindahkan sebagian pekerjaan itu ke build time. `bun compile` melakukan type checking, membaca tipe yang tersedia, lalu menghasilkan executable native. Jika nilai runtime tidak cocok dengan tipe yang diasumsikan, kode yang dihasilkan mengambil jalur yang lebih lambat dengan pemeriksaan tambahan. Hasilnya bukan sihir: AOT menghilangkan biaya parse dan warm-up awal, tetapi tidak selalu mengalahkan JIT yang sudah terlatih oleh profil runtime.

Perbedaan ini terlihat jelas pada dua workload yang berbeda:

| Workload Dulak | JIT | AOT | Catatan |
|---|---:|---:|---|
| Cold start sampai `/health` 200 | 150 ms | **46 ms** | Median 7 start interleaved; polling pengukuran 20 ms |
| RSS idle | 85 MB | **36 MB** | Setelah warm-up singkat |
| Throughput warm `GET /health` | **82.081 req/s** | 75.127 req/s | 5.000 request, concurrency 32; rentang antar-run masih overlap |

Cold start adalah jeda dari proses dimulai sampai endpoint kesehatan merespons. Untuk server yang hidup berhari-hari, selisih sekitar 104 ms hanya dibayar sekali per restart. Throughput warm diukur setelah server panas dan mengirim 5.000 request ke endpoint trivial `/health` melalui loopback. Angkanya menunjukkan JIT sedikit lebih cepat secara median, tetapi bukan kemenangan telak.

Untuk proses berumur pendek, polanya berbeda. Pada pengujian typecheck yang sama, TypeScript 6 berjalan 1.206 ms di JIT dan 619 ms setelah dikompilasi AOT. Di sinilah AOT paling terasa: proses yang langsung selesai tidak sempat mengembalikan investasi warm-up JIT.

## Cross-compile AOT tidak tersedia dari macOS ke Linux

Satu batasan perlu diluruskan karena sering disalahartikan. `bun compile` AOT tidak dapat melakukan cross-compile. Pengujian langsung di Mac menghasilkan error eksplisit:

```text
error: bun compile can't cross-compile. It only builds for the platform it runs on
```

Bun memang dapat membuat executable Linux dari macOS dengan `--no-aot` atau `bun build --compile --target=bun-linux-x64`. Hasilnya adalah bundle bytecode yang disertai runtime Bun untuk target tersebut. Binary itu tetap berjalan dengan JIT saat runtime, jadi bukan AOT dan tidak boleh dijual sebagai AOT.

Karena itu build Dulak untuk VPS Linux dilakukan di dalam container `oven/bun:1.5` dengan platform yang sama dengan server. Itu bukan sekadar formalitas dokumentasi: container menjadi platform targetnya, walaupun di Mac arm64 container amd64 berjalan lewat emulasi.

## Yang berubah dalam kode Dulak

### Brotli dipilih sebelum gzip

Middleware kompresi Dulak sekarang menegosiasikan encoding dari header `Accept-Encoding`:

- `br` dipilih bila klien mendukungnya;
- `gzip` menjadi fallback;
- token dengan `q=0` dihormati;
- respons tanpa dukungan keduanya diteruskan apa adanya.

Untuk Brotli, kualitas disetel ke 5. Kualitas maksimum menghasilkan ukuran lebih kecil, tetapi biaya CPU per-request lebih besar. Kualitas 5 memberi ukuran teks yang jauh lebih kecil daripada gzip tanpa menjadikan kompresi aset sebagai beban CPU utama.

Cakupannya tidak melebar. Hanya HTML/SSR dan `/assets/*` yang dikompresi. JSON kecil dikembalikan apa adanya karena transformasi respons terurai inilah jalur yang secara historis mudah menimbulkan bug body yang sudah terlanjur dibaca.

### Migrasi tidak lagi dibaca dari working directory

Sebelumnya migration runner membuka folder `migrations/` secara relatif terhadap direktori proses bekerja. Jika binary dijalankan dari folder lain, tidak ada migrasi yang ditemukan dan kegagalan muncul belakangan sebagai tabel yang belum ada.

Sekarang kelima file SQL diimpor sebagai teks dan didaftarkan secara eksplisit dalam urutan namanya. Urutannya tetap transaksi per file dan tercatat di `schema_migrations`. Konsekuensinya sederhana: migrasi baru wajib ditambah sebagai file bernomor **dan** didaftarkan import-nya. File yang tidak terdaftar tidak akan pernah dijalankan.

Pendekatan ini juga bekerja di dalam binary AOT. Saat binary uji dijalankan dari folder kosong, kelima migrasi tercatat di log sebagai berhasil diterapkan.

### Aset ikut masuk ke binary

Script baru `scripts/compile.ts` melakukan tiga hal dalam satu build:

1. membangun aset client;
2. menyisipkan manifest dan file di `dist/assets/` melalui plugin `Bun.build`;
3. mengompilasi aplikasi dengan `disallowCodeGenerationFromStrings: "strict"`.

Bagian terpentingnya adalah pemisahan mode runtime. Dalam mode JIT, loader dinamis membaca placeholder kosong lalu aplikasi memakai `dist/` dari disk seperti biasa. Dalam build AOT, plugin menggantikan modul yang sama dengan manifest dan isi aset sebenarnya. Dengan begitu, alur development tidak berubah, tetapi binary produksi tidak membutuhkan folder `dist/`.

Strict mode menolak `eval()`, `new Function()`, dan cara lain menjalankan kode dari string — termasuk dari dependensi. Pada binary uji, alur register, login dengan password salah, login yang benar, dashboard, dan halaman aset semuanya tetap berfungsi. Risiko runtime-nya nyata pada dependensi masa depan yang ternyata memakai code generation, dan risikonya baru muncul ketika code path tersebut benar-benar dijalankan di produksi.

### Typecheck menjadi incremental

Script typecheck Dulak sekarang memakai `bun check -i`. Pada pengukuran lokal, run pertama sekitar 243 ms, sedangkan run berikutnya tanpa perubahan hanya sekitar 3–21 ms. Error yang sengaja dimasukkan ke satu file juga tetap tertangkap pada run incremental berikutnya.

Keuntungannya kecil pada code base 127 file, tetapi terasa dalam loop edit yang berulang. File cache `*.tsbuildinfo` diabaikan Git. Kelemahan incremental check adalah cache tersebut dipercaya; untuk tree yang tidak tepercaya, flag force harus dipakai. Dulak juga memiliki `bun run typecheck:tsc` sebagai pembanding independen.

## Uji deploy langsung ke VPS tanpa Bun

Server uji adalah Ubuntu 24.04 x86_64. Pemeriksaan awal menunjukkan:

- tidak ada executable `bun`;
- `/opt/dulak` belum ada;
- port `4000` bebas;
- `sqlite3` sudah tersedia;
- `sudo` tanpa password tersedia untuk user deploy.

Binary dibangun dari salinan bersih commit yang sama dengan yang dicatat pada `deploy.env`. Container menghasilkan executable ELF x86-64 Linux berukuran 96 MB dalam kondisi dist lokal yang bersih, dengan 4 aset ter-embed. Ukuran lokal yang lebih besar sempat terlihat ketika dist lama menumpuk banyak file hash usang; container build dari tree bersih tidak mewarisi sampah tersebut.

Binary kemudian dikirim ke `/tmp`, hash SHA-256-nya dicocokkan antara laptop dan server, lalu dipasang ke `/opt/dulak/server`. File `.env` dipasang terpisah dengan mode `600`. Unit systemd menjalankan binary tersebut dengan `WorkingDirectory=/opt/dulak`, `EnvironmentFile=/opt/dulak/.env`, dan restart otomatis.

Hasil verifikasi eksternal:

- `/health` mengembalikan `{"status":"ok"}` dengan HTTP 200;
- `/` mengembalikan 200;
- aset JavaScript ter-embed mengembalikan 200;
- `/login` mengembalikan 200;
- journal mencatat kelima migrasi dan startup normal;
- `command -v bun` di server tetap tidak menemukan Bun.

Artinya AOT deployment bukan sekadar konsep. Ia bekerja penuh pada server yang tidak memiliki runtime pengembangan sama sekali. Instance uji itu kemudian dihapus setelah verifikasi, sehingga alamat port test tersebut bukan deployment yang masih aktif.

## Kenapa default Dulak tetap JIT

Keberhasilan deploy AOT tidak otomatis membuat AOT menjadi default yang benar. Dulak bukan hanya aplikasi yang dioperasikan maintainer-nya. Dulak adalah template yang di-clone dan diubah penggunanya: mereka menambah dependensi, plugin, halaman, dan jalur kode baru. Default harus aman untuk kode masa depan itu, bukan hanya untuk dependency set yang teruji hari ini.

JIT mempertahankan tiga properti penting:

1. **Paritas development-produksi.** Kode yang berjalan lokal adalah kode yang sama di server. Tidak ada perbedaan mendadak akibat strict code generation, dynamic loading, atau jalur loader khusus binary.
2. **Tanpa pipeline build khusus.** Server hanya membutuhkan Bun dan lockfile. Tidak ada syarat container Linux, pemilihan arsitektur, atau Bun 1.5 khusus pada mesin build.
3. **Debuggability.** Source dan commit yang berjalan dapat diperiksa langsung di server. Rollback cukup checkout commit lama dan restart.

AOT tetap mode yang baik sebagai opt-in, terutama untuk pola deploy operator sendiri: build sekali di lingkungan Linux/CI, kirim satu artifact, verifikasi hash, swap binary, dan rollback dari binary sebelumnya. Cold start dan memori adalah keunggulan nyata pada model itu. Namun, default template tidak boleh memaksa seluruh pengguna menanggung biaya pipeline tersebut.

Ada juga batas yang belum boleh disembunyikan. AOT Dulak belum dilengkapi provenance yang tertanam di dalam binary; commit asal saat ini dicatat di `deploy.env` lokal, bukan di dalam artifact. Aset biner masa depan juga belum aman pada jalur embed saat ini karena aset dibaca sebagai teks. Dan update AOT di server nyata belum menjalani uji live terpisah—yang sudah teruji adalah first deploy, runtime, migrasi, aset, dan alur auth pada binary strict.

## Batasnya

Untuk satu VPS dengan satu proses Bun dan satu file SQLite, kedua mode berjalan baik setelah warm-up. Perbedaan praktisnya muncul sebelum dan di sekitar masa hidup proses: JIT membayar warm-up tetapi mempertahankan fleksibilitas maksimum; AOT membayar kompleksitas build untuk startup lebih cepat, memori lebih kecil, dan permukaan server yang lebih sempit.

Karena itu kesimpulan akhirnya bukan “AOT menggantikan JIT”. Bun 1.5 membuat AOT menjadi jalur deployment yang kredibel untuk Dulak, lengkap dengan migrasi dan aset tertanam — tetapi untuk boilerplate yang akan diubah penggunanya, **JIT tetap default yang paling aman, dan AOT adalah pilihan sadar untuk operator yang siap membangun artifact-nya sendiri**.
