---
title: "Bone Native vs Kotlin di Android: Ukuran Binary, Waktu Compile, dan Bentuk Kode Counter yang Sama"
description: "App counter yang sama dibangun dengan Bone Native dan Kotlin di mesin yang sama: APK 398 KB lawan 17 KB release, build tanpa perubahan 7,9 detik lawan 0,58 detik, dan kode State/draw melawan listener imperatif — semua diukur langsung, bukan klaim README."
category: "performance"
publishedAt: "2026-12-28"
readingTime: "7 menit baca"
---

Pertanyaan awalnya sederhana: bisakah app Android ditulis bahasanya Kotlin, tetapi UI-nya Blood? Ada dua jawaban yang sudah jadi, dan keduanya bukan Kotlin.

Yang pertama [Blood Native](https://github.com/erkamyaman/blood-native): program Blood berjalan di dalam Expo dan React Native, lalu menggambar lewat Fabric renderer. Yang kedua [Bone Native](https://github.com/tuancookiez-hub/bone-native): program Blood di-compile langsung menjadi library native dan memanggil view Android lewat JNI, tanpa Expo, tanpa React Native, tanpa JavaScript sama sekali.

Build release Blood Native di mesin ini memakan waktu sekitar 6 menit. Tulisan ini menguji jalur kedua: Bone Native di-build untuk Android, diukur binary dan waktu compile-nya, lalu dibandingkan dengan app Kotlin minimal yang layarnya sama persis, di mesin dan HP yang sama.

## Kenapa build Blood Native bisa 6 menit

Build release mode `auto` mengompilasi sumber yang sama dua kali. Sekali ke WebAssembly lalu diterjemahkan ke JavaScript dengan `wasm2js -O3` untuk salinan JavaScript di bundle. Sekali lagi ke `.so` native lewat `blood build` dan clang. Salinan JavaScript itu dibutuhkan untuk Expo Go, hot reload, dan update over-the-air.

Dua hal lain menambah waktu. Task Gradle yang membangun `.so` adalah Exec task tanpa `inputs` dan `outputs`, sehingga Gradle tidak pernah menganggapnya up-to-date dan selalu meng-compile ulang di setiap build. Dan `wasm2js` yang dipakai secara default berasal dari paket npm; tool `doctor` Blood Native sendiri mencatat bahwa binaryen native dari `brew install binaryen` membuat setiap save lebih cepat.

Memotong salah satu compile memang dimungkinkan — konfigurasi `"engine": "native"` melewatkan `wasm2js` saat release, `"engine": "javascript"` melewatkan `.so` native — tetapi jalur Expo/React Native-nya tetap ada. Bone Native membuang jalur itu seluruhnya.

## Cara Bone Native men-build Android

Satu file sumber `app.blood` adalah satu program untuk dua platform. Untuk Android, pipeline-nya hanya ini:

`app.blood -> blood build (target android-arm64) -> libapp.so -> aapt2 + zipalign + apksigner -> APK`

Tidak ada Gradle, Metro, Expo, atau React Native. Layout flexbox ditulis di dalam Blood. Panggilan ke sistem Android dilakukan lewat JNI dari kode Blood itu sendiri (`bone/java.blood`). Enam class Java kecil yang Android wajib temukan di sebuah APK — untuk halaman, tap, screen reader, dan sound — ditulis byte per byte oleh program Blood (`tools/classes.blood`) ke `classes.dex`, jadi tidak ada javac dan tidak ada file Java.

Perintahnya satu baris:

```sh
tools/android.sh examples/hello
```

Hasilnya untuk contoh counter `examples/hello`:

| Isi APK | Ukuran |
| --- | --- |
| `lib/arm64-v8a/libapp.so` | 371.928 byte |
| `classes.dex` | 2.020 byte |
| AndroidManifest.xml (binary) | 3.288 byte |
| **APK utuh, sudah signed** | **397.824 byte** |

Waktu build-nya terukur sebagai berikut. Build dingin pertama selesai sampai `libapp.so` dalam 19,4 detik — packaging sempat gagal di situ karena script upstream memakai konstruksi bash yang tidak bisa di-parse bash 3.2 bawaan macOS (brace expansion di dalam `$(...)` di dalam `${...:-...}` pada baris 38 `tools/android.sh`); satu patch lokal dua baris memperbaikinya. Setelah itu build penuh sampai APK signed adalah 7,9 detik, dan build penuh setelah satu perubahan teks pada tombol adalah 7,1 detik. Script-nya selalu menjalankan seluruh pipeline tanpa skip up-to-date, jadi angka 7 detik itu lantai praktis untuk build Bone — tidak pernah sedekat 0,58 detik ala Gradle.

## App Kotlin pembandingnya

Agar perbandingannya sepadan, app kedua adalah counter yang sama dalam Kotlin: satu `TextView` angka besar dan satu `Button` "One more" yang menaikkannya. Versinya AGP 8.13.0, Kotlin 2.2.21, Gradle 8.13, compileSdk 36, minSdk 28 — sama dengan minSdk APK Bone. Berbeda dengan kebiasaan Kotlin modern, app ini memakai View framework (`LinearLayout`, `TextView`, `Button` dibuat di kode), bukan Compose. Alasannya praktis: artifact Compose tidak ada di cache Gradle mesin ini, jadi build Compose pertama kali akan mengunduh ratusan MB dan mengotori pengukuran cold build. Batasan itu penting dan kembali disinggung di bagian akhir.

Hasil ukurnya:

| | Bone Native | Kotlin |
| --- | --- | --- |
| Binary release | APK 397.824 byte, signed | APK 17 KB unsigned (dex akhir 2.572 byte setelah R8) |
| Binary debug | tidak ada | APK 2,3 MB (dex 2,44 MB, kotlin-stdlib utuh) |
| Cold build pertama | 19,4 dtk sampai `.so` | 14 dtk (`assembleRelease`) |
| Warm build, tanpa perubahan | 7,9 dtk | 0,58 dtk |
| Setelah 1 perubahan kode | 7,1 dtk | 6,0 dtk debug / 2,1 dtk release |
| Cold start di HP fisik | 463 ms | 607 ms |

Dua angka di tabel ini mudah salah baca, jadi penjelasannya. APK release Kotlin yang 17 KB itu nyata untuk app sekecil ini — R8 membuang hampir seluruh kotlin-stdlib yang tidak terpakai, menyisakan dex 2.572 byte — tetapi angka itu tidak bisa diekstrapolasi ke app besar: stdlib yang benar-benar terpakai akan menaikkan dex release secara nyata. Sebaliknya, APK debug Kotlin 2,3 MB menunjukkan biaya hariannya: dex debug memuat kotlin-stdlib utuh. Di sisi lain, keunggulan Kotlin pada baris "tanpa perubahan" adalah perilaku Gradle yang sebenarnya: daemon tetap hidup dan task yang inputs-nya tidak berubah dilewati. Cold start adalah satu run masing-masing lewat `am start -W` (`TotalTime`) di HP yang sama, jadi itu sampel tunggal, bukan klaim umum.

## Bentuk kodenya

Bone Native, seluruh app-nya (`examples/hello/app.blood`):

```blood
namespace app

@derive(Copy)
pub struct State { count: u32 = 0 }

@derive(Copy, Eq)
pub enum Msg { Add }

/// What a message changes.
pub fn on(mut s: State, move msg: Msg, mut cmds: bone.Cmds<Msg>) {
    match move msg {
        .Add => {
            s.count += 1
            cmds.haptic(.Light)
        }
    }
}

/// What the screen looks like now.
pub fn draw(s: State, mut v: bone.View<Msg>) {
    let ink = if v.env.dark { bone.WHITE } else { bone.BLACK }
    let paper = if v.env.dark { bone.BLACK } else { bone.WHITE }
    let page = bone.Style {
        flex: 1.0, gap: 24.0, background: paper
        align: .Center, justify: .Center
    }
    let big = bone.Style { font_size: 72.0, weight: .Bold, color: ink }
    let red = bone.Style {
        padding: 16.0, radius: 14.0
        background: bone.rgb(0xDC1F3A), color: bone.WHITE
    }
    v.col("page", page) { mut v =>
        v.text("count", "${s.count}", big)
        v.button("add", "One more", .Add, red)
    }
}

/// This app is silent.
pub struct Sound {}
pub fn Sound.new() -> Sound { Sound {} }
pub fn Sound.step(mut s: Sound, knobs: [f32; 64]) -> (f32, f32) { (0.0, 0.0) }
```

Kotlin, file yang sama gunanya (`MainActivity.kt`, ditambah manifest dan tiga file Gradle di luar ini):

```kotlin
package com.example.counter

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class MainActivity : Activity() {

    private var count = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val label = TextView(this).apply {
            text = "0"
            textSize = 73f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
        }

        val button = Button(this).apply {
            text = "One more"
            textSize = 16f
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.rgb(220, 31, 58))
            setOnClickListener {
                count++
                label.text = count.toString()
            }
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.BLACK)
            setPadding(48, 48, 48, 48)
            addView(label)
            addView(button)
        }

        setContentView(root)
    }
}
```

Perbedaannya bukan soal panjang baris — 36 baris logika Blood melawan 49 baris Kotlin — melainkan soal di mana kebenaran disimpan.

Di Bone, `State` adalah satu-satunya hal yang dipegang. `on` hanya mengubah state, `draw` menurunkan tampilan dari state, jadi teks angka tidak mungkin tidak sinkron dengan nilainya. Di Kotlin, ada dua tempat yang dijaga manual: `var count` dan `label.text = count.toString()` di dalam listener. Konsekuensinya langsung terlihat: saat activity di-recreate, misalnya rotasi layar, `count` mulai lagi dari 0 kecuali programmer menambah kode simpan-state. Di Bone, angka yang sudah terisi tetap ada setelah app di-reinstall — bukan karena programmer rajin, melainkan karena modelnya memang begitu.

Kelas bug lain juga hilang secara struktural di sisi Bone. Ukuran di `Style` adalah poin dan framework yang mengubahnya ke pixel sesuai kepadatan layar; di sampel Kotlin, `setPadding(48, 48, 48, 48)` masih pixel mentah yang akan terlihat berbeda di layar dengan density lain. Dark mode di Bone cukup `v.env.dark`; di Kotlin warna hitam-putih ditulis hardcoded. Bahkan teks tombol berbeda: `Button` framework mengubah "One more" menjadi "ONE MORE" huruf besar secara otomatis, terlihat di dump hierarki view kedua app.

Satu hal kecil yang sering ditanyakan: getar saat tombol ditekan itu bawaan Bone. Bukan. Di hello, getar ditulis eksplisit di handler: `cmds.haptic(.Light)`. Bone menyediakan API `cmds.haptic(...)` dengan beberapa pilihan intensitas, tetapi tombol yang handler-nya tidak memanggilnya tidak getar sama sekali.

Sekali lagi soal Compose: kode Kotlin modern dengan Compose bentuknya deklaratif seperti Bone (`var count by remember { mutableIntStateOf(0) }`, lalu `Column`, `Text`, `Button`), jadi melawan Compose kesenjangan di atas menyempit jauh. Itu tidak diukur di sini karena keterbatasan cache di atas. Yang tetap membedakan adalah bahasanya: Kotlin matang dengan tooling Android Studio yang lengkap, Blood masih bahasa muda yang berubah antar-versi — Bone saat ini butuh Blood 0.0.25, sedangkan Blood Native mem-pin 0.0.23, jadi dua proyek itu tidak bisa dicampur dalam satu workspace.

## Jalan di HP fisik, dan ke iPhone

Bone Native menulis di README-nya bahwa Android baru pernah jalan di emulator dan belum di HP asli. Di sesi ini APK hello di-install ke HP fisik lewat wireless adb: tampil sebagai `android.widget.TextView` dan `android.widget.Button` sungguhan, satu tap terkontrol menaikkan angka dari 17 ke 18 — persis satu, tidak lebih — dan tidak ada crash. Itu bukan bukti produksi, tetapi bukti bahwa jalur JNI-nya bekerja di hardware nyata, bukan hanya emulator.

File yang sama juga di-compile ke iPhone: sudah jalan di simulator dan satu app sudah dikirim ke HP fisik lewat TestFlight menurut pengembangnya. Syaratnya Mac dengan Xcode — di mesin penulis doctor Bone menjawab iPhone "not possible here yet" karena Xcode belum pernah dibuka — plus iOS 17.4 atau lebih baru, dan signing certificate untuk HP fisik.

## Batasnya, dan kapan tetap Kotlin

Bone Native v0.1.0 dan Blood sendiri masih pre-alpha: API bisa berubah antar-versi, script build-nya berorientasi Linux (kena sendiri di Mac dalam bentuk patch baris 38 di atas), build-nya selalu penuh tanpa skip up-to-date, dan fiturnya berhenti pada yang disediakan framework — tidak ada Bluetooth, motion sensor, home screen widget. Release ke store pun diakui belum pernah dijalani.

Batas praktisnya begini. Selama syaratnya adalah app Android atau iPhone dan Android dengan UI satu file Blood, tanpa Gradle dan tanpa Expo, Bone Native yang dipakai — binary kecil, build hitungan detik, dan kode yang tidak bisa desync. Begitu proyek membutuhkan library AndroidX dan Compose, preview serta debugger bawaan Android Studio, atau umur panjang yang ditopang ekosistem besar, Kotlin yang dipakai; Compose menyempitkan jarak bentuk kode, dan ekosistemnya tidak ada yang menandingi untuk saat ini.

---

Sumber: pengukuran dilakukan langsung pada 28 Desember 2026 di satu Mac (Apple clang 21, Python 3.9.6, Android SDK 37, NDK 28.2) dan satu HP fisik lewat wireless adb. Repo: [bone-native](https://github.com/tuancookiez-hub/bone-native), [blood-native](https://github.com/erkamyaman/blood-native). Bone Native sendiri lahir dari views, styles, springs, diff, dan test tools milik blood-native — bedanya, ia menjalankannya tanpa React Native.
