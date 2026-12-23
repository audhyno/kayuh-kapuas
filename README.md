# Kayuh Kapuas

Game balap sampan 3D di Pontianak. Tiga sungai, empat cuaca, balapan bareng orang lain, dan papan juara yang ganti tiap hari. Main langsung di browser HP atau laptop, tanpa akun dan tanpa pasang aplikasi.

Main di **https://kayuh-kapuas.vercel.app**

![Seribu Parit di malam Cap Go Meh](docs/malam.jpg)

## Isi game

- **Tiga rute.** Khatulistiwa: Sungai Kapuas yang lebar sampai garis nol derajat. Sungai Landak: berkelok lewat hutan nipah dan kebun lidah buaya, finis di Masjid Jami’. Seribu Parit: parit kota yang sempit di malam Cap Go Meh.
- **Empat cuaca.** Senja, pagi berkabut, hujan (arus lebih deras dan angin dari samping), dan malam.
- **Bareng.** Sampai delapan sampan di satu sungai. Cari lawan langsung, atau buat ruang dan kirim tautannya, misalnya `/ABCD`. Tempat yang kosong diisi sampan komputer, dan di hasil selalu tertulis mana yang komputer. Yang belum sampai waktu balapan ditutup tetap dapat jeruk, XP, dan setengah poin.
- **Satu sampan berdua.** Satu orang kayuh kiri, satu lagi kayuh kanan, dari dua HP. Kalau temannya putus, yang tersisa mengayuh dua sisi.
- **Liga Kampung.** Enam kecamatan Pontianak dan para perantau berlomba mengumpulkan poin, ganti pemenang tiap Senin. Satu orang paling banyak menyumbang 100 poin sehari.
- **Grup.** Satu tautan seperti `/g/ABCDE` buat satu grup WA. Lombanya ganti tiap minggu, papannya sendiri, dan bayangan sampai enam teman ikut balapan.
- **Acara.** Pesta akhir tahun, Cap Go Meh, meriam karbit, hari tanpa bayangan, dan hari jadi Pontianak. Masing-masing punya lomba, papan, dan corak yang cuma bisa didapat di hari-hari itu.
- **Juara.** Daftar semua pemain yang finis minggu ini, sendiri atau bareng, lalu papan waktu harian, mingguan, dan sepanjang masa. Semuanya memperbarui diri tiap lima detik selama dibuka. Yang belum mengisi nama tampil sebagai Pendayung dengan nomor. Bayangan siapa pun di papan waktu bisa dilawan.
- **Tantangan hari ini.** Rute, cuaca, dan rintangannya sama untuk semua orang, ganti tiap tengah malam WIB.
- **Jelajah.** 18 balapan dalam tiga bab, 54 bintang, dan tiga lawan khusus: Bang Long, Kak Ngah, dan Datok Kapuas.
- **Sampan.** 12 corak dan 5 corak acara, 5 topi, 4 jejak air, dan 4 jenis perahu yang beda laju, belok, dan tenaganya. Belinya pakai jeruk yang dipungut di sungai; tidak ada yang dijual pakai uang.
- **Level, misi harian, dan 24 lencana.** Tidak ada hukuman kalau absen sehari.
- **Pindah HP.** Progres disimpan di browser. Dengan kode dua belas huruf dari Pengaturan, progres yang sama bisa dibuka di HP lain.
- Bisa dipasang di layar utama dan dimainkan tanpa internet. Waktu untuk papan juara dikirim begitu tersambung lagi.

## Cara main

| | Laptop | HP |
| --- | --- | --- |
| Mengayuh | `←` dan `→` bergantian (atau `A` dan `D`) | ketuk kiri dan kanan layar bergantian |
| Belok | tahan satu sisi | tahan satu sisi |
| Gas | `Spasi`, `↑`, atau `W` | tombol Gas, atau usap ke atas |
| Kembali ke tengah sungai (kalau nyangkut) | `T` | tombol Ke tengah, muncul saat sampan nyangkut |
| Jeda | `P` atau `Esc` | tombol jeda |
| Ulang | `R` | tombol jeda, lalu Ulang |
| Suara | `M` | Pengaturan |

- Kayuh waktu lingkarannya penuh dan berubah kuning. Irama yang terjaga bikin sampan makin kencang; asal pencet cepat malah pelan.
- Tenaga terkumpul dari irama yang pas, jeruk, menempel di belakang sampan lain, dan lolos tipis dari rintangan. Sepertiga tenaga cukup buat sekali gas. Es lidah buaya langsung mengisi penuh.
- Air paling deras ada di sisi luar tikungan. Di rute Khatulistiwa ada parit di sebelah kiri sebelum tikungan terakhir: sempit, tapi banyak jeruknya.
- Di Pengaturan ada Kayuh otomatis: kamu tinggal belok dan ngegas.

## Menjalankan di komputer sendiri

Butuh Node.js 22.18 atau lebih baru.

```sh
npm install
npm run dev      # buka alamat yang muncul di terminal; papan juara dan ruang jalan dengan database di memori
npm test         # tes mesin balap, dunia, level, dan server
npm run build    # halaman di dist, server di server-dist
```

Di Vercel, papan juara dan ruang memakai Postgres dari Neon (`DATABASE_URL` dan `DATABASE_URL_UNPOOLED`). Tabelnya dibuat sekali dengan `npm run database`.

## Isi kode

| Folder | Isi |
| --- | --- |
| `src/sim` | Mesin balap: sungai, sampan, tabrakan, kapal, jeruk, lawan, bayangan, rekaman kayuhan. Tidak menyentuh layar, jadi jalan juga di server. |
| `src/world` | Dunia 3D dengan three.js. Semua bentuk dibuat dari kode; `spots` berisi bangunan khas tiap rute. |
| `src/screens` | Halaman di dalam panel: Balap, Jelajah, Bareng, Juara, Sampan, hasil, pengaturan. |
| `src/career.ts`, `src/progress.ts`, `src/store.ts` | Jelajah, level, misi, lencana, dan simpanan di browser. |
| `src/net.ts`, `src/online.ts`, `src/cloud.ts` | Sambungan ke server, balapan bareng, dan cadangan progres. |
| `src/league.ts` | Daftar kampung dan hitungan poin Liga, dipakai halaman dan server. |
| `src/main.ts`, `src/ui.ts`, `src/sound.ts` | Jalannya game, tampilan saat balapan, dan suara (semuanya dibuat Web Audio). |
| `server`, `api` | Papan juara, daftar pemain, ruang, liga, grup, dan cadangan progres. |
| `scripts` | `tune.mjs` menyimulasikan balapan, `shot.mjs` memotret game, `images.mjs` membuat ikon dan gambar pratinjau tautan. |

## Waktu di papan juara dihitung server

Browser tidak mengirim waktu, tapi rekaman kayuhannya. Server menjalankan balapan yang sama dengan kayuhan itu dan mengambil waktunya dari sana. Supaya hasilnya persis sama di semua browser, mesin balap memakai fungsi sin, cos, dan kawan-kawannya sendiri (`src/sim/math.ts`). Kalau mesin balap berubah, halaman versi lama diminta muat ulang sebelum waktunya diterima.

Di balapan bareng, tiap HP menghitung sampannya sendiri dan mengabarkan posisinya sekitar sepuluh kali sedetik. Waktu di ruang tidak masuk papan waktu, karena lawan dan cuacanya beda-beda, tapi poinnya masuk daftar pemain dan Liga Kampung.

Di sampan berdua, tiap HP menghitung sampan yang sama. Kayuhan dikirim ke teman satu sampan bersama jam kejadiannya, jadi kayuhan yang terlambat sampai tetap dinilai menurut waktu kayuhnya. Kapten mengabarkan posisi sampan, dan HP satunya pelan-pelan menyesuaikan. `tests/duo.test.ts` mencobanya dengan jeda jaringan sampai 160 milidetik.

## Tanggal acara

Tanggalnya ada di `src/sim/events.ts`. Cap Go Meh dan Lebaran mengikuti bulan, jadi ditulis satu per satu sampai 2030. Tanggal Lebaran adalah perkiraan; acaranya dibuat delapan hari supaya tetap pas kalau sidang isbat bergeser sehari. Setelah 2030 daftarnya perlu ditambah, acara yang lain jalan sendiri tiap tahun.

## Cadangan progres

Cadangan baru dibuat kalau pemain meminta kode. Di server isinya disimpan di bawah sidik jari kode itu, bukan kodenya. Siapa pun yang memegang kodenya bisa bermain sebagai pemain itu, jadi jangan dibagikan. Cadangan yang tidak disentuh 400 hari dihapus.

## Tabrakan dan gambar selalu cocok

Tepian, dermaga, dan setiap kapal punya bentuk padat di `src/sim`, dan gambarnya dibuat dari daftar yang sama. `tests/world.test.ts` memeriksa ketiga sungai: apa pun yang digambar di atas air harus padat, kapal yang berlayar tidak boleh saling menembus, dan semua jeruk harus bisa diambil. Kalau menambah bangunan atau kapal, tes itu yang pertama protes.

## Soal peta

Urutan tempat dan sisi sungai di rute Khatulistiwa mengikuti Pontianak. Jaraknya dipadatkan dan tikungannya dipertajam supaya satu balapan selesai dalam sekitar dua menit. Lintang Masjid Jami’, muara Sungai Landak, dan Pelabuhan Dwikora diambil dari data © kontributor OpenStreetMap; lintang tempat lain perkiraan. Letak Kampung Caping, parit di rute Khatulistiwa, Kampung Beting, Jembatan Landak, dan kebun lidah buaya juga perkiraan. Seribu Parit adalah gabungan dari beberapa parit, bukan satu parit yang benar-benar ada. Bangunannya digambar ulang secara sederhana.

Huruf: [League Spartan](https://github.com/theleagueof/league-spartan) (SIL Open Font License).
