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

Referensi gaya: artikel yang narasinya langsung mengikuti alur topiknya dengan paragraf pendek — contohnya `go-vs-rust-di-balik-binary.md` dan `sqlite-macet-ditulis-bareng-bareng.md` setelah ditulis ulang. Prinsipnya: menjelaskan sampai paham, bukan menerjemahkan dan bukan mendandani dengan analogi.

1. **Buka langsung dengan subjek artikelnya**, spesifik untuk topik itu. Jangan pakai opening template yang sama di semua artikel (VPS Rp150 ribu, absensi sekolah, kasir warung, PPDB, antre puskesmas), dan jangan mulai dengan "Bayangkan kamu..." atau "Ceritanya hampir selalu sama...".
2. **Jangan paksa analogi.** Jelaskan konsepnya langsung secara teknis. Analogi sehari-hari hanya boleh dipakai kalau benar-benar membuat konsep yang sulit jadi jelas dalam satu kalimat yang natural — bukan ditempel di setiap bagian, dan bukan warung/kasir/loket/satpam/food truck yang diulang terus. Hindari pola kalimat "Ibaratnya...", "Analoginya seperti...", "Metaforanya mirip...", "Terjemahkan ke rasa...".
3. **Kalimat pendek dan langsung.** Istilah teknis tetap bahasa Inggris (pool, WAL, backpressure, garbage collector) — yang di-Indonesiakan kalimatnya, bukan istilahnya. Diagram alur teknis (`handler -> queue (mpsc) -> 1 writer -> SQLite`) dan tabel benchmark (rps, p50, max, Pattern, single-writer) jangan diterjemahkan — biarkan bahasa Inggris.
4. **Angka dijelaskan apa adanya.** Sebutkan arti singkatnya bila perlu (rps = request per detik, p50 = median latency), lalu lanjutkan. Jangan memolesnya jadi kalimat puitis.
5. **Kode dijelaskan seperlunya**: satu-dua kalimat tentang fungsi tiap blok, bukan metafora per baris. Komentar kode pendek dan teknis. Kode, angka, tabel, dan link dari sumber/benchmark tidak boleh diubah isinya saat penulisan ulang.
6. **Jujur soal batas** dengan patokan sederhana yang bisa dipegang ("selama masih satu VPS ... begitu multi-server, baru Postgres"), bukan hedge generik.
7. **Tutup secara spesifik untuk topik itu** — kesimpulan praktis atau batasan dalam prosa. Jangan mengakhiri semua artikel dengan pola yang sama (heading "Checklist ..." seragam di tiap artikel).
8. **Dilarang:** struktur kalimat Inggris yang di-Indonesiakan; kalimat paralelisme yang dipaksakan demi efek (mis. "X menolak Y — lalu menagihnya belakangan"); serapan kaku (pakai "nonstop", "bergelombang", "banyakan bacanya" — bukan "sustained", "bursty", "read-heavy"); judul clickbait pola "X? Cukup Y." — judul harus lugas deskriptif gaya "Topik: Sebab dan Solusinya".
