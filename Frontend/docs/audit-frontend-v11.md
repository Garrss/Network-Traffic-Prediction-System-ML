# Audit tahap 1 · CESNET v1.1

**Keputusan** — Perbarui struktur halaman dan interaksi. Tidak ada bukti perlunya mengganti model dari dua kasus inferensi yang diperiksa. Pemetaan mencakup empat halaman. Verifikasi visual per frame masih parsial.

Audit dilakukan pada working tree Frontend berbasis cf4e6a4 beserta perubahan lokal, melalui browser Codex, Vite 5173 dan FastAPI 8000. Tidak ada jadwal atau sesi simulasi yang dibuat, dibatalkan maupun diubah. Hanya dokumentasi yang diperbarui.

## Cakupan dan tingkat bukti

[Revision index v1.1](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=413-6314) menjadi acuan utama. Gunakan frame REVISED ketika ada versi lama bernama mirip. [Matriks 67 state](figma-v11-matrix.csv) memuat nama dari pencarian layer dan empat kolom pemeriksaan. Tautan pada tiap baris menuju contoh grup. Nama kebijakan yang menyertakan ID lama perlu dicocokkan menurut populasi dan batas, karena ID dapat berbeda antarukuran.

| Grup | Frame menurut indeks | State acuan per lebar | Contoh yang dilihat langsung |
| --- | ---: | ---: | --- |
| 01 Bandwidth Simulation | 96 | 24 | [Paused 1440 × 1448](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=389-2898) |
| 02 Prediction Playground | 48 | 12 | [Forecast 1440 × 1000](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=397-2360) |
| 03 Traffic Forecast | 76 | 19 | [Replay 1440 × 1144](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=403-8442) |
| 04 Model Evaluation | 48 | 12 | [Shared Test 1440 × 1263](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=407-16181) |

Indeks mencantumkan 268 frame pada 1440, 1280, 768 dan 390 px. Empat acuan di atas diperiksa secara visual di Figma. Nama state lainnya diinventarisasi dari panel Find, termasuk salinan adaptif. Kolom Cek padanan menunjukkan pekerjaan tersisa. Hasil pencarian 07B (578) dan 07C (176) tidak ditambahkan ke jumlah frame unik.

- [Dashboard States](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=70-2) memuat Running untuk Historical dan CSV pada empat ukuran serta Replay recovery. Cek urutan pemulihan terpisah dari halaman utama.
- [Design System & Responsive Layouts](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=72-2) memuat Adaptive metrics pada 320, 375, 430, 667, 820, 1024, 1366 dan 1920 px. Ada aset v1.0 berdampingan dengan gaya v1.1. Grup 05–07 pada indeks meliputi konsistensi, komponen, ikon, gerak, viewport dan penerimaan.
- [07C Confirm](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=436-83138) menawarkan tetap di halaman atau kembali ke indeks prototipe. Ini navigasi saja. Jangan menyambungkannya ke pembatalan permanen jadwal atau sesi. Keyboard, Data tip dan Keep teridentifikasi lewat nama layer. Detail per halaman masih perlu diperiksa.
- [08 Website verification](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=441-86939) mendokumentasikan tes sebelumnya. [08 Proposed accessible states](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=441-87008) adalah usulan perilaku fokus dan pengumuman hasil. Keduanya bukan rute baru.

## Perbedaan dan kriteria penerimaan

### P1 · Prediction Playground

**Kasus uji.** Dari Traffic Forecast, Open in Playground meneruskan institusi 241 dan 10 Juli 2024 12.00 UTC. Jalankan Auto dengan 24 jam lengkap. Hasil lokal 0,049153 Mbps. Setelah memilih GB, hasilnya 0,022119 GB = 22,119 MB desimal, sama dengan Figma pada presisi tampilan. XGBoost 31,643 MB dan LSTM 12,595 MB juga cocok. Konversi dari byte mentah sebelum pembulatan.

| Figma | Implementasi saat ini | Perubahan yang perlu diuji |
| --- | --- | --- |
| Ringkasan institusi, waktu, model, kelengkapan dan New prediction | Hasil ditambahkan setelah validasi di formulir | Pisahkan tampilan hasil dari input. Sediakan jalan kembali tanpa kehilangan konteks. |
| Empat kartu Forecast, Previous hour, Actual dan Absolute error | Satu panel, pilihan Mbps/GB dan observasi muncul sesudah reveal | Gunakan MB desimal untuk acuan. Tampilkan Hidden dan tanda pisah hingga Reveal actual. Jangan bocorkan target CSV. |
| Why this forecast? di kiri dan Model breakdown di kanan | ExplanationPanel dan angka model tersusun dalam panel hasil | Pisahkan panel. Pertahankan lima kontribusi bertanda, perhitungan terperinci, bobot, efek lainnya dan validasi penjelasan. Sensitivitas CSV harus tetap dibedakan dari XAI historis. |
| Status selesai singkat, fokus tetap pada tindakan dan tombol View prediction result | Result memanggil focus dan scrollIntoView. Seluruh hasil memiliki aria-live polite | Umumkan selesai sekali lewat status terpisah. Pindah fokus hanya setelah tindakan eksplisit. Pastikan tombol pemicu tetap ada saat status berubah. |

Uji kedua dari papan 08 menggunakan institusi 8, 4 Juni 2024 22.00 UTC. Browser menampilkan 164 observasi, 24/24 jam, lag mingguan hilang, dan Fusion 50/50 berhasil pada 0,028214 Mbps. Fokus berpindah ke H2 Prediction result. Pertahankan aturan historis yang menerima nilai hilang ini, sedangkan CSV tetap memerlukan lag mingguan. Rujukan [PlaygroundPage](../src/features/playground/presentation/PlaygroundPage.tsx) dan [ExplanationPanel](../src/features/playground/presentation/ExplanationPanel.tsx).

### P1 · Traffic Forecast dan fokus dialog

- Replay baru memakai Filters, ringkasan rentang, tombol GB/hour dan Mbps, panel target dengan Advance 1 hour, lalu Forecast, Last observed dan Baseline. Saat ini filter selalu terbuka, model memakai baris status dan prediksi berada di tengah.
- Grafik baru memisahkan Inspect target dan Details. Implementasi memiliki View results dan pintasan F. Kotak SVG per jam menangani pointer tanpa fokus keyboard. Sediakan padanan keyboard dan sentuh, serta tutup tooltip tanpa kehilangan jam aktif. Uji Next hour pada akhir data. Pertahankan Automatic prediction dan Open in Playground.
- Riwayat baru memakai empat kolom, termasuk Hidden untuk nilai aktual. Versi sekarang juga memakai kolom Status. Pertahankan perbedaan antara observasi yang disembunyikan dan data yang tidak tersedia.
- Dialog Automatic prediction diuji tanpa membuat jadwal. Close memperoleh fokus awal. Shift+Tab memindahkan fokus ke BODY saat dialog masih terbuka. Escape dari Close mengembalikan fokus ke Automatic prediction. Uji putaran dua arah dari kontrol pertama dan terakhir. Pastikan tombol Close tetap dapat dijangkau saat daftar jadwal panjang.

Rujukan [ForecastPage](../src/features/forecast/presentation/ForecastPage.tsx), [TrafficChart](../src/features/forecast/presentation/TrafficChart.tsx) dan [AutomaticDialog](../src/features/forecast/presentation/AutomaticDialog.tsx).

### P1 · Model Evaluation

- Figma memisahkan Shared Test dan Operational Test. Frontend menampilkan keduanya sekaligus bersama interval dan CPU. Sediakan tab populasi dan panduan kontekstual. Pisahkan laporan kosong dari tidak lengkap, yang saat ini memakai satu pemberitahuan.
- Dua grafik Figma membandingkan enam model pada Shared Test. ComparisonCard saat ini hanya memakai model terbaik MAE dan baseline. Urutkan setiap grafik berdasarkan metrik masing-masing dan tambahkan pilihan MAE atau Shortfall pada tabel. Untuk Shared Test, periksa 278.610 target, MAE Fusion 0,42035 GB dan shortfall Previous hour 11.766 GB. Jangan terapkan jumlah model Shared ke Operational.
- Tampilkan cakupan, Paired intervals, CPU replay dan panduan jam sibuk sesuai konteks. Uji pengurutan pada kartu ponsel dan pembacaan tabel dengan keyboard.

Rujukan [EvaluationPage](../src/features/evaluation/presentation/EvaluationPage.tsx), khususnya ComparisonCard, ForecastComparison dan EvaluationPage.

### P1 · Bandwidth Simulation

- Figma memisahkan Policy Analysis dan Interactive Simulation. Halaman saat ini membuka Allocate bandwidth melalui dialog. Paused di Figma merupakan tampilan penuh dengan Examples, Saved sessions, nama sesi dan status.
- Urutan baru adalah empat kartu Reserved, Observed, Unused dan Shortfall, grafik, progres, kontrol, kemudian tabel jam. SimulationPlayer saat ini mendahulukan progres dan kontrol, menampilkan delapan metrik tanpa kartu Observed dan tidak memiliki kolom Unused. Pindahkan metrik tambahan ke rincian. Verifikasi sumber Observed dan Unused sebelum menampilkan nilai.
- Gunakan Resume saat paused dan pertahankan Step 1 hour, Finish all, Reload saat konflik dan Cancel session dengan konfirmasi terpisah. Pertahankan hasil parsial, jam dilewati serta pemisahan quick preview dari saved session. Perbandingan Paused berdasarkan Figma dan kode. Pengujian lokal hanya membuka analisis awal.

Rujukan [AllocationDialog](../src/features/bandwidth/presentation/AllocationDialog.tsx) dan [SimulationPlayer](../src/features/bandwidth/presentation/SimulationPlayer.tsx).

### P2 · Komponen bersama dan ukuran

[theme.css](../src/app/theme.css) mencantumkan v1.0. Nilai yang sudah cocok dengan papan 08 meliputi warna aksi #CE3704 dan bidang #292524. Latar pada frame Confirm terbaca #100F10, sedangkan token page #101010. Periksa peran warna sebelum mengubah tema global. Papan 08 mencatat rasio putih pada oranye 5,03 dan logo gelap 3,78. Batasi penggunaan gelap di atas oranye pada merek. Periksa ukuran sentuh karena [styles.css](../src/app/styles.css) menurunkan ukuran kontrol ke 34 px pada layar pendek dengan pointer presisi. Periksa batas lebar konten 1760 px terhadap 1920 px.

## Pengujian dan batas audit

- Pengukuran browser pada lebar 320, 351, 375, 390, 412, 430, 535, 667, 699, 767, 768, 769, 820, 850, 993, 1023, 1024, 1025, 1189, 1280, 1311, 1366, 1440, 1555, 1760 dan 1920 px. Tinggi tetap per halaman mengikuti contoh desktop. Empat tampilan awal dan hasil Playground masing-masing diuji 26 kali. Tidak terdeteksi halaman melebar atau kelebihan lebih dari 2 px pada section, tombol, tabel utama, navigasi dan dialog terbuka yang dipindai. Ini tidak mengukur kesamaan piksel atau layar pendek.
- TypeScript dan 36 tes Node lulus. Belum diuji pada perangkat fisik, pembaca layar, gangguan API 502, jadwal aktif atau sesi tersimpan. Uji Retry dengan filter tetap, tab dua arah, pembesaran, detail grafik, dan alur CSV lengkap dalam pengujian lanjutan.
- Plugin Figma menolak metadata karena kuota Starter. Pemeriksaan menggunakan kanvas, panel layer dan pencarian browser. Masih perlu verifikasi visual setiap padanan, spesifikasi token, reaksi prototipe dan bukti tangkapan layar per ukuran sebelum menyatakan kesetaraan visual. Angka versi lama pada audit terdahulu tidak dipakai untuk menentukan jumlah revisi.
