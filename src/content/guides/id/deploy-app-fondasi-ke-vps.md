---
title: "Deploy App Fondasi ke VPS: Panduan Lengkap untuk yang Baru Pertama Kali"
description: "Belum pernah deploy aplikasi Go atau Rust ke VPS? Pakai enam file di folder prompts/: cukup compile di laptop, pasang systemd dan HTTPS otomatis, sampai update rutin dengan rollback hitungan detik."
category: "architecture"
publishedAt: "2026-12-08"
readingTime: "9 menit baca"
relatedProject: "fondasi-go"
---

Ceritanya hampir selalu sama. Aplikasi kasir warung atau absensi sekolah sudah jalan lancar di laptop: ketik `just dev`, buka `localhost:8081` di browser, semua beres. Lalu ada yang mengirim pesan: *"Coba kirim link-nya, mau kutest dari HP."*

Di situ kita langsung macet—karena tidak ada link. Yang ada cuma `localhost`, alamat yang hanya bisa dibuka dari laptopmu sendiri.

Mau tidak mau aplikasi ini harus ditaruh di server (VPS) supaya bisa dibuka dari mana saja. Masalahnya, buat yang baru pertama kali bikin web pakai Go atau Rust, rasanya langsung buntu: harus mulai dari mana? Apa saja yang harus di-install di server? Dan bagaimana caranya biar aplikasinya nanti aman pakai HTTPS serta gampang di-update?

Di [fondasi](https://github.com/maulanashalihin/fondasi) (Go) dan [fondasi-rust](https://github.com/maulanashalihin/fondasi-rust) (Rust), urusan pindah dari `localhost` ke server tidak dijawab dengan dokumentasi panjang untuk dihafal. Di dalam repo sudah ada folder [`prompts/`](https://github.com/maulanashalihin/fondasi-rust/tree/main/prompts) berisi enam file instruksi siap pakai untuk AI agent.

Tugasmu sederhana: **tinggal mention file prompt-nya ke AI agent** (misalnya [`@prompts/deploy-systemd.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/deploy-systemd.md)), lalu jawab pertanyaan yang muncul. Semua langkah teknisnya berjalan otomatis—dari menyiapkan server kosong sampai mengecek aplikasinya benar-benar hidup di internet—**tanpa perlu kamu hafalkan satu perintah pun.**

## 1. Baru pertama kali deploy Go atau Rust? Justru jauh lebih ringkas daripada PHP

Kalau kamu belum pernah men-deploy aplikasi Go atau Rust ke VPS—dan selama ini terbiasa dengan PHP atau Node.js—rasa ragu di awal itu wajar sekali.

Ingat betapa panjangnya persiapan deploy aplikasi PHP ke VPS kosong sebelum satu halaman pun bisa dibuka: kamu harus install PHP dengan versi yang cocok, pasang PHP-FPM, lalu install satu per satu ekstensinya (`mbstring`, `xml`, `curl`, `zip`, `gd`, `pdo_sqlite` atau `pdo_mysql`). Belum berhenti di situ—masih harus install Composer, menyambungkan Nginx ke socket PHP-FPM, mengutak-atik `php.ini`, pasang Node.js kalau ada build aset, lalu menyetel hak akses folder ke `www-data`. Kurang satu ekstensi atau meleset versi PHP saja, `composer install` langsung gagal. Di Node.js pun kurang lebih sama: harus install Node, tarik `node_modules` yang berat, dan merawat process manager-nya.

Karena terbiasa dengan ritual itu, orang yang baru pertama kali menyentuh Go atau Rust biasanya langsung membayangkan VPS-nya bakal perlu di-install Go, Rust, Cargo, dan compiler berat lainnya.

Padahal justru kebalikannya. Di PHP dan Node.js, kamu mengirim **kode mentah** ke server sehingga VPS wajib menyiapkan seluruh mesin penerjemahnya. Di Go dan Rust, kode yang kamu tulis diolah (*compile*) terlebih dahulu di laptop menjadi **satu file program jadi** (disebut *binary*) yang sudah membawa HTTP server dan semua yang dibutuhkan di dalamnya.

Artinya, di VPS nanti:
- Kamu **tidak perlu meng-install Go, Rust, Nginx, PHP-FPM, Composer, Node.js, atau puluhan ekstensi apa pun** di server.
- Kamu **tidak perlu meng-upload source code** atau folder dependensi ratusan megabyte ke VPS.
- Yang perlu ditaruh di VPS cuma tiga hal: satu file program jadinya (*binary*), folder tampilan/aset `web/` (plus `migrations/` kalau pakai Go), dan satu file teks berisi konfigurasi (domain, port, akun email).

Database-nya sendiri cuma satu file SQLite yang ditaruh di folder terpisah. Jadi ketika suatu hari kamu mengganti file aplikasinya dengan versi baru, data penggunamu tidak ikut tersentuh.

## 2. Enam file di folder `prompts/` dan fungsinya

Misalnya kamu baru menyewa satu VPS Ubuntu/Debian murah (Rp60–100 ribuan sebulan) yang masih kosong. Modalmu cuma alamat IP dan akses SSH, seperti `root@203.0.113.5`.

Folder `prompts/` membagi seluruh pekerjaan server menjadi tiga tahap yang berurutan:

| Tahap | File prompt | Dipakai kapan |
|---|---|---|
| 1. Deploy pertama | `deploy-systemd.md` | VPS kosong, belum pernah pakai Docker (**pilih ini untuk pemula**) |
| 1. Deploy pertama | `deploy-docker.md` | Kamu memang sudah terbiasa memakai Docker |
| 2. Pasang HTTPS | `setup-cloudflare.md` | Domain di Cloudflare — lebih simpel dan lebih cepat (**disarankan**) |
| 2. Pasang HTTPS | `setup-caddy.md` | Alternatif kalau domain tidak memakai Cloudflare |
| 3. Update kode baru | `update-systemd.md` / `update-docker.md` | Setiap kali kamu selesai push perubahan kode |

Pilih **satu** file untuk deploy pertama, lalu pilih **satu** file untuk HTTPS. Setelah keduanya selesai, setiap kali ada revisi atau fitur baru, kamu cukup mention file `update-*` berulang kali tanpa perlu mengisi ulang apa pun.

Semua detail teknis yang dijelaskan di bagian-bagian berikut adalah apa yang **otomatis dikerjakan oleh AI agent** begitu kamu me-mention prompt-nya—bukan daftar perintah yang harus kamu hafal atau ketik manual.

## 3. Yang ditanyakan agent sebelum mulai

Kamu cukup mention [`@prompts/deploy-systemd.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/deploy-systemd.md) (atau [`@prompts/deploy-docker.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/deploy-docker.md)) ke AI agent—atau tempel isinya kalau agent tidak mendukung mention. Agent akan meminta **enam data awal** untuk mengisi placeholder di bagian atas prompt:

1. **Nama app** — samakan dengan nama folder repo, huruf kecil semua (misalnya `kasir-warung`).
2. **Alamat SSH** — format `USER@IP` dari penyedia VPS kamu (misalnya `root@203.0.113.5`).
3. **Repo GitHub** — link repository aplikasimu.
4. **Domain** — isi alamat domain kalau sudah punya, atau tulis `none` kalau baru mau coba lewat alamat IP.
5. **Path instalasi** — tempat menaruh aplikasi di VPS (biasanya `/opt/kasir-warung`).
6. **Port host** — nomor port aplikasi di server (misalnya `8085`).

Setelah data awal lengkap dan agent mulai bekerja, ia tidak akan jalan terus sendirian. Agent sengaja diprogram untuk berhenti dan menanyakan **dua hal wajib** ini kepadamu:

1. **Domain aslimu (`https://...`) atau `none`** — kalau belum punya domain, sementara aplikasi bisa dibuka lewat `http://IP:port`.
2. **Layanan pengirim email** (`smtp`, `resend`, atau `cloudflare`) beserta username/password atau API key-nya — dibutuhkan untuk fitur seperti verifikasi akun atau reset password.

Kenapa agent dilarang menebak dua hal ini? Karena mode produksi (`APP_ENV=prod`) menolak jalan dengan setelan asal-asalan. Di `fondasi-rust`, server bahkan langsung menolak menyala kalau pengirim email masih disetel ke mode cetak log (`EMAIL_DRIVER=log`) atau alamat webnya masih `localhost`. Kalau kamu memang baru sekadar mau demo internal tanpa domain dan tanpa email asli, itu tetap bisa dijalankan dengan `APP_ENV=dev` dan verifikasi email dimatikan—tetapi agent akan memberi peringatan bahwa kondisi itu belum layak untuk dibuka ke publik.

Setelah deploy pertama sukses, agent menyimpan catatan kecil bernama `deploy.env` di folder project lokalmu (sudah masuk `.gitignore`, jadi tidak ikut naik ke GitHub maupun ke server). Isinya lima baris seperti ini:

```dotenv
DEPLOY_SSH=root@203.0.113.5
DEPLOY_PATH=/opt/kasir-warung
DEPLOY_SERVICE=kasir-warung
DEPLOY_PORT=8085
DEPLOY_LITESTREAM=none
```

Untuk stack Go, ada tambahan satu baris `DEPLOY_ARCH` (hasil deteksi `uname -m` di VPS) agar agent tahu servernya pakai arsitektur `amd64` atau `arm64`. File `deploy.env` ini dipakai sebagai catatan supaya besok-besok kamu tidak perlu mengingat lagi IP server, nama service, atau port aplikasimu saat mau update.

## 4. Menyalakan aplikasi: pilih systemd (pemula) atau Docker

### Jalur systemd (`deploy-systemd.md`): paling cocok kalau baru pertama kali

Jika kamu belum pernah deploy Go atau Rust, pakai jalur ini. Pertama, kamu **tidak perlu belajar Docker**. Kedua, proses compile dikerjakan di laptopmu, bukan di VPS.

Kenapa compile harus di laptop? Karena VPS Rp100 ribuan biasanya hanya punya RAM 1–2 GB. Memaksa VPS sekecil itu meng-compile proyek Rust sering bikin RAM habis dan server macet. Dengan compile di laptop lalu mengirim file jadinya ke server, proses deploy cuma butuh **1–3 menit** dan VPS-mu tetap lega.

Ini yang dikerjakan agent di balik layar:

1. **Memisahkan folder aplikasi dan folder database.** Agent membuat user khusus dan dua folder di VPS: `/opt/APP_NAME` untuk aplikasi, dan `/var/lib/APP_NAME` khusus menyimpan file SQLite.
2. **Meng-compile aplikasi di laptop untuk Linux, lalu meng-upload binary sendirian dulu.** Setelah sampai di server, agent mencocokkan hash `md5sum` antara laptop dan VPS. Langkah ini lahir dari pengalaman nyata: perintah copy banyak file sekaligus pernah diam-diam melewatkan binary padahal terminal melaporkan sukses.
3. **Mengirim folder aset `web/`** (berisi CSS, JS, dan gambar).
4. **Menulis file env, menyalakan `systemd`, dan mengecek kesehatan server.** Di Linux, `systemd` adalah pengelola service bawaan sistem yang menjaga aplikasimu tetap hidup meski terminal SSH sudah ditutup, serta otomatis menyalakannya lagi kalau VPS restart. Agent lalu menguji `curl http://localhost:<port>/healthz` hingga mendapat status `200`.

Catatan kecil soal perbedaan Go dan Rust di tahap compile di laptop:
- **Di Rust**, laptop Mac atau Windows butuh bantuan `zig` sebagai linker agar bisa menghasilkan file program untuk Linux (`cargo build --release --target x86_64-unknown-linux-gnu`). Script penyiapannya tinggal dijalankan sekali lewat `sh tools/zigwrap/setup.sh` dan tersimpan rapi di folder `.tools/` yang sudah gitignored. Build pertama butuh sekitar 1 menit, build berikutnya cuma ~12 detik. Karena file migrasi database di Rust tertanam di dalam binary, yang dikirim ke server cukup binary + `web/`.
- **Di Go**, lebih simpel lagi karena driver SQLite-nya murni Go (`modernc.org/sqlite`, tanpa butuh compiler C/CGO). Cukup jalankan `go run ./scripts/dev assets` untuk membuat aset ber-hash, lalu compile lewat `GOOS=linux GOARCH=<amd64|arm64> go build`. Bedanya, di Go folder `migrations/` dibaca dari disk, jadi folder ini ikut dikirim ke server.

Karena kedua stack membaca folder `web/` (dan `migrations/` di Go) relatif dari tempatnya berdiri, file service `systemd` selalu mewajibkan baris `WorkingDirectory=/opt/APP_NAME`.

### Jalur Docker (`deploy-docker.md`): kalau sudah terbiasa Docker

Kalau alur kerjamu memang sudah nyaman dengan Docker, agent akan meng-clone repo langsung di server, menjalankan `docker build -t APP_NAME:latest .`, lalu menyalakan **satu container** saja (tanpa `docker-compose`) dengan flag `-e` untuk konfigurasi dan bind mount `/var/lib/APP_NAME:/data` untuk database SQLite.

Dua hal yang perlu diketahui di jalur ini:
- **Izin folder data:** image berjalan sebagai user non-root (`UID 65532`), jadi agent menyerahkan kepemilikan folder `/var/lib/APP_NAME` ke UID tersebut agar SQLite bisa ditulis.
- **Waktu tunggu lebih lama:** karena compile dikerjakan di dalam VPS, build pertama di server kecil (khususnya Rust, karena template, aset, dan binary release dibangun di dalam image) memakan waktu **5–10 menit**. Build berikutnya jauh lebih cepat karena memakai cache layer dependency.

Default port di dalam container juga berbeda: Rust memakai `8081` (`-p APP_PORT:8081`) dan Go memakai `8080` (`-p APP_PORT:8080`). Untuk port host (`APP_PORT`), agent mengecek dulu dengan `ss -tlnp` dan otomatis mencari port kosong di sebelahnya kalau port yang kamu minta sudah terpakai.

## 5. Mengubah `http://IP:port` menjadi domain ber-HTTPS

Sampai titik ini aplikasi sudah menyala, tetapi jika dibuka lewat `http://203.0.113.5:8085`, browser akan menampilkan peringatan *"Not Secure"*. Lebih repot lagi, fitur login modern memakai cookie `Secure` yang ditolak oleh browser kalau koneksinya belum HTTPS.

Di sinilah kamu memilih salah satu dari dua prompt HTTPS. Keduanya juga otomatis menyalakan `TRUST_PROXY=true` di aplikasimu supaya fitur pembatas request (*rate limiter*) membaca IP asli pengunjung, bukan mengira semua orang berasal dari IP proxy yang sama.

### Pilihan A: `setup-cloudflare.md` (disarankan: lebih simpel dan lebih cepat)

Kalau domainmu dikelola di Cloudflare, ini pilihan yang paling disarankan. Kamu tidak perlu meng-install web server tambahan atau mengutak-atik file config reverse proxy di dalam VPS—cukup jadikan Cloudflare proxy sebagai pintu depan. Karena tidak ada reverse proxy lokal di antara Cloudflare dan aplikasimu, jalur request berkurang satu layer sehingga respons terasa lebih cepat.

Yang perlu kamu siapkan cuma satu API token dari dashboard Cloudflare (`dash.cloudflare.com/profile/api-tokens`, pakai template **"Edit zone DNS"** dan pastikan izin `Zone → DNS → Edit` serta `Zone → Read` aktif). Setelah itu, cukup **mention [`@prompts/setup-cloudflare.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/setup-cloudflare.md)** ke AI agent dan berikan empat detail yang diminta (`CLOUDFLARE_API_TOKEN`, `your-domain.com`, `SERVER_IP`, serta `APP_PORT` dari `deploy.env`).

Begitu kamu mention, agent langsung mengerjakan semuanya secara otomatis lewat API Cloudflare dan server VPS:

1. **Mengarahkan DNS lewat proxy Cloudflare.** Agent mencari Zone ID domainmu, lalu membuat atau memperbarui A record menuju `SERVER_IP` dengan mode `proxied: true` (awan oranye aktif).
2. **Mengaktifkan HTTPS dan membelokkan port lewat Origin Rule.** Mode SSL/TLS disetel ke **Flexible**: koneksi HTTPS dari browser berhenti di edge Cloudflare, lalu diteruskan lewat HTTP ke VPS (header `X-Forwarded-Proto` ikut dikirim agar cookie sesi tetap ditandai `Secure` lewat `TRUST_PROXY=true`). Secara bawaan, Cloudflare meneruskan HTTP ke port `80`, jadi supaya mengarah ke port aplikasi, pasang **Origin Rule** dengan filter **Hostname equals** host aplikasimu (misalnya `http.host eq "kasir.domain.com"`) lalu ubah **Destination Port** menjadi `APP_PORT` (misalnya `8085`). Karena memakai filter hostname spesifik, satu domain/VPS bisa dipakai banyak aplikasi sekaligus di port berbeda (`kasir.domain.com` ke `8085`, `absensi.domain.com` ke `8086`), tetap sebagai user non-root tanpa port `80`, dan tanpa perlu Caddy atau Nginx.
3. **Memasang dua cache rule khusus aset statis.** Lewat Rulesets API Cloudflare, agent membuat aturan cache hanya untuk aset: `/static/*` di-cache **1 bulan** (aman karena nama file CSS/JS sudah memakai hash isi dan *immutable*), sedangkan `/public/*` di-cache **1 hari** (mengikuti `max-age` dari origin). Agent mengambil rule yang sudah ada lebih dulu lalu menambahkan rule baru—bukan menghapus aturan lama di akunmu. Halaman HTML dan `/favicon.ico` dibiarkan `DYNAMIC` (tidak pernah di-cache) agar halaman akun satu pengguna tidak pernah tersaji ke pengguna lain.
4. **Mengunci akses `APP_PORT` hanya untuk IP Cloudflare (aspek keamanan).** Karena Cloudflare terhubung ke VPS langsung lewat `APP_PORT`, jangan biarkan port itu terbuka bebas ke internet—kalau dibiarkan terbuka, orang bisa menembak `http://IP:APP_PORT` secara langsung tanpa lewat HTTPS dan melewati perlindungan Cloudflare. Agent mengambil daftar rentang IP resmi Cloudflare dari `https://api.cloudflare.com/client/v4/ips`, lalu menyetel firewall UFW agar `APP_PORT` **hanya boleh diakses oleh IP Cloudflare tersebut** (ditambah port OpenSSH untukmu). Semua akses langsung dari IP lain otomatis ditolak.
5. **Verifikasi lima cek sekaligus:** mengecek `/healthz` mengembalikan `200`, mengetes file CSS ber-hash di `/static/*` dua kali sampai respons kedua menghasilkan `cf-cache-status: HIT` (begitu juga gambar di `/public/*`), memastikan halaman utama `/` tetap `DYNAMIC`/`BYPASS`/`MISS` (bukan `HIT`), dan melakukan smoke test CSRF (`POST /login` tanpa token harus ditolak dengan status `400`).

### Pilihan B: `setup-caddy.md` (alternatif tanpa Cloudflare)

Kalau domainmu tidak memakai Cloudflare, pakai Caddy sebagai reverse proxy di VPS. Agent akan meng-install Caddy (`apt install -y caddy`) dan membuat `/etc/caddy/Caddyfile` yang isinya cuma tiga baris:

```plaintext
your-domain.com {
  reverse_proxy 127.0.0.1:APP_PORT
}
```

Caddy otomatis mengurus sertifikat Let's Encrypt dan memperpanjangnya sendiri. Setelah Caddy menyala, agent membuka port `80` dan `443` di UFW (serta OpenSSH) dan **menutup `APP_PORT` dari akses publik** supaya semua pengunjung wajib lewat Caddy. Verifikasinya satu baris: `curl https://domain/healthz` harus membalas `200`.

## 6. Update aplikasi nanti: aman dan bisa rollback hitungan detik

Kekhawatiran terbesar orang yang baru pertama kali punya aplikasi online biasanya saat mau update: *"Kalau habis update malah error, aplikasi yang sedang dipakai orang langsung mati dong?"*

Di Fondasi, tiap kali selesai push kode baru ke GitHub, kamu cukup **mention [`@prompts/update-systemd.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/update-systemd.md) atau [`@prompts/update-docker.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/update-docker.md)** ke AI agent. Tidak ada data yang perlu diisi ulang karena agent otomatis membaca `deploy.env`. Total prosesnya **1–3 menit**, dengan jeda aplikasi berhenti sekitar **1 menit** saat menukar file program (agent akan memberi tahu sebelum service dimatikan).

Kenapa proses update ini aman? Karena prompt-nya memaksa agent menjalankan empat aturan yang lahir dari masalah nyata di produksi:

1. **Backup database hanya saat skema berubah.** Agent mengecek `git diff` dulu. Kalau cuma ubah tampilan atau teks tanpa menyentuh folder `migrations/`, backup dilewati. Kalau ada migrasi baru, SQLite di-backup langsung saat aplikasi masih jalan—aman berkat `busy_timeout` 5 detik—dan disimpan maksimal 3 cadangan terbaru.
2. **Aset web selalu naik satu paket utuh.** `manifest.json`, seluruh isi `web/static/*.<hash>.*`, dan `web/public/` tidak boleh dikirim sebagian-sebagian. Mengirim manifest baru tanpa file hash pasangannya (atau sebaliknya) memicu `404` yang bisa tersangkut di cache Cloudflare.
3. **Simpan file lama sebelum ditimpa (`server.prev`).** Di Linux, file program yang sedang menyala tidak bisa langsung ditimpa (akan muncul error `"Text file busy"`). Jadi agent mematikan service sebentar, menyimpan file program lama dengan nama `server.prev`, menaruh file baru, lalu menyalakan lagi. Kalau setelah dinyalakan ternyata pengecekan gagal, rollback-nya cuma hitungan detik: kembalikan `server.prev` dan nyalakan lagi. *(Di Docker, image lama diberi tag cadangan sebelum rebuild, jadi rollback cukup menyalakan ulang container lama tanpa compile ulang.)*
4. **Jangan jalankan mode dev atau tes sesudah build release.** Di Rust, menjalankan `cargo test`, `clippy`, atau `just dev` akan menghapus `manifest.json` dan file aset ber-hash. Di Go pun server dev menghapus file hash tersebut. Pastikan build release (atau langkah `assets` di Go) selalu menjadi langkah lokal paling akhir sebelum upload.

Setelah hidup kembali, agent mengecek lima hal: service berstatus `active`, hash binary cocok, `/healthz` membalas `200`, halaman login terbuka normal, dan setiap file ber-hash di HTML bisa diakses. Jika Litestream dipakai (alat backup otomatis SQLite yang dijelaskan di bagian berikutnya), agent ikut memastikan service-nya tetap menyala—karena Litestream hanya memantau catatan perubahan database dari samping, jadi tidak perlu dimatikan saat aplikasi di-update.

## 7. Backup database otomatis dengan Litestream

Kalau kamu cuma mengandalkan backup harian biasa (misalnya copy file database tiap jam 2 pagi), lalu jam 4 sore VPS bermasalah atau ada data yang tidak sengaja terhapus, semua transaksi seharian itu ikut hilang.

Di sinilah **Litestream** dipakai. Litestream adalah program kecil pendamping SQLite yang kerjanya seperti perekam otomatis terus-menerus. Setiap kali ada data baru masuk ke SQLite, SQLite menuliskannya ke file catatan perubahan sementara (*WAL*), dan Litestream langsung menyalin perubahan itu di belakang layar tanpa mengganggu atau memperlambat aplikasi. Hasilnya, kamu bisa memulihkan database ke menit atau detik tertentu sebelum masalah terjadi—bukan cuma kembali ke hasil backup semalam.

Saat deploy pertama, agent akan menanyakan mode backup yang ingin kamu pakai (`DEPLOY_LITESTREAM`):

- **`none` (tanpa Litestream)** — memakai backup harian lokal biasa (`sqlite3 ... ".backup ..."`) dan menyimpannya 7 hari. Praktis tanpa daftar layanan luar, tetapi data hari berjalan bisa hilang kalau crash di tengah hari, dan seluruh backup ikut hilang kalau VPS-nya rusak.
- **`file` (Litestream lokal)** — Litestream merekam perubahan secara terus-menerus ke folder lain di disk VPS yang sama. Berguna untuk memulihkan data ke titik waktu tertentu (*point-in-time recovery*) dalam hitungan detik kalau database korup atau salah hapus baris, tetapi tetap tidak selamat kalau satu VPS mati total.
- **`s3` (Litestream ke storage luar — disarankan untuk data penting)** — Litestream mengirim salinan database ke object storage di luar VPS memakai template `litestream.example.yml`. Jadi sekalipun VPS-nya rusak total, datamu aman dan tinggal dipulihkan ke VPS baru. Cloudflare R2 paling disarankan (ada kuota gratis ~10 GB dan gratis biaya tarik data saat restore), atau Backblaze B2 yang juga murah.

Catatan jujur soal biaya storage: hindari **Wasabi** untuk replika WAL Litestream. Wasabi menerapkan aturan retensi tagihan minimum 90 hari, padahal Litestream menyimpan segmen WAL dalam jendela sekitar 72 jam—ujungnya kamu tetap membayar segmen yang sebenarnya sudah dihapus. Wasabi cocok untuk arsip backup statis, bukan untuk streaming WAL dari Litestream.

## 8. Batas pendekatan ini dan checklist deploy pertama

Selama aplikasimu masih berjalan di satu VPS, alur enam prompt ini sudah lebih dari cukup untuk dipakai di produksi. Baru pikirkan pindah ke Postgres dan arsitektur multi-server kalau aplikasimu memang sudah butuh beberapa server sekaligus yang sama-sama menulis ke satu database.

### Checklist deploy pertama

- [ ] Pilih jalur pemula: mention [`@prompts/deploy-systemd.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/deploy-systemd.md) ke AI agent (1–3 menit, tanpa install Go/Rust/Docker di VPS)
- [ ] Berikan enam data awal saat diminta: nama app (huruf kecil), `USER@IP` SSH, repo GitHub, domain (atau `none`), path `/opt/nama-app`, dan port
- [ ] Siapkan dua jawaban wajib: domain asli (`https://...`) dan driver email (`smtp`, `resend`, atau `cloudflare`) beserta kredensialnya
- [ ] Biarkan agent mengerjakan seluruh setup otomatis, lalu tunggu laporan verifikasi (`/healthz` 200 dan `md5sum` cocok)
- [ ] Pasang HTTPS: cukup mention [`@prompts/setup-cloudflare.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/setup-cloudflare.md) (disarankan, lebih simpel tanpa config reverse proxy di VPS) atau [`@prompts/setup-caddy.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/setup-caddy.md) (alternatif kalau domain tidak memakai Cloudflare)
- [ ] Pilih mode backup (`none`, `file`, atau `s3`)—pakai `s3` untuk data yang tidak boleh hilang
- [ ] Setiap habis push perubahan baru, cukup mention [`@prompts/update-systemd.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/update-systemd.md) atau [`@prompts/update-docker.md`](https://github.com/maulanashalihin/fondasi/blob/main/prompts/update-docker.md)—tanpa edit dan tanpa hafalan perintah apa pun

Keenam file prompt lengkapnya bisa langsung dilihat di folder [`prompts/`](https://github.com/maulanashalihin/fondasi-rust/tree/main/prompts) pada repo [fondasi-rust](https://github.com/maulanashalihin/fondasi-rust) maupun [fondasi](https://github.com/maulanashalihin/fondasi) (Go).
