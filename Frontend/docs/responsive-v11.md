# CESNET · Audit responsif tahap 7

Pemeriksaan Chromium menggunakan data frontend, respons API simulasi dan model lokal. Tidak ada operasi pada database. Browser memblokir permintaan font eksternal sehingga bentuk dan lebar huruf dapat berbeda dari DM Sans di Figma.

| Halaman | Kondisi | Gambar |
| --- | ---: | ---: |
| Traffic Forecast | 19 | 76 |
| Model Evaluation | 12 | 48 |
| Bandwidth Simulation | 24 | 96 |
| Prediction Playground | 17 | 68 |

Galeri menggunakan lebar 1440, 1280, 768 dan 390 px. Pemeriksaan otomatis memvalidasi lebar dokumen. Skrip galeri memeriksa jumlah, keberadaan dan lebar file PNG. Pemeriksaan visual manual menggunakan sampel dari empat halaman. Tidak ada perbandingan piksel otomatis dengan Figma.

Pemeriksaan tambahan pada tampilan utama dan beberapa kondisi interaktif menggunakan mouse dan emulasi sentuh. Ukuran dalam piksel CSS meliputi 320×568, 360×740, 375×667, 390×844, 430×932, 640×360, 667×375, 767×900, 768×1024, 820×1180, 844×390, 1024×768, 1183×670, 1184×670, 1280×720, 1366×768, 1440×1056 dan 1920×1080.

Pengujian mencakup menu, fokus keyboard, Escape, ukuran tombol utama, lebar panel, pergantian navigasi dan kontrol sesi. Pada contoh Paused, kelima label waktu harus sejajar dan 12 jam harus tampil sebagai kartu di ponsel atau baris tabel pada layar lebih lebar.

## Menjalankan ulang dari folder Frontend

Gunakan Chromium yang tersedia untuk playwright-core. Build baru dapat menghapus isi dist. Jalankan skrip galeri terakhir.

```sh
npm run typecheck
npm test
npm run build
node scripts/forecast.mjs --snapshot
node scripts/evaluation.mjs
node scripts/bandwidth.mjs
node scripts/design-system.mjs --snapshot
node scripts/design-system.mjs --touch
node scripts/visual-gallery.mjs
```

Buka [galeri lokal](../dist/visual-audit.html) setelah semua perintah berhasil.
