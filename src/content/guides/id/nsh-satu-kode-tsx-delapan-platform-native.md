---
title: "Native Shell: Satu Kode TSX untuk Delapan Platform Native"
description: "Produk ini keren banget: satu kode TSX jadi aplikasi native di iOS, Android, macOS, Windows, Linux, web, TUI, dan GPUI. Mesin Rust, view asli tiap OS, bundle 1,3 KB, first frame ~0,8 ms di uji lokal."
category: "architecture"
publishedAt: "2026-12-08"
readingTime: "10 menit baca"
---

Sudah lama pola aplikasi lintas-platform itu begitu-begitu saja: bungkus web jadi aplikasi lewat webview. Electron bawa Chromium segede gaban, Tauri lebih ramping dan Rust di belakangnya, tapi ujung-ujungnya tetap halaman web di dalam window. Enteng di awal, lalu berasa bedanya: scroll berat, teks bukan teks asli, aksesibilitas tempelan.

Native Shell memutus pola itu. Yang kamu bawa cuma skill yang sudah kamu punya — TSX dan Tailwind. Tidak perlu belajar Swift, Kotlin, Win32, atau GTK. Tulis sekali, yang keluar view asli tiap OS: UIKit di iPhone, Android views di HP murah, AppKit di Mac, HTML beneran di web. Rasanya beda sejak window pertama dibuka: ini aplikasi native, bukan web yang dipoles. Versi yang kami coba `0.8.1`, dan kesan pertamanya kuat: akhirnya ada yang menyelesaikan masalah ini dengan cara yang benar.

## 1. Kenapa ini keren banget: logika tipis, otot Rust, wajah asli

Kebanyakan framework lintas-platform itu curang di satu sisi. Electron bawa satu browser utuh ke mana-mana — berat. Flutter gambar semuanya sendiri — konsisten, tapi teks dan input-nya tiruan. React Native bagus di mobile, tapi desktop dan web-nya proyek orang lain.

NSH tidak main tiruan. Prinsipnya brutal dan elegan:

```
TSX (kode kamu, tipis) -> QuickJS bytecode -> mesin Rust (signal, layout Taffy, commit) -> view ASLI tiap OS
```

`View` yang sama jadi `UIView` di iOS, `ViewGroup` di Android, `NSView` di macOS, window Win32 di Windows, widget GTK 4 di Linux, elemen HTML di web, sel karakter di terminal. Teks diedit pakai editor bawaan OS. Seleksi, copy-paste, input bahasa, screen reader — semuanya warisan gratis dari sistem operasi. OS baru rilis fitur teks baru? Aplikasimu ikut dapat tanpa update framework.

Dan yang paling bikin melongo: cuma kode aplikasimu yang jalan di JavaScript (QuickJS). Reactive graph, diffing, layout, animasi, virtualisasi list — semuanya Rust, di luar thread JS. Main thread tidak pernah nunggu kodemu. Scroll 120 FPS itu konsekuensi arsitektur, bukan hasil optimasi belakangan.

Buat yang cinta Rust: aplikasi bisa ditulis full Rust, tanpa JS sama sekali. Buat yang butuh ngebut di TSX: colok modul Rust lewat `ext/` atau nshm, panggil langsung — sortir 100 ribu baris ~3 ms, setara Rust murni.

## 2. Angka-angka yang bikin jatuh cinta

Teori itu murah. Ini hasil tangan kami sendiri di Mac ARM64:

| Yang diukur | Hasil | Artinya |
|---|---|---|
| Install | `curl ... \| sh`, satu binary `nsh` | Tanpa Node, tanpa Metro, tanpa Gradle buat jalan pertama |
| Bundle contoh | 1341 B dalam 1,7 ms | Lebih kecil dari foto profil — runtime-nya native, bukan bundel JS raksasa |
| Test headless | 1 passed dalam 56 ms | Belum sempat angkat gelas kopi, test kelar |
| First frame (`--trace`) | eval 434µs, total 835µs | Kedipan mata ~100 ms. Ini 100x lebih cepat |
| Satu commit tap | 19 ops, 5 nodes, 99µs | Yang berubah cuma teks angkanya. Sisanya tidak disentuh |

Perintahnya sesederhana ini:

```
nsh init demo --template ts
nsh check demo
nsh test demo
nsh test demo/App.tsx --trace
nsh run demo
```

`nsh run demo` langsung membuka window AppKit berisi counter dan tombol `Tap`. Edit file, save, hot update masuk tanpa restart. Klaim upstream-nya juga buas: engine start 75–155µs, satu tap ~0,12 ms, hello world web ~1,1 MB download, memori macOS cuma ~8 MB di atas window kosong. Setelah melihat trace sendiri, klaim itu terasa masuk akal.

## 3. Kodenya: baca sekali langsung paham

```tsx
import { mount, signal, Text, View } from "nsh";

function App() {
  const count = signal(0); // buku kas kecil: siapa baca dia, ikut ter-update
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

Tidak ada `useMemo`, tidak ada `useCallback`, tidak ada dependency array. Komponen jalan sekali. `{count()}` di dalam JSX dikompilasi jadi langganan signal — saat berubah, hanya teks itu yang dikirim ulang sebagai satu batch view ops per frame. Styling-nya Tailwind beneran (`flex-1`, `gap-4`, `bg-primary`, `active:`, `dark:`, `md:`, `ios:`) tapi di-resolve di Rust jadi style native, bukan CSS. Token tema (`background`, `foreground`, `primary`, `radius`) ikut dark mode otomatis.

## 4. Yang bikin ini masterpiece: UI bisa datang belakangan, signed dan sandboxed

Ini bagian yang framework lain tidak punya sekelasnya. Aplikasi yang sudah rilis bisa memuat modul TSX baru saat jalan — ditulis timmu atau dibuat model AI — sebagai paket `.nshpkg` yang ditandatangani Ed25519, diverifikasi melawan root key dan revocation list, lalu dijalankan di VM sendiri dengan batas memori, waktu, dan node, plus capability yang diizinkan host (`NshAppView` / `NshView` / `AppView`).

Bayangkan kasir warung tadi: promo 17 Agustus butuh layar baru. Timmu (atau AI) tulis satu modul TSX, servermu cek dan sign, aplikasi kasir di semua cabang unduh dan tampilkan secara native — tanpa update App Store. Itu plugin system sekaligus AI-generated UI yang aman dari hari pertama, bukan tempelan.

## 5. Jujur dulu sebelum kamu pindah kapal

Se-kece apa pun, ini masih `0.8.x`:

- **API bisa berubah.** Kunci versi sebelum dipakai produksi serius.
- **Ekosistem kecil.** Paket React Native tidak jalan di sini. Komponen visual bikin sendiri di atas `nsh/base`.
- **Alat platform tetap wajib.** iOS perlu Xcode + simulator, Android perlu SDK + emulator, Linux perlu GTK 4.14+. Di Mac + command line tools, target `macos`, `web`, `tui`, `gpui` yang langsung gas.
- **Binary belum signed**, installer via `curl` aman, unduhan browser kena quarantine macOS.
- **Butuh library matang minggu depan?** React Native atau native murni masih menang. NSH menang di satu repo untuk mobile + desktop + web + terminal dengan otot Rust.

Patokannya gampang: kalau kamu siap kunci versi dan bangun komponen sendiri demi satu codebase delapan platform, gas. Kalau kamu butuh map, payment, dan push notification matang besok pagi, tahan dulu.

## Checklist gas langsung

- [ ] `curl -fsSL https://nsh.dev/install.sh | sh`, pastikan `~/.local/bin` di `PATH`
- [ ] `nsh component add web tui gpui macos-linker`
- [ ] `nsh init demo --template ts`
- [ ] `nsh check demo && nsh test demo && nsh test demo/App.tsx --trace`
- [ ] `nsh run demo`, lalu `--target web` dan `--target tui`
- [ ] Edit tombol, save, rasakan hot update tanpa restart
- [ ] Lanjut: `nsh/base`, `nsh/desktop`, `nsh package demo --target macos`

Satu kode, delapan wajah native, mesin Rust di belakangnya. Setelah dua dekade framework lintas-platform janji "tulis sekali jalan di mana-mana" tapi ujungnya webview raksasa, akhirnya ada yang menepatinya dengan cara yang benar: hormati tiap OS, jangan tiru mereka.
