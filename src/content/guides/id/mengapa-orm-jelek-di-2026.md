---
title: "Mengapa ORM Jelek di 2026?"
description: "Tiga alasan meninggalkan ORM: lapisan yang tidak perlu dan menghambat request, rentan select * dan N+1, dan kebiasaan query di handler yang bikin fungsi susah ditest."
category: "architecture"
publishedAt: "2026-12-06"
readingTime: "5 min read"
relatedProject: "fondasi-go"
---

Dua puluh tahun lalu, menulis SQL dengan tangan itu pekerjaan yang melelahkan dan berbahaya. Salah ketik nama kolom baru ketahuan saat dijalankan. Nilai dari pengguna kalau ditempel langsung ke query bisa membobol database (injeksi SQL). Tiap baris hasil harus diubah manual menjadi objek di kode. Dan tiap database punya dialek SQL yang sedikit berbeda. ORM menjanjikan jalan keluar untuk semuanya: tulis kode biasa dalam bahasamu, biar library yang mengurus SQL-nya — plus aman, plus bisa pindah database.

Janji itu ditepati, dan harganya dianggap wajar. Manusia memang menulis setiap baris saat itu, dan bantuan itu memang dibutuhkan.

Tapi tiga hal berubah. Pertama, yang menulis kode sekarang bukan manusia lagi — AI agent menulis SQL sama lancarnya dengan bahasa program, jadi "biar gampang ditulis" bukan lagi alasan. Kedua, masalah-masalah di atas sekarang ada jawaban yang lebih murah: tanda `?` menangani injeksi tanpa perlu ORM, alat pembangkit kode memeriksa SQL sebelum deploy, mengambil 3 kolom ya tulis 3 kolom. Ketiga — dan ini yang pahit — harganya tetap dibayar penuh setiap request, padahal manfaatnya sudah tidak dibutuhkan lagi.

Saya meninggalkan ORM karena tiga alasan. Bukan karena ikut-ikutan — tiga hal ini saya rasakan sendiri di aplikasi nyata, dan ketiganya berakar dari satu hal yang sama: ORM adalah lapisan yang tidak perlu ada.

## 1. lapisan yang tidak perlu dan menghambat request

Setiap request yang masuk harus melewati ini: request → ORM → query builder → SQL → database. Padahal yang dibutuhkan aplikasi cuma ujungnya: SQL ke database. Lapisan di tengah tidak menambah apa-apa untuk aplikasi — ia hanya menerjemahkan, dan setiap terjemahan butuh waktu, butuh memori, dan bisa salah.

Ibaratnya setiap tamu yang mau masuk ruangan harus lewat calo dulu, padahal pintunya terbuka. Calonya tidak jahat. Tapi kalau pintunya terbuka, untuk apa calo?

Di 2026, alasan memakainya makin tipis. Dulu lapisan ini membantu karena manusia malas menulis SQL. Sekarang yang menulis kode AI agent, dan ia menulis SQL sama lancarnya. Lapisan yang tersisa hanyalah hambatan — nambah stack yang sama sekali tidak diperlukan oleh app.

## 2. rentan select * dan N+1

Ini bukan teori, ini kebiasaan yang terbentuk karena bawaan alatnya memang begitu. Dua contoh yang semua pemakai ORM pernah lakukan:

```php
$posts = Post::all(); // semua kolom, semua baris, tanpa sadar
```

```php
foreach ($posts as $post) {
    echo $post->comments->count(); // 1 query per post, diam-diam
}
```

Yang pertama mengambil semua kolom termasuk yang tidak ditampilkan — dan enam bulan kemudian ikut menyeret kolom sensitif yang baru ditambahkan, tanpa ada kode yang berubah. Yang kedua terlihat ringan (`$post->comments` terbaca seperti data yang sudah ada) padahal tiap baris menembak database. Sepuluh baris = sebelas query.

Kenapa "rentan", bukan "pasti"? Karena default-nya memang begitu: ambil semua, muat relasi belakangan. Kamu bisa melawannya dengan limit di sana, eager-load di sini — tapi itu artinya kamu terus-menerus mengakali perilaku bawaan alatmu sendiri. Alat yang benar tidak perlu diakali untuk kasus sehari-hari.

Alasannya sederhana: query yang ditulis langsung tidak punya masalah ini, karena apa yang diambil tertulis. Mau 3 kolom ya tulis 3 kolom. Mau hitung komentar ya tulis `COUNT` dalam satu query. Tidak ada yang tersembunyi, jadi tidak ada yang bocor diam-diam.

## 3. query di handler bikin fungsi susah ditest

Ini kebiasaan yang dibawa ORM: karena query dirakit dari potongan kecil, potongan itu ditulis tepat di tempat dibutuhkannya — di dalam handler, tercampur dengan validasi, request HTTP, dan pembuatan respons. Akibatnya logika datamu tidak bisa dipanggil sendirian. Mau mengetes "query daftar catatan ini benar?" — harus menyalakan HTTP dulu, bikin request palsu, baca responsnya.

Bandingkan kalau query-nya fungsi tersendiri:

```php
// fungsi biasa, tidak tahu apa itu HTTP
function listNotes($db, $userId, $limit, $offset) {
    return $db->query(
        "SELECT id, title FROM notes WHERE user_id = ? LIMIT ? OFFSET ?",
        [$userId, $limit, $offset]
    );
}
```

Ngetesnya tinggal panggil fungsi itu langsung dengan userId palsu. Tidak perlu server, tidak perlu request, tidak perlu framework jalan. Service yang memakainya pun gampang ditest, karena dependensinya cuma fungsi yang input-outputnya jelas.

Aturannya sederhana: kalau untuk mengetes satu query kamu harus menyalakan seluruh aplikasi, berarti query-nya ditaruh di tempat yang salah.

## Terus solusinya gimana?

Cabut lapisannya, tapi jangan kembali ke SQL berantakan. Di [fondasi](https://github.com/maulanashalihin/fondasi) (Go) dan [fondasi-rust](https://github.com/maulanashalihin/fondasi-rust) (Rust) polanya selalu sama, empat langkah:

**1. SQL tinggal di file khusus, satu query satu nama.** Bukan di handler, bukan tersebar. Satu file `queries/notes.sql` berisi semuanya:

```sql
-- name: ListNotesPage
SELECT id, title FROM notes
WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?;
```

**2. Query dipanggil sebagai fungsi biasa.** Dari file itu dibuatkan fungsinya (di Go otomatis, di Rust ditulis manual tapi tipis). Handler tidak tahu SQL — ia cuma memanggil:

```go
rows, _ := a.Q.ListNotesPage(ctx, gen.ListNotesPageParams{
    UserID: u.ID, Limit: 20, Offset: 0,
})
```

Mau ngetes? Panggil fungsinya langsung. Mau dipakai di tiga halaman? Panggil tiga kali. Tidak ada yang bisa salah rakit karena tidak ada yang dirakit.

**3. Syarat pemilik selalu di dalam query.** Setiap query data pengguna membawa `WHERE user_id = ?`. Bukan dicek sesudahnya — syaratnya bagian dari pengambilan. Lupa tidak mungkin, karena tidak ada langkah untuk dilupakan.

**4. Kolom disebut satu per satu, tiap saringan ada indeksnya.** Tidak ada `*`, jadi kolom sensitif tidak ikut terseret. Dan tiap kolom yang dipakai menyaring punya indeks pasangan di file migrasi, berdampingan dengan query-nya.

Itu saja. Empat langkah, tidak ada library ajaib. Hasilnya: tidak ada lapisan di antara request dan database, tidak ada select * diam-diam, tidak ada N+1 yang tidak kelihatan, dan setiap query bisa ditest dengan memanggil satu fungsi.

## Kesimpulan

Tiga alasan, satu akar: lapisan yang tidak perlu. Ia menghambat tiap request untuk pekerjaan yang hasilnya tidak pernah berubah, default-nya mendorong select * dan N+1, dan caranya merakit query menyeret logika data masuk ke handler hingga susah ditest. Cabut lapisannya — tulis SQL-nya langsung, bungkus satu fungsi — dan ketiganya hilang sekaligus.

Contoh lengkap pola ini ada di [fondasi](https://github.com/maulanashalihin/fondasi) (Go) dan [fondasi-rust](https://github.com/maulanashalihin/fondasi-rust) (Rust).
