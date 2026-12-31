# Prediction Playground · Tahap 3.1

Acuan utama adalah [02 REVISED XAI 1.1 pada Dashboard Mockups](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=397-2360). Perbandingan manual menggunakan kanvas Figma pada beberapa tingkat zoom dan tangkapan Chromium. Kolom ukuran menautkan hasil render frontend per kondisi. Perbandingan mencakup komposisi dan urutan panel. Teks kecil, seluruh baris pada frame panjang dan jarak per piksel belum diverifikasi satu per satu.

## Perbandingan dengan grup revisi

| Frame | Desktop | Laptop | Tablet | Ponsel | Temuan dan penyesuaian |
| --- | --- | --- | --- | --- | --- |
| Setup | [1440](../dist/audit/Setup-1440.png) | [1280](../dist/audit/Setup-1280.png) | [768](../dist/audit/Setup-768.png) | [390](../dist/audit/Setup-390.png) | Ringkasan, riwayat 24 jam dan empat pilihan. Klik institusi untuk mengubah target. |
| Forecast | [1440](../dist/audit/Forecast-1440.png) | [1280](../dist/audit/Forecast-1280.png) | [768](../dist/audit/Forecast-768.png) | [390](../dist/audit/Forecast-390.png) | Empat metrik, lima efek, rincian model. Tablet menumpuk panel. Ponsel memakai dua kolom metrik. |
| Observed | [1440](../dist/audit/Observed-1440.png) | [1280](../dist/audit/Observed-1280.png) | [768](../dist/audit/Observed-768.png) | [390](../dist/audit/Observed-390.png) | Dua batang membandingkan prediksi dan observasi sesudah Reveal actual. |
| Calculation | [1440](../dist/audit/Calculation-1440.png) | [1280](../dist/audit/Calculation-1280.png) | [768](../dist/audit/Calculation-768.png) | [390](../dist/audit/Calculation-390.png) | Rincian menggantikan grafik dan menyediakan akses ke semua efek. |
| All effects | [1440](../dist/audit/All-1440.png) | [1280](../dist/audit/All-1280.png) | [768](../dist/audit/All-768.png) | [390](../dist/audit/All-390.png) | Daftar memakai lebar penuh. Rincian model pindah ke bawah. Bagian bawah frame Figma ponsel hanya terlihat sebagian. |
| XGBoost | [1440](../dist/audit/XGBoost-1440.png) | [1280](../dist/audit/XGBoost-1280.png) | [768](../dist/audit/XGBoost-768.png) | [390](../dist/audit/XGBoost-390.png) | Bobot model tunggal dan tombol Change model. |
| LSTM | [1440](../dist/audit/LSTM-1440.png) | [1280](../dist/audit/LSTM-1280.png) | [768](../dist/audit/LSTM-768.png) | [390](../dist/audit/LSTM-390.png) | Bobot LSTM dan keterangan Integrated Gradients. |
| CSV upload | [1440](../dist/audit/Upload-1440.png) | [1280](../dist/audit/Upload-1280.png) | [768](../dist/audit/Upload-768.png) | [390](../dist/audit/Upload-390.png) | File sudah dimuat pada frame revisi. Nama file, riwayat dan aksi sensitivitas lokal. |
| CSV sensitivity | [1440](../dist/audit/Sensitivity-1440.png) | [1280](../dist/audit/Sensitivity-1280.png) | [768](../dist/audit/Sensitivity-768.png) | [390](../dist/audit/Sensitivity-390.png) | Perubahan independen dan Review CSV. Nilai aktual tidak tersedia. |
| Invalid explanation | [1440](../dist/audit/Invalid-1440.png) | [1280](../dist/audit/Invalid-1280.png) | [768](../dist/audit/Invalid-768.png) | [390](../dist/audit/Invalid-390.png) | Ringkasan dan Retry Inference tanpa menampilkan hasil yang gagal diverifikasi. |
| Fallback | [1440](../dist/audit/Fallback-1440.png) | [1280](../dist/audit/Fallback-1280.png) | [768](../dist/audit/Fallback-768.png) | [390](../dist/audit/Fallback-390.png) | XGBoost mengambil alih ketika riwayat tidak lengkap. Sampel aplikasi memakai institusi 8. |
| Running | [1440](../dist/audit/Running-1440.png) | [1280](../dist/audit/Running-1280.png) | [768](../dist/audit/Running-768.png) | [390](../dist/audit/Running-390.png) | Ringkasan dan tiga garis pemuatan. Cancel menghentikan permintaan pengguna. |
| CSV kosong (acuan lama) | [1440](../dist/audit/Empty-1440.png) | [1280](../dist/audit/Empty-1280.png) | [768](../dist/audit/Empty-768.png) | [390](../dist/audit/Empty-390.png) | Area unggah, tiga sampel lalu templat. Tabel dibagi dua pada layar lebar. |

## Batas pemeriksaan

- Referensi tambahan untuk CSV kosong berasal dari [Upload CSV · Template](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=187-2938) dan tiga ukuran di atasnya. Gunakan warna v1.1.
- [Validasi terbuka](../dist/audit/Validation.png), [kesalahan CSV](../dist/audit/CsvError.png), [lag mingguan hilang](../dist/audit/Missing.png) dan [API tidak terhubung](../dist/audit/Offline.png) diuji di empat ukuran. Tidak ada padanan mandiri yang terverifikasi untuk kondisi tambahan tersebut di 12 frame revisi. Dialog pengeditan, pemilihan skenario dan pembatalan juga mempertahankan fungsi aplikasi.
- Kontrol satuan, akses validasi, penggantian file dan skenario tetap tersedia meskipun tidak semua kontrol tampak pada mockup. Nilai mengikuti data yang benar-benar dipilih. Grafik memakai rentang otomatis. Navigasi mengikuti komponen bersama.
- Respons Historical pada pengujian visual disimulasikan di Chromium. Jangan gunakan angka kontribusi uji untuk mengevaluasi model. CSV memakai inferensi lokal. Pengujian dengan API sesungguhnya terpisah.

## Reproduksi

Jalankan dari Frontend dengan Chromium Playwright tersedia.

```sh
npm run typecheck
npm test
npm run build
node scripts/design-system.mjs --snapshot
```

Buka [galeri lokal](../dist/audit/index.html). Hasil berada di dist/audit yang diabaikan Git dan dibuat ulang setelah build. Tangkapan memakai lebar 1440, 1280, 768 dan 390 px dengan tinggi awal 1000 px, diperpanjang sesuai konten.
