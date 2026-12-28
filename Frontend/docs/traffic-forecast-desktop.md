# Traffic Forecast desktop

Tahap 1 mencatat [frame utama di Dashboard Mockups](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=9-18) berukuran 1440 × 1056 px. Angka di bawah merupakan contoh dari mockup untuk pengujian visual.

## Urutan tampilan

1. Sidebar gelap berisi identitas CESNET dan navigasi empat halaman. Tombol Open in Playground berada di kanan atas grafik dan membawa institusi serta jam target yang dipilih. Traffic Forecast aktif dengan aksen oranye.
2. Area utama memuat breadcrumb, judul Traffic Forecast, keterangan, dan indikator Historical replay.
3. Baris filter memuat Institution, Replay window, Display unit, dan informasi zona waktu.
4. Status model menampilkan Fusion 50/50, ketersediaan riwayat 24/24 jam, dan target satu jam ke depan.
5. Tiga kartu menampilkan Last observed, Fusion forecast, dan Previous-hour baseline. Kartu tengah memakai latar cokelat gelap dan aksen oranye.
6. Grafik Hourly traffic volume memakai garis putih untuk observasi, oranye untuk prediksi Fusion, dan abu-abu putus-putus untuk nilai jam sebelumnya. Kolom target diberi latar berbeda.
7. Tabel Recent target hours menampilkan jam target, observasi, Fusion, nilai jam sebelumnya, dan status.

## Contoh untuk verifikasi

- Jendela 10 Juli 2024 pukul 06.00–14.00, satuan GB / hour. Target pukul 14.00–15.00 CEST.
- Prediksi 0.0221 GB, baseline 0.0126 GB, selisih +0.0095 GB. Tampilkan empat angka desimal sesuai desain.
- Observasi target disembunyikan hingga pukul 15.00. Nilai yang belum tersedia tidak boleh diplot sebagai nol.
- Petunjuk grafik menyebut tombol F untuk detail prediksi. Interaksi prototipe belum diuji.

## Tahap implementasi berikutnya

Mulai dari tata letak, sidebar, dan header bersama. Periksa warna, font, jarak, dan aset pada halaman Design System & Responsive Layouts sebelum membuat komponen. Lanjutkan ke filter dan kartu, lalu grafik dan tabel. Periksa varian Mbps, Institution 128, No data, dan XGBoost Fallback secara terpisah.
