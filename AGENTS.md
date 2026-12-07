## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)

## Indonesian guide tone (wajib diikuti untuk artikel `src/content/guides/id/`)

Referensi: `sqlite-satu-writer-membalikkan-write.md`. Prinsipnya: menjelaskan sampai paham, bukan menerjemahkan.

1. **Buka dengan cerita lokal konkret**, bukan definisi. Contoh: VPS Rp150 ribu, absensi sekolah, kasir warung, PPDB, antre puskesmas — masalah yang pembaca kenal sebelum teori apa pun keluar.
2. **Analogi sehari-hari Indonesia** untuk konsep teknis: papan menu vs buku kas (baca boleh bareng, nulis gantian), kasir rebutan pulpen (lock contention), loket + nomor antrean (queue + oneshot), satpam menahan orang di luar (backpressure), warung jam makan siang (mixed traffic).
3. **Sapaan "kamu/kita"**, santai tapi presisi. Istilah teknis tetap bahasa Inggris (pool, WAL, backpressure) — yang di-Indonesiakan kalimatnya, bukan istilahnya. Diagram alur teknis (`handler -> queue (mpsc) -> 1 writer -> SQLite`) dan tabel benchmark (rps, p50, max, Pattern, single-writer) jangan diterjemahkan — biarkan bahasa Inggris, versi terjemahannya terdengar aneh. Penjelasan di sekitarnya yang berbahasa Indonesia.
4. **Angka diterjemahkan ke rasa.** Jangan lempar rps/p50/max mentah-mentah; jelaskan artinya buat pengguna: "pengunjung paling apes nunggu 68 ms — itu yang bikin loading muter."
5. **Kode dijelaskan baris per baris** dengan metafora (amplop titipan, tukang tulis, pelayan). Komentar kode boleh bahasa Indonesia.
6. **Jujur soal batas** dengan patokan sederhana yang bisa dipegang ("selama masih satu VPS ... begitu multi-server, baru Postgres"), bukan hedge generik.
7. **Tutup dengan checklist praktis** yang bisa langsung dikerjakan di VPS pembaca.
8. **Dilarang:** struktur kalimat Inggris yang di-Indonesiakan; serapan kaku (pakai "nonstop", "bergelombang", "banyakan bacanya" — bukan "sustained", "bursty", "read-heavy"); judul clickbait pola "X? Cukup Y." — judul harus lugas deskriptif gaya "Topik: Sebab dan Solusinya".
