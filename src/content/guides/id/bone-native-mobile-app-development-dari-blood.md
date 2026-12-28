---
title: "Bone Native: Tool Baru Membuat App iPhone dan Android Langsung dari Blood"
description: "Bone Native adalah framework mobile app development baru: satu file Blood menjadi app iPhone dan Android dengan view asli platform, tanpa Kotlin, Java, Swift, atau JavaScript yang ditulis tangan. Cara kerjanya, contoh kodenya, build Android yang diukur langsung, dan status iPhone menurut README pengembangnya."
category: "architecture"
publishedAt: "2026-12-28"
readingTime: "8 menit baca"
---

Bone Native adalah tool baru untuk membuat app iPhone dan Android dari satu bahasa pemrograman: Blood. Satu file sumber menjadi dua app, dan di seluruh repo framework-nya tidak ada satu pun file Kotlin, Java, JavaScript, atau Swift yang ditulis tangan. Satu-satunya pengecualian adalah alarm di iPhone, yang Apple hanya tawarkan lewat Swift.

Model app-nya hanya empat bagian: `State` yang dipegang app, `Msg` yang berisi hal-hal yang bisa terjadi, `on` yang mengubah state setiap ada message, dan `draw` yang menghasilkan tampilan dari state saat ini. Setelah setiap message, `draw` berjalan lagi dan hanya perubahan yang sampai ke layar. File yang sama menjadi app iPhone dan app Android.

Bone Native bukan proyek yang muncul dari nol. Views, styles, springs, pencarian perubahan antar-tree, dan test tools-nya berasal dari [blood-native](https://github.com/erkamyaman/blood-native), framework Blood lain yang menjalankannya di dalam React Native lewat Fabric renderer. Bone Native menjalankan bagian yang sama langsung ke UIKit dan ke view Android, tanpa React Native di tengahnya.

## Cara kerjanya

Untuk Android, pipeline build-nya pendek:

`app.blood -> blood build (target android-arm64) -> libapp.so -> aapt2 + zipalign + apksigner -> APK`

Tidak ada Gradle, Metro, Expo, atau React Native. Layout flexbox ditulis di dalam Blood. Panggilan ke sistem Android dilakukan lewat JNI dari kode Blood itu sendiri (`bone/java.blood` dan `bone/droidkit.blood`). Yang tampil di layar adalah view asli Android — slider, switch, dan text field bawaan sistem — sedangkan header halaman dan sheet digambar oleh Bone Native sendiri.

Android tetap mewajibkan sebuah APK membawa beberapa class Java agar activity bisa ditemukan. Enam class kecil untuk halaman, tap dan event lain, screen reader, dan sound latar ditulis byte per byte oleh program Blood (`tools/classes.blood`) dan masuk ke APK sebagai `classes.dex`. Tidak ada javac dan tidak ada file Java di repo. App yang memakai alarm atau notifikasi terjadwal mendapat dua sampai empat class tambahan, dan hanya app yang meminta fitur itu di `Info.plist` yang membawa permission dan class-nya — bagian yang tidak dipanggil app tidak ikut masuk build.

Di iPhone polanya sama dari arah berlawanan: kode Blood mengirim pesan Objective-C ke UIKit, dengan daftar lengkapnya di `bone/kit.blood`. App yang selesai adalah satu program terkompilasi per platform; tidak ada interpreter di dalamnya, kecuali app tersebut memakai sistem update tanpa store yang dibahas di bawah.

## Contoh sekecil counter

Seluruh app counter bawaan repo (`examples/hello/app.blood`) hanya ini, ditambah stub `Sound` kosong di akhir file yang framework minta dari setiap app:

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
```

`State` adalah satu-satunya hal yang dipegang app; teks angka di layar diturunkan dari `s.count` di `draw`, jadi tampilan tidak bisa tidak sinkron dengan nilainya. `Style` adalah nilai bernama — `page`, `big`, `red` — dengan ukuran dalam poin yang diubah framework ke pixel sesuai kepadatan layar, dan mode gelap cukup dibaca dari `v.env.dark`. Getar saat tombol ditekan bukan perilaku otomatis tombol: baris `cmds.haptic(.Light)` di handler `.Add` yang menulisnya secara eksplisit, dan tombol tanpa panggilan seperti itu tidak getar sama sekali.

Test-nya ditulis dalam Blood juga, di file terpisah, dan berjalan tanpa HP:

```blood
test "a tap counts" {
    let t = bone.Test.open<State, Msg>(State {}, draw, on)
    t.tap("page/add")
    t.tap("page/add")
    assert t.text("page/count") == "2"
}
```

## Fitur yang sudah ada

Komponen dasarnya lengkap untuk app teks dan form: text dengan gaya campuran, gradient, outline, glow, dan font sendiri; button; slider; switch; spinner; text field dengan keyboard; flexbox; mode terang dan gelap. Navigasinya juga sudah jadi: halaman dengan header dan tombol back termasuk gestur swipe-back iPhone dan gestur back Android, sheet, tab bar bawah dengan badge, pull to refresh, rotasi, dan respons terhadap ukuran teks sistem. List-nya menangani 1.000 baris, termasuk baris dengan tinggi berbeda-beda, dan halaman bisa di-scroll maupun digeser menyamping.

Untuk data dan jaringan, `fetch` bersifat deklaratif seperti timer: request berjalan selama view yang memintanya digambar, dan berhenti begitu view itu hilang. Request bisa dibatalkan, diberi batas waktu, dan melaporkan alasannya — offline, timeout, tidak ada host, ditolak, terlalu besar. WebSocket tersedia dengan pola yang sama. Gambar dari internet di-decode pada ukuran tampilnya dan disimpan di memori dan disk. Data tersimpan lokal, clipboard, share sheet, alerts, dan links yang membuka app adalah bagian dari API yang sama.

Di sisi platform ada date picker dengan wheel dan kalender, pilihan foto dan file, kamera, video, web page, peta — di Android memakai tile OpenStreetMap kecuali app menyebutkan sumber lain — lokasi, face/fingerprint/PIN, serta secret store bawaan HP. Notifikasi yang dijadwalkan dan alarm juga ada, dengan catatan batas di bawah. Contoh paling lengkap unjuk kebolehan platformnya di repo adalah `rain`, app tidur yang menghitung setiap tetes hujan dan setiap suara sebagai kode Blood yang berjalan di HP, bukan file audio.

Dua hal di sisi pengembangan yang menonjol. Pertama, live reload lewat `tools/live.py` mengirim kode baru ke simulator, emulator, atau HP Android yang sedang berjalan dalam 2 sampai 3 detik dengan state tetap utuh — script ini yang teruji; perintah `bone dev` yang membungkusnya diakui penulisnya belum pernah dicoba. Kedua, update tanpa store yang sudah signed: app mengunduh modul WebAssembly, menjalankannya dengan interpreter wasm3 di dalam proses, dan kembali ke versi terakhir yang dikenal baik bila update rusak. Aturan store untuk update seperti ini belum pernah diuji melewati review mana pun, jadi bagian itu dinyatakan apa adanya di README mereka.

## Memulai

Syarat untuk kedua platform: Blood 0.0.25, clang, dan Python 3.9 atau lebih baru — di Windows ditambah Git. Untuk Android perlu SDK beserta build tools, platform tools, dan satu platform dengan `ANDROID_HOME` ter-set, NDK dengan `ANDROID_NDK_HOME` ter-set (mereka memakai 28.2; di Linux clang NDK juga butuh file linker sistem dari `gcc`), runtime Java yang hanya dipakai `keytool` untuk signing, dan `zip`. Build Android resmi mereka dilakukan di Linux. Untuk iPhone perlu Mac dengan Xcode — mereka memakai Xcode 27 — dan app yang dihasilkan meminta iOS 17.4 atau lebih baru.

Cara cepatnya lewat perintah `bone`, setelah folder `bin` dimasukkan ke `PATH`:

```sh
git clone https://github.com/tuancookiez-hub/bone-native.git
cd bone-native

bone doctor          # memeriksa toolchain, dengan penjelasan kekurangan apa adanya
bone new my-app      # membuat app kecil yang langsung tampil di simulator/emulator
bone dev             # setiap save tampil di perangkat yang berjalan (script live.py)
bone test            # test tanpa HP
bone build android   # menghasilkan .apk
bone build ios       # simulator; tambah --phone untuk HP fisik
```

Perintah itu memanggil script di `tools/`. Alternatifnya repo juga menyediakan zip dari release terakhir yang berisi framework, examples, dan tools, untuk yang tidak mau menjalankan build dari clone. Script Android-nya (`tools/android.sh`) memasang sendiri keystore signing sekali pakai bila `BONE_KEY` tidak di-set, dan mengakhiri build dengan error bila library hasil build tidak muat di halaman memori 16 KB yang dipakai HP baru. Script iPhone-nya (`tools/iphone.sh`) membangun untuk simulator atau HP fisik:

```sh
tools/iphone.sh sim examples/rain        # menghasilkan build/sim/Rain.app
xcrun simctl boot "iPhone 17"            # simulator apa pun yang tersedia
open -a Simulator
xcrun simctl install booted build/sim/Rain.app
xcrun simctl launch booted app.tuandev.bonerain
```

Untuk HP fisik, `tools/iphone.sh phone` meminta signing dengan sertifikat Apple sendiri, atau `tools/testflight.sh` menandatangani dan mengirim app ke TestFlight dengan kunci App Store Connect pemilik app. Nama dan id app dibaca dari `Info.plist`-nya untuk kedua platform, dan perintah `python tools/new.py ../my-app --name "My App" --id com.me.myapp` membuat app baru dari script yang sama di balik `bone new`. Sebagai catatan kualitas: perintah `doctor`, `new`, `test`, dan kedua build dijalankan mesin CI mereka di GitHub setelah setiap perubahan, dan tiga yang pertama juga di Windows.

## Hasil ukur Android langsung

Angka berikut diukur langsung di satu Mac dan satu HP fisik lewat wireless adb, untuk contoh counter yang sama. Isi APK-nya hanya empat entri berarti: `libapp.so` 371.928 byte, `classes.dex` 2.020 byte hasil tulisan program Blood, manifest binary 3.288 byte, dan signature — total APK signed 397.824 byte, di bawah setengah megabyte.

Waktu build-nya: build dingin pertama selesai sampai `libapp.so` dalam 19,4 detik. Packaging sempat gagal di situ karena script upstream memakai brace expansion bash yang tidak bisa di-parse bash 3.2 bawaan macOS; patch lokal dua baris memperbaikinya, dan setelah itu build penuh sampai APK signed adalah 7,9 detik, build penuh setelah satu perubahan teks adalah 7,1 detik. Script selalu menjalankan seluruh pipeline tanpa skip up-to-date, jadi 7 detik adalah lantai praktisnya di mesin ini.

Di HP fisik, cold start satu run lewat `am start -W` tercatat `TotalTime` 463 ms. App tampil sebagai `android.widget.TextView` dan `android.widget.Button` sungguhan, satu tap terkontrol menaikkan angka persis satu kali, dan state counter tetap ada setelah app di-install ulang. README Bone Native sendiri menulis bahwa Android baru pernah jalan di emulator, di x86 emulator dengan image `google_apis` yang menerjemahkan kode arm64 — jadi berjalannya app ini di HP asli adalah hasil pengukuran sesi ini, bukan klaim produksi.

Sebagai angka pembanding kasar di mesin yang sama, app counter berbahasa Kotlin dengan View framework — bukan Compose, yang artifact-nya tidak tersedia di cache Gradle mesin ini — membutuhkan 14 detik untuk cold `assembleRelease`, menghasilkan APK release 17 KB setelah R8 tetapi APK debug 2,3 MB selama pengembangan, dan build ulang tanpa perubahan selesai dalam 0,58 detik karena daemon Gradle melewati task yang up-to-date. Perbandingan itu bukan intinya: intinya adalah build Bone selalu berada di orde detik, bukan menit, tanpa Gradle sama sekali.

## iPhone dari File yang Sama

File `app.blood` yang sama menghasilkan app iPhone. Build-nya menargetkan simulator lewat `simctl` atau HP fisik lewat `bone build ios --phone` — perintah lengkapnya sudah ada di bagian Memulai — dengan syarat Mac dan Xcode: penulis framework memakai Xcode 27, dan app yang dihasilkan meminta iOS 17.4 atau lebih baru. Hasil build-nya adalah bundle `.app` biasa, dibuka di Simulator dan di-install ke perangkat yang sedang booted.

Untuk HP fisik, signing menentukan bisa atau tidaknya app dipasang. Sertifikat Apple sendiri bisa dipakai langsung, atau `tools/testflight.sh` menandatangani app dan mengirimnya ke TestFlight dengan kunci App Store Connect. Jalur itulah yang sudah pernah dilalui satu app lengkap sampai berjalan di HP iPhone asli. Di simulator, iPad juga sudah dicoba — rotasi, jendela berbagai ukuran, dan sheet yang muncul di tengah layar — meski belum pernah dicoba berdampingan dengan app kedua.

Ukuran app iPhone release untuk HP fisik adalah 0,44 MB pada versi terakhir yang penulis framework ukur, 0,22 MB bila ter-zip; App Store mengemas app sedikit berbeda dari file lepasnya. Contoh yang memakai semua fitur sekaligus, `examples/parts`, berukuran 0,68 MB di iPhone. Perilaku live reload berbeda dari Android: di simulator perubahan tampil dalam 2 sampai 3 detik dengan state utuh, sedangkan di HP iPhone fisik mekanismenya meng-install ulang app dan itu diakui belum pernah dicoba.

Di mesin penulis artikel ini iPhone belum bisa di-build: Xcode belum terinstall di sini, yang ada baru Command Line Tools, dan `bone doctor` menolak bagian iPhone sampai syarat itu ada. Jadi angka iPhone di atas adalah pengukuran penulis framework atas release build mereka sendiri, sementara pengukuran sesi ini baru mencakup Android.

## Batasnya

Bone Native v0.1.0 dan Blood sendiri masih pre-alpha: API bisa berubah antar-versi tanpa pemberitahuan, dan Bone membutuhkan Blood 0.0.25 sedangkan framework saudaranya mem-pin 0.0.23, jadi keduanya tidak bisa dicampur dalam satu workspace. Build Android default hanya untuk arm64; target x86_64 untuk emulator disebut script build-nya sendiri membutuhkan target Blood yang belum tersedia di versi ini. Belum ada app Bone yang release ke store mana pun, dan sistem update tanpa store belum pernah melewati review Apple maupun Google. Bluetooth, motion sensor, contacts, calendar, home screen widget, lokasi dan unduhan saat app tertutup, serta web dan desktop belum ada.

Batas praktisnya begini. Selama app yang dibuat berada di dalam fitur yang disediakan framework — UI satu file Blood untuk iPhone dan Android, binary ratusan kilobyte, build hitungan detik, tanpa Gradle dan tanpa Expo — Bone Native adalah alat yang dipakai langsung. Begitu app membutuhkan library dari ekosistem tertentu, misalnya plugin ekosistem React Native atau AndroidX dan Compose, alat ekosistem itulah yang dipakai; Bone Native tidak mengklaim menggantikannya.

---

Sumber: pengukuran Android dilakukan langsung pada 28 Desember 2026 di satu Mac (Blood 0.0.25, Apple clang 21, Python 3.9.6, Android SDK 37, NDK 28.2) dan satu HP fisik lewat wireless adb; status dan angka iPhone berasal dari README [bone-native](https://github.com/tuancookiez-hub/bone-native). Bone Native lahir dari views, styles, springs, diff, dan test tools milik [blood-native](https://github.com/erkamyaman/blood-native) — bedanya, ia menjalankannya tanpa React Native.
