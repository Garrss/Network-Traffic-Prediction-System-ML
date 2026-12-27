# CESNET Frontend

React, TypeScript, Vite, dan Tailwind CSS. Gunakan Node.js 24 dan npm.

```sh
npm install
npm run dev
```

Buka alamat lokal yang ditampilkan Vite. Traffic Forecast menampilkan prediksi historis dari hasil uji operasional CESNET untuk institusi 241, 128, dan 8 pada 3 Juni–14 Juli 2024. Waktu mengikuti Europe/Prague (CEST). Grafik mencakup delapan jam sebelumnya dan satu jam target. Pilih jam berikutnya untuk melihat realisasi target sebelumnya jika tersedia.

## Data Traffic Forecast

Jalankan `python scripts/export_forecasts.py` dari folder Frontend untuk memperbarui `replay.json` menggunakan pandas dan pyarrow. Sumbernya adalah `../data/processed/fixed_fusion_50_50/test_operational_predictions.parquet`. Aplikasi menyertakan ekspor statis ini dalam build. Observasi target disembunyikan pada tampilan, tetapi data historis tetap tersedia di berkas publik. Tidak ada inferensi langsung.

Pilih **Fallback** untuk melihat prediksi XGBoost institusi 8 pada 3 Juni. Pada tanggal itu, pilih jam target 02.00 atau 03.00 untuk menguji kondisi tanpa data. Tekan F di luar kontrol filter untuk membuka detail dan Escape untuk menutupnya.

## Model Evaluation

Halaman `#model-evaluation` mengikuti [frame desktop](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=9-191). Perbandingan utama memakai enam prediksi pada 278.610 target bersama. Tabel Operational Test mencakup 2.216 target tambahan dengan fallback XGBoost. Interval 95% dihitung dalam laporan untuk Fusion dikurangi model referensi pada target bersama.

Jalankan `node scripts/export_evaluation.mjs` untuk memperbarui `src/features/evaluation/infrastructure/report.json` dari `reports/tables/fixed_fusion_test` dan `reports/tables/hourly_cycle_benchmark/summary.json` di proyek Machine Learning Cesnet. Ekspor ini terpisah dari tiga institusi pada Traffic Forecast. Angka CPU merupakan hasil benchmark tersimpan.

## Bandwidth Simulation

Halaman `#bandwidth-simulation` memakai hasil simulasi historis per institusi dan jam. Pilih Shared Test (7 kebijakan) atau Operational Test (5 kebijakan), lalu batas 1% atau 5%. Batas berlaku pada congestion keseluruhan. Klik label grafik, batang shortfall, atau nama kebijakan untuk membuka rinciannya. Tombol P membuka tabel skenario aktif dan Escape menutup dialog.

Jalankan `node scripts/export_bandwidth.mjs` untuk memperbarui ekspor dari folder `reports/tables/bandwidth_reservations_t4` pada proyek CESNET. Hasil utama mengikuti `allocation_plan.json`, `validation_calibration_curve.csv`, `validation_check.csv`, dan `test_allocation_scores.csv`. Matched Waste hanya memakai baris Test dari `post_hoc_v2/matched_congestion.csv` untuk membandingkan estimasi pada tingkat congestion yang sama. Pilihan populasi sebelumnya tetap tersimpan ketika kembali ke batas 1% atau 5%.

## Tema CESNET

Tema gelap mengikuti [Token reference v1.0](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=230-354). Nilai dasar ada di `src/app/theme.css` dan gaya komponen di `src/app/styles.css`. DM Sans 400 dan 700 dimuat dari Google Fonts dengan cadangan system-ui.

| Kebutuhan | Kelas Tailwind atau komponen |
| --- | --- |
| Latar | `bg-page`, `bg-panel`, `bg-input`, `bg-selected` |
| Warna teks | `text-main`, `text-support`, `text-highlight`, `text-inverse` |
| Tipografi | `text-caption`, `text-body`, `text-control`, `text-subtitle`, `text-heading`, `text-display`, `text-metric` |
| Jarak 4, 8, 12, 16, 24, 32 px | Gunakan skala 1, 2, 3, 4, 6, 8 untuk padding, margin, dan gap |
| Sudut 8, 12, 16 px | `rounded-control`, `rounded-card`, `rounded-panel` |
| Kontrol HTML | `button-primary` pada button, `form-control` pada input atau select, `panel` pada wadah |

Gunakan `stroke-prediction` untuk garis prediksi. Tombol utama memakai `bg-action` dengan teks putih. Sertakan label untuk status. Kontrol memiliki tinggi minimum 44 px dan fokus keyboard memakai garis 2 px dengan jarak 2 px.

## Struktur per fitur

| Lokasi | Tanggung jawab |
| --- | --- |
| `src/app` | Merangkai implementasi repository, fungsi aplikasi, dan halaman. Memuat CSS global. |
| `src/features/forecast/domain` | Mendefinisikan prediksi per institusi dan jam dalam byte. |
| `src/features/forecast/application` | Menentukan kontrak repository dan mengurutkan prediksi. |
| `src/features/forecast/infrastructure` | Memuat dan memvalidasi ekspor JSON hasil uji. |
| `src/features/forecast/presentation` | Menampilkan data serta status memuat, kosong, dan gagal di React. |
| `src/shared` | Menyimpan utilitas atau komponen lintas fitur. |
| `tests` | Menguji perilaku aplikasi dengan Node.js. |

Domain tidak mengimpor React atau kode jaringan. Application bergantung pada domain. Presentation menerima fungsi aplikasi melalui props. Infrastructure mengimplementasikan kontrak dari application. Gunakan alias `@/` untuk mengakses `src/`.

## Pengembangan

- Untuk menerapkan desain Figma, mulai dari `presentation/ForecastPage.tsx`. Simpan komponen khusus prediksi di dalam fitur tersebut.
- Saat API tersedia, buat implementasi `ForecastRepository` di infrastructure. Validasi dan petakan respons ke `HourlyForecast` menggunakan waktu ISO 8601 dengan zona waktu. Ganti repository di `src/app/App.tsx` dan sesuaikan label data contoh.
- Pertahankan pemisahan hasil uji utama dan interpolasi saat mengubah `src/features/bandwidth`.

## Verifikasi

Jalankan `npm test` untuk pengujian unit, `npm run typecheck` untuk pemeriksaan tipe, dan `npm run build` untuk menghasilkan folder `dist`. Gunakan `npm run preview` untuk memeriksa hasil build.

## Prediction Playground

Buka `#prediction-playground`. Historical Data memuat institusi 8, 128 dan 241 dari periode uji. Target dipilih dalam UTC. Aplikasi juga menampilkan waktu Europe/Prague. Nilai aktual disembunyikan di antarmuka sampai pengguna memilih Reveal observed traffic.

Upload CSV menerima satu institusi per berkas hingga 5 MB. Ikuti [contoh 168 jam](docs/128_complete.csv). Target adalah satu jam setelah timestamp UTC terakhir. Kolom jumlah memakai bilangan bulat nonnegatif dan rasio berada di rentang 0–1. Gunakan satu baris per jam dan sertakan observasi tepat 168 jam sebelum target. Auto menggunakan Fusion 50/50 saat 24 jam lengkap dan XGBoost saat ada celah. Kalender hari libur terbatas pada periode dataset, sehingga tanggal di luar cakupan dianggap bukan hari libur.

Inferensi berjalan secara lokal dengan 174 pohon XGBoost dan tiga LSTM. Build frontend menyertakan parameter model, statistik pelatihan 283 institusi, dan sampel historis yang bisa dibaca pengguna. Pastikan aset tersebut boleh didistribusikan sebelum memublikasikan situs. Untuk membuat ulang ekspor jalankan `node scripts/export_playground.mjs` dengan Node 24, tar, dan artefak ML lokal di direktori induk Frontend. Jalankan `npm test` untuk mencocokkan hasil dengan replay operasional.
