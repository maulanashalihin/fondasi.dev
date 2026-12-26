---
title: "Browser untuk AI Agent: blood-browser, Bonker, dan Playwright CLI Diuji Langsung"
description: "Empat cara memberi AI agent sebuah browser diuji pada tugas yang sama: ekstraksi halaman, login SauceDemo, suite Playwright dengan locator rusak, tracing, storage, security allowlist, dan cross-browser. Hasilnya bukan satu pemenang, melainkan urutan pakai berdasarkan jenis tugas."
category: "architecture"
publishedAt: "2026-12-26"
readingTime: "12 menit baca"
---

AI agent tidak membuka browser untuk menonton. Ia membuka halaman untuk membaca isinya, melakukan aksi, lalu memeriksa apakah aksi itu berhasil. Empat tool yang diuji di sini menjawab kebutuhan itu dengan cara berbeda. blood-browser adalah browser headless dengan engine buatan sendiri yang berfokus pada ekstraksi. agent-browser adalah CLI Rust dari Vercel Labs yang menggerakkan Chrome dan Firefox lewat CDP dan WebDriver BiDi, dengan snapshot ringkas dan kontrol keamanan bawaan. Bonker adalah driver yang menjalankan browser asli Chromium, WebKit, dan Firefox melalui API Playwright, dengan test runner dan CLI agent di atasnya. playwright-cli adalah CLI agent resmi dari tim Playwright.

Pengujian dilakukan di satu Mac Apple Silicon dengan blood-browser 0.1.1, agent-browser 0.45.1, Bonker v0.3.0, dan playwright-cli global yang dipasangkan dengan `@playwright/test` lokal. Halaman ujinya example.org, playwright.dev, halaman tabel MDN, dan SauceDemo. Satu halaman lokal yang sengaja menulis console error dan request 404 dipakai untuk pengujian console dan network. Angka di artikel ini adalah hasil ukur langsung di mesin tersebut, kecuali yang secara eksplisit disebut klaim vendor.

## blood-browser: lapisan baca dan ekstraksi

blood-browser menjalankan JavaScript, lalu mengembalikan HTML, teks, data terstruktur, screenshot, atau PDF. Tidak ada Chromium di dalamnya dan tidak perlu display. Perintahnya satu baris per tugas:

```sh
blood-browser markdown https://playwright.dev
blood-browser tables --format json https://developer.mozilla.org/en-US/docs/Web/HTML/Element/table
blood-browser screenshot https://playwright.dev -o page.png
```

Perintah pertama mengembalikan Markdown yang siap dibaca model. Perintah kedua mengembalikan isi tabel sebagai JSON. Perintah ketiga menyimpan screenshot halaman.

Hasil ukurnya konsisten dengan desain itu. Markdown example.org selesai dalam 0,26 detik. Isi halamannya lengkap, meskipun heading “Example Domain” tidak ikut masuk ke output. Markdown playwright.dev selesai dalam 2,80 detik dengan 6.264 karakter berisi heading, link, dan blok kode. Screenshot playwright.dev selesai dalam 1,06 detik, dan secara visual nyaris identik dengan screenshot Chromium pada halaman yang sama. Ekstraksi tabel MDN selesai dalam 1,42 detik. Evaluasi JavaScript untuk mengambil judul dan jumlah link selesai dalam 0,90 detik.

Mode agent-nya persisten di dalam satu proses dan menerima slash command seperti `/goto`, `/tree`, `/click`, dan `/fill`. Login SauceDemo berhasil melalui jalur ini setelah satu penyesuaian penting: pengisian password literal ditolak dengan pesan yang mengharuskan env secret. Setelah password diberikan lewat grant env, sesi yang sama mencapai halaman inventory dalam 2,27 detik. Penolakan itu adalah friction, tetapi friction yang disengaja. Password agent tidak berakhir sebagai teks di transcript.

Batasnya juga nyata dan sebagian diakui dokumentasinya sendiri. JavaScript berjalan di interpreter tanpa compiler machine-code, sehingga skrip yang berat lebih lambat daripada di Chrome. Video dan audio tidak diputar; elemen video hanya menampilkan poster. Conformance yang diterbitkan vendor melaporkan 69,9% file testharness.js dari Web Platform Tests lulus, meskipun subset Playwright page mencapai 99,73%. Angka subset itu jangan dibaca sebagai cakupan web umum. Blood masih pre-alpha dan TLS-nya belum diaudit eksternal.

Dukungan CDP-nya luas di atas kertas, termasuk domain Accessibility, DOM, Network, Storage, Emulation, dan Fetch. Dokumentasinya sendiri membagi command menjadi Handler, Fixed reply, dan Refused. Fixed reply berarti server mengakui panggilan tanpa menerapkan efeknya. Beberapa command penting masuk kategori itu. Attach melalui `connectOverCDP` dan contoh klik dari dokumentasi Playwright mereka terbukti jalan saat diuji. Tracing melalui CDP sebaliknya hang lebih dari 60 detik pada pengujian live. Server CDP-nya juga wedge setelah sesi pertama ditutup, sehingga harus dimatikan paksa dan dinyalakan ulang. Dukungan CDP blood-browser adalah jalur kompatibilitas untuk langkah halaman sederhana, bukan pengganti test runner.

## agent-browser: loop Chrome paling ringan, tanpa test runner

agent-browser adalah CLI Rust dari Vercel Labs yang browser-nya tetap terbuka di belakang daemon antar-perintah. Snapshot mengembalikan accessibility tree ringkas dengan ref per elemen, lalu agent bertindak memakai ref itu. Pengukuran warm pada pengujian ini: snapshot 0,01–0,02 detik, `fill` 0,07–0,09 detik, `click` 0,06 detik. Angka itu dari pemanggilan biner langsung, bukan melalui `npx`, jadi perbandingan overhead per perintah dengan Bonker tidak sepenuhnya setara. Snapshot interaktif SauceDemo hanya 346 karakter. Login SauceDemo berhasil end-to-end dengan alur yang sama: snapshot, ambil ref textbox dan tombol, `fill`, `click`, lalu snapshot ulang menunjukkan halaman inventory. Jawaban aksi defaultnya sangat pendek; detail perubahan harus diminta dengan `--observe` atau snapshot berikutnya.

Ada juga command `read` untuk teks halaman yang siap dibaca agent tanpa membuka sesi interaktif. Pada playwright.dev, `read` menghasilkan 3.550 karakter teks polos dalam 0,21 detik warm. Markdown blood-browser pada halaman yang sama lebih kaya, berisi heading, link, dan blok kode. Pilihannya adalah ringkas melawan kaya. Untuk sekadar mengetahui isi halaman, `read` selesai lebih cepat dan lebih murah. Untuk materi yang akan dikutip atau diolah lagi, Markdown blood-browser lebih berguna.

Perintah inspeksinya lengkap untuk ukuran CLI agent. `console` menampilkan semua level log, termasuk warning yang dipicu klik. `errors` terpisah untuk uncaught page errors. `network requests` menampilkan method, URL, tipe, dan status, termasuk request 404 dari halaman probe lokal. Subcommand route, unroute, request, dan har tercantum di usage, tetapi tidak diuji detail di sini. `record start/stop` menghasilkan video `.webm` 30fps yang terbukti tersimpan. `trace start/stop` menghasilkan trace Chrome DevTools JSON. Keduanya berbeda format dari artefak test runner: ini bukan `trace.zip` Playwright dan bukan screencast API per frame.

Emulasi mobilenya bekerja lewat dua jalur berbeda yang mudah tertukar. Flag `--device` hanya berlaku untuk provider iOS; pada engine Chrome ia diabaikan dan sesi tetap desktop 1280px touch 0. Cara yang benar untuk Chrome adalah `set device "iPhone 14"` lalu navigasi ulang. Hasil pengujian langsung: viewport 390px, touch points 5, user agent iPhone. Allowlist domain yang diuji dengan env var memblokir saucedemo.com saat hanya example.org yang diizinkan, dan tetap mengizinkan example.org. Action policy, confirmation, dan vault tercantum di help dan env vars, tetapi hanya allowlist yang diuji live di sini.

Batasnya sama jelasnya. Tidak ada engine WebKit: `--engine webkit` ditolak dengan daftar engine yang didukung, yaitu chrome, lightpanda, obscura, dan firefox. Lightpanda belum terpasang dan harus diinstall terpisah. Firefox tidak ditemukan dan memerlukan aplikasi Firefox 150 atau lebih baru yang terpisah; build Firefox dari Playwright yang sudah ada di disk pun tidak terdeteksi. Klik teks yang tidak ada gagal seketika dalam 0,01 detik tanpa auto-waiting, jadi elemen yang muncul belakangan harus ditunggu secara eksplisit dengan command `wait`. Tidak ada test runner, tidak ada UI mode, dan tidak ada screencast API. MCP stdio-nya menjawab dengan 36 core tools termasuk tabs, dialogs, flows, dan read. Multi-tab serta state save/load tercantum di help dan daftar tools MCP, tetapi tidak diuji live di artikel ini.

## Bonker: browser asli dengan fast-fail dan jawaban pendek

Bonker menjawab kebutuhan yang berbeda dari agent-browser: bukan loop eksplorasi Chrome, melainkan suite yang bisa diulang. Ia tidak membawa engine sendiri. Ia mengimplementasikan API Playwright — `Page`, `Locator`, dan `expect` — di atas browser asli Chromium, WebKit, dan Firefox, lalu menambahkan CLI agent miliknya dan test runner yang menjalankan file Playwright yang sudah ada tanpa perubahan.

Alur agent-nya pendek:

```console
$ bonker open https://www.saucedemo.com/
$ bonker fill Username standard_user
$ bonker fill Password secret_sauce
$ bonker click Login
$ bonker expect Products
yes: "Products" is on the page
```

Setiap aksi membalas dengan perubahan halaman, console error, dan failed request yang terjadi. Perintah `expect` menjawab dalam 31 karakter pada pengujian ini. Sesi yang sama bisa disimpan menjadi file test dengan `bonker save`, sehingga pekerjaan agent berikutnya tidak perlu diulang oleh agent.

Hasil login SauceDemo melalui jalur ini berhasil. Perintah warm berjalan 0,17–0,24 detik per panggilan melalui `npx`. Buka halaman contoh dalam keadaan cold butuh 1,80 detik, setara dengan cold open playwright-cli pada pengukuran sebelumnya. Keunggulan Bonker bukan pada pembukaan pertama, melainkan pada dua hal lain: jawaban yang pendek dan kegagalan yang cepat dijelaskan.

Perbedaan itu paling terlihat pada test dengan locator yang sengaja dibuat rusak. File yang sama dijalankan oleh kedua runner:

```ts
test('broken locator times out', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Save changes' }).click();
});
```

| Pengujian | Bonker | Playwright |
|---|---|---|
| Test lulus, assert judul | 652 ms | 320 ms |
| Test locator rusak | Gagal 5,9 dtk, dengan diagnosis elemen terdekat | Gagal 30,0 dtk, timeout penuh |
| Total suite dua test | 6,2 dtk | 32,0 dtk |

Bonker menghentikan tunggu setelah 5,2 detik karena halaman sudah tidak berubah dan tidak ada request yang berjalan. Pesan gagalnya menyebut tidak ada elemen dengan role button pada halaman tersebut. Playwright menunggu sampai timeout test 30 detik habis dengan call log generik. Arah sebaliknya juga terlihat: test yang lulus justru lebih lambat di Bonker pada sampel kecil ini. Kecepatan Bonker terkonsentrasi pada kegagalan, bukan pada suite yang hijau.

Artefak tracing dan video pada test gagal adalah identik di kedua runner: `trace.zip`, `video.webm`, `failed.png`, dan `error-context.md`. Probe API langsung juga menunjukkan `page.video()`, `tracing.start/stop`, `storageState`, CDP session, dan `launchServer` Chromium bekerja di Bonker. Dua batas yang dikonfirmasi langsung adalah screencast dan protokol `connect()` ke server Playwright. Akses `page.screencast` melempar error bahwa bagian itu belum ada di Bonker. Panggilan `connect()` ditolak secara eksplisit dengan arahan memakai `connectOverCDP`, yang memang bekerja.

Console dan network pada halaman lokal yang dibuat untuk pengujian memperlihatkan perbedaan kedalaman. Bonker melaporkan console error dan request 404 secara inline pada jawaban `open`. Peringatan console dari klik tidak muncul di jawaban berikutnya. playwright-cli sebaliknya menyediakan command `console` untuk semua level log beserta nomor baris, dan `requests` untuk daftar request yang bisa diperiksa per index. Bonker cukup untuk notice, playwright-cli lebih dalam untuk investigasi.

Storage dan multi-tab bekerja di keduanya. Bonker membuka tab kedua lewat `window.open`, menampilkannya lewat `tabs`, dan menyimpan cookies beserta storage dalam satu file state yang permission-nya 600. playwright-cli lebih granular: `tab-new`, `tab-list`, `cookie-set`, `localstorage-set`, dan `state-save` adalah perintah terpisah.

Cross-browser juga bekerja di keduanya setelah build yang selaras versi terpasang. WebKit asli membuka SauceDemo di Bonker dan di playwright-cli. Emulasi mobile bekerja: Pixel 7 pada Bonker menghasilkan viewport 412px dengan touch, Pixel 10 pada playwright-cli menghasilkan 360px dengan touch. Firefox gagal diluncurkan oleh **kedua** tool di Mac pengujian ini meskipun build-nya sudah terunduh. Itu masalah build dan sistem operasi pada mesin uji, bukan pembeda Bonker terhadap Playwright.

Beberapa klaim Bonker belum diuji di sini: `--only-changed`, `--warm`, `--hold`, diagnosis `flaky`, `proof`, serta `track` dan `film` untuk motion frame-perfect. Fitur-fitur itu terdokumentasi dan benchmark vendor di repo-nya menyertakan data mentah, tetapi artikel ini tidak menghitungnya sebagai hasil terukur lokal.

## Playwright CLI: lapis terakhir yang tersisa

playwright-cli tetap menjadi satu-satunya dari empat tool ini yang menyediakan UI mode test runner, API screencast, dan protokol `connect()` ke server Playwright. Inspeksi console/network-nya juga yang paling dalam: detail per-request dan nomor baris sumber. Ekosistemnya juga yang paling lengkap: 850 method API Playwright, tracing dan video recording dari CLI maupun test runner, storage state granular, multi-tab, route mocking, dan dukungan device emulation.

Harga dari kelengkapan itu terlihat pada friksi operasional. Browser harus diunduh per versi core yang terpasang. Pada pengujian cross-browser, playwright-cli global menolak build WebKit yang baru diunduh `@playwright/test` lokal karena nomor build tidak cocok, lalu harus memasang build versinya sendiri lewat `playwright-cli install-browser`. Snapshot halaman yang besar juga menghasilkan output YAML yang panjang dibanding jawaban pendek Bonker. Untuk pekerjaan agent yang berulang, token output adalah biaya yang nyata, bukan detail kosmetik.

## Perbandingan kemampuan

| Kemampuan | blood-browser | agent-browser | Bonker | Playwright |
|---|---|---|---|---|
| Ekstraksi satu perintah: markdown, tabel, JSON | Ada, teruji (markdown/tabel) | Ada via `read` (teks polos, teruji) | Tidak ada padanan one-shot | Tidak ada, perlu `eval` |
| Agent CLI persisten | Ada, REPL dan MCP | Ada, daemon dan MCP 36 tools | Ada, daemon dan MCP | Ada, daemon dan sesi |
| Test suite Playwright tanpa perubahan | Tidak ada runner | Tidak ada runner | Ada, 799 dari 850 method | Ada, lengkap |
| UI mode dan locator picker | Tidak ada | Tidak ada | Tidak ada | Ada |
| Screencast API | Handler CDP tercatat, belum teruji live | Tidak ada API screencast; ada record webm via CLI | Melempar error belum tersedia | Ada |
| `connect()` ke server Playwright | Tidak, hanya `connectOverCDP` | Attach CDP tercantum di help, belum diuji live | Ditolak eksplisit, `connectOverCDP` ada | Ada |
| Tracing dan video | CDP tracing hang saat diuji live | Record `.webm` dan DevTools trace JSON teruji | `trace.zip` dan `video.webm` teruji | `trace.zip` dan `video.webm` teruji |
| Inspeksi console/network | Parsial melalui CDP | Command `console`/`errors`/`network` teruji, tanpa nomor baris | Inline error dan failed request | Command khusus mendalam |
| Storage dan multi-tab | Snapshot parsial menurut docs | Tercantum di help dan MCP, belum diuji live di sini | Save satu file dan tabs teruji | Granular dan teruji |
| Engine browser asli | Tidak, satu engine sendiri | Chrome dan Firefox* (Lightpanda/Obscura alternatif), tanpa WebKit | Chromium, WebKit, Firefox* | Chromium, WebKit, Firefox* |
| Motion track/film deterministik | Tidak ada padanan langsung | Record ada; track deterministik tidak | Ada, belum diuji lokal | Video biasa 25 fps secara default |

*Firefox gagal diluncurkan Bonker dan playwright-cli di Mac pengujian, dan tidak ditemukan agent-browser sebagai aplikasi sistem terpisah. WebKit bekerja di Bonker dan playwright-cli setelah build selaras versi terpasang.

## Satu catatan tentang Hemoglobin

Hemoglobin adalah browser penuh lain yang ditulis dari nol dalam Blood, dengan engine HTML, CSS, JavaScript, dan Wasm sendiri. Di Mac pengujian, proyek ini bisa dibangun setelah tiga patch porting: mengganti `pipe2` khusus Linux, menonaktifkan sandbox seccomp khusus Linux, dan mengganti `/proc/self/exe` dengan path executable lintas platform. Mode CLI dan daemon-nya kemudian terbukti jalan, termasuk login SauceDemo.

Ia tetap dikeluarkan dari rekomendasi. Sandbox halaman di macOS menjadi no-op pada port tersebut, window-nya bergantung pada XQuartz, dan README proyeknya sendiri menyatakan banyak situs belum bekerja dan keamanannya belum diaudit. Browser engine buatan sendiri bukan hal yang mustahil — blood-browser membuktikan itu pada skala subset yang diukur. Biaya yang sebenarnya adalah porting platform, keamanan proses, dan fidelitas terhadap web yang nyata. Hemoglobin ditemukan di ketiganya pada saat pengujian, lalu dihapus dari disk.

## Workflow yang kami pakai

Workflow ini sekarang tertulis di instruksi agent global kami, agar sesi agent berikutnya tidak mulai dari nol dan tidak mengulang riset yang sama. Ia bukan tangga yang wajib dinaiki semua dari awal, melainkan urutan eskalasi biaya: pilih lapis termurah yang kapabilitasnya cukup untuk jenis tugasnya, lompat langsung berdasarkan sinyal tugas, dan naik hanya ketika output kosong, mencurigakan, atau memang melampaui kapabilitas lapis sebelumnya.

1. **Statis — `webfetch`.** Bacaan dokumentasi dan artikel polos. Dilewati bila sinyal awalnya sudah jelas butuh JavaScript, login, atau interaksi.
2. **Baca dan ekstraksi — `blood-browser`.** Markdown, tabel JSON, teks, screenshot, PDF, `eval`, atau sesi `agent` untuk interaksi ringan. Password hanya lewat env secret.
3. **Loop agent Chrome — `agent-browser`.** Eksplorasi dan verifikasi sesi yang berjalan dengan jawaban pendek: snapshot interaktif, `read`, command `console`/`network`, `record`/`trace`, `set device`, allowlist domain, dan MCP. Bukan test runner, bukan WebKit, dan klik teks tidak auto-wait.
4. **Suite dan loop yang harus jadi test — `bonker`.** Suite Playwright rutin yang dijalankan apa adanya, kegagalan locator yang berhenti cepat dengan diagnosis, sesi yang disimpan menjadi spec, `proof` before/after, dan motion `track`/`film`.
5. **Residual dan pembuktian — `playwright-cli`.** UI mode dan locator picker, screencast, `connect()` ke server Playwright, tracing/video dari CLI, drill-down console/network, storage granular, method yang belum ada di Bonker, dan fidelity WebKit. Naik ke sini juga kapan pun output lapis bawah kosong, terblokir, atau mencurigakan.

Pertanyaan yang menentukan bukan “tool mana yang terbaik”, melainkan tugas ini butuh **dibaca**, **dijalankan sebagai loop**, **diverifikasi sebagai test**, atau **dibuktikan**. Pembacaan paling murah dikerjakan blood-browser. Loop interaktif Chrome paling ringan dikerjakan agent-browser. Verifikasi berulang paling efisien dikerjakan Bonker, terutama ketika kegagalan adalah hal yang ingin ditemukan dengan cepat. Pembuktian — visual, lintas engine, atau perilaku browser yang sebenarnya — adalah wilayah Playwright. Mengacak keempatnya sebagai satu alat serba bisa adalah kesalahan yang sama dari arah berlawanan: blood-browser bukan test runner, agent-browser bukan extractor kaya dan bukan runner, Bonker bukan extractor one-shot, dan playwright-cli bukan cara termurah untuk membaca halaman.

Batas pengujian artikel ini juga perlu dicatat. Semua ukuran berasal dari satu Mac Apple Silicon, satu rangkaian halaman sampel, dan versi awal tool-tool ini. Klaim vendor yang belum diulang di sini ditandai sebagai klaim vendor. Sebelum menjatuhkan playwright-cli dari sebuah proyek sungguhan, jalankan suite proyek itu sendiri di kedua runner dan bandingkan hasilnya — persis seperti cara Bonker disarankan untuk dicoba: di branch terpisah, dengan jalan pulang yang tetap terbuka.

## Sumber dan batas klaim

- Dokumentasi yang dirujuk: [Blood Browser docs](https://bloodbrowser.context.dev/docs) (khususnya *Known limitations*, *CDP support*, dan *Playwright*), [repo agent-browser](https://github.com/vercel-labs/agent-browser), [repo Bonker](https://github.com/andreaskruszakin/Bonker) termasuk folder `bench/` dan dokumen deklarasi method yang hilang, serta dokumentasi Playwright untuk UI mode dan tracing.
- Angka waktu, ukuran output, artefak test, dan hasil probe API dalam artikel ini adalah pengukuran langsung di mesin pengujian. Angka benchmark vendor hanya dipakai bila dinyatakan sebagai klaim vendor.
- Versi yang diuji: blood-browser 0.1.1, agent-browser 0.45.1 (dengan Chrome 159 dari `agent-browser install`), Bonker v0.3.0 (release terbit terbaru saat pengujian; tarball v0.4.0 yang disebut README main masih 404), playwright-cli global, dan `@playwright/test` lokal.
