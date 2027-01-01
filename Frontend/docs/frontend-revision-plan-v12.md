# CESNET · Rencana revisi frontend v1.2

[Acuan audit](audit-frontend-v12.md) · [Matriks UI](figma-v12-matrix.csv)

**Ukuran keberhasilan demonstrasi** — Satu CSV valid, satu kali mulai dan sedikitnya dua prediksi berurutan yang terlihat otomatis. Grafik, status dan waktu mengikuti hasil yang sama. Pengguna bisa menjeda, melanjutkan dan memahami alasan ketika data habis.

## Urutan kerja

Tahap 1 menghasilkan dokumentasi. Tahap berikut masih rencana. Lingkup perubahan hanya Frontend. Pertahankan pekerjaan lokal dan empat rute yang sudah ada. Nomor grup mengacu pada kolom Grup dalam matriks.

| Tahap | Grup | Hasil kerja | Syarat lulus |
|---|---|---|---|
| 1 | Semua | Audit, inventaris dan daftar selisih | Baseline tercatat. Kekurangan bukti visual tetap terbuka |
| 2 | Lintas grup | Bandingkan token v1.1, tambah status, indikator waktu, progres, notifikasi dan dialog konfirmasi | Uji fokus kembali, Escape, kontras dan label nonwarna. Countdown tidak dibacakan setiap detik |
| 3 | P1, P2 | Pisahkan pemantau jadwal historis dan replay lokal. Simpan sesi aktif di atas halaman | Jam uji terkontrol, satu penggerak per sesi, navigasi tidak menggandakan hasil. Respons usang diabaikan |
| 4 | 01 | Adaptasi AutomaticDialog untuk setup, ringkasan dan daftar jadwal | Coba 1/24/48/72 jam yang tersedia, interval 5/60/3600 detik dan dua limit. Simpan dijeda, mulai segera dan uji kegagalan |
| 5 | 02 | Hubungkan TrafficChart, kartu dan History ke target aktif | Dua langkah tanpa klik. Inspect tidak menggeser jam yang dipilih. Jeda dan lanjut bebas duplikasi |
| 6 | 03 | Pasangkan prediksi dan aktual per institusi, model dan target | Sebelum jam tutup, aktual tersembunyi di semua permukaan. Setelah tutup, hitung selisih hanya jika pasangan ada |
| 7 | 04 | Tampilkan hasil terakhir, progres, waktu berikut dan notifikasi | Uji 13/24 ke 14/24. Respons terlambat tetap Processing. Satu notifikasi per hasil. Jam skipped diberi alasan |
| 8 | 05, 05B | Mode input, prediksi tunggal, replay otomatis dan preview background | Lulus skenario CSV di bawah. Pastikan file lokal tidak dikirim ke endpoint jadwal historis |
| 9 | 06 | Tautkan panel penjelasan ke hasil terpilih | Pilih dua jam dengan cepat. Penjelasan yang terlambat tidak menimpa pilihan terakhir. Kegagalan XAI tidak menghapus prediksi |
| 10 | 07 | Sinkronkan grafik reservasi, waste dan risiko sesuai kebijakan | Bandingkan 1% dan 5% pada jam sama. Coba jeda, langkah manual, celah dan konflik |
| 11 | 08 | Pemulihan, aktivitas saat pergi, kembali, sinkronisasi dan pembatalan | Uji offline, konflik, retry, pembatalan dari tiap asal dan status terminal. Tidak ada pengiriman ulang aksi tanpa cek |
| 12 | P1, P2 | Samakan identitas sesi, unit dan waktu antarhalaman yang kompatibel | Navigasi bolak-balik menjaga jam dan sumber. Laporan Model Evaluation tetap dapat direproduksi. Hindari menyamakan ID simulasi dan jadwal |
| 13 | P3 | Periksa seluruh ukuran dan varian padat | Uji 320, 360, 390, 768, 1024, 1280, 1366, 1440 dan 1920 px. Catat ukuran yang hanya berupa uji tambahan |
| 14 | Semua | Audit visual dan regresi akhir | Catat perbandingan per frame, hasil tes dan pengecualian. Klaim sesuai hanya untuk pasangan yang sudah dibandingkan |

## Kontrak sesi yang diusulkan untuk tahap 3

- Identitas mencakup sumber, ID sesi, institusi, kebijakan atau model, target UTC dan ID hasil bila tersedia. Bedakan hasil demo tersimpan, jadwal historis, prediksi lokal dan preview CSV.
- Gunakan ulang fungsi murni dalam forecast/application dan playground/application. Pisahkan akses HTTP dari dialog. Tambahkan modul automation hanya untuk logika lintas halaman yang belum tersedia.
- Pisahkan status proses dari kualitas koneksi. Jadwal bisa tetap aktif saat tampilan offline. Setelah tersambung, baca ulang status lalu gabungkan hasil sesuai ID. Jangan majukan progres server semata-mata karena waktu lokal habis.
- Perpindahan halaman dalam aplikasi tetap memakai satu sesi. Ketika tab ditutup, replay lokal tidak menjanjikan kelanjutan. Hindari persistensi CSV mentah. Penjadwalan CSV tetap preview sampai ada kontrak layanan yang teruji.

| Kondisi awal | Pemicu | Respons yang diuji |
|---|---|---|
| Kosong | Pilih sumber atau file | Memuat → validasi → siap atau kesalahan yang bisa diperbaiki |
| Siap | Simpan dijeda atau mulai | Dijeda atau mulai → memproses. Abaikan klik ganda |
| Aktif | Hasil baru | Perbarui nilai dan riwayat → tunggu target berikut atau selesai |
| Aktif | Jeda / lanjut | Pertahankan posisi. Jadwal server mengikuti konfirmasi, replay lokal membatalkan timer |
| Data habis | CSV baru | Periksa kesinambungan dan identitas → lanjut hanya jika input cukup |
| Gagal | Retry | Cek status terakhir → proses ulang yang belum selesai |
| Offline / konflik | Kembali online atau sinkronkan | Baca ulang → tampilkan status otoritatif beserta hasil yang terlewat |
| Belum terminal | Batalkan | Konfirmasi → kembali ke asal atau dibatalkan. Pertahankan riwayat |
| Selesai / dibatalkan | Respons lama datang | Tidak mengaktifkan sesi kembali |

## Rincian tahap 8

1. **8.1** Periksa ulang tiga kartu mode pada 1280, 768 dan 390. Tampilkan batas penggunaan setiap mode.
2. **8.2** Historical Data mempertahankan rute institusi dan target dari Forecast.
3. **8.3** Uji pemilih, drag and drop, template, contoh, preview, penggantian dan penghapusan CSV.
4. **8.4** Uji baris salah, duplikat, institusi campuran, profil tak dikenal, jam hilang, rasio dan lag mingguan.
5. **8.5** Pertahankan aturan Auto dan syarat LSTM. Cek model yang ditawarkan pada tiap frame.
6. **8.6** Single Prediction tetap memakai jam terakhir + 1. Tampilkan nilai saat selesai dan detail sesuai pilihan.
7. **8.7** Jalankan contoh 173 jam. Ubah satu observasi masa depan dan pastikan prediksi sebelum observasi itu tersedia tetap sama. Bandingkan tiap hasil dengan predict pada jendela identik.
8. **8.8** Beri label preview pada Background Prediction. Pastikan demo tidak menjanjikan pemrosesan server.
9. **8.9** Periksa Schedule review, Away, Return dan frame bernomor 12–18. Rekam koneksi prototipe sebelum menentukan arti tiap angka.
10. **8.10** Untuk Updated CSV uji file identik, tambahan jam valid, konflik nilai lama dan institusi berbeda. Tolak konflik tanpa merusak sesi sebelumnya.

## Prosedur verifikasi

Pada awal tiap tahap, buka frame terkait dan rekam node individu, lebar, konten, tindakan dan tujuan. Bedakan layar panduan START HERE dari layar produk. Bandingkan implementasi dengan tangkapan pada ukuran, data dan waktu yang sama. Periksa juga keyboard, fokus, overflow, teks panjang, tabel dan grafik. Bila Figma tidak termuat, catat nomor baris dan bagian yang tertunda.

Jalankan `npm run typecheck` dan `npm test` setelah perubahan. Tambahkan tes jam, pembatalan, replay dan respons terbalik. Jalankan `npm run build` dan `npm run test:e2e` saat menguji integrasi dengan layanan uji yang tersedia. Periksa skenario yang memerlukan API secara terpisah dari demo lokal. Catat hasil aktual tiap tahap di matriks sebelum menutup audit.
