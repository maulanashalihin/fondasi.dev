---
title: "Mengapa ORM Jelek di 2026?"
description: "Tiga alasan meninggalkan ORM: lapisan tambahan yang memperlambat request, rentan select * dan N+1, dan kebiasaan query di dalam handler yang bikin kode susah dites."
category: "architecture"
publishedAt: "2026-12-06"
readingTime: "5 menit baca"
relatedProject: "fondasi-go"
---

Dua puluh tahun lalu, menulis SQL secara manual adalah pekerjaan yang melelahkan sekaligus rawan salah. Salah ketik nama kolom baru ketahuan saat aplikasi dijalankan. Input pengguna yang ditempel langsung ke query bisa membuka celah SQL injection. Setiap baris hasil query harus dipetakan manual menjadi objek di kode, dan tiap database punya dialek SQL yang sedikit berbeda. ORM hadir menjanjikan jalan keluar untuk semuanya: tulis kode biasa dalam bahasa pemrogramanmu, biar library yang mengurus SQL-nya, lebih aman sekaligus portabel antar-database.

Janji itu ditepati, dan ongkos performanya dianggap wajar. Saat itu manusia menulis sendiri setiap baris kode, jadi bantuan abstraksi seperti itu memang dibutuhkan.

Tapi sekarang ada tiga hal yang berubah. Pertama, yang menulis kode kini bukan cuma manusia: AI agent bisa menulis SQL sama lancarnya dengan bahasa pemrograman biasa, jadi alasan "biar lebih gampang ditulis" tidak lagi relevan. Kedua, masalah klasik tadi kini punya solusi yang jauh lebih ringan: parameter `?` (placeholder) mencegah injeksi tanpa perlu ORM, code generator seperti `sqlc` memvalidasi SQL sebelum deploy, dan kalau butuh 3 kolom ya cukup tulis 3 kolom. Ketiga, sayangnya ongkos abstraksi ORM tetap dibayar penuh di setiap request meskipun manfaatnya sudah tidak sepenting dulu.

Saya meninggalkan ORM karena tiga alasan. Bukan sekadar ikut tren, ketiga masalah ini saya alami langsung di aplikasi produksi, dan semuanya berakar pada satu hal yang sama: ORM adalah lapisan perantara yang sebenarnya tidak perlu ada.

## 1. Lapisan tambahan yang memperlambat setiap request

Setiap request yang masuk harus melewati jalur ini: request → ORM → query builder → SQL → database. Padahal yang benar-benar dibutuhkan oleh aplikasi cuma ujungnya: mengirim SQL ke database. Lapisan di tengah tidak memberi nilai tambah bagi aplikasi; ia hanya menerjemahkan, dan setiap terjemahan memakan waktu, memakan memori, serta berpeluang menghasilkan query yang kurang tepat.

Ibaratnya setiap tamu yang mau masuk ruangan harus lewat calo dulu, padahal pintunya sudah terbuka lebar. Calonya tidak jahat. Tapi kalau pintunya terbuka, buat apa ada calo?

Di tahun 2026, alasan mempertahankannya makin tipis. Dulu lapisan ini membantu karena developer malas menulis SQL panjang. Sekarang AI agent ikut menulis kode, dan ia menulis SQL dengan sangat lancar. Yang tersisa dari ORM hanyalah overhead yang sebenarnya tidak pernah dibutuhkan aplikasi.

## 2. Rentan select * dan N+1

Ini bukan sekadar teori, melainkan kebiasaan buruk yang terbentuk karena perilaku bawaan ORM itu sendiri. Dua contoh klasik yang hampir pasti pernah dilakukan setiap pengguna ORM:

```php
$posts = Post::all(); // ambil semua kolom, semua baris
```

```php
foreach ($posts as $post) {
    echo $post->comments->count(); // menembak 1 query baru di tiap iterasi
}
```

Contoh pertama mengambil seluruh kolom termasuk yang tidak pernah ditampilkan di UI. Enam bulan kemudian, ketika ada kolom sensitif baru ditambahkan ke tabel, kolom itu ikut terbawa begitu saja tanpa satu baris pun kode query-nya diubah. Contoh kedua terlihat ringan karena `$post->comments` terbaca seperti properti data yang sudah ada di memori, padahal tiap baris menembak query baru ke database. Sepuluh baris berarti sebelas query.

Kenapa disebut "rentan", bukan "pasti"? Karena memang begitu setelan default-nya: ambil semua kolom dulu, muat relasinya belakangan. Kamu memang bisa mengakalinya dengan pasang limit di satu tempat dan eager-load di tempat lain, tapi artinya kamu terus-menerus melawan perilaku bawaan alatmu sendiri. Alat yang baik seharusnya tidak perlu diakali terus untuk kasus sehari-hari.

Bandingkan dengan query yang ditulis langsung: apa yang diambil tertulis jelas di depan mata. Mau 3 kolom ya tulis 3 kolom. Mau menghitung komentar ya tulis `COUNT` dalam satu query. Tidak ada yang disembunyikan, jadi tidak ada yang bocor diam-diam.

## 3. Query di dalam handler bikin susah dites

Ini kebiasaan lain yang dibawa ORM: karena query dirakit dari potongan method kecil-kecil, potongan itu sering ditulis langsung di tempat ia dibutuhkan, yaitu di dalam handler HTTP, bercampur dengan validasi input, pembacaan request, dan penyusunan response. Akibatnya, logika datamu tidak bisa dipanggil secara terpisah. Untuk mengetes apakah query daftar catatan sudah benar, kamu terpaksa menyalakan server HTTP dulu, membuat request tiruan, lalu memeriksa response-nya.

Bandingkan jika query dipisahkan menjadi fungsi biasa:

```php
// fungsi biasa, tidak tahu apa itu HTTP
function listNotes($db, $userId, $limit, $offset) {
    return $db->query(
        "SELECT id, title FROM notes WHERE user_id = ? LIMIT ? OFFSET ?",
        [$userId, $limit, $offset]
    );
}
```

Mengetesnya cukup panggil fungsi itu langsung dengan `userId` tiruan. Tidak perlu server HTTP, tidak perlu request palsu, dan tidak perlu menyalakan framework. Service lain yang memanggilnya juga ikut mudah dites, karena dependensinya hanyalah fungsi dengan input dan output yang jelas.

Aturannya sederhana: kalau untuk mengetes satu query kamu harus menjalankan seluruh aplikasi, berarti query-nya ditaruh di tempat yang salah.

## Jadi, bagaimana solusinya?

Cabut lapisan ORM-nya, tapi jangan kembali ke query SQL yang tersebar berantakan di mana-mana. Di [fondasi](https://github.com/maulanashalihin/fondasi) (Go) dan [fondasi-rust](https://github.com/maulanashalihin/fondasi-rust) (Rust), polanya selalu sama lewat empat langkah:

**1. SQL disimpan di file khusus, satu query satu nama.** Bukan di dalam handler, bukan tersebar di berbagai service. Satu file `queries/notes.sql` merangkum semuanya:

```sql
-- name: ListNotesPage
SELECT id, title FROM notes
WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?;
```

**2. Query dipanggil sebagai fungsi biasa.** Dari file SQL tersebut dibuatkan fungsi pemanggilnya (di Go digenerate otomatis, di Rust dibungkus fungsi tipis). Handler tidak perlu tahu isi SQL-nya, ia cukup memanggil:

```go
rows, _ := a.Q.ListNotesPage(ctx, gen.ListNotesPageParams{
    UserID: u.ID, Limit: 20, Offset: 0,
})
```

Mau mengetes? Panggil fungsinya langsung. Mau dipakai di tiga halaman berbeda? Panggil tiga kali. Tidak ada risiko salah menyusun query karena bentuknya sudah utuh sejak awal.

**3. Syarat kepemilikan selalu menempel di dalam query.** Setiap query data pengguna wajib menyertakan `WHERE user_id = ?`. Bukan dicek terpisah di aplikasi setelah data ditarik, melainkan menjadi bagian dari query pengambilan data. Tidak ada risiko lupa mengecek hak akses karena memang tidak ada langkah terpisah yang bisa terlewat.

**4. Kolom disebut satu per satu, dan setiap kolom filter punya indeks.** Tidak ada penggunaan `*`, sehingga kolom sensitif tidak akan ikut terseret. Setiap kolom yang dipakai di klausa `WHERE` juga langsung dipasangkan dengan index-nya di file migrasi, berdampingan dengan query-nya.

Itu saja. Empat langkah sederhana tanpa library ajaib. Hasilnya: tidak ada lapisan tambahan di antara request dan database, tidak ada `select *` diam-diam, tidak ada N+1 tersembunyi, dan setiap query bisa dites dengan memanggil satu fungsi.

## Kesimpulan

Tiga masalah, satu akar: lapisan yang tidak perlu. Ia memperlambat setiap request untuk menerjemahkan query yang sebenarnya statis, default-nya mendorong `select *` dan N+1, dan gaya perakitannya menyeret logika data masuk ke dalam handler hingga sulit dites. Cabut lapisannya, tulis SQL-nya langsung, bungkus dalam satu fungsi, dan ketiga masalah itu hilang sekaligus.

Contoh lengkap pola ini tersedia di [fondasi](https://github.com/maulanashalihin/fondasi) (Go) dan [fondasi-rust](https://github.com/maulanashalihin/fondasi-rust) (Rust).
