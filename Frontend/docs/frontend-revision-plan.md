# Rencana revisi frontend CESNET

Folder utama adalah C:\Tesis\Machine Learning Cesnet\Frontend. Dokumen ini memisahkan pemeriksaan desain dari implementasi. Status saat ini masih perencanaan.

## Acuan yang sudah diperiksa

- [Dashboard Mockups](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=0-1) menampilkan grup 07C dengan Keyboard, Data tip, Keep dan Confirm untuk empat halaman pada lebar 1920 dan 1440. Contoh [Prediction Playground · Confirm](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=436-83138) berukuran 1920 × 820.
- Figma menampilkan gaya teks, warna dan efek CESNET v1.1. src/app/theme.css masih menyebut v1.0. Perubahan nilai perlu dibandingkan per token.
- Nama layer sudah terbaca, tetapi isi lengkap, tujuan tombol, perpindahan state, serta cakupan semua frame belum terverifikasi. Kuota plugin habis dan browser belum berhasil memperbesar frame Confirm. Jangan menyimpulkan arti Keep atau Confirm hanya dari namanya.

## Urutan pengerjaan

| Tahap | Pekerjaan | Syarat selesai |
| --- | --- | --- |
| 1. Peta revisi | Periksa Dashboard Mockups, Dashboard States dan Design System & Responsive Layouts. Catat tautan frame, ukuran, kondisi awal, pemicu, aksi dan hasil. Rekam tampilan frontend untuk data yang sama. | Ada daftar perbedaan dan acuan visual untuk setiap layar yang akan dikerjakan. |
| 2. Komponen bersama | Bandingkan token v1.1, DashboardLayout, navigasi, kontrol, fokus keyboard, tooltip dan dialog. Terapkan hanya perbedaan yang terkonfirmasi. | Fokus terlihat, tooltip bisa dibaca tanpa mouse, penutupan dialog mengembalikan fokus. Periksa semua halaman. |
| 3. Prediction Playground | Dahulukan hasil Historical dan CSV untuk Fusion dan XGBoost. Cocokkan panel penjelasan, nilai aktual, pilihan satuan, validasi, loading, error, retry dan empat variasi 07C. | Hasil lama tidak terbawa ketika input berubah. Bandingkan angka pada institusi, jam, model dan satuan identik. File CSV tetap lokal. |
| 4. Traffic Forecast | Cocokkan filter, grafik, riwayat, View results, Automatic prediction, Saved schedules dan tautan ke Playground. | Institusi dan jam diteruskan dengan benar. Waktu historis dan jadwal eksekusi tidak tertukar. |
| 5. Model Evaluation | Cocokkan kartu, peringkat, tabel, periode pengujian, definisi metrik dan interaksi 07C. | Nilai dan populasi sesuai respons API. Periksa tabel sempit dan navigasi keyboard. |
| 6. Bandwidth Simulation | Cocokkan skenario 1%, 5%, Matched Waste, alokasi, grafik, pemutaran dan sesi tersimpan. | Quick preview tidak menyimpan sesi. Verifikasi pause, resume dan pembatalan pada data uji. |
| 7. Verifikasi akhir | Bandingkan setiap state dengan Figma, termasuk desktop 1920 dan 1440. Uji tambahan di 1280, 768, 390 dan 320 px. Jalankan typecheck, test, build dan test:e2e dengan backend uji. | Laporkan hasil visual, interaksi dan data secara terpisah. Cantumkan bukti sebelum/sesudah serta perbedaan terbuka. |

## Batas perubahan

Pertahankan perubahan lokal, kontrak FastAPI, perhitungan ML dan pemrosesan CSV lokal. Riwayat historis dan CSV memiliki aturan lag mingguan berbeda. Setiap tahap implementasi diakhiri dengan pemeriksaan tampilan dan tes terkait sebelum tahap berikutnya.
