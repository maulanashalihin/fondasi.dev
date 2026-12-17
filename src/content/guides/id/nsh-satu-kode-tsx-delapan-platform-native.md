---
title: "Native Shell: Satu Kode TSX untuk Delapan Platform Native"
description: "Native Shell (NSH) menjalankan satu codebase TSX sebagai aplikasi native di iOS, Android, macOS, Windows, Linux, web, TUI, dan GPUI. Bundle contoh berukuran 1341 B (sekitar 1,3 KB), dengan first frame ~0,8 ms dalam pengujian lokal di Mac ARM64."
category: "architecture"
publishedAt: "2026-12-08"
readingTime: "10 menit baca"
---

Native Shell (NSH) adalah framework untuk membangun aplikasi lintas-platform dengan TSX dan Tailwind. Satu codebase dapat ditargetkan ke iOS, Android, macOS, Windows, Linux, web, TUI, dan GPUI. Di setiap target, hasilnya bukan halaman web di dalam window, melainkan view asli sistem operasi tersebut.

Pendekatan itu berbeda dari Electron dan Tauri, yang menampilkan halaman web melalui webview. Electron menyertakan Chromium, sedangkan Tauri lebih ringan dan tetap memakai Rust di sisi backend. Hasilnya tetap antarmuka berbasis HTML dan CSS. Flutter menggambar seluruh UI sendiri, sehingga tampilannya konsisten antarplatform, tetapi kontrol teks dan inputnya bukan kontrol bawaan OS. React Native memakai view native di mobile, tetapi dukungan desktop dan webnya bergantung pada proyek terpisah.

Pengembang tidak perlu mempelajari Swift, Kotlin, Win32, atau GTK untuk menulis antarmukanya. Skill yang dipakai adalah TSX dan Tailwind, bahasa yang sama dengan pengembangan web. Perbedaannya ada pada hasil akhirnya: `UIView` di iOS, Android views di Android, `NSView` di macOS, dan elemen HTML asli di web. Artikel ini memakai NSH versi `0.8.1`.

## Arsitektur: TSX, QuickJS, Rust, dan view native

Prinsip NSH dapat diringkaskan dalam satu alur berikut:

```
TSX (kode kamu, tipis) -> QuickJS bytecode -> mesin Rust (signal, layout Taffy, commit) -> view ASLI tiap OS
```

Satu komponen `View` yang sama dipetakan menjadi `UIView` di iOS, `ViewGroup` di Android, `NSView` di macOS, window Win32 di Windows, widget GTK 4 di Linux, elemen HTML di web, dan sel karakter di terminal. Karena bentuk akhirnya adalah kontrol asli OS, teks diedit memakai editor bawaan sistem operasi. Seleksi teks, copy-paste, input bahasa, dan screen reader mengikuti perilaku OS. Fitur teks baru dari sistem operasi juga tersedia bagi aplikasi tanpa menunggu pembaruan framework.

Di sisi runtime, hanya kode aplikasi yang berjalan sebagai JavaScript pada QuickJS. Reactive graph, diffing, layout, animasi, dan virtualisasi list dikerjakan oleh Rust di luar thread JavaScript. Main thread tidak menunggu kode aplikasi. Scroll pada 120 FPS adalah konsekuensi dari pembagian kerja tersebut, bukan hasil optimasi tambahan di lapisan UI.

Aplikasi juga dapat ditulis sepenuhnya dalam Rust, tanpa JavaScript sama sekali. Untuk aplikasi TSX yang memerlukan operasi berat, modul Rust dapat ditambahkan melalui `ext/` atau nshm dan dipanggil langsung. Pengurutan 100 ribu baris melalui jalur itu dilaporkan memerlukan sekitar 3 ms, setara dengan Rust murni.

## Pengukuran lokal di Mac ARM64

Angka berikut berasal dari pengujian lokal di Mac ARM64, bukan dari bahan promosi upstream.

| Yang diukur | Hasil | Artinya |
|---|---|---|
| Install | `curl ... \| sh`, satu binary `nsh` | Tanpa Node, tanpa Metro, tanpa Gradle buat jalan pertama |
| Bundle contoh | 1341 B dalam 1,7 ms | Runtime berjalan native, bukan bundle JavaScript besar |
| Test headless | 1 passed dalam 56 ms | Test pertama selesai dalam 56 ms |
| First frame (`--trace`) | eval 434µs, total 835µs | Sekitar seratus kali lebih cepat daripada ambang respons visual 100 ms |
| Satu commit tap | 19 ops, 5 nodes, 99µs | Hanya teks angkanya yang berubah. Sisanya tidak disentuh |

Contohnya dapat dibuat dan dijalankan dengan perintah berikut:

```
nsh init demo --template ts
nsh check demo
nsh test demo
nsh test demo/App.tsx --trace
nsh run demo
```

Perintah `nsh run demo` membuka window AppKit berisi counter dan tombol `Tap`. Mengedit file lalu menyimpannya memicu hot update tanpa restart aplikasi. Angka yang dilaporkan upstream adalah engine start 75–155µs, satu tap ~0,12 ms, hello world web ~1,1 MB download, dan memori macOS hanya ~8 MB di atas window kosong. Trace lokal di atas, terutama total first frame 835µs, konsisten dengan klaim tersebut.

## Contoh counter dalam TSX

Contoh aplikasi paling kecil di NSH adalah counter berikut:

```tsx
import { mount, signal, Text, View } from "nsh";

function App() {
  const count = signal(0); // nilai yang memicu pembaruan teks saat berubah
  return (
    <View class="flex-1 items-center justify-center gap-4 bg-background">
      <Text class="text-3xl font-semibold text-foreground">{count()}</Text>
      <View
        onPress={() => count.update((c) => c + 1)} // tombol native, feedback di main thread
        role="button"
        class="rounded-(--radius) bg-primary px-5 py-3 active:bg-primary/90"
      >
        <Text class="text-lg text-primary-foreground">Tap</Text>
      </View>
    </View>
  );
}

mount(App);
```

Tidak ada `useMemo`, tidak ada `useCallback`, dan tidak ada dependency array. Komponen hanya berjalan sekali. Ekspresi `{count()}` di dalam JSX dikompilasi menjadi langganan signal. Saat nilai berubah, hanya teks tersebut yang dikirim ulang sebagai satu batch view ops per frame.

Styling-nya memakai kelas Tailwind sungguhan, termasuk `flex-1`, `gap-4`, `bg-primary`, `active:`, `dark:`, `md:`, dan `ios:`. Kelas tersebut tidak menjadi CSS. Rust me-resolve-nya menjadi style native. Token tema seperti `background`, `foreground`, `primary`, dan `radius` juga mengikuti dark mode secara otomatis.

## Modul UI yang dimuat setelah aplikasi terpasang

Bagian lain yang membedakan NSH adalah kemampuan aplikasi yang sudah dirilis untuk memuat modul TSX baru saat aplikasi berjalan. Modul tersebut dapat ditulis oleh tim pengembang atau dihasilkan oleh model AI, lalu didistribusikan sebagai paket `.nshpkg`.

Paket ditandatangani dengan Ed25519 dan diverifikasi terhadap root key serta revocation list. Setelah lolos verifikasi, modul dijalankan di VM sendiri dengan batas memori, waktu, dan node. Modul hanya menerima capability yang diizinkan host, yaitu `NshAppView`, `NshView`, atau `AppView`.

Sebagai contoh, aplikasi yang sudah terpasang dapat memuat modul TSX baru yang berisi layar promosi. Modul itu ditandatangani server, kemudian diunduh dan ditampilkan secara native oleh aplikasi, tanpa pembaruan melalui App Store. Mekanisme ini mencakup plugin system dan UI yang dihasilkan AI, dengan verifikasi tanda tangan dan batasan capability sejak awal.

## Batasan NSH 0.8.x

NSH masih berada pada seri `0.8.x`, sehingga ada beberapa batasan yang perlu diperhatikan sebelum dipakai untuk produksi.

- **API dapat berubah.** Versi perlu dikunci sebelum dipakai secara serius.
- **Ekosistem masih kecil.** Paket React Native tidak berjalan di NSH. Komponen visual perlu dibuat sendiri di atas `nsh/base`.
- **Alat platform tetap diperlukan.** iOS membutuhkan Xcode dan simulator, Android membutuhkan SDK dan emulator, dan Linux membutuhkan GTK 4.14+. Di Mac dengan command line tools, target `macos`, `web`, `tui`, dan `gpui` dapat langsung dipakai.
- **Binary belum ditandatangani.** Installer tersedia melalui `curl`, sedangkan unduhan melalui browser terkena quarantine macOS.
- **Library yang sudah matang tetap lebih siap dipakai.** React Native atau pengembangan native murni masih lebih kuat apabila aplikasi membutuhkan library yang mapan dalam waktu dekat. NSH lebih sesuai untuk satu repo yang menargetkan mobile, desktop, web, dan terminal dengan runtime Rust.

NSH paling sesuai apabila tim siap mengunci versi, membangun komponen sendiri, dan mengutamakan satu codebase untuk delapan platform. Apabila aplikasi memerlukan library map, payment, dan push notification yang sudah matang dalam waktu dekat, pilihan yang sudah mapan akan lebih realistis.

## Mencoba NSH

Instalasi awal memakai `curl -fsSL https://nsh.dev/install.sh | sh`, dengan `~/.local/bin` di `PATH`. Komponen yang diperlukan untuk contoh ini dapat ditambahkan dengan `nsh component add web tui gpui macos-linker`, lalu contoh dibuat dengan `nsh init demo --template ts`.

Pemeriksaan dan pengukuran dapat dijalankan dengan `nsh check demo && nsh test demo && nsh test demo/App.tsx --trace`, sebelum menjalankan aplikasi melalui `nsh run demo`. Contoh yang sama juga dapat dijalankan dengan `--target web` dan `--target tui`. Mengubah tombol lalu menyimpan file akan menunjukkan hot update tanpa restart.

Langkah berikutnya adalah mempelajari `nsh/base` dan `nsh/desktop`, serta membangun paket aplikasi dengan `nsh package demo --target macos`.

Perbedaan utama NSH bukan hanya jumlah platform yang didukung. Selama framework lintas-platform umumnya menampilkan webview atau menggambar UI sendiri, NSH mempertahankan view asli setiap OS dan menjalankan pekerjaan framework di Rust. Karena itu perilaku teks, input, dan aksesibilitas mengikuti sistem operasi, alih-alih meniru perilaku tersebut di dalam framework.
