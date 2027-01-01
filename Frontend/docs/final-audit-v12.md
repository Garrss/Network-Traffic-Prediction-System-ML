# Audit akhir frontend CESNET v1.2

## Kesimpulan

Alur utama dapat dilanjutkan ke pengujian integrasi bertahap. Persetujuan visual penuh masih terbuka. Matriks memuat 127 entri inventaris dari 12 grup. Sebagian entri merangkum beberapa kondisi atau ukuran. Angka ini tidak menunjukkan jumlah frame yang diperiksa langsung.

## Bukti per tahap

| Tahap | Pemeriksaan dan hasil | Batas bukti |
|---|---|---|
| 1 | Inventaris 01–08, 05B, P1–P3 di figma-v12-matrix.csv | Belum dapat menginventarisasi ulang semua node langsung |
| 2 | design-system.mjs memeriksa navigasi, skip link, fokus, tooltip, dialog dan target sentuh | Belum diuji dengan pembaca layar |
| 3 | Unit test dan automation.mjs menguji sesi, replay, pemulihan, progres dan riwayat | Sesi lokal selama tab aktif |
| 4 | setup.mjs menguji pilihan 24/48/72 jam, demo, jeda, XGBoost dan retry | Pembuatan jadwal memakai respons simulasi |
| 5 | automation dan integration menguji perubahan grafik, inspeksi dan navigasi | Replay tersimpan dan CSV lokal |
| 6 | integration memeriksa 5 observasi setelah 6 prediksi, tanpa membuka jam terakhir | Waktu dikendalikan dalam tes |
| 7 | feedback.mjs menguji countdown, progres, toast, retry, pembatalan dan keyboard | Respons jadwal simulasi |
| 8 | csv-replay, design-system dan E2E menguji contoh CSV 168/173, invalid, update, replay, single, away dan return | Background CSV tetap Design Preview |
| 9 | E2E menguji hasil historis dengan XAI. design-system mencakup penjelasan invalid dan sensitivitas CSV | Sensitivitas lokal berbeda dari atribusi model server |
| 10 | E2E memeriksa simulasi 1–3 hari, integration memeriksa tampilan reservasi | Cakupan kebijakan lengkap tetap perlu pemeriksaan visual |
| 11 | feedback dan automation menguji retry, kembali ke jadwal, sinkronisasi dan pembatalan | Belum memverifikasi seluruh 23 variasi grup 08 satu per satu |
| 12 | integration menguji sesi CSV lintas halaman hingga kembali ke target yang dipilih | Laporan populasi dipisah dari evaluasi sesi |
| 13 | 12 kondisi pada 320, 360, 390, 768, 1024, 1280, 1366, 1440 dan 1920 px | Chromium, dimensi viewport simulasi |
| 14 | Typecheck, 64 tes, build dan E2E lulus. Peringatan ukuran bundle replay dan predict di atas 500 kB | Uji API lokal di port 8041 dengan lifespan dinonaktifkan agar worker jadwal tidak berjalan |

## Temuan dan keputusan

- [05B · Prediction modes](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=529-13719) diperiksa langsung melalui browser. Pada lebar 1280 px, area konten 1048 px, tiga kartu, CTA utama, CSV examples dan tautan scheduling mengikuti susunan acuan. Tombol tutup dialog dipertahankan untuk akses langsung. Tinggi uji 720 px, acuan 730 px. Pada 320 px hanya monogram merek ditampilkan agar tombol tetap satu baris.
- Tahap 13 memeriksa [P3 · 320 · 1 · 0](https://www.figma.com/design/3DAuJm9Hw0WhNKwyBRwxS9/CESNET?node-id=520-246077). Kartu hasil muncul sebelum progres. Navigasi demo manual dan kontrol replay otomatis berbeda. Perlu pembandingan pada mode dan data yang sama.
- Tes lama mengharapkan hasil Fusion untuk institusi 8 pada 4 Juni 2024 pukul 22 UTC. API mengembalikan 422 karena observasi mingguan hilang. Playground kini memblokir input tersebut. E2E memastikan pengguna dapat memilih institusi 241 pada 10 Juli 2024 pukul 12 UTC lalu memperoleh Fusion dan XAI.
- Plugin Figma mencapai batas paket Starter. Grup 01–08 selain contoh 05B, sisa 05B dan P1–P3 belum dibandingkan ulang lengkap pada tahap ini. Prioritaskan 05B-06 hingga 05B-12, 08-01 hingga 08-23, P1 dan P2 serta mode manual P3. Status Belum di matriks menandakan bukti visual akhir belum tersedia.

## Reproduksi

Jalankan npm run typecheck, npm test, npm run build dan npm run test:e2e dengan API uji siap pada 127.0.0.1 port 8041. Setelah build terakhir, jalankan perintah berikut dari Frontend di PowerShell.

~~~powershell
foreach ($suite in 'integration','setup','csv-replay','automation','feedback','design-system','forecast','evaluation','bandwidth') {
  node "scripts/$suite.mjs" --snapshot
  if ($LASTEXITCODE) { throw $suite }
}
node scripts/design-system.mjs --touch
node scripts/visual-gallery.mjs
node scripts/audit-v12.mjs
~~~

Buka dist/audit-v12.html dan dist/visual-audit.html sebelum build berikutnya. Galeri memeriksa ketersediaan dan dimensi gambar. Pemeriksaan tersebut tidak mengukur kesamaan piksel terhadap Figma.
