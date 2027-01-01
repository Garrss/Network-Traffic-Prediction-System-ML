# CESNET · Audit frontend v1.1 menuju v1.2

**Tahap 1 · 1 Januari 2027 · HEAD `4ccf71a` + perubahan lokal Frontend.** Pemeriksaan kode, Git, tes unit dan inventaris desain. Implementasi belum dimulai.

[Halaman Figma v1.2](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=479-13581) · [Matriks interaksi](figma-v12-matrix.csv) · [Rencana implementasi](frontend-revision-plan-v12.md)

## Keputusan utama

Pertahankan empat rute. Hubungkan aktivitas jadwal dan grafik ke sesi yang sama. Prioritaskan satu alur yang mudah dibuktikan pengguna. Setelah memilih CSV valid dan menekan mulai sekali, pengguna melihat dua target berturut-turut tanpa menekan Next, Refresh atau View prediction result. Pelaksanaan di browser bergantung pada ketersediaan observasi. Jadwal historis sudah memiliki klien API, sedangkan penjadwalan CSV di server masih berlabel preview.

## Bukti dan keterbatasan

Matriks berisi **127 entri**. Satu entri dapat mewakili beberapa varian. Kolom Acuan_grup menuju indeks atau sampel, bukan tautan individual untuk setiap baris. ID baris adalah kunci audit lokal. Nama ringkas dapat menggabungkan label dan perilaku. Kolom target adalah rekomendasi pengujian.

| Bukti | Jumlah | Arti |
|---|---:|---|
| V | 4 | Sampel visual dari peninjauan browser sebelumnya, sebagian hanya terlihat sebagian |
| N | 93 | Nama, teks atau kode frame dalam hasil pencarian kini atau sebelumnya |
| S | 12 | Perilaku dari indeks dan catatan peninjauan sebelumnya, perlu cek transisi |
| K | 12 | Perilaku kode v1.1 untuk regresi, padanan desain perlu dicari |
| U | 6 | Usulan uji tambahan, keberadaan frame belum dipastikan |

Semua baris masih berstatus **Visual_final = Belum**. Plugin Figma mencapai kuota Starter. Pencarian browser pada halaman yang sama dapat membaca nama, tetapi kanvas P3 yang dipilih tampil putih. Tidak ada verifikasi prototipe menyeluruh. Tidak ada persentase kesesuaian yang dapat dipertanggungjawabkan.

### Register pencarian Figma

Angka berikut adalah hasil Find pada lingkup This page. Daftar yang terbaca hanya sebagian dari hasil. Pencarian dapat mencocokkan layer lain. Jangan menjumlahkannya sebagai jumlah frame unik.

| Kueri | Hasil | Cakupan dan pemeriksaan tersisa |
|---|---:|---|
| 01 · 1280 | 145 | Durasi, interval, Start dan Paused. Cek kombinasi limit, respons simpan dan batas data |
| 02 · 1280 | 98 | Starting, Running, Paused pada dua kebijakan. Cek posisi akhir dan inspeksi jam |
| 03 · 1280 | 98 | Playing dan Paused untuk dua model. Cek waktu pembukaan aktual |
| 04 · 1280 | 330 | Processing, Running, Paused. Cek hitung mundur, jam terlewat, retry dan pengumuman |
| 05 · 1280 | 30 | Nama beberapa proses, file, validasi dan replay. Cek transisi tiap contoh dan akhir data |
| 05B · | 36 | Modes, review, Away, Return, angka 12–18 dan Updated CSV. Cek padanan 1280/768/390 dan arti angka |
| 06 · 1280 | 161 | Attribution Fusion. Cek model lain, pemuatan, kegagalan dan kembali ke jam terpilih |
| 07 · 1280 | 98 | Playing/Paused 5% dan 1%. Cek titik akhir dan variasi per jam |
| 08 · 1280 | 36 | Termasuk offline dan konflik. Periksa semua asal konfirmasi batal dan hasil pemulihan |
| P3 · | 660 | Nama 320 terlihat. Cek pemetaan indeks ke layar, ukuran lain dan semua varian |
| P1, P2 | Belum dihitung ulang | P1 perlu baca ulang spesifikasi. P2 sebelumnya 409 hasil, termasuk CSV, XAI dan Schedule |

Rujukan 01–06, P1 dan P2 memakai catatan sesi terdahulu. Node 07 dan 08 merupakan sampel pencarian saat audit. Untuk P3, ID numerik belum menjelaskan fungsi. Pemetaan ke layout masih sementara. Setelah akses pulih, cocokkan daftar layer teratas dengan matriks, tambahkan node spesifik, ukuran, bukti visual dan tujuan interaksi. Pisahkan varian yang perilakunya berbeda. Simpan status tertunda bila layar belum terbaca.

## Peta kode dan komponen

Jalur relatif terhadap [src](../src). Aplikasi React 19, TypeScript 5.9, Vite 8 dan Tailwind 4. Forecast, evaluation dan bandwidth memisahkan domain, application, infrastructure dan presentation. Playground menempatkan tipe di application. Gunakan pola lokal tanpa memindahkan file hanya untuk menyeragamkan folder.

| Lokasi | Pertahankan | Perubahan yang disarankan |
|---|---|---|
| [App](../src/app/App.tsx), navigation, DashboardLayout | Hash routing, lazy Playground, header slot, filter bandwidth | Simpan identitas sesi di atas PageBoundary yang memakai key hash. Perubahan query juga bisa memasang ulang halaman |
| app/theme.css, styles.css, Dialog, Icon, ChartTooltip, MetricRow, PageState | Token, fokus, tooltip, batas kesalahan | Tambah komponen status, progres, countdown dan pengumuman bersama setelah cek desain |
| [Remote](../src/app/Remote.tsx), shared/lib/formatBytes | useRemote, getJson, format volume | Pisahkan kegagalan jaringan dan data kosong. Audit unit per seri |
| [AutomaticDialog](../src/features/forecast/presentation/AutomaticDialog.tsx) | Daftar, paginasi, pembuatan, pause/resume/run_now/cancel, skipped dan XAI | Pisahkan akses jadwal dari dialog. Ganti window.confirm dengan dialog sesuai 08. Tampilkan hasil terakhir di aktivitas |
| [ForecastPage](../src/features/forecast/presentation/ForecastPage.tsx), ReplayPanels, TrafficChart, replayRepository | Filter, detail, riwayat, katalog dan data tersimpan | Hubungkan target aktif dengan jam sesi. Pertahankan inspeksi manual terpisah dari jam berjalan |
| [replay.ts](../src/features/forecast/application/replay.ts) | Indeks per institusi, celah, sembilan titik dan penyamaran aktual | Gunakan aturan penyamaran juga untuk tooltip, tabel dan agregat. Uji rentang 24 target |
| [PlaygroundPage](../src/features/playground/presentation/PlaygroundPage.tsx), TrafficHistory, Scenarios, PredictionResult | Input historis, file, contoh, model dan hasil | Tambah pemilih mode, jendela bergeser dan tampilan hasil otomatis. Tombol View prediction result tetap untuk detail |
| [input](../src/features/playground/application/input.ts), predict, run | Parser, fitur, model lokal, pembatalan dan deteksi hasil tidak valid | Buat pengendali sesi di luar satu pemanggilan model. Jangan memaksa satu prediksi menjadi sesi |
| ExplanationPanel, application/explanation, ExplanationView | Penjelasan historis, sensitivitas CSV | Kaitkan permintaan ke sesi dan runId. Buang respons lama, bedakan kontribusi dan sensitivitas |
| bandwidth/SimulationPlayer, Allocation, ReservationTimeline, PolicyCharts, PolicyTable, MatchedWaste | Sesi, langkah manual, konflik, contoh dan timeline bercelah | Petakan output per kebijakan dan jam. Jangan menjalankan dua penggerak waktu pada sesi yang sama |
| evaluation/reportState, Comparison, Diagnostics, MetricDefinitions | Validasi empty/incomplete/ready, populasi dan definisi | Lindungi laporan agregat dari penimpaan oleh hasil satu sesi |

## Perbedaan yang memengaruhi hasil

1. **Jadwal.** Klien memakai VITE_API_BASE_URL atau /api/v1. Dialog membuat jadwal lewat /automatic dengan id_institution, start, hours, interval_seconds, limit dan auto_start. Detail menggunakan /automatic/{id}, /control dan /runs/{runId}/explanation relatif terhadap jadwal. Saat running, pemantauan menunggu minimum interval jadwal dan 30 detik. Busy atau error menghentikan pemantauan sementara. Polling tidak menjalankan model. Jangan membuat pekerjaan baru saat halaman kembali dibuka.
2. **Dua sumber waktu.** Forecast mengambil /forecasts/institutions dan /forecasts?id_institution=… atau salinan lokal. Tampilan memakai Europe/Prague dengan label CEST tetap dan GB/Mbps. Jadwal memakai UTC dan sampel 04 memakai MB. Cocokkan timestamp UTC, simpan byte asli, periksa label musim dan konversi MB desimal. Pertahankan zona fitur model. Interval demo lima detik tetap mewakili satu jam target.
3. **CSV.** readCSV menerima hingga 5 MiB, sembilan kolom, satu ID numerik, jam UTC unik dan nilai dalam rentang. parseCSV mengurutkan data dan memilih jam terakhir + 1. validate memeriksa profil, jam sebelumnya dan lag 168 untuk CSV. Jendela 24 jam lengkap memungkinkan LSTM. Auto dapat jatuh ke XGBoost bila urutan tidak lengkap. Fusion eksplisit memerlukan 24 jam penuh. Jangan menyamakan lag 168 dengan syarat 168 baris selalu lengkap.
4. **Replay.** Untuk contoh 173 observasi berurutan, gunakan 168 jam pertama untuk target pertama. Lima observasi berikut memungkinkan lima perbandingan dan maksimum enam prediksi satu langkah termasuk target terakhir tanpa aktual. Validasi ulang per jam. Hilangnya input wajib menghentikan kemajuan. Jangan mengganti observasi dengan prediksi. Ini kriteria uji yang diturunkan dari aturan, perlu cocokkan dengan 05B.
5. **Batas integrasi.** Historical memakai /traffic/history dan /inference/historical. CSV memakai predict lokal dengan 25 fitur dan 24 posisi sekuens. Payload jadwal yang terlihat tidak memuat file. Bandwidth memakai /bandwidth/report dan /simulations, dengan pemicu step satu detik pada pemutar. Evaluation memakai /evaluations/models. Keberadaan pemanggilan frontend belum membuktikan layanan aktif atau kompatibilitas antar-ID.

## Status Git sebelum audit

Sepuluh berkas dimodifikasi, satu dihapus dan sepuluh belum dilacak. Tidak ada perubahan staged di Frontend. Diff tracked mencatat 268 penambahan dan 548 penghapusan. AllocationDialog dihapus lokal, sedangkan Allocation dan ReservationTimeline belum dilacak. Pastikan modul dan skrip pendamping ikut diperiksa bersama perubahan import agar checkout bersih tidak kehilangan dependensi.

```text
 M scripts/design-system.mjs
 M scripts/e2e.mjs
 M src/app/App.tsx
 M src/app/DashboardLayout.tsx
 M src/app/styles.css
 D src/features/bandwidth/presentation/AllocationDialog.tsx
 M src/features/bandwidth/presentation/BandwidthPage.tsx
 M src/features/bandwidth/presentation/PolicyCharts.tsx
 M src/features/bandwidth/presentation/SimulationPlayer.tsx
 M src/features/evaluation/presentation/EvaluationPage.tsx
 M src/features/evaluation/presentation/MetricDefinitions.tsx
?? docs/responsive-v11.md
?? scripts/bandwidth.mjs
?? scripts/evaluation.mjs
?? scripts/visual-gallery.mjs
?? src/features/bandwidth/presentation/Allocation.tsx
?? src/features/bandwidth/presentation/ReservationTimeline.tsx
?? src/features/bandwidth/presentation/exampleSession.ts
?? src/features/evaluation/application/reportState.ts
?? src/features/evaluation/presentation/Comparison.tsx
?? src/features/evaluation/presentation/Diagnostics.tsx
```

## Baseline pengujian

Node v24.19.0. `npm run typecheck` keluar 0 dan `npm test` lulus 38/38 tanpa skip. Pengujian tersedia untuk forecast, replay, playground, transisi, explanation, bandwidth, timeline, evaluation, navigation dan theme. Build, Playwright, panggilan server dan kesetaraan visual belum diuji dalam tahap dokumentasi ini. Skrip e2e memakai proxy lokal port 8041. Periksa kesiapan layanan sebelum tes integrasi.
