# CESNET Frontend

React, TypeScript, Vite, dan Tailwind CSS. Gunakan Node.js 24 dan npm.

```sh
npm install
npm run dev
```

Jalankan FastAPI sesuai [panduan backend](../Backend/README.md) di port 8000. Vite meneruskan /api ke http://127.0.0.1:8000. Untuk deployment, teruskan /api ke FastAPI atau tetapkan `VITE_API_BASE_URL` saat build, misalnya `https://api.example.org/api/v1` tanpa garis miring akhir. Izinkan origin frontend pada konfigurasi CORS backend jika domain berbeda.

Buka alamat lokal yang ditampilkan Vite. Traffic Forecast menampilkan prediksi historis dari hasil uji operasional CESNET untuk 280 institusi pada 3 Juni–14 Juli 2024. Waktu mengikuti Europe/Prague (CEST). Grafik mencakup delapan jam sebelumnya dan satu jam target. Pilih jam berikutnya untuk melihat realisasi target sebelumnya jika tersedia.

## Data Traffic Forecast

Traffic Forecast memuat katalog dan prediksi per institusi dari FastAPI. Nilai aktual tersedia melalui API dan disembunyikan di grafik sampai jam berikutnya. Ekspor `replay.json` dari `python scripts/export_forecasts.py` dipertahankan untuk tes regresi tiga institusi.

Pilih **Fallback** untuk melihat prediksi XGBoost institusi 8 pada 3 Juni. Pada tanggal itu, pilih jam target 02.00 atau 03.00 untuk menguji kondisi tanpa data. Tekan F di luar kontrol filter untuk membuka detail dan Escape untuk menutupnya.

## Model Evaluation

Halaman `#model-evaluation` mengikuti [frame desktop](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=9-191). Perbandingan utama memakai enam prediksi pada 278.610 target bersama. Tabel Operational Test mencakup 2.216 target tambahan dengan fallback XGBoost. Interval 95% dihitung dalam laporan untuk Fusion dikurangi model referensi pada target bersama.

Jalankan `node scripts/export_evaluation.mjs` untuk memperbarui `src/features/evaluation/infrastructure/report.json` dari `reports/tables/fixed_fusion_test` dan `reports/tables/hourly_cycle_benchmark/summary.json` di proyek Machine Learning Cesnet. Ekspor ini dipakai dalam tes regresi. Halaman mengambil laporan dari `/api/v1/evaluations/models`. Angka CPU merupakan hasil benchmark tersimpan.

## Bandwidth Simulation

Halaman `#bandwidth-simulation` memakai hasil simulasi historis per institusi dan jam. Pilih Shared Test (7 kebijakan) atau Operational Test (5 kebijakan), lalu batas 1% atau 5%. Batas berlaku pada congestion keseluruhan. Klik label grafik, batang shortfall, atau nama kebijakan untuk membuka rinciannya. Tombol P membuka tabel skenario aktif dan Escape menutup dialog.

Halaman mengambil laporan melalui `GET /api/v1/bandwidth/report`. Pilih **Allocate bandwidth** pada batas 1% atau 5%, tentukan institusi, waktu UTC dan kebijakan, kemudian pilih **Calculate reservation**. Pilihan 1h menjalankan inferensi satu jam. Pilihan 1D, 2D dan 3D memutar ulang prediksi uji per jam selama 24, 48 atau 72 jam. Untuk mencoba fallback, gunakan Operational Test 5% dengan institusi 8 pada 3 Juni 2024 pukul 12 UTC. Tabel membedakan volume reservasi dalam GB dan laju rata-rata dalam Mbps. Matched Waste hanya untuk analisis eksplorasi.

Jalankan `node scripts/export_bandwidth.mjs` untuk memperbarui ekspor referensi pengujian dari folder `reports/tables/bandwidth_reservations_t4` pada proyek CESNET. Hasil utama mengikuti `allocation_plan.json`, `validation_calibration_curve.csv`, `validation_check.csv`, dan `test_allocation_scores.csv`. Matched Waste hanya memakai baris Test dari `post_hoc_v2/matched_congestion.csv` untuk membandingkan estimasi pada tingkat congestion yang sama. Pilihan populasi sebelumnya tetap tersimpan ketika kembali ke batas 1% atau 5%.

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
| `src/features/forecast/infrastructure` | Memuat dan memvalidasi katalog serta hasil uji dari FastAPI. |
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

## Phase 12.2 — Unified Server Session

Pilih Automatic prediction lalu buat jadwal server atau buka Saved schedules. Setelah dialog ditutup, bilah Server schedule menampilkan institusi, progres, prediksi dan reservasi terbaru. Pilih View server schedule dari halaman lain untuk melihat hasil, penjelasan dan kontrol yang sama. Stop following melepas jadwal dari tab tanpa membatalkan pekerjaan di server.

SessionProvider memiliki satu pemantau per tab. Hanya ID jadwal dan sessionKey disimpan dalam sessionStorage untuk alamat API terkait. Saat halaman dimuat ulang, detail dibaca dari FastAPI. CSV dan riwayat prediksi tidak disimpan dalam penyimpanan sesi. Memulai replay lokal menghentikan pemantauan server di tab ini. Jadwal server tetap berjalan sesuai statusnya.

HTTP 404 menghapus referensi yang sudah tidak tersedia. Saat 503 atau koneksi terputus, gunakan Retry atau Reconnect di monitor. Jika identitas database berubah, pilih kembali jadwal. Panel laporan penelitian dan replay historis tetap terpisah dari hasil server.

## Phase 12.3 — Automatic Prediction Lifecycle

Retry pada form yang sama memakai kembali request_id selama parameter tidak berubah. Mengganti parameter, menutup form atau memuat ulang halaman dapat menghasilkan ID baru. Jika koneksi terputus dan form sudah ditutup, periksa Saved schedules sebelum membuat jadwal lagi.

Dua tab pada origin yang sama dapat membuka jadwal yang sama dari Saved schedules. BroadcastChannel mengirim nomor revisi setelah kontrol. Setiap tab mengambil detail terbaru dari FastAPI. Tab yang kembali terlihat melakukan sinkronisasi ulang. Jika sinyal antartab tidak tersedia, jadwal paused dan failed diperiksa setiap 30 detik selama monitor aktif. Jika server membalas 409, aplikasi membaca ulang detail tanpa mengirim ulang tindakan.

Gunakan Run one hour atau Retry once untuk satu langkah. Resume mengaktifkan worker. Stop following hanya melepas monitor tab. Cancel schedule menghentikan jadwal server untuk semua tab. Jalankan npm run test:e2e sesuai panduan pengujian dengan FastAPI pada port 8041. Uji dua tab menggunakan respons jadwal simulasi agar tidak membuat jadwal pengguna.

## Prediction Playground

Buka `#prediction-playground`. Historical Data memuat institusi 8, 128 dan 241 dari periode uji. Tautan Open in Playground dari Traffic Forecast menambahkan institusi yang dipilih ke daftar ini. Untuk institusi tambahan, aplikasi mengambil riwayat dari API dan memisahkan observasi target dari input 168 jam. Target dipilih dalam UTC. Aplikasi juga menampilkan waktu Europe/Prague. Nilai aktual disembunyikan di antarmuka sampai pengguna memilih Reveal observed traffic.

Upload CSV menerima satu institusi per berkas hingga 5 MB. Ikuti [contoh 168 jam](docs/128_complete.csv). Target adalah satu jam setelah timestamp UTC terakhir. Kolom jumlah memakai bilangan bulat nonnegatif dan rasio berada di rentang 0–1. Gunakan satu baris per jam dan sertakan observasi tepat 168 jam sebelum target. Auto menggunakan Fusion 50/50 saat 24 jam lengkap dan XGBoost saat ada celah. Kalender hari libur terbatas pada periode dataset, sehingga tanggal di luar cakupan dianggap bukan hari libur.

Mode Historical Data mengirim ID, jam target dan pilihan model ke `POST /api/v1/inference/historical`. Pasang dependensi ML sesuai [panduan Phase 07](../Backend/README.md) dan periksa `GET /api/v1/inference/status`. Riwayat CESNET yang kehilangan observasi minggu sebelumnya menggunakan cabang missing XGBoost. CSV tetap mewajibkan observasi tersebut. Parameter pohon dan LSTM baru dimuat saat inferensi CSV pertama. Mode CSV tetap menghitung di browser dengan 174 pohon XGBoost dan tiga LSTM. File CSV tidak diunggah ke server. Build frontend menyertakan parameter model, statistik pelatihan 283 institusi, dan sampel historis yang bisa dibaca pengguna. Pastikan aset tersebut boleh didistribusikan sebelum memublikasikan situs. Untuk membuat ulang ekspor jalankan `node scripts/export_playground.mjs` dengan Node 24, tar, dan artefak ML lokal di direktori induk Frontend. Jalankan `npm test` untuk mencocokkan hasil dengan replay operasional.

## Phase 08 — Penjelasan prediksi

Di Prediction Playground pilih Historical Data lalu Run Inference. Bagian Why this forecast? memperlihatkan perubahan terhadap jam sebelumnya, bobot model, nilai masukan dan lima kontribusi terbesar. Buka How the numbers add up untuk melihat perhitungan lengkap dan faktor lainnya. Nilai aktual tetap tersembunyi hingga Reveal observed traffic. Gunakan backend Phase 08 yang mendukung opsi explain.

Untuk CSV, seluruh data tetap di browser. What if traffic had been different? mengganti satu nilai trafik setiap kali dengan rerata jam yang tersedia dalam 24 jam terakhir, termasuk pengujian lag mingguan sebagai salah satu input yang diganti. Aplikasi menghitung ulang fitur dan menampilkan lima perubahan terbesar terhadap prediksi asli. Ini merupakan uji sensitivitas lokal. Jangan menjumlahkan perubahan dari skenario terpisah atau menafsirkannya sebagai TreeSHAP maupun Integrated Gradients.

## Simulation Engine

Buka Bandwidth Simulation, pilih batas 1% atau 5%, lalu Allocate bandwidth. Pilih durasi 1D, 2D atau 3D. Quick preview tidak menyimpan hasil. Pilihan Saved session memakai prediksi tersimpan atau inferensi ulang setiap jam. Klik Create session, lalu gunakan Play, Pause, Step 1 hour atau Finish all. Cancel session mengakhiri sesi permanen dan mempertahankan hasil parsial.

Grafik menampilkan volume reservasi, trafik aktual dan prediksi dalam GB. Arahkan kursor atau fokuskan satu jam untuk membaca nilainya. Jam yang dilewati tercantum beserta alasannya. Playback hanya berjalan selama tampilan aktif. Pilih Pause sebelum keluar agar status tersimpan sebagai paused. Buka Saved simulations untuk melanjutkan sesi pada profil database yang sama. Bila terjadi konflik revisi, gunakan Reload untuk membaca progres terbaru.

## Automatic Prediction

Buka Traffic Forecast, pilih institusi dan jam target, lalu klik Automatic prediction. Waktu awal di dialog ditampilkan dalam UTC. Pilih durasi 1 jam, 1D, 2D atau 3D sesuai sisa waktu pada dataset. Pilih interval 1 jam, 1 menit atau 5 detik untuk demo. Start immediately menjalankan jam pertama segera setelah jadwal dibuat. Hapus centang untuk memulai dalam keadaan paused.

Daftar Saved schedules dapat dibuka kembali meskipun browser sudah ditutup. Klik Refresh untuk melihat progres terbaru atau Explain untuk membaca penjelasan XAI dari satu hasil. Next CESNET hour adalah jam historis yang akan diprediksi. Next scheduled run menampilkan waktu nyata di zona waktu komputer. Worker berjalan di FastAPI dan memerlukan migrasi 0002 serta profil ML. Lihat [panduan backend](../Backend/README.md).

## Phase 12.4 Prediction vs Actual

Buka Saved schedules dan pilih jadwal, lalu klik Prediction vs Actual. Tombol ini juga tersedia pada bilah sesi server yang terhubung. Grafik dan tabel mengikuti pembaruan jadwal yang sama. Pilih Review forecast untuk memeriksa jam tertentu atau Follow latest untuk mengikuti hasil terbaru. Pilihan ini tidak mengubah status jadwal.

Waktu menggunakan UTC dan 1 MB setara dengan 1.000.000 byte. Galat positif berarti prediksi terlalu tinggi. MAE, RMSE dan WAPE dihitung dari semua pasangan yang sudah tersedia sebelum pembulatan. WAPE ditampilkan sebagai persentase jika total aktual positif. Pending menandai jam yang belum dirilis, termasuk jam terakhir setelah prediksi selesai. Missing berarti observasi tidak ada dalam dataset, Unavailable berarti data gagal dibaca dan Cancelled berarti jam dibatalkan.

## Phase 12.5 Dynamic Explainable AI Integration

Di Saved schedules, buka jadwal dengan hasil prediksi. Pilih Explain latest forecast untuk mengikuti hasil terbaru atau Explain pada baris tertentu untuk meninjau satu jam. Di Prediction vs Actual, pilih Review forecast lalu Explain forecast. Follow latest mengikuti hasil baru. Memilih jam lama tidak menghentikan worker.

Panel menampilkan kontribusi dalam MB dan rincian perhitungan melalui How the numbers add up. Frontend memeriksa identitas sesi, institusi, jam, model, nilai sebelumnya dan prediksi terhadap respons XAI. Jika penjelasan tidak cocok, gunakan Retry untuk mengambil ulang. Jalankan backend Phase 12.5 bersama frontend ini.

## Phase 12.6 Dynamic Bandwidth Integration

Buka Saved schedules, pilih jadwal, lalu pilih Dynamic bandwidth. Review allocation menampilkan jam tertentu dalam UTC. Follow latest mengikuti prediksi baru. Memilih jam tidak menghentikan worker. Ringkasan tetap mencakup seluruh jadwal.

Grafik membandingkan volume prediksi, rekomendasi dan aktual selama satu jam dalam MB desimal. Mbps menunjukkan laju rata-rata selama jam tersebut. Target kemacetan 1% atau 5% merupakan sasaran kalibrasi. Tingkat kemacetan aktual dapat berbeda untuk setiap jadwal. Panel ini menampilkan rekomendasi dan tidak mengubah pengaturan router.

## Phase 12.7 Session Model Evaluation

Pilih jadwal pada Saved schedules, lalu buka Model Evaluation. Server session evaluation mengikuti jadwal server saat berpindah halaman dan setelah memuat ulang tab. Replay evaluation muncul secara terpisah jika sesi browser juga aktif. Open research report membuka laporan penelitian.

Models used by the schedule memperlihatkan skor untuk jam yang dilayani setiap model. Gunakan Comparison on shared hours untuk membandingkan model pada jam identik. Previous hour memakai trafik aktual satu jam sebelumnya sebagai pembanding. Prediksi lama tanpa keluaran lengkap hanya berkontribusi pada skor model yang dipakai. Bias positif berarti prediksi rata-rata terlalu tinggi. WAPE ditampilkan sebagai persentase atau N/A jika total trafik aktual nol.

## Phase 12.8 Error Handling & Recovery

Saat koneksi detail jadwal terganggu, hasil terakhir tetap tersimpan dalam sesi dan kontrol dinonaktifkan sampai sinkronisasi berhasil. Tab aktif mencoba GET kembali setelah 2, 4, lalu 8 detik. Retry-After yang lebih lama dipatuhi hingga 60 detik. Di atas 60 detik, tunggu sesuai petunjuk server sebelum mencoba manual. Jika browser offline, sinkronisasi menunggu koneksi aktif. Retry atau Reconnect dapat digunakan untuk membaca ulang.

Setelah respons kontrol hilang, periksa status terbaru sebelum memilih tindakan lagi. Pemulihan otomatis hanya membaca status. Retry saat membuat jadwal memakai ID permintaan yang sama selama formulir masih terbuka dan pengaturannya sama. Jika pengaturan ditolak, pilih Edit settings. Respons 404 tanpa konfirmasi dari API tidak menghapus pilihan jadwal. Daftar jadwal dan penjelasan XAI memiliki batas waktu 15 detik dan dapat dimuat ulang.

## Phase 12.9 Final Integration Validation

Gunakan [runner validasi lokal](../Backend/README.md#phase-129-final-integration-validation) untuk menguji build dengan FastAPI dan PostgreSQL. Runner juga menguji jadwal nyata dengan tiga prediksi, pilihan jam XAI, perubahan kapasitas, evaluasi model dan pemulihan setelah reload. Mode standar `npm run test:e2e` tetap memakai API di port 8041 dan tidak membuat jadwal nyata.
