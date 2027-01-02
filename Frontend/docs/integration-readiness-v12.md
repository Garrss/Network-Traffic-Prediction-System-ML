# Tahap 15 — Kesiapan integrasi CESNET v1.2

**Keputusan.** Mulai integrasi bertahap dengan pembacaan jadwal server. Pertahankan demo sampai pengujian siklus jadwal dan observasi tertutup lulus. Belum aman mengganti semua sumber sekaligus. API 0.11.0 sudah menghitung prediksi dari data historis. Worker menjalankan ulang jam pada periode uji CESNET. Pengumpulan trafik jaringan langsung belum termasuk dalam kontrak ini.

## Cakupan dan cara membaca bukti

[Matriks endpoint](endpoint-matrix-v12.csv) diambil dari OpenAPI lokal lalu dicocokkan dengan pemanggil di src. Terdapat 29 operasi HTTP, 17 dirujuk frontend dan 12 belum dipanggil. Secara terpisah, audit menjalankan 17 operasi, terdiri dari 13 GET dan 4 POST tanpa penyimpanan. Sebanyak 12 operasi yang diuji dipanggil frontend. Lima lainnya merupakan pemeriksaan sistem dan inferensi input. Simbol ? setelah nama berarti parameter opsional. Tipe null berarti nilai boleh kosong. Nama respons mengikuti OpenAPI. Kolom hasil mencatat observasi pada tahap ini, bukan jaminan semua kombinasi input.

Uji dilakukan dalam proses FastAPI lewat ASGI tanpa lifespan dan tanpa worker. Tidak ada pembuatan jadwal, mutasi sesi, unggahan pengguna, migrasi atau penggantian konfigurasi. Pengujian ini tidak mencakup CORS, browser maupun jadwal lintas restart. Bukti browser sebelumnya ada di [audit tahap 14](final-audit-v12.md).

## Hasil pemeriksaan lokal

| Pemeriksaan | Hasil aktual |
|---|---|
| Koneksi | Vite meneruskan /api ke 127.0.0.1 port 8000. Default frontend /api/v1. VITE_API_BASE_URL harus memuat prefix versi tanpa slash akhir. E2E memakai port uji 8041. |
| PostgreSQL | Service Windows di 5432 aktif, instance khusus proyek 55432 awalnya berhenti. Health 200 tetapi database, readiness, daftar automatic dan simulations 503. Sesudah instance proyek aktif keempatnya 200, termasuk pengambilan detail jadwal dan simulasi tersimpan. Instance proyek dihentikan kembali setelah uji. |
| Katalog dan model | 280 institusi dan 1.008 jam dalam katalog. Institusi 241 memberi 1.008 baris forecast. Status model memberi 283 profil, 25 fitur, 3 anggota LSTM dan horizon 1 jam. Gunakan katalog untuk jadwal, jangan menganggap semua profil model terjadwal. |
| Kesetaraan inferensi | Institusi 241, target 2024-07-10T12:00:00Z, Auto, explain=true. Input dari traffic/history format playground pada [T−168 jam,T) berisi 168 baris. POST inference/historical dan inference/predict memberikan JSON identik termasuk penjelasan, Fusion 50/50, 22.118.877,12757349 byte atau 22,119 MB setelah pembulatan. Satu sampel ini belum membuktikan paritas model browser. |
| Kasus negatif | Menghilangkan baris T−168 dari input predict menghasilkan 422 Missing weekly lag. Jangan retry tanpa perbaikan input. |
| Bandwidth dan evaluasi | GET laporan bandwidth memberi 4 skenario dan 14 entri matched. POST allocate satu jam dan simulate 24 jam memberi 200. GET evaluations/models memberi dua interval. |
| Belum dieksekusi | POST create/control automatic dan simulations serta GET penjelasan run tersimpan. Sampel jadwal tidak memiliki baris run. Tujuh GET institusi dan agregat trafik lain hanya ditinjau melalui skema. |

## Peta sumber prediksi dan tujuan

| Fitur | Jalur saat ini | Keputusan saat integrasi |
|---|---|---|
| Traffic Forecast | replayRepository.ts membaca forecasts/institutions dan forecasts. Data hasil prahitung sudah memuat observedBytes. Open saved replay membaca replay.json. | Pertahankan label replay. Jangan memakai hasil prahitung untuk mengisi run server yang belum ada. |
| Automatic Setup | ScheduleSetup.tsx memilih dispatch lokal saat saved, atau POST automatic dan monitor(id) ketika tersambung. | Simpan identitas sumber dan scheduleId saat pindah halaman. Jangan menjalankan timer lokal kedua untuk jadwal server. |
| Playground historis | history.json untuk institusi yang dibundel, traffic/history untuk lainnya. inferHistorical mengirim ID, target, model dan explain ke server. | Samakan versi cache riwayat dan model. Kirim target UTC utuh. Preview lokal bisa berbeda dari konteks yang dibaca ulang server. |
| CSV | Validasi, model browser dan sensitivitas lokal. Automatic Replay bergerak selama tab aktif. POST inference/predict tersedia untuk satu jendela, belum dipanggil UI. | Jaga data tetap lokal secara default. Pengiriman memerlukan pilihan pengguna. Background CSV tetap Design Preview karena automatic hanya menerima ID CESNET dan waktu. |
| Actual dan evaluasi | comparison.ts dan SessionMetrics memakai riwayat sesi lokal. evaluations/models memuat populasi penelitian shared dan operational. | Hitung hanya pasangan yang sudah ditutup. Pertahankan laporan populasi terpisah. |
| XAI | DynamicExplanation memeriksa ulang model dan prediksi API, menggunakan perhitungan lokal pada replay tersimpan. CSV memakai sensitivitas. AutomaticDialog membaca explanation per run. | Gunakan (scheduleId,runId) untuk XAI jadwal. Jangan mencampur sensitivitas CSV dengan TreeSHAP dan Integrated Gradients. |
| Bandwidth | DynamicReservation memakai sesi lokal. Preview melalui allocate atau simulate. Simulasi tersimpan menggunakan simulations dengan source precomputed atau inference. | Tampilkan reservedBytes dan reservedMbps milik run untuk keputusan aktual. Beri label skenario alternatif. Jangan samakan simulationId dengan scheduleId. |

## Kontrak data yang harus dijaga

- ID institusi pada request historical dan automatic berupa integer id_institution. Forecast dan Prediction memakai institutionId string. Playground JSON memakai id string. Normalisasi sekali di batas API. Pisahkan identitas sesi lokal, jadwal, run dan simulasi.
- T adalah awal target [T,T+1 jam). Gunakan ISO 8601 UTC untuk start, target dan hourStart kecuali input playground yang memakai milidetik Unix. Jam Praha hanya untuk tampilan atau fitur kalender sesuai model. Jangan menyelaraskan data berdasarkan indeks tabel.
- File CSV memiliki sembilan kolom. Payload predict memiliki id, target, rows, model dan explain. Tiap baris berisi [timestamp_ms, n_bytes, n_flows, n_packets, tcp_udp_ratio_bytes, tcp_udp_ratio_packets, dir_ratio_bytes, dir_ratio_packets]. ID keluar dari baris. API menerima 1–168 baris unik sebelum T, mewajibkan T−1 dan T−168. Fusion dan LSTM eksplisit memerlukan 24 jam lengkap. Auto bisa beralih ke XGBoost Fallback. Untuk 173 jam berurutan, bentuk enam jendela bergeser, jangan kirim 173 baris sekaligus.
- Gunakan byte sebagai nilai dasar. MB = byte / 10^6, GB = byte / 10^9, Mbps rata-rata per jam = byte × 8 / 3,6×10^9 dengan penyebut 3.600.000.000. Hitung sebelum pembulatan. Error bertanda = prediksi − aktual. MAE = rerata nilai absolut error, RMSE = akar rerata kuadrat error, WAPE = 100 × jumlah absolut error / jumlah aktual. Tampilkan tidak tersedia bila penyebut nol. Angka nol yang teramati sah.
- Setup automatic menerima id_institution, start, hours (1/24/48/72), interval_seconds (5–3600), limit (0.05 atau 0.01), auto_start. UI menawarkan 5/60/3600 detik. Interval mengatur laju replay. Horizon tetap satu jam. Pilihan kebijakan saat ini 5% Fusion dan 1% XGBoost. Tidak ada field model bebas pada jadwal.

## Sinkronisasi dan risiko sebelum penggantian demo

1. **P0 — Satu sumber sesi.** SessionProvider menjadwalkan pembacaan lokal dari series atau CSV. AutomaticDialog menyimpan detail server sendiri. Jadwal server belum otomatis menjadi sumber DynamicForecast, PredictionActual, DynamicExplanation, DynamicReservation dan SessionMetrics. Tambahkan adapter sesi server dan satu pemilik polling di atas rute. Gunakan snapshot yang sama pada kelima konsumen. Saat reload, baca ulang ID tersimpan dari server. Jangan menyimpan isi CSV.
2. **P0 — Aktual dan waktu rilis.** Result pada automatic_api.py tidak mengirim observedBytes atau observationsReceived. observedHours24 adalah jumlah jam input. previousBytes adalah jam sebelumnya. Keduanya tidak boleh dipakai sebagai aktual target. Sepakati status pending/available/missing dan batas observasi server per jam, termasuk target terakhir, jam yang dilewati dan pembatalan. Jangan mengasumsikan completed otomatis membuka semua aktual. Pisahkan status observasi dari status prediksi. Bila masih memakai history untuk demo, splitWindow memisahkan target dari fitur. Data yang disembunyikan di UI masih dapat tiba di browser. Untuk jaminan server, jangan kirim aktual sebelum batas rilis.
3. **P0 — Ketergantungan runtime.** Readiness dan database harus sama-sama ready. Jangan mengganti port menjadi 5432 atau menjalankan setup ulang. Periksa pg_ctl -D .local/pgdata status dari Backend. Aktifkan instance yang sudah ada sesuai README Backend hanya ketika diperlukan. Untuk tes worker gunakan database uji terisolasi dan lifecycle normal agar jadwal lama tidak ikut diproses.
4. **P1 — Rekonsiliasi.** POST automatic mengembalikan 201 Summary. GET detail mengambil rows dan skipped. AutomaticDialog sudah mengirim action dan revision, memeriksa urutan respons, memakai timeout 15 detik, polling berdasarkan nextRunAt hingga 30 detik dan menyegarkan saat kembali online atau tab terlihat. Pertahankan mekanisme ini saat dipindahkan. Gunakan elapsedHours untuk progres waktu dan rows.length untuk prediksi berhasil. Deduplicasi runId serta hourStart. Waktu browser hanya menghitung mundur.
5. **P1 — Kontrol.** Running menerima pause/cancel. Paused dan failed menerima resume/cancel/run_now. Kegagalan tidak mengonsumsi jam. Missing previous/weekly dapat menghasilkan skipped. Status processing dan waiting pada UI tidak dijamin sebagai status persisten API. Simulasi memiliki command start/step/pause/resume/finish/cancel dan timer step satu detik di browser. Jangan kirim run_now ke simulations.
6. **P1 — Retry dan validasi respons.** Pada 409 ambil detail terbaru dan minta tindakan ulang. Pada 404 bersihkan referensi yang tidak tersedia. Pada 422 jelaskan input. Pada 503 pertahankan pilihan. Setelah timeout create, periksa daftar sebelum mencoba ulang karena kontrak belum menyediakan kunci idempotensi. Validasi tipe dan identitas sebelum menampilkan data. getJson generik masih menyamakan kegagalan HTTP.
7. **P1 — Kontrak minimal run.** HourlyForecast meminta observedBytes, xgbBytes dan lstmBytes sedangkan Result server hanya memiliki hasil model terpilih, metadata dan reservasi. Gunakan tipe khusus run server. Jangan mengisi komponen yang tidak tersedia dengan nol. Nonaktifkan perbandingan model yang tidak memiliki bukti.

## Urutan kerja setelah audit

| Langkah | Kriteria penerimaan |
|---|---|
| 16.1 Adapter baca dan status koneksi | Detail jadwal existing dapat dibuka dari dua halaman, hanya satu polling, respons lama diabaikan, 503 tidak mengaktifkan demo diam-diam. |
| 16.2 Kontrak observasi dan sinkronisasi | T belum terbuka, T+1 membuka pasangan yang sah, jam hilang dan target akhir diuji. Grafik dan metrik memakai ID dan waktu sama. |
| 16.3 Kontrol dan worker di DB uji | Buat paused, run_now, resume, pause, konflik dua tab, retry, cancel, refresh dan kembali setelah tab ditutup. Pastikan tidak ada duplikasi dan progres bertahan. |
| 16.4 XAI, reservasi dan verifikasi | Periksa penjelasan run yang sama dan reservasi sebelum/sesudah navigasi. Uji paritas beberapa institusi, fallback, 1% dan 5%, UTC dan perubahan DST. Jalankan regresi tahap 14. |
| 16.5 CSV opsional | Putuskan lingkup pengiriman dan retensi terlebih dahulu. Tetap sediakan pilihan lokal. Jadwal CSV membutuhkan kontrak baru jika benar-benar diperlukan. |
