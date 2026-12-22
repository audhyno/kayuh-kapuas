# Kayuh Kapuas

Game balap sampan 3D di Sungai Kapuas, Pontianak. Start di hulu Jembatan Kapuas I, finis di garis khatulistiwa. Main langsung di browser HP atau laptop, tanpa akun dan tanpa pasang aplikasi.

![Sampan menyalip kapal bandong di depan Keraton Kadriyah](docs/balap.jpg)

## Cara main

| | Laptop | HP |
| --- | --- | --- |
| Mengayuh | `←` dan `→` bergantian (atau `A` dan `D`) | ketuk kiri dan kanan layar bergantian |
| Belok | tahan satu sisi | tahan satu sisi |
| Gas | `Spasi`, `↑`, atau `W` | tombol tengah |
| Jeda | `P` atau `Esc` | tombol jeda |
| Suara | `M` | tombol suara |

- Kayuh waktu lingkarannya penuh dan berubah kuning. Irama yang terjaga bikin sampan makin kencang; asal pencet cepat malah pelan.
- Tenaga terkumpul dari irama yang pas, jeruk, menempel di belakang sampan lain, dan lolos tipis dari rintangan. Sepertiga tenaga cukup buat sekali gas. Es lidah buaya langsung mengisi penuh.
- Hindari kayu hanyut, tiang jembatan, feri, kapal bandong, motor air, keramba, rumah lanting, dan eceng gondok. Air paling deras ada di sisi luar tikungan.
- Sebelum tikungan terakhir ada parit di sebelah kiri: sempit, tapi banyak jeruknya.
- Jeruk yang dibawa sampai finis membuka corak sampan baru di layar judul.
- Ada tiga tingkat lawan: Santai, Sengit, dan Juara.
- Selesai balapan, kirim tautan tantangan ke teman. Seluruh jejak balapanmu ada di tautan itu, jadi temanmu melawan sampan bayanganmu tanpa server atau database.

## Menjalankan di komputer sendiri

Butuh Node.js 22.18 atau lebih baru.

```sh
npm install
npm run dev      # buka alamat yang muncul di terminal
npm test         # tes mesin balap dan dunianya
npm run build    # hasilnya di folder dist
```

## Isi kode

| Folder | Isi |
| --- | --- |
| `src/sim` | Mesin balap: sungai, sampan, tabrakan, kapal, jeruk, lawan, jejak bayangan. Tidak menyentuh layar, jadi bisa dites di Node. |
| `src/world` | Dunia 3D dengan three.js: langit, air, tumbuhan, bangunan, papan nama, kapal, sampan, kamera. Semua bentuk dibuat dari kode. |
| `src/main.ts`, `src/ui.ts`, `src/style.css` | Layar judul, tampilan saat balapan, hasil, dan kontrol. |
| `src/sound.ts` | Semua suara dibuat langsung oleh Web Audio. |
| `scripts` | Alat bantu: `tune.mjs` menyimulasikan balapan, `shot.mjs` memotret game, `images.mjs` membuat ikon dan gambar pratinjau tautan. |

## Tabrakan dan gambar selalu cocok

Tepian, dermaga, dan setiap kapal punya bentuk padat di `src/sim`, dan gambarnya dibuat dari daftar yang sama. `tests/world.test.ts` memeriksa seluruh dunia: apa pun yang digambar di atas air harus padat, kapal yang berlayar tidak boleh saling menembus, dan semua jeruk harus bisa diambil. Kalau menambah bangunan atau kapal, tes itu yang pertama protes.

## Soal peta

Urutan tempat dan sisi sungainya mengikuti Pontianak. Jaraknya dipadatkan dan tikungannya dipertajam supaya satu balapan selesai dalam sekitar dua menit. Lintang Masjid Jami’, muara Sungai Landak, dan Pelabuhan Dwikora diambil dari data © kontributor OpenStreetMap; lintang tempat lain perkiraan. Tugu Khatulistiwa dan bangunan lain digambar ulang secara sederhana. Letak Kampung Caping dan parit di dalam game adalah perkiraan.

Huruf: [League Spartan](https://github.com/theleagueof/league-spartan) (SIL Open Font License).
