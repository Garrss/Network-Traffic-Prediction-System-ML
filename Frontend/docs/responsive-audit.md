# Audit responsif CESNET Traffic Lab

Pengujian menggunakan browser dengan ukuran viewport yang disimulasikan. Semua 64 kombinasi halaman dan viewport lulus pemeriksaan lebar halaman. Pemeriksaan juga mencari kelebihan lebar lebih dari 2 px pada section, navigasi, tabel, tombol, daftar metrik dan fieldset. Interaksi berikut diuji pada ukuran terpilih.

| Halaman | Perubahan dan interaksi yang diperiksa |
| --- | --- |
| Traffic Forecast | Kartu metrik dan riwayat, tombol View results, menu ponsel dan Escape |
| Model Evaluation | Detail Fusion 50/50, kartu perbandingan dan dialog Metric definitions pada 640 × 360 |
| Bandwidth Simulation | Shared Test, Operational Test, batas 1% dan 5%, Matched Waste, dialog Table [P] dan kartu kebijakan |
| Prediction Playground | Prediksi historis dan sampel CSV bawaan Gap in history. Dengan 23 dari 24 jam tersedia, Auto memilih XGBoost dan menampilkan hasil prediksi. |

## Ukuran viewport dalam piksel CSS

- 320×568, 360×740, 375×667, 390×844, 430×932
- 640×360, 767×900, 768×1024, 844×390, 1024×768
- 1183×670, 1184×670, 1280×720, 1366×768, 1440×1056, 1920×1080

## Pemeriksaan teknis

- TypeScript dan build produksi berhasil. Seluruh 25 tes otomatis lulus.
- Vite memberi peringatan ukuran modul Playground sebesar 1.626,60 kB setelah minifikasi dan 492,40 kB dengan gzip. Modul dimuat saat halaman dibuka.

## Batas verifikasi

[Bandwidth Simulation versi ponsel](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=168-555) ditinjau langsung. Kuota Figma membatasi pemeriksaan ulang frame lain sehingga acuan lainnya berasal dari tinjauan sebelumnya. Hasil ini belum memastikan kecocokan setiap piksel atau perilaku di perangkat fisik dan lintas browser. Pengujian CSV di browser memakai sampel bawaan.
