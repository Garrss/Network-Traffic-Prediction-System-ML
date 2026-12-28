# Tahap 9 — Audit visual CESNET

Lima frame dibuka di kanvas Figma melalui browser. Kuota plugin membatasi pengambilan spesifikasi layer. Pemeriksaan visual dilakukan pada skala kanvas yang tersedia, tanpa perbandingan piksel otomatis.

| Frame yang diperiksa | Hasil dan perubahan |
| --- | --- |
| [Traffic Forecast desktop](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=9-18) | Institusi 241, pukul 14.00 CEST, prediksi 0.0221 GB dan baseline 0.0126 GB sesuai. Tinggi grafik, legenda, filter dan pembagian kolom riwayat disesuaikan. |
| [Model Evaluation desktop](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=9-191) | Enam baris perbandingan dan sorotan MAE serta shortfall sesuai. Tinggi kartu menjadi 216 px pada desktop. Awal tabel Forecast comparison berpindah dari sekitar 411 ke 430 px pada viewport 1440 × 1056. |
| [Bandwidth Simulation desktop](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=9-513) | Pada Shared Test 1%, XGBoost menang kalibrasi dan congestion Fusion 0.715%. Tinggi grafik dan bentuk penanda disesuaikan. Nilai awal aplikasi tetap 5% karena frame 1% menunjukkan salah satu skenario. |
| [Playground CSV ponsel](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=187-2938) | Area unggah, tombol, jarak antarkartu, tanggal UTC dan kolom contoh rata kanan diperbarui. Kontrol pemilihan model dan penghapusan file tetap tersedia. |
| [Playground Historical ready](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=221-479) | Perbedaan terbuka. Figma memiliki layar Recovery dengan Model available, Review Selection dan All scenarios. Aplikasi menampilkan validasi dan Run Inference di formulir utama. Belum ada alur pemulihan terpisah. |

## Hasil verifikasi

- Sidebar satu baris pada 1184 dan 1440 px. Lebar minimum sidebar laptop menjadi 208 px.
- Empat halaman diuji pada [16 ukuran viewport](responsive-audit.md). Tidak ada halaman dengan overflow horizontal. Navigasi, tabel, tombol, daftar metrik, fieldset dan section yang diukur tidak melebihi lebar sendiri lebih dari 2 px.
- TypeScript, build produksi, git diff --check dan 25 tes lulus. Vite memperingatkan ukuran modul Playground sekitar 1,63 MB setelah minifikasi.

## Batas audit

Pengujian lebar tidak menunjukkan tingkat kemiripan visual. Varian lain, termasuk loading, error, fallback, hasil prediksi, dialog dan semua ukuran tablet serta laptop belum dicocokkan satu per satu dengan Figma. Kesamaan aset dan tipografi belum terverifikasi sepenuhnya. DM Sans masih dimuat melalui Google Fonts dengan system-ui sebagai cadangan. Instalasi lokal gagal karena DNS npm dan tidak ada salinan di cache.

## Pembaruan tahap 9.1 — UI States

Layar Historical ready yang tercatat belum tersedia pada tahap 9 kini dapat dibuka melalui Prediction Playground → All scenarios. Pemilihan skenario mengganti input dan hasil aktif. Review Selection membuka kembali formulir dengan institusi dan waktu terpilih.

| Skenario | Hasil yang diharapkan |
| --- | --- |
| Historical ready | Ringkasan institusi 128, Fusion, hasil dan opsi membuka nilai aktual |
| Historical fallback | Institusi 8, riwayat 23 jam dan XGBoost |
| No historical target | Inferensi diblokir dan pengguna bisa meninjau waktu |
| Inference failed | Contoh kegagalan berlabel simulasi. Retry menjalankan model lokal |
| CSV · Fusion ready | Profil dan 25 fitur tersedia |
| CSV · XGBoost fallback | Tiga fitur hilang, hasil dihitung oleh XGBoost |
| CSV · Validation error | Baris 169 tidak memiliki n_bytes. File dapat diganti |
| CSV · Missing weekly lag | Inferensi diblokir karena observasi 168 jam sebelumnya tidak tersedia |

Delapan contoh diuji di browser. Pemeriksaan lebar pada layar pilihan, hasil, dialog dan halaman utama mencakup 320, 390, 640, 768, 1184, 1280 dan 1440 px. Tidak ditemukan overflow horizontal pada tampilan yang diperiksa. Kondisi laporan kosong dan kegagalan memuat modul tidak dipaksakan di browser. Pembatalan inferensi diuji melalui transisi status. Pembatalan hanya dapat menghentikan pekerjaan yang masih menunggu sebelum komputasi sinkron dimulai.

TypeScript, build produksi dan 29 tes lulus. Modul Playground dimuat terpisah dan masih memicu peringatan ukuran Vite. Referensi visual berasal dari tahap 9 karena kuota plugin Figma habis. Alur menggunakan model serta data lokal dan belum terhubung ke backend.
