---
title: "Deploy Rust / Go ke VPS: Panduan Lengkap untuk yang Baru Pertama Kali"
description: "Belum pernah deploy aplikasi Go atau Rust ke VPS? Pakai enam file di folder prompts/: cukup compile di laptop, pasang systemd dan HTTPS otomatis, sampai update rutin dengan rollback hitungan detik."
category: "architecture"
publishedAt: "2026-12-08"
readingTime: "9 menit baca"
relatedProject: "fondasi-go"
---

Aplikasi Go atau Rust yang berjalan di `localhost` hanya bisa diakses dari komputer sendiri. Supaya bisa dibuka dari perangkat lain, aplikasi perlu ditempatkan di VPS dan dijalankan sebagai service yang tetap hidup setelah terminal SSH ditutup.

Di [fondasi](https://github.com/maulanashalihin/fondasi) (Go) dan [fondasi-rust](https://github.com/maulanashalihin/fondasi-rust) (Rust), proses itu dibantu folder [`prompts/`](https://github.com/maulanashalihin/fondasi-rust/tree/main/prompts) yang berisi enam file instruksi untuk AI agent. Kamu cukup me-mention file yang relevan ke agent, misalnya [`@prompts/deploy-systemd.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/deploy-systemd.md), lalu menjawab pertanyaan yang diajukan agent. Langkah teknisnya dijalankan agent di laptop dan di VPS.

## Kenapa deploy Go dan Rust lebih ringkas daripada PHP atau Node.js

Perbedaan utamanya ada pada apa yang dikirim ke server.

Pada PHP, yang dikirim adalah kode sumber. VPS harus menyiapkan PHP dengan versi yang cocok, PHP-FPM, ekstensi satu per satu (`mbstring`, `xml`, `curl`, `zip`, `gd`, `pdo_sqlite` atau `pdo_mysql`), Composer, koneksi Nginx ke socket PHP-FPM, konfigurasi `php.ini`, Node.js bila ada build aset, dan hak akses folder untuk `www-data`. Satu ekstensi yang kurang atau versi PHP yang tidak cocok bisa membuat `composer install` gagal.

Node.js membutuhkan langkah yang serupa: Node harus dipasang, `node_modules` yang besar dibawa ke server, dan process manager harus dikelola.

Go dan Rust bekerja berbeda. Kode dikompilasi di laptop menjadi satu binary untuk Linux. Binary itu sudah membawa HTTP server dan dependensi yang dibutuhkan untuk menjalankan aplikasi.

Karena itu, di VPS kamu tidak perlu memasang Go, Rust, Nginx, PHP-FPM, Composer, Node.js, atau ekstensi tambahan. Kamu juga tidak perlu meng-upload source code atau folder dependensi yang berukuran ratusan megabyte.

Yang dikirim ke VPS hanya tiga hal: binary aplikasi, folder `web/` (ditambah `migrations/` untuk Go), dan satu file teks konfigurasi berisi domain, port, dan akun email. Database disimpan sebagai satu file SQLite di folder terpisah, sehingga mengganti binary dengan versi baru tidak menyentuh data pengguna.

## Enam file prompt dan urutannya

Contoh awalnya sederhana: VPS Ubuntu atau Debian dengan biaya Rp60–100 ribu per bulan, masih kosong, dan hanya bisa diakses lewat SSH, misalnya `root@203.0.113.5`.

Folder `prompts/` membagi pekerjaan menjadi tiga tahap:

| Tahap | File prompt | Dipakai kapan |
|---|---|---|
| 1. Deploy pertama | `deploy-systemd.md` | VPS kosong, belum pernah pakai Docker (**pilih ini untuk pemula**) |
| 1. Deploy pertama | `deploy-docker.md` | Kamu memang sudah terbiasa memakai Docker |
| 2. Pasang HTTPS | `setup-cloudflare.md` | Domain di Cloudflare — lebih simpel dan lebih cepat (**disarankan**) |
| 2. Pasang HTTPS | `setup-caddy.md` | Alternatif kalau domain tidak memakai Cloudflare |
| 3. Update kode baru | `update-systemd.md` / `update-docker.md` | Setiap kali kamu selesai push perubahan kode |

Pilih satu file untuk deploy pertama dan satu file untuk HTTPS. Setelah keduanya selesai, setiap revisi cukup menggunakan file `update-*`. Agent membaca konfigurasi dari `deploy.env`, jadi data awal tidak perlu diberikan ulang.

Penjelasan teknis setelah ini adalah langkah yang dijalankan agent setelah prompt diberikan, bukan daftar perintah yang perlu diketik manual.

## Data awal yang diminta agent

Kamu cukup me-mention [`@prompts/deploy-systemd.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/deploy-systemd.md) (atau [`@prompts/deploy-docker.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/deploy-docker.md)) ke AI agent, atau menempel isinya bila agent tidak mendukung mention. Agent meminta enam data awal untuk mengisi placeholder di bagian atas prompt:

1. **Nama app** — samakan dengan nama folder repo, huruf kecil semua (misalnya `myapp`).
2. **Alamat SSH** — format `USER@IP` dari penyedia VPS kamu (misalnya `root@203.0.113.5`).
3. **Repo GitHub** — link repository aplikasimu.
4. **Domain** — isi alamat domain kalau sudah punya, atau tulis `none` kalau baru mau coba lewat alamat IP.
5. **Path instalasi** — tempat menaruh aplikasi di VPS (biasanya `/opt/myapp`).
6. **Port host** — nomor port aplikasi di server (misalnya `8085`).

Di antara data itu, ada satu pertanyaan wajib yang selalu diajukan sebelum deploy dimulai: domain asli (`https://...`) atau `none`. Jika domain belum ada, aplikasi sementara dibuka lewat `http://IP:port`.

Setelah deploy pertama berhasil, agent menyimpan `deploy.env` di folder project lokal. File ini sudah masuk `.gitignore`, sehingga tidak ter-upload ke GitHub maupun ke server. Isinya lima baris:

```dotenv
DEPLOY_SSH=root@203.0.113.5
DEPLOY_PATH=/opt/myapp
DEPLOY_SERVICE=myapp
DEPLOY_PORT=8085
DEPLOY_LITESTREAM=none
```

Untuk Go, agent menambahkan satu baris `DEPLOY_ARCH` berdasarkan hasil deteksi `uname -m` di VPS, yaitu `amd64` atau `arm64`. File ini menjadi catatan untuk update berikutnya, agar IP server, nama service, dan port tidak perlu diingat ulang.

## Menyalakan aplikasi dengan systemd atau Docker

### Jalur systemd: untuk deploy pertama

Untuk deploy pertama, jalur systemd adalah pilihan yang paling sederhana. Docker tidak diperlukan, dan proses compile dijalankan di laptop, bukan di VPS.

Compile di laptop penting karena VPS seharga Rp100 ribu biasanya hanya memiliki RAM 1–2 GB. Compile proyek Rust di VPS sekecil itu sering menghabiskan RAM dan membuat server macet. Dengan compile di laptop dan mengirim binary jadi, deploy berlangsung **1–3 menit** dan VPS tidak perlu menjalankan compiler.

Ini langkah yang dijalankan agent:

1. **Memisahkan folder aplikasi dan folder database.** Agent membuat user khusus dan dua folder di VPS: `/opt/APP_NAME` untuk aplikasi, dan `/var/lib/APP_NAME` khusus menyimpan file SQLite.
2. **Meng-compile aplikasi di laptop untuk Linux, lalu meng-upload binary sendirian dulu.** Setelah sampai di server, agent mencocokkan hash `md5sum` antara laptop dan VPS. Langkah ini diperlukan karena perintah copy banyak file sekaligus pernah melewatkan binary secara diam-diam padahal terminal melaporkan sukses.
3. **Mengirim folder aset `web/`** (berisi CSS, JS, dan gambar).
4. **Menulis file env, menyalakan `systemd`, dan mengecek kesehatan server.** Di Linux, `systemd` adalah pengelola service bawaan sistem yang menjaga aplikasi tetap hidup meski terminal SSH sudah ditutup, serta otomatis menyalakannya lagi kalau VPS restart. Agent lalu menguji `curl http://localhost:<port>/healthz` hingga mendapat status `200`.

Catatan soal compile di laptop untuk kedua stack:

- **Di Rust**, laptop Mac atau Windows butuh bantuan `zig` sebagai linker agar bisa menghasilkan file program untuk Linux (`cargo build --release --target x86_64-unknown-linux-gnu`). Script penyiapannya tinggal dijalankan sekali lewat `sh tools/zigwrap/setup.sh` dan tersimpan di folder `.tools/` yang sudah gitignored. Build pertama butuh sekitar 1 menit, build berikutnya cuma ~12 detik. Karena file migrasi database di Rust tertanam di dalam binary, yang dikirim ke server cukup binary + `web/`.
- **Di Go**, driver SQLite-nya murni Go (`modernc.org/sqlite`, tanpa butuh compiler C/CGO). Cukup jalankan `go run ./scripts/dev assets` untuk membuat aset ber-hash, lalu compile lewat `GOOS=linux GOARCH=<amd64|arm64> go build`. Di Go folder `migrations/` dibaca dari disk, jadi folder ini ikut dikirim ke server.

Karena kedua stack membaca folder `web/` (dan `migrations/` di Go) relatif dari tempatnya berdiri, file service `systemd` selalu mewajibkan baris `WorkingDirectory=/opt/APP_NAME`.

### Jalur Docker: bila sudah terbiasa Docker

Bila alur kerjamu memang sudah nyaman dengan Docker, agent akan meng-clone repo langsung di server, menjalankan `docker build -t APP_NAME:latest .`, lalu menyalakan **satu container** saja (tanpa `docker-compose`) dengan flag `-e` untuk konfigurasi dan bind mount `/var/lib/APP_NAME:/data` untuk database SQLite.

Dua hal perlu diketahui di jalur ini:

- **Izin folder data:** image berjalan sebagai user non-root (`UID 65532`), jadi agent menyerahkan kepemilikan folder `/var/lib/APP_NAME` ke UID tersebut agar SQLite bisa ditulis.
- **Waktu tunggu lebih lama:** karena compile dikerjakan di dalam VPS, build pertama di server kecil (khususnya Rust, karena template, aset, dan binary release dibangun di dalam image) memakan waktu **5–10 menit**. Build berikutnya jauh lebih cepat karena memakai cache layer dependency.

Default port di dalam container juga berbeda: Rust memakai `8081` (`-p APP_PORT:8081`) dan Go memakai `8080` (`-p APP_PORT:8080`). Untuk port host (`APP_PORT`), agent mengecek dulu dengan `ss -tlnp` dan otomatis mencari port kosong di sebelahnya kalau port yang kamu minta sudah terpakai.

## Mengubah `http://IP:port` menjadi domain ber-HTTPS

Sampai titik ini aplikasi sudah menyala, tetapi jika dibuka lewat `http://203.0.113.5:8085`, browser akan menampilkan peringatan *Not Secure*. Fitur login modern memakai cookie `Secure` yang ditolak browser bila koneksinya belum HTTPS.

Kamu memilih salah satu dari dua prompt HTTPS. Keduanya juga otomatis menyalakan `TRUST_PROXY=true` di aplikasi supaya pembatas request (*rate limiter*) membaca IP asli pengunjung, bukan mengira semua orang berasal dari IP proxy yang sama.

### Lewat Cloudflare: pilihan yang disarankan

Bila domain dikelola di Cloudflare, pilihan ini lebih simpel dan lebih cepat. Tidak perlu memasang web server tambahan atau mengutak-atik file config reverse proxy di dalam VPS. Cloudflare menerima request HTTPS dari browser, lalu meneruskan request tersebut ke aplikasi di VPS. Tanpa reverse proxy lokal, jalur request berkurang satu layer sehingga respons terasa lebih cepat.

Yang perlu disiapkan hanya satu API token dari dashboard Cloudflare (`dash.cloudflare.com/profile/api-tokens`, pakai template **Edit zone DNS** dan pastikan izin `Zone → DNS → Edit` serta `Zone → Read` aktif). Setelah itu, cukup **mention [`@prompts/setup-cloudflare.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/setup-cloudflare.md)** ke AI agent dan berikan empat detail yang diminta (`CLOUDFLARE_API_TOKEN`, `your-domain.com`, `SERVER_IP`, serta `APP_PORT` dari `deploy.env`).

Setelah prompt diberikan, agent mengerjakan semuanya lewat API Cloudflare dan server VPS:

1. **Mengarahkan DNS lewat proxy Cloudflare.** Agent mencari Zone ID domainmu, lalu membuat atau memperbarui A record menuju `SERVER_IP` dengan mode `proxied: true` (awan oranye aktif).
2. **Mengaktifkan HTTPS dan membelokkan port lewat Origin Rule.** Mode SSL/TLS disetel ke **Flexible**: koneksi HTTPS dari browser berhenti di edge Cloudflare, lalu diteruskan lewat HTTP ke VPS (header `X-Forwarded-Proto` ikut dikirim agar cookie sesi tetap ditandai `Secure` lewat `TRUST_PROXY=true`). Secara bawaan, Cloudflare meneruskan HTTP ke port `80`, jadi supaya mengarah ke port aplikasi, pasang **Origin Rule** dengan filter **Hostname equals** host aplikasimu (misalnya `http.host eq "app.example.com"`) lalu ubah **Destination Port** menjadi `APP_PORT` (misalnya `8085`). Karena memakai filter hostname spesifik, satu domain/VPS bisa dipakai banyak aplikasi sekaligus di port berbeda (`app.example.com` ke `8085`, `other.example.com` ke `8086`), tetap sebagai user non-root tanpa port `80`, dan tanpa perlu Caddy atau Nginx.
3. **Memasang dua cache rule khusus aset statis.** Lewat Rulesets API Cloudflare, agent membuat aturan cache hanya untuk aset: `/static/*` di-cache **1 bulan** (aman karena nama file CSS/JS sudah memakai hash isi dan *immutable*), sedangkan `/public/*` di-cache **1 hari** (mengikuti `max-age` dari origin). Agent mengambil rule yang sudah ada lebih dulu lalu menambahkan rule baru, bukan menghapus aturan lama di akunmu. Halaman HTML dan `/favicon.ico` dibiarkan `DYNAMIC` (tidak pernah di-cache) agar halaman akun satu pengguna tidak pernah tersaji ke pengguna lain.
4. **Mengunci akses `APP_PORT` hanya untuk IP Cloudflare.** Karena Cloudflare terhubung ke VPS langsung lewat `APP_PORT`, port itu tidak boleh terbuka bebas ke internet. Jika dibiarkan terbuka, orang bisa mengakses `http://IP:APP_PORT` secara langsung tanpa lewat HTTPS dan melewati perlindungan Cloudflare. Agent mengambil daftar rentang IP resmi Cloudflare dari `https://api.cloudflare.com/client/v4/ips`, lalu menyetel firewall UFW agar `APP_PORT` **hanya boleh diakses oleh IP Cloudflare tersebut** (ditambah port OpenSSH untukmu). Semua akses langsung dari IP lain otomatis ditolak.
5. **Verifikasi lima cek sekaligus:** mengecek `/healthz` mengembalikan `200`, mengetes file CSS ber-hash di `/static/*` dua kali sampai respons kedua menghasilkan `cf-cache-status: HIT` (begitu juga gambar di `/public/*`), memastikan halaman utama `/` tetap `DYNAMIC`/`BYPASS`/`MISS` (bukan `HIT`), dan melakukan smoke test CSRF (`POST /login` tanpa token harus ditolak dengan status `400`).

### Lewat Caddy: alternatif tanpa Cloudflare

Bila domain tidak memakai Cloudflare, Caddy dipakai sebagai reverse proxy di VPS. Cukup mention [`@prompts/setup-caddy.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/setup-caddy.md) ke AI agent. Agent akan meng-install Caddy (`apt install -y caddy`) dan membuat `/etc/caddy/Caddyfile` yang isinya hanya tiga baris:

```plaintext
your-domain.com {
  reverse_proxy 127.0.0.1:APP_PORT
}
```

Caddy otomatis mengurus sertifikat Let's Encrypt dan memperpanjangnya sendiri. Setelah Caddy menyala, agent membuka port `80` dan `443` di UFW (serta OpenSSH) dan **menutup `APP_PORT` dari akses publik** supaya semua pengunjung wajib lewat Caddy. Verifikasinya satu baris: `curl https://domain/healthz` harus membalas `200`.

## Update aplikasi dan rollback

Setiap kali selesai push kode baru ke GitHub, kamu cukup **mention [`@prompts/update-systemd.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/update-systemd.md) atau [`@prompts/update-docker.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/update-docker.md)** ke AI agent. Tidak ada data yang perlu diisi ulang karena agent otomatis membaca `deploy.env`. Total prosesnya **1–3 menit**, dengan jeda aplikasi berhenti sekitar **1 menit** saat menukar file program (agent akan memberi tahu sebelum service dimatikan).

Update dibuat aman oleh empat aturan berikut, yang berasal dari masalah nyata di produksi:

1. **Backup database hanya saat skema berubah.** Agent mengecek `git diff` dulu. Kalau cuma ubah tampilan atau teks tanpa menyentuh folder `migrations/`, backup dilewati. Kalau ada migrasi baru, SQLite di-backup langsung saat aplikasi masih jalan — aman berkat `busy_timeout` 5 detik — dan disimpan maksimal 3 cadangan terbaru.
2. **Aset web selalu naik satu paket utuh.** `manifest.json`, seluruh isi `web/static/*.<hash>.*`, dan `web/public/` tidak boleh dikirim sebagian-sebagian. Mengirim manifest baru tanpa file hash pasangannya (atau sebaliknya) memicu `404` yang bisa tersangkut di cache Cloudflare.
3. **Simpan file lama sebelum ditimpa (`server.prev`).** Di Linux, file program yang sedang menyala tidak bisa langsung ditimpa (akan muncul error `"Text file busy"`). Jadi agent mematikan service sebentar, menyimpan file program lama dengan nama `server.prev`, menaruh file baru, lalu menyalakan lagi. Kalau setelah dinyalakan ternyata pengecekan gagal, rollback-nya cuma hitungan detik: kembalikan `server.prev` dan nyalakan lagi. *(Di Docker, image lama diberi tag cadangan sebelum rebuild, jadi rollback cukup menyalakan ulang container lama tanpa compile ulang.)*
4. **Jangan jalankan mode dev atau tes sesudah build release.** Di Rust, menjalankan `cargo test`, `clippy`, atau `just dev` akan menghapus `manifest.json` dan file aset ber-hash. Di Go pun server dev menghapus file hash tersebut. Pastikan build release (atau langkah `assets` di Go) selalu menjadi langkah lokal paling akhir sebelum upload.

Setelah hidup kembali, agent mengecek lima hal: service berstatus `active`, hash binary cocok, `/healthz` membalas `200`, halaman login terbuka normal, dan setiap file ber-hash di HTML bisa diakses. Jika Litestream dipakai, agent ikut memastikan service-nya tetap menyala, karena Litestream hanya memantau catatan perubahan database dari samping, jadi tidak perlu dimatikan saat aplikasi di-update.

## Backup database otomatis dengan Litestream

Backup harian biasa, misalnya copy file database tiap jam 2 pagi, tidak mencakup perubahan setelah backup terakhir. Jika VPS bermasalah atau ada data yang tidak sengaja terhapus pada jam 4 sore, semua transaksi seharian itu ikut hilang.

Litestream adalah program pendamping SQLite yang mereplikasi perubahan secara terus-menerus. Setiap kali ada data baru masuk ke SQLite, SQLite menuliskannya ke file catatan perubahan sementara (*WAL*), dan Litestream menyalin perubahan itu tanpa mengganggu atau memperlambat aplikasi. Hasilnya, database bisa dipulihkan ke menit atau detik tertentu sebelum masalah terjadi, bukan hanya kembali ke hasil backup semalam.

Saat deploy pertama, agent akan menanyakan mode backup yang ingin dipakai (`DEPLOY_LITESTREAM`):

- **`none` (tanpa Litestream)** — memakai backup harian lokal biasa (`sqlite3 ... ".backup ..."`) dan menyimpannya 7 hari. Praktis tanpa daftar layanan luar, tetapi data hari berjalan bisa hilang kalau crash di tengah hari, dan seluruh backup ikut hilang kalau VPS-nya rusak.
- **`file` (Litestream lokal)** — Litestream merekam perubahan secara terus-menerus ke folder lain di disk VPS yang sama. Berguna untuk memulihkan data ke titik waktu tertentu (*point-in-time recovery*) dalam hitungan detik kalau database korup atau salah hapus baris, tetapi tetap tidak selamat kalau satu VPS mati total.
- **`s3` (Litestream ke storage luar — disarankan untuk data penting)** — Litestream mengirim salinan database ke object storage di luar VPS memakai template `litestream.example.yml`. Jadi sekalipun VPS-nya rusak total, data aman dan tinggal dipulihkan ke VPS baru. Cloudflare R2 paling disarankan (ada kuota gratis ~10 GB dan gratis biaya tarik data saat restore), atau Backblaze B2 yang juga murah.

Hindari **Wasabi** untuk replika WAL Litestream. Wasabi menerapkan aturan retensi tagihan minimum 90 hari, padahal Litestream menyimpan segmen WAL dalam jendela sekitar 72 jam, ujungnya kamu tetap membayar segmen yang sebenarnya sudah dihapus. Wasabi cocok untuk arsip backup statis, bukan untuk streaming WAL dari Litestream.

## Batas pendekatan ini

Selama aplikasi masih berjalan di satu VPS, alur enam prompt ini sudah lebih dari cukup untuk dipakai di produksi. Baru pikirkan pindah ke Postgres dan arsitektur multi-server kalau aplikasi memang sudah butuh beberapa server sekaligus yang sama-sama menulis ke satu database.

Untuk deploy pertama, urutannya adalah memilih jalur systemd, memberikan enam data awal dan jawaban soal domain, menunggu verifikasi `/healthz` `200` dan kecocokan `md5sum`, memasang HTTPS lewat Cloudflare atau Caddy, lalu memilih mode backup Litestream. Untuk perubahan kode berikutnya, cukup mention file `update-*` setelah push.

Keenam file prompt lengkapnya bisa langsung dilihat di folder [`prompts/`](https://github.com/maulanashalihin/fondasi-rust/tree/main/prompts) pada repo [fondasi-rust](https://github.com/maulanashalihin/fondasi-rust) maupun [fondasi](https://github.com/maulanashalihin/fondasi) (Go).
