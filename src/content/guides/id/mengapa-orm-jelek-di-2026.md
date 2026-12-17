---
title: "Mengapa ORM Jelek di 2026?"
description: "Tiga alasan meninggalkan ORM: lapisan tambahan yang memperlambat request, rentan select * dan N+1, dan kebiasaan query di dalam handler yang bikin kode susah dites."
category: "architecture"
publishedAt: "2026-12-06"
readingTime: "5 menit baca"
relatedProject: "fondasi-go"
---

Setiap request database melalui ORM melewati lapisan tambahan. Aplikasi memanggil ORM, ORM membangun query melalui query builder, lalu query builder menghasilkan SQL untuk database.

Database sebenarnya hanya menerima SQL. Semua pekerjaan sebelum titik itu adalah terjemahan, dan terjemahan itu memakan waktu dan memori pada setiap request.

Dua puluh tahun lalu, lapisan itu punya alasan yang kuat. Menulis SQL manual berarti nama kolom yang salah ketik baru ketahuan saat aplikasi dijalankan. Input pengguna yang ditempel langsung ke query dapat membuka SQL injection. Setiap baris hasil harus dipetakan manual menjadi objek, dan setiap database memiliki dialek SQL yang sedikit berbeda.

ORM menjanjikan semua urusan itu ditangani library. Kode ditulis dalam bahasa pemrograman biasa, library mengurus SQL-nya, dan query menjadi lebih aman sekaligus portabel antar-database.

Janji itu ditepati, dan ongkos performanya dianggap wajar. Saat itu manusia menulis sendiri setiap baris kode, jadi bantuan abstraksi seperti itu memang dibutuhkan.

Sekarang ada tiga hal yang berubah.

Pertama, yang menulis kode kini bukan cuma manusia. AI agent dapat menulis SQL sama lancarnya dengan bahasa pemrograman biasa, jadi alasan "biar lebih gampang ditulis" tidak lagi relevan.

Kedua, masalah klasik tadi kini memiliki solusi yang lebih ringan. Parameter `?` mencegah injeksi tanpa ORM, code generator `sqlc` memvalidasi SQL sebelum deploy, dan jika hanya butuh 3 kolom, cukup tulis 3 kolom.

Ketiga, ongkos abstraksi ORM tetap dibayar penuh pada setiap request meskipun manfaatnya sudah tidak sepenting dulu.

Saya meninggalkan ORM karena tiga alasan. Ketiga masalah ini saya alami langsung di aplikasi produksi, dan semuanya berasal dari satu hal yang sama: ORM adalah lapisan perantara yang sebenarnya tidak perlu ada.

## 1. Lapisan tambahan memperlambat setiap request

Setiap request yang masuk harus melewati jalur ini: request → ORM → query builder → SQL → database.

Aplikasi pada akhirnya hanya membutuhkan ujung terakhir jalur itu: mengirim SQL ke database. Lapisan di tengah tidak memberi nilai tambah bagi aplikasi. Ia hanya menerjemahkan, dan setiap terjemahan memakan waktu, memakan memori, serta berpeluang menghasilkan query yang kurang tepat.

Di tahun 2026, alasan mempertahankannya makin tipis. Dulu lapisan ini membantu karena developer malas menulis SQL panjang. Sekarang AI agent ikut menulis kode dan menulis SQL dengan sangat lancar. Yang tersisa dari ORM hanyalah overhead yang sebenarnya tidak pernah dibutuhkan aplikasi.

## 2. Rentan select * dan N+1

Ini bukan sekadar teori. Kebiasaan buruk ini terbentuk dari perilaku bawaan ORM itu sendiri. Berikut dua contoh klasik yang hampir pasti pernah dilakukan setiap pengguna ORM:

```php
$posts = Post::all(); // ambil semua kolom, semua baris
```

```php
foreach ($posts as $post) {
    echo $post->comments->count(); // menembak 1 query baru di tiap iterasi
}
```

Contoh pertama mengambil seluruh kolom termasuk yang tidak pernah ditampilkan di UI. Enam bulan kemudian, ketika ada kolom sensitif baru ditambahkan ke tabel, kolom itu ikut diambil tanpa satu baris pun perubahan pada kode query-nya.

Contoh kedua terlihat ringan karena `$post->comments` tidak menunjukkan bahwa ada query baru. Padahal, tiap baris menjalankan query baru ke database. Sepuluh baris berarti sebelas query.

Kenapa disebut "rentan", bukan "pasti"? Karena memang begitu setelan default-nya: ambil semua kolom dulu, muat relasinya belakangan.

Kamu memang bisa mengakalinya dengan memasang limit di satu tempat dan eager load di tempat lain. Namun, itu berarti kamu terus-menerus melawan perilaku bawaan alatmu sendiri. Alat yang baik seharusnya tidak perlu diakali terus-menerus untuk kasus sehari-hari.

Bandingkan dengan query yang ditulis langsung: apa yang diambil tertulis jelas. Mau 3 kolom ya tulis 3 kolom. Mau menghitung komentar ya tulis `COUNT` dalam satu query. Tidak ada query yang disembunyikan, jadi tidak ada yang ikut diambil tanpa disadari.

## 3. Query di dalam handler sulit dites

Ini kebiasaan lain yang dibawa ORM. Karena query dirakit dari potongan method kecil-kecil, potongan itu sering ditulis langsung di tempat ia dibutuhkan, yaitu di dalam handler HTTP.

Di handler yang sama, query bercampur dengan validasi input, pembacaan request, dan penyusunan response. Akibatnya, logika data tidak dapat dipanggil secara terpisah.

Untuk mengetes apakah query daftar catatan sudah benar, kamu terpaksa menyalakan server HTTP dulu, membuat request tiruan, lalu memeriksa response-nya.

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

Mengetesnya cukup panggil fungsi itu langsung dengan `userId` tiruan. Tidak perlu server HTTP, tidak perlu request palsu, dan tidak perlu menyalakan framework.

Service lain yang memanggilnya juga ikut mudah dites, karena dependensinya hanyalah fungsi dengan input dan output yang jelas.

Aturannya sederhana: kalau untuk mengetes satu query kamu harus menjalankan seluruh aplikasi, berarti query-nya ditaruh di tempat yang salah.

## Pola pengganti ORM

Mencabut lapisan ORM bukan berarti kembali ke query SQL yang tersebar berantakan di mana-mana. Di [fondasi](https://github.com/maulanashalihin/fondasi) (Go) dan [fondasi-rust](https://github.com/maulanashalihin/fondasi-rust) (Rust), polanya selalu sama lewat empat langkah:

**1. SQL disimpan di file khusus, satu query satu nama.** Bukan di dalam handler dan tidak tersebar di berbagai service. Satu file `queries/notes.sql` merangkum semuanya:

```sql
-- name: ListNotesPage
SELECT id, title FROM notes
WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?;
```

**2. Query dipanggil sebagai fungsi biasa.** Dari file SQL tersebut dibuatkan fungsi pemanggilnya. Di Go fungsi itu digenerate secara otomatis, sedangkan di Rust dibungkus dalam fungsi tipis. Handler tidak perlu mengetahui isi SQL-nya; ia cukup memanggil:

```go
rows, _ := a.Q.ListNotesPage(ctx, gen.ListNotesPageParams{
    UserID: u.ID, Limit: 20, Offset: 0,
})
```

Mau mengetes? Panggil fungsinya langsung. Mau dipakai di tiga halaman berbeda? Panggil tiga kali. Tidak ada risiko salah menyusun query karena bentuknya sudah utuh sejak awal.

**3. Syarat kepemilikan selalu menempel di dalam query.** Setiap query data pengguna wajib menyertakan `WHERE user_id = ?`. Bukan dicek terpisah di aplikasi setelah data diambil, melainkan menjadi bagian dari query pengambilan data. Tidak ada risiko lupa mengecek hak akses karena tidak ada langkah terpisah yang bisa terlewat.

**4. Kolom disebut satu per satu, dan setiap kolom filter punya indeks.** Tidak ada penggunaan `*`, sehingga kolom sensitif tidak akan ikut diambil. Setiap kolom yang dipakai di klausa `WHERE` juga langsung dipasangkan dengan index-nya di file migrasi, berdampingan dengan query-nya.

Empat langkah ini sederhana. Hasilnya: tidak ada lapisan tambahan di antara request dan database, tidak ada `select *` diam-diam, tidak ada N+1 tersembunyi, dan setiap query bisa dites dengan memanggil satu fungsi.

Tiga masalah ini berasal dari penyebab yang sama: lapisan yang tidak perlu. Lapisan itu memperlambat setiap request karena harus menerjemahkan query yang sebenarnya statis, default-nya mendorong `select *` dan N+1, dan cara query dirakit membuat logika data berada di dalam handler hingga sulit dites. Cabut lapisannya, tulis SQL langsung, dan bungkus query dalam satu fungsi, maka ketiga masalah itu hilang sekaligus. Contoh lengkap pola ini tersedia di [fondasi](https://github.com/maulanashalihin/fondasi) (Go) dan [fondasi-rust](https://github.com/maulanashalihin/fondasi-rust) (Rust).
