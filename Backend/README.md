# CESNET Traffic Prediction API

Phase 03 menghubungkan FastAPI ke PostgreSQL melalui SQLAlchemy dan Psycopg. Jalankan perintah berikut di PowerShell dari folder `Backend` pada worktree ini.

## Persiapan pertama

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pip check
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Untuk instalasi tanpa alat pengujian, gunakan `requirements.txt`. Lingkungan Python penelitian tetap terpisah.

## Konfigurasi

Atur `Backend/.env` sesuai komputer. Variabel lingkungan proses lebih diutamakan. Mulai ulang server setelah mengubah konfigurasi.

| Variabel | Penggunaan |
| --- | --- |
| `CESNET_ARTIFACT_ROOT` | Path absolut proyek yang berisi `data/processed` dan `models`. Jika tidak diatur, aplikasi memakai direktori induk Backend. Untuk worktree tanpa data, arahkan ke proyek utama seperti di contoh. |
| `CESNET_CORS_ORIGINS` | Daftar JSON origin frontend. Bawaan mengizinkan localhost dan 127.0.0.1 pada port 5173. |
| `CESNET_LOG_LEVEL` | DEBUG, INFO (bawaan), WARNING, atau ERROR untuk logger aplikasi. |

## Menjalankan server

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log
```

Log aplikasi mencatat metode, path, status dan durasi. Opsi `--no-access-log` menghindari log akses ganda dari Uvicorn. Tekan Ctrl+C untuk berhenti.

| GET | Hasil |
| --- | --- |
| [Swagger UI](http://127.0.0.1:8000/docs) | Dokumentasi interaktif |
| [OpenAPI](http://127.0.0.1:8000/openapi.json) | Skema API |
| [Health](http://127.0.0.1:8000/api/v1/system/health) | HTTP 200 jika API merespons |
| [Readiness](http://127.0.0.1:8000/api/v1/system/readiness) | HTTP 200 jika tujuh pemeriksaan artefak lulus dan database siap bila dikonfigurasi. HTTP 503 jika ada pemeriksaan yang gagal. |

Jika readiness gagal, cocokkan nama pemeriksaan dalam `checks` dengan daftar `FILES` di [app/system.py](app/system.py). Periksa lokasi dan izin baca file. Pemeriksaan diulang pada setiap permintaan. Gunakan health untuk pengecekan rutin yang ringan.

## Pengujian

```powershell
.\.venv\Scripts\python.exe -m pytest -p no:cacheprovider -q
```

Tes menggunakan direktori sementara yang terpisah dari data penelitian. Di Windows, jalankan dari terminal yang mengizinkan socket loopback untuk asyncio. Opsi di atas menonaktifkan cache pytest agar akun sandbox dan desktop tidak berbagi cache dengan izin berbeda.

## Batas pemeriksaan Phase 02

- app/main.py merakit aplikasi, middleware CORS, logging durasi dan penanganan error. app/config.py membaca konfigurasi. app/system.py menangani HTTP, sedangkan app/artifacts.py memeriksa artefak lokal tanpa menjalankan model.
- history dan forecasts memerlukan metadata Parquet yang dapat dibaca, minimal satu baris, kolom inti dengan tipe yang sesuai, serta waktu UTC berpresisi mikrodetik. Isi setiap baris dan integritas semua halaman data belum diperiksa.
- configuration memeriksa satuan byte, kunci institusi dan jam target, bobot 50/50, struktur LSTM 24 jam, seed 42–44, jalur model dan format checksum. Urutan 25 fitur dicocokkan dengan model XGBoost ketika checksum model sesuai.
- xgboost dan lstm_42 sampai lstm_44 memeriksa SHA-256 terhadap frozen_config.json. Jika konfigurasi tidak valid, model yang belum dapat diverifikasi juga berstatus gagal. Gunakan salinan konfigurasi penelitian yang tepercaya.
- Status ready berlaku untuk pemeriksaan artefak ini. Pengujian inferensi, API data dan koneksi PostgreSQL dilakukan terpisah pada tahap berikutnya.

## Dependensi dan tahapan selanjutnya

Gunakan Python 3.13 dalam Backend/.venv dengan include-system-site-packages dinonaktifkan. requirements.txt mencakup API dan PyArrow. requirements-dev.txt menambahkan alat pengujian. requirements-ml.txt adalah profil opsional untuk Phase 07 yang mengikuti versi riset. Pasang hanya saat perlu menjalankan inference. Periksa kembali dengan pip check setelah instalasi. Hindari menambahkan direktori site-packages penelitian ke sys.path aplikasi.

Daftarkan router fitur berikutnya di bawah /api/v1 dan pertahankan kontrak health serta readiness. Gunakan fungsi pemeriksaan lokal tanpa dependensi HTTP untuk pengujian data. Jangan simpan .env, virtual environment, dataset atau checkpoint dalam Git.

## Phase 03 — PostgreSQL

Gunakan PowerShell dari Backend. Instal requirements-dev.txt seperti di atas. Pilih satu cara konfigurasi.

- Untuk database PostgreSQL yang sudah tersedia, isi CESNET_DATABASE_URL di .env sesuai contoh. Gunakan database khusus proyek dan akun pemilik skema. Enkode karakter khusus dalam URL.
- Untuk instance lokal baru dengan utilitas PostgreSQL 18 di PATH, jalankan perintah berikut sekali saja. Pastikan port 55432 kosong. Skrip membuat cluster di .local/pgdata, menyimpan sandi admin di .local/admin-password dan menambahkan URL akun cesnet_app ke .env. Batasi akses ke direktori tersebut. Jangan membagikan kedua berkas atau memasukkannya ke Git.

~~~powershell
.\.venv\Scripts\python.exe setup_local_db.py
~~~

Instance proyek mendengarkan 127.0.0.1:55432 dan berjalan terpisah dari layanan Windows. Setelah komputer dimulai ulang, jalankan start jika status menunjukkan server berhenti. Gunakan stop sebelum memindahkan folder proyek.

~~~powershell
pg_ctl -D .local/pgdata status
pg_ctl -D .local/pgdata -l .local/postgres.log -w start
~~~

Untuk menghentikan instance khusus proyek setelah aplikasi ditutup, jalankan perintah berikut.

~~~powershell
pg_ctl -D .local/pgdata -m fast -w stop
~~~

### Migrasi dan verifikasi

~~~powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m alembic current
.\.venv\Scripts\python.exe -m alembic check
.\.venv\Scripts\python.exe -m pytest -p no:cacheprovider -q
~~~

API tidak membuat tabel otomatis. Revisi 0001 membuat sepuluh tabel aplikasi. Tes integrasi memerlukan hak CREATE SCHEMA, memakai search_path khusus dalam transaksi dan membatalkan transaksi setelah pengujian. Tes ini dilewati jika URL tidak dikonfigurasi. Hindari downgrade pada database berisi data karena migrasi balik menghapus tabel.

GET /api/v1/system/database mengembalikan 200 bila koneksi berhasil, revisi sesuai head dan tabel tersedia. Hasil 503 berarti URL belum diatur atau pemeriksaan gagal. Bila URL diatur, readiness menyertakan pemeriksaan database. Tanpa URL, readiness tetap berfungsi untuk artefak saja. Health selalu independen. Sesi per permintaan tersedia melalui get_session. Layanan penulisan harus melakukan commit secara eksplisit. Waktu menggunakan UTC dan volume menggunakan byte.

### Relasi data

~~~mermaid
erDiagram
    institutions ||--o{ simulation_sessions : memiliki
    institutions ||--o{ prediction_runs : memiliki
    simulation_sessions o|--o{ prediction_runs : menjalankan
    model_versions ||--o{ model_metrics : memiliki
    model_versions ||--o{ predictions : menghasilkan
    prediction_runs ||--o{ predictions : mencatat
    predictions ||--o{ prediction_explanations : menjelaskan
    predictions ||--o{ bandwidth_allocations : mendasari
    bandwidth_allocations ||--o| simulation_results : dievaluasi
    simulation_sessions ||--o{ evaluation_metrics : diringkas
~~~

ID institusi mengikuti CESNET. Satu sesi simulasi memakai satu institusi dengan maksimal satu run per jam target. Beberapa versi model dapat dibandingkan dalam satu run. Tabel model_metrics memisahkan split dan populasi penelitian, sedangkan evaluation_metrics menyimpan hasil simulasi pengguna per strategi. Dataset historis dan ekspor resmi tetap di Parquet. Impor metadata institusi dilakukan pada Phase 04.

## Phase 04 — Integrasi data CESNET

Jalankan dari Backend setelah PostgreSQL dan migrasi siap. Gunakan akun Windows yang sama dengan pemilik .local. Pastikan CESNET_ARTIFACT_ROOT mengarah ke proyek yang berisi Extracted dan data/processed.

~~~powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m app.sync_dataset
.\.venv\Scripts\python.exe -m pytest -p no:cacheprovider -q
~~~

Perintah sinkronisasi memeriksa 283 ID asli, urutan jam UTC, jumlah pasangan tiap split, volume, paket, flow dan empat rasio terhadap institutions_hourly_prepared.parquet. Pemeriksaan mengikuti versi dataset tesis. Bila versi berubah, tinjau ulang jumlah tiap split dan tes integrasi. Identifiers.csv hanya berisi ID. Nama institusi yang belum diketahui dibiarkan kosong. Sinkronisasi menggunakan ON CONFLICT DO NOTHING dan menolak ID tambahan di tabel institutions tanpa menghapusnya.

Cache .local/history.parquet menggunakan satu row group per institusi, dengan kompresi Zstandard. File sementara menggantikan cache setelah validasi dan commit metadata berhasil. Transaksi PostgreSQL dan penggantian file terpisah. Bila file terkunci atau gagal diganti, tutup pembaca lalu ulangi sinkronisasi. Jalankan ulang setelah perubahan sumber. Cache tidak masuk Git. Tes test_published_dataset memerlukan cache dan koneksi PostgreSQL.

- TrafficRepository.history memilih observasi menurut time dengan batas awal inklusif dan akhir eksklusif. Kolom target tidak dikembalikan.
- TrafficRepository.targets memilih pasangan menurut target_time. Target harus tepat satu jam setelah observasi, tanpa melewati jam kosong.
- TrafficRepository.coverage menghitung observasi, rentang, jam hilang di dalam rentang dan jumlah pasangan tiap split. Jam tanpa observasi tidak diisi dengan nol. ID yang tidak tersedia menghasilkan tabel kosong pada kueri rentang dan KeyError pada coverage.
- Gunakan timestamp dengan zona waktu dan batas jam penuh. calendar_features memakai Europe/Prague, load_holidays membaca calendar_by_date.csv. traffic_units mengembalikan GB desimal dan Mbps rata-rata satu jam.
- Integrasi ini adalah lapisan data internal. Endpoint riwayat dan daftar institusi dijadwalkan pada Phase 05. Readiness Phase 03 tetap memeriksa artefak penelitian dan database secara terpisah dari tes cache.

## Phase 04.5 — PostgreSQL lokal dan Neon

Pilih profil melalui variabel proses CESNET_ENV di PowerShell sebelum menjalankan server, Alembic, atau sinkronisasi. Profil bawaan local membaca .env. Profil neon hanya membaca .env.neon dan tidak beralih otomatis saat koneksi gagal. Variabel proses untuk URL mengalahkan nilai file, jadi jangan gunakan URL global saat berganti profil. Mulai ulang FastAPI setelah mengganti profil. Jika artefak berada di luar root proyek, tetapkan CESNET_ARTIFACT_ROOT juga untuk profil Neon.

~~~powershell
$env:CESNET_ENV = "local"
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log
~~~

Untuk Neon, hentikan server dan jalankan dari Backend di sesi PowerShell yang sama.

~~~powershell
$env:CESNET_ENV = "neon"
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log
~~~

Periksa /api/v1/system/database dan /api/v1/system/readiness. Kembali ke lokal dengan mengatur CESNET_ENV ke local lalu menjalankan ulang server. Profil ini hanya memilih PostgreSQL. File model dan cache Parquet masih lokal dan diperlukan oleh kedua profil.

### Akses Neon

Simpan URL di Backend/.env.neon yang diabaikan Git. Gunakan database cesnet, port 5432, endpoint satu branch, sslmode=require atau verify-full, dan pertahankan channel_binding dari Neon.

- CESNET_DATABASE_URL memakai hostname dengan -pooler dan role cesnet_app. Proses FastAPI cukup diberi URL ini saja pada deployment. Pool SQLAlchemy mempertahankan hingga tiga koneksi dan mengizinkan dua tambahan. Prepared statements otomatis dinonaktifkan.
- CESNET_DATABASE_DIRECT_URL memakai hostname tanpa -pooler dan owner untuk Alembic serta app.sync_dataset. Pisahkan rahasia owner dari server produksi. Jangan gunakan role owner untuk API.
- Pada proyek Neon baru, jalankan alembic upgrade head dengan koneksi direct. Buat role LOGIN cesnet_app melalui SQL dengan kredensial unik tanpa keanggotaan admin. Berikan CONNECT, USAGE skema public, SELECT pada tabel aplikasi dan alembic_version, USAGE sequence, serta INSERT dan UPDATE hanya pada tujuh tabel operasional selain institutions, model_versions dan model_metrics. Tinjau ulang grant saat menambah tabel baru.
- Pada integrasi awal, 283 baris institutions disalin dari lokal termasuk display_name dan created_at. Tidak ada replikasi otomatis. app.sync_dataset hanya mengisi ID yang belum ada di database aktif dan memperbarui cache bersama. Periksa profil sebelum menjalankannya.
- Jalankan pytest pada profil lokal untuk tes migrasi DDL lengkap. Profil Neon melewati tes DDL dan memeriksa data yang sudah dipublikasikan. Gunakan alembic check untuk memeriksa kesesuaian metadata. Backup lokal di .local tidak mencakup perubahan Neon setelah penyalinan awal.

## Phase 05 — Historical Traffic API

Setelah migrasi dan sinkronisasi Phase 04, jalankan FastAPI pada profil yang dipilih. Buka /docs untuk mencoba endpoint. Semua operasi di bawah memakai GET dan prefiks /api/v1. Daftar dan detail institusi dibaca dari PostgreSQL. Coverage dan traffic membaca cache Parquet lokal pada kedua profil, tanpa kueri Neon per grafik.

| Path | Hasil |
|---|---|
| /institutions | Daftar id dan display_name (nullable) terurut berdasarkan ID numerik asli |
| /institutions/{id} | Metadata satu institusi |
| /institutions/{id}/coverage | Observasi awal dan akhir, jumlah observasi, jam kosong internal, jumlah target tiap split yang tersedia |
| /traffic/history | Observasi per jam, tanpa label target |
| /traffic/summary | Total byte, GB desimal, paket dan flow, rerata byte per jam dan Mbps |
| /traffic/patterns | Rerata byte dan jumlah observasi per jam lokal (group_by=hour) atau hari (group_by=weekday, Senin 0) |
| /traffic/peak | Jam pertama dengan volume maksimum, GB dan Mbps rata-rata pada jam itu |
| /traffic/protocols | Rasio TCP/UDP berdasarkan byte dan paket per jam sesuai nilai CESNET |

### Rentang dan satuan

Kelima endpoint traffic memerlukan id_institution, start, dan end. Gunakan ISO 8601 dengan Z atau offset zona waktu. Encode tanda plus sebagai %2B di URL. Awal termasuk, akhir tidak termasuk. Rentang harus tepat pada batas jam UTC, minimal 1 jam dan maksimal 8.784 jam (366 hari). Waktu respons dalam UTC. Pengelompokan pola memakai Europe/Prague agar perubahan DST diikuti. Jam yang berulang dihitung dua kali jika kedua observasi ada.

Contoh PowerShell untuk 168 jam sebelum target 14 Juli 2024 pukul 21.00 UTC pada institusi 8.

~~~powershell
$api = 'http://127.0.0.1:8000/api/v1'
$range = 'id_institution=8&start=2024-07-07T21:00:00Z&end=2024-07-14T21:00:00Z'
Invoke-RestMethod "$api/institutions/8/coverage"
Invoke-RestMethod "$api/traffic/summary?$range"
Invoke-RestMethod "$api/traffic/history?$range&format=playground"
~~~

Format bawaan records mengembalikan id_institution, start, end, requested_hours, observations dan rows. Format playground mengembalikan id berupa string, target berupa end dalam milidetik Unix dan rows dalam urutan [timestamp_ms, n_bytes, n_flows, n_packets, tcp_udp_ratio_bytes, tcp_udp_ratio_packets, dir_ratio_bytes, dir_ratio_packets]. Pilih start = end dikurangi 168 jam untuk input Playground. API tidak menjalankan inferensi.

Jam hilang tidak diisi nol. Pembagi rerata hanya jumlah observasi yang tersedia, termasuk observasi bernilai nol. Rentang kosong pada ID valid menghasilkan HTTP 200 dengan daftar kosong, total nol, dan rerata atau puncak null. Selisih requested_hours dan observations bisa mencakup waktu di luar rentang data. Gunakan missing_inside_span pada coverage untuk celah internal. HTTP 404 berarti institusi tidak ditemukan pada sumber terkait, 422 berarti parameter tidak valid dan 503 berarti sumber data tidak tersedia.

## Phase 06 — Precomputed Forecast Integration

Jalankan FastAPI seperti pada bagian awal panduan. Gunakan root artefak penelitian yang sama untuk profil lokal dan Neon. Endpoint berikut hanya membaca berkas dan tidak mengubah PostgreSQL.

| GET di bawah /api/v1 | Hasil |
| --- | --- |
| /forecasts/institutions | 280 ID dan 1.008 jam target UTC dalam periode uji. Ketersediaan tiap institusi dapat berbeda. |
| /forecasts?id_institution=241 | Deret per jam dalam byte, termasuk aktual, jam sebelumnya, XGBoost, LSTM, GRU, Fusion dan prediksi operasional. |
| /evaluations/models | Skor shared dan operational, interval 95% berpasangan dan benchmark CPU tersimpan. |

Parameter start dan end opsional untuk /forecasts. Gunakan batas jam dengan zona waktu. Batas awal termasuk dan batas akhir tidak termasuk. ID tidak dikenal menghasilkan 404, rentang atau parameter tidak valid 422, dan sumber yang tidak tersedia atau gagal divalidasi 503. Jam tanpa prediksi tidak diisi nol.

~~~powershell
$api = 'http://127.0.0.1:8000/api/v1'
Invoke-RestMethod "$api/forecasts?id_institution=241&start=2024-07-10T12:00Z&end=2024-07-10T13:00Z"
Invoke-RestMethod "$api/forecasts?id_institution=8&start=2024-06-03T12:00Z&end=2024-06-03T13:00Z"
Invoke-RestMethod "$api/evaluations/models"
~~~

Sumber utama adalah data/processed/fixed_fusion_50_50/test_operational_predictions.parquet. Saat pertama dibaca atau waktu modifikasi berkas atau manifest berubah, backend memeriksa SHA-256 terhadap manifest, skema, jumlah target dan rumus prediksi. Fusion memakai rerata LSTM dan XGBoost pada 278.610 target bersama. GRU berfungsi sebagai pembanding. Pada 2.216 target lainnya, lstmBytes, gruBytes dan fusionBytes bernilai null, fallback bernilai true dan predictedBytes sama dengan xgbBytes.

Skor berasal dari reports/tables/fixed_fusion_test dan benchmark dari reports/tables/hourly_cycle_benchmark/summary.json. API menyajikan replay hasil penelitian. Nilai observedBytes tersedia di respons untuk evaluasi historis dan tidak boleh digunakan sebagai fitur target. Tautan ke Playground memerlukan cache riwayat Phase 05 untuk institusi di luar tiga contoh bawaan.

## Phase 07 — ML Inference Engine

Pasang dependensi di lingkungan Backend sebelum menjalankan Uvicorn seperti pada bagian awal panduan.

~~~powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-ml.txt
.\.venv\Scripts\python.exe -m pip check
~~~

Engine CPU dimuat saat request inferensi pertama, termasuk GET status. Setiap proses memeriksa konfigurasi dan SHA-256 sebelum memuat 174 pohon XGBoost serta bobot LSTM seed 42, 43, 44. Profil institusi memakai log1p median target split train. Model dan profil disimpan di memori per proses. Mulai ulang server setelah mengganti artefak. API baca tetap tersedia jika dependensi ML tidak terpasang. Gunakan /inference/status untuk menguji pemuatan model, terpisah dari /system/readiness.

| Endpoint di bawah /api/v1 | Fungsi |
| --- | --- |
| GET /inference/status | Memeriksa pemuatan 283 profil, 25 fitur dan 3 LSTM untuk horizon 1 jam |
| POST /inference/historical | Membaca cache Phase 05 selama 168 jam sebelum target |
| POST /inference/predict | Menerima input JSON format Playground tanpa menyimpan baris ke database |

Contoh body historical untuk jam target 12.00–13.00 UTC.

~~~json
{"id_institution":241,"target":"2024-07-10T12:00:00Z","model":"Auto"}
~~~

Untuk mencoba kedua jalur dari PowerShell, gunakan contoh berikut saat server aktif.

~~~powershell
$api = 'http://127.0.0.1:8000/api/v1'
Invoke-RestMethod "$api/inference/status"
$body = '{"id_institution":241,"target":"2024-07-10T12:00:00Z","model":"Auto"}'
Invoke-RestMethod "$api/inference/historical" -Method Post -ContentType 'application/json' -Body $body
$window = Invoke-RestMethod "$api/traffic/history?format=playground&id_institution=241&start=2024-07-03T12:00:00Z&end=2024-07-10T12:00:00Z"
Invoke-RestMethod "$api/inference/predict" -Method Post -ContentType 'application/json' -Body (ConvertTo-Json -InputObject $window -Depth 5)
~~~

Untuk predict, id berupa string numerik. Target dan timestamp baris memakai milidetik Unix. Setiap baris berisi [timestamp, n_bytes, n_flows, n_packets, tcp_udp_ratio_bytes, tcp_udp_ratio_packets, dir_ratio_bytes, dir_ratio_packets]. Kirim maksimal 168 jam unik pada interval [target - 168 jam, target). Untuk input manual kedua observasi (1 dan 168 jam sebelum target) wajib ada. Pada data historis CESNET hanya jam sebelumnya yang wajib. XGBoost mengikuti cabang missing untuk lag mingguan yang kosong dan missingFeatures mencatat bytes_lag_168h. Aturan 24 jam LSTM tetap berlaku. Fitur kalender mengikuti Europe/Prague dan daftar libur penelitian. Tanggal di luar kalender dianggap tidak terdaftar sebagai hari libur.

Pilihan model meliputi Auto (bawaan), XGBoost, LSTM ensemble dan Fusion 50/50. Auto memakai rerata XGBoost dan LSTM bila 24 jam terakhir lengkap. Jika ada jam hilang, Auto memakai XGBoost Fallback. Memaksa LSTM atau Fusion dengan riwayat tidak lengkap menghasilkan 422. Profil tidak dikenal menghasilkan 404 dan kegagalan memuat model atau cache menghasilkan 503. observedHours24 menunjukkan jumlah jam yang tersedia, missingFeatures mencantumkan fitur hilang, dan predictedBytes adalah prediksi yang dipilih. Nilai aktual tidak digunakan sebagai input maupun dikirim dalam respons.

Impor [koleksi Postman Phase 07](CESNET-Inference.postman_collection.json) untuk 9 skenario dengan 18 pemeriksaan. Pengujian regresi membandingkan hasil dengan replay menggunakan toleransi numerik benchmark CPU sebesar 1.000 byte atau 0,001 persen.

## Phase 08 — Explainable AI

Tambahkan `"explain": true` pada JSON POST /api/v1/inference/historical atau POST /api/v1/inference/predict. Tanpa opsi tersebut kontrak Phase 07 tetap berlaku dan backend melewati penghitungan kontribusi. Impor [koleksi Postman XAI](CESNET-XAI.postman_collection.json) untuk 5 skenario dan 20 pemeriksaan.

~~~json
{"id_institution":241,"target":"2024-07-10T12:00:00Z","model":"Auto","explain":true}
~~~

Objek explanation menjelaskan satu prediksi untuk satu jam. factors diurutkan menurut besar kontribusi absolut. Setiap entri berisi model sumber, nama fitur, nilai masukan dan contributionBytes yang sudah dikalikan bobot model. Gunakan pasangan source dan key untuk mengidentifikasi faktor. Nilai positif menaikkan estimasi dan negatif menurunkannya sebelum pembatasan minimum nol. Pengaruh pada model tidak membuktikan penyebab perubahan trafik.

- TreeSHAP memakai pred_contribs dari XGBoost untuk menguraikan koreksi terhadap jam sebelumnya. Nilai dasar berasal dari elemen bias terakhir. Nilai fitur null dapat memiliki kontribusi karena percabangan data hilang yang dipelajari model.
- Integrated Gradients memakai 64 titik kuadratur Gauss–Legendre dari jendela konstan sebesar rerata 24 jam menuju input aktual dalam ruang log1p GB. Kontribusi dihitung terhadap rata-rata koreksi ketiga LSTM sebelum pembatasan nol. Nilai jam sebelumnya yang ditambahkan di luar jaringan dipertahankan tetap. lstmReferenceBytes menyimpan rerata dalam byte.
- Fusion memakai bobot 0,5 untuk masing-masing model dan menghasilkan 49 entri. Auto dengan riwayat berlubang memakai 25 entri XGBoost saja. Pilihan eksplisit LSTM menghasilkan 24 entri. Bobot sudah diterapkan satu kali.

Cocokkan hasil dalam satuan byte dengan persamaan berikut.

~~~text
predictedBytes = previousBytes
               + explanation.referenceCorrectionBytes
               + sum(explanation.factors[].contributionBytes)
               + explanation.floorAdjustmentBytes
               + explanation.numericalErrorBytes
~~~

referenceCorrectionBytes merangkum koreksi dasar kedua model sesuai bobot. floorAdjustmentBytes mengembalikan efek pembatasan nol pada XGBoost dan setiap anggota LSTM. numericalErrorBytes menyatakan selisih akibat integrasi numerik dan presisi komputasi. Nilai ini terpisah dari galat prediksi terhadap trafik aktual. Penjelasan tidak membaca observasi target dan tidak membutuhkan label.

## Phase 09 — Dynamic Bandwidth Allocation

Gunakan profil dependensi requirements-ml.txt dari Phase 07. Tombol Allocate bandwidth pada halaman Bandwidth Simulation memakai API berikut. Untuk Postman, impor [koleksi bandwidth](CESNET-Bandwidth.postman_collection.json) dan jalankan satu iterasi berisi 11 request serta 22 pemeriksaan.

| Endpoint di bawah /api/v1 | Penggunaan |
| --- | --- |
| GET /bandwidth/report | Empat skenario penelitian dan 14 nilai Matched Waste. Data diambil dari reports/tables/bandwidth_reservations_t4. |
| POST /bandwidth/allocate | Reservasi satu jam menggunakan inferensi langsung dari riwayat sebelum target. Memerlukan cache Phase 05 dan engine Phase 07. |
| POST /bandwidth/simulate | Replay 1–72 keputusan per jam dari hasil uji Phase 06. Perhitungan aktual dilakukan setelah penentuan reservasi. |

Contoh PowerShell dari folder Backend setelah Uvicorn aktif.

~~~powershell
$api = 'http://127.0.0.1:8000/api/v1/bandwidth'
$body = '{"id_institution":241,"target":"2024-07-10T12:00:00Z","limit":0.05,"policy":"auto"}'
Invoke-RestMethod "$api/allocate" -Method Post -ContentType 'application/json' -Body $body
$window = '{"id_institution":241,"start":"2024-07-10T12:00:00Z","hours":24,"population":"operational","limit":0.05,"policy":"auto"}'
Invoke-RestMethod "$api/simulate" -Method Post -ContentType 'application/json' -Body $window
~~~

Pada contoh pertama, prediksi sekitar 22.118.877 byte menghasilkan reservasi 66.356.631 byte atau rerata 0,14746 Mbps selama satu jam. Pada contoh kedua, reservasi total sekitar 2,60818 GB dengan 3 jam kekurangan dari 24 jam. Batas kongesti merupakan sasaran kalibrasi agregat. Satu institusi atau periode singkat dapat melampaui sasaran tersebut.

### Kebijakan

Sesuai notebook 10, auto memilih pemenang kalibrasi di allocation_plan.json. Pada limit 0.05 digunakan fusion dengan reservasi tiga kali prediksi. Pada limit 0.01 digunakan xgboost dengan margin residual P99 sesuai kategori median trafik training dan blok enam jam Europe/Prague. Semua kebijakan memakai parameter beku. Tidak ada penyesuaian dengan trafik aktual target.

| policy | Dasar reservasi |
| --- | --- |
| static | P99 trafik training institusi |
| persistence | Trafik jam sebelumnya |
| xgboost | Prediksi XGBoost |
| fusion | Fusion 50/50 dengan fallback XGBoost |
| fusion_floor | Fusion dengan batas bawah gamma kali trafik jam sebelumnya bila jam tersebut sibuk |
| lstm | Ensemble LSTM dengan 24 jam lengkap |
| hybrid | Trafik jam sebelumnya bila sibuk, selain itu Fusion. Memerlukan 24 jam lengkap. |

Jam sebelumnya dinilai sibuk bila trafiknya mencapai P95 training institusi. Population shared mengecualikan target fallback dan mendukung tujuh kebijakan. Operational mempertahankan fallback dan mengecualikan kebijakan lstm serta hybrid. Request allocate memerlukan riwayat yang memenuhi syarat inferensi. Waktu harus tepat pada batas jam dengan zona waktu eksplisit.

### Membaca replay

- reservedBytes adalah baseBytes ditambah marginBytes. reservedMbps adalah rata-rata laju selama satu jam. GB memakai 1.000.000.000 byte.
- wasteBytes adalah bagian reservasi yang tersisa. shortfallBytes adalah selisih positif saat observasi melebihi reservasi. congestion adalah proporsi jam dengan shortfall positif.
- requestedHours sama dengan targets ditambah missingHours dan excludedHours. missingHours tidak memiliki baris prediksi. excludedHours memiliki prediksi tetapi gugur dari shared karena fallback. Hanya targets menjadi penyebut kongesti.
- Kesalahan input menghasilkan 422. Institusi atau rentang tanpa target yang memenuhi syarat menghasilkan 404. Kegagalan akses sumber data menghasilkan 503.
- Replay menghitung keputusan satu jam secara bergulir untuk setiap target. Semua reservasi independen per institusi. API menghitung rekomendasi tanpa mengubah konfigurasi jaringan atau menyimpan sesi di PostgreSQL.

Jalankan pemeriksaan penuh dari folder Backend untuk membandingkan 24 kombinasi populasi, kebijakan dan limit terhadap laporan keseluruhan serta jam sibuk.

~~~powershell
.\.venv\Scripts\python.exe -m app.verify_bandwidth
~~~

## Phase 10 — Simulation Engine

Sesi menyimpan keputusan per jam untuk 1D (24), 2D (48), atau 3D (72) di PostgreSQL profil aktif. Seluruh jendela harus berada di periode uji mulai 2 Juni 2024 pukul 22.00 UTC hingga sebelum 14 Juli 2024 pukul 22.00 UTC. Waktu mulai wajib tepat pada batas jam. Setiap prediksi memiliki horizon satu jam. Saat maju ke jam berikutnya, observasi yang baru terungkap dapat menjadi input model.

### Persiapan

Gunakan skema Phase 03, sinkronisasi institusi Phase 04 dan dependensi ML Phase 07. Untuk database baru, pilih profil lalu jalankan registrasi berikut sekali dari Backend. Perintah ini aman diulang. Registrasi Neon menggunakan koneksi direct dari lingkungan administrasi, sedangkan FastAPI tetap menggunakan role aplikasi.

~~~powershell
$env:CESNET_ENV = 'local'
.\.venv\Scripts\python.exe -m app.sync_models
~~~

Lima referensi yang diverifikasi adalah fusion, xgboost, lstm, previous_hour dan train_p99. Versi diidentifikasi dengan SHA-256 konfigurasi beku. Tidak ada migrasi skema baru. PostgreSQL lokal dan Neon menyimpan riwayat yang terpisah. Semua pengguna yang dapat menjangkau API memakai daftar bersama pada profil tersebut. Gunakan di lingkungan tepercaya karena API belum memiliki autentikasi per pengguna.

### Menggunakan API

| Endpoint di bawah /api/v1 | Perilaku |
| --- | --- |
| POST /simulations | Membuat sesi pending dan mengembalikan 201, id dan revision 0 |
| GET /simulations?limit=20 | Mengurutkan sesi terbaru lebih dahulu. Untuk halaman berikutnya gunakan before dengan id terakhir |
| GET /simulations/{id} | Membuka status, kemajuan, metrik, baris yang sudah diproses dan daftar skipped |
| POST /simulations/{id}/control | Menjalankan satu action dengan revision terkini |

~~~powershell
$api = 'http://127.0.0.1:8000/api/v1/simulations'
$body = '{"id_institution":241,"start":"2024-07-10T12:00:00Z","hours":24,"policy":"auto","population":"operational","limit":0.05,"source":"precomputed"}'
$s = Invoke-RestMethod $api -Method Post -ContentType 'application/json' -Body $body
foreach ($action in 'start','step','pause','resume','finish') {
    $cmd = @{action=$action; revision=$s.revision} | ConvertTo-Json
    $s = Invoke-RestMethod "$api/$($s.id)/control" -Method Post -ContentType 'application/json' -Body $cmd
    $s | Select-Object id,status,revision,elapsedHours
}
$s.metrics
~~~

Mode precomputed membaca hasil uji beku. Mode inference menghitung ulang setiap jam dari riwayat 168 jam sebelumnya, tanpa observasi target. Aturan policy, population dan limit mengikuti Phase 09. Perubahan konfigurasi model, rencana alokasi atau manifest prediksi menolak kelanjutan sesi dengan 409. Sesi yang sudah tersimpan tetap bisa dibaca.

- start dan resume menandai sesi running. Frontend mengirim step berikutnya saat Play aktif dan sesudah respons sebelumnya selesai. Tanpa klien yang memanggil step, waktu simulasi tidak maju sendiri. Gunakan pause sebelum menutup tampilan untuk menyimpan status paused.
- step memproses satu jam. Saat pending atau paused, satu langkah manual meninggalkan sesi paused sampai jam terakhir. finish memproses semua jam tersisa dalam satu transaksi. cancel mempertahankan hasil parsial. Sesi completed dan cancelled tidak menerima perintah lagi.
- Setiap perintah valid menaikkan revision. Permintaan dengan revision lama atau transisi tidak sah menghasilkan 409. Baca ulang sesi sebelum mencoba lagi. Kunci baris dan transaksi PostgreSQL melindungi sesi dari pembaruan bersamaan. Kegagalan pemrosesan membatalkan perubahan perintah tersebut.
- elapsedHours sama dengan metrics.targets ditambah missingHours dan excludedHours. skipped mencantumkan timestamp dan alasan. Pada sesi lama, missing_weekly berarti observasi 168 jam sebelumnya tidak tersedia. shared_only berarti fallback dikecualikan dari Shared Test. Jam tanpa data tidak dianggap nol.
- MAE dan RMSE dalam GB membandingkan prediksi sebelum margin dengan aktual. WAPE dan congestion berupa fraksi. WAPE bernilai null bila total trafik aktual nol. Volume reservasi, pemborosan dan kekurangan dihitung sesudah margin. Keputusan, prediksi, hasil aktual dan metrik disimpan di tabel operasional.

Impor [koleksi Simulation Engine](CESNET-Simulation.postman_collection.json) dan jalankan berurutan satu iterasi. Harapkan 15 request dan 30 pemeriksaan lulus. Koleksi menggunakan sessionId otomatis dan menyimpan tiga sesi pada database aktif. Contoh 1D menghasilkan 24 target dengan kongesti 12,5%. Contoh 3D institusi 8 mode inference Shared Test menghasilkan 45 target yang memenuhi syarat.

## Phase 11 — Automatic Prediction

FastAPI menjalankan worker saat lifespan aplikasi aktif. Setiap jadwal memproses satu institusi menggunakan riwayat CESNET, satu jam target per eksekusi. Interval eksekusi adalah waktu nyata antarpekerjaan. Mode ini tidak mengambil trafik langsung dari router. Menutup browser tidak menghentikan worker. Bila server dimatikan, jadwal tetap tersimpan dan dilanjutkan pada jam yang belum diproses setelah server aktif kembali. Worker tidak mengejar jam yang terlewat secara serentak.

### Setup

1. Gunakan lingkungan ML Phase 07 dan pastikan cache trafik serta artefak penelitian tersedia.
2. Pilih profil PostgreSQL yang diinginkan, jalankan migrasi dan verifikasi referensi model dari folder Backend. Pada Neon jalankan kedua perintah administratif dari lingkungan yang memiliki koneksi direct.

~~~powershell
$env:CESNET_ENV = 'local'
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m app.sync_models
.\.venv\Scripts\python.exe -m alembic check
~~~

3. Jalankan kembali Uvicorn seperti pada bagian awal panduan dengan lifespan aktif. Akun FastAPI hanya memerlukan hak operasional. Migrasi 0002 menambahkan automatic_schedules, kolom schedule_id pada prediction_runs, relasi institusi dan kunci unik per jadwal serta jam target. Jika cesnet_app sudah tersedia pada migrasi skema public, migrasi memberi SELECT, INSERT, UPDATE pada tabel jadwal dan USAGE pada sequence terkait. Tidak ada perubahan data sesi Phase 10.
4. Gunakan API hanya di lingkungan tepercaya. Belum ada autentikasi atau pembatasan per pengguna. Semua pengguna profil yang sama dapat mengakses jadwal di database itu. Lokal dan Neon independen. Worker memeriksa database pada startup, saat jadwal dibuat atau diubah, serta secara berkala. Ketika tidak ada jadwal aktif, interval pemeriksaan ulang adalah 15 menit. Koneksi tersebut dapat membangunkan database Neon.

### Demo lima detik

~~~powershell
$api = 'http://127.0.0.1:8000/api/v1/automatic'
$body = '{"id_institution":241,"start":"2024-07-10T12:00:00Z","hours":24,"interval_seconds":5,"limit":0.05,"auto_start":true}'
$job = Invoke-RestMethod $api -Method Post -ContentType 'application/json' -Body $body
Start-Sleep -Seconds 10
$job = Invoke-RestMethod "$api/$($job.id)"
$job.rows | Format-Table hourStart,model,predictedBytes,reservedMbps
$body = @{action='pause';revision=$job.revision} | ConvertTo-Json
Invoke-RestMethod "$api/$($job.id)/control" -Method Post -ContentType 'application/json' -Body $body
~~~

| Metode dan path di bawah /api/v1 | Fungsi |
| --- | --- |
| POST /automatic | Buat jadwal, HTTP 201. Default 24 jam, interval 3.600 detik, limit 0,05 dan mulai segera |
| GET /automatic | Riwayat terbaru. Parameter opsional id_institution, limit jumlah jadwal dan before untuk halaman berikutnya |
| GET /automatic/{id} | Progres, waktu eksekusi, prediksi dan reservasi yang tersimpan, alasan jam dilewati |
| POST /automatic/{id}/control | Kirim action dan revision dari detail terbaru |
| GET /automatic/{id}/runs/{run_id}/explanation | Baca kontribusi fitur XAI yang disimpan saat prediksi dibuat |

Durasi 1, 24, 48 atau 72 jam harus muat seluruhnya di split uji. Gunakan timestamp tepat pada batas jam dengan zona waktu. nextTarget adalah jam data penelitian. nextRunAt adalah waktu eksekusi server, dikirim dalam UTC. Interval antara 5 dan 3.600 detik dihitung setelah pekerjaan selesai. Tanpa request_id, setiap POST pembuatan menghasilkan jadwal tersendiri.

- Pilih auto_start false untuk membuat jadwal paused. Gunakan run_now dari paused atau failed untuk menjalankan satu jam. Gunakan resume untuk mengaktifkan worker segera, pause untuk menjeda jadwal running dan cancel untuk berhenti permanen. Hasil yang sudah diproses tetap tersedia.
- Worker dan perintah pengguna mengunci baris jadwal. HTTP 409 menandakan revision sudah berubah atau transisi tidak sah. Baca ulang detail sebelum mengirim perintah berikutnya. Jam dengan lag satu jam yang hilang dicatat di skipped. Kegagalan proses membuat status failed tanpa mengonsumsi jam target. Periksa error sebelum mencoba lagi.
- Batas kongesti 5% memakai Fusion dengan fallback XGBoost. Batas 1% memakai XGBoost secara langsung. Penjelasan mengikuti model yang dipakai untuk reservasi. Hanya observasi sebelum target yang dipakai. Hasil prediksi, alokasi dan XAI disimpan dalam transaksi yang sama dengan pembaruan progres.
- Impor [koleksi Automatic Prediction](CESNET-Automatic.postman_collection.json). Satu iterasi berurutan berisi 13 request dan 26 pemeriksaan. Tiga jadwal akan tersimpan. Request 11 membuat jadwal otomatis satu jam. Ulangi request 12 hingga status completed jika worker masih berjalan.

### Integrasi v1.2 tahap 1 — Observasi jadwal server

`GET /api/v1/automatic/{id}` dan respons kontrol menyertakan `observationsReceived`, `nextObservationAt` dan status pada setiap run. Gunakan pasangan ID jadwal dan run serta `hourStart` UTC untuk mencocokkan hasil. `observedHours24` tetap menyatakan jumlah jam input model.

| observationStatus | observedBytes | Arti |
|---|---|---|
| pending | tidak dikirim | Target belum ditutup |
| available | angka termasuk nol | Pasangan prediksi dan observasi sah |
| missing | null | Target sudah ditutup, baris trafik tidak ada |
| cancelled | tidak dikirim | Jadwal dibatalkan sebelum jam ini ditutup |
| unavailable | tidak dikirim | Cache gagal dibaca, coba GET kembali |

Jam T ditutup ketika langkah T+1 berhasil diproses, termasuk langkah yang masuk `skipped`. Pause atau kegagalan tidak memajukan waktu replay. Jumlah observasi hanya menghitung run berstatus available. Untuk prediksi terakhir, server menyimpan tenggat satu interval setelah inferensi dalam settings JSON jadwal. Jadwal lama menggunakan waktu pembuatan run terakhir ditambah interval. Selama `nextObservationAt` terisi, baca ulang detail pada tenggat UTC meski status prediksi sudah completed. Rilis ini tidak menaikkan revision. Tidak perlu migrasi.

Data aktual dibaca dari Parquet saat detail diminta. Batas rilis berlaku pada respons jadwal. Endpoint riset forecasts dan traffic/history tetap menyediakan data historis. Untuk menguji, buat jadwal paused 24 jam, jalankan run_now dua kali dengan revision terbaru dan periksa bahwa hanya baris pertama yang telah ditutup. Gunakan jadwal satu jam dengan interval lima detik untuk menguji rilis terakhir.

### Phase 12.2 — Unified Server Session

Respons create, list, detail, dan control pada `/api/v1/automatic` memuat `sessionKey`. Jadwal baru menyimpan UUID di settings JSON. Untuk jadwal sebelum 12.2, server memakai ID dan waktu pembuatan UTC sebagai identitas stabil. Tidak ada migrasi tabel. Identitas ini membantu mendeteksi pergantian database dengan nomor jadwal sama. Autentikasi dan hak akses tetap perlu ditangani terpisah.

Frontend mengirim `sessionKey` bersama `action` dan `revision` ke `POST /api/v1/automatic/{id}/control`. Server memeriksa identitas di dalam transaksi sebelum mengubah jadwal. Klien lama masih boleh tidak menyertakan kunci. HTTP 409 berarti periksa detail terbaru dan pastikan identitas sama sebelum mengirim perintah baru. Untuk berpindah ke jadwal lain, pilih ulang dari Saved schedules.

### Phase 12.3 — Automatic Prediction Lifecycle

Kirim UUID baru dalam `request_id` untuk setiap niat pembuatan jadwal. Bila respons terputus, ulangi POST dengan UUID dan parameter yang sama. Server mengembalikan 201 dengan ID dan status terkini, termasuk bila jadwal sudah selesai atau dibatalkan. Parameter berbeda dengan UUID yang sama menghasilkan 409. Penguncian transaksi PostgreSQL menyerialkan permintaan yang memakai kunci sama. Pencocokan UUID menggunakan settings JSON pada database aktif, tanpa migrasi. Kunci ini berlaku selama jadwal tersimpan.

| Kondisi | Perintah | Hasil |
|---|---|---|
| running | pause | paused, worker berhenti setelah transaksi aktif selesai |
| paused atau failed | resume | running, target berikutnya segera dijadwalkan |
| paused atau failed | run_now | satu langkah lalu paused, completed atau failed |
| running, paused atau failed | cancel | cancelled, riwayat tetap tersimpan |
| completed atau cancelled | semua kontrol | HTTP 409 |

Gunakan revision terbaru dan sessionKey dari detail untuk kontrol. Pada konflik, GET ulang dan periksa status sebelum pengguna memutuskan ulang. Jika respons kontrol terputus, periksa detail sebelum mengulang. Pengulangan revision lama ditolak. Setiap pasangan schedule_id dan target_time hanya memiliki satu run. Worker menggunakan penguncian baris SKIP LOCKED dan menyimpan prediksi, alokasi, XAI serta progres dalam satu transaksi. Kegagalan inferensi membatalkan hasil parsial dan mempertahankan target untuk retry manual.

Setelah restart, lifespan FastAPI membaca kembali jadwal running yang jatuh tempo. Interval berikutnya dihitung dari penyelesaian langkah. Gangguan akses database membuat worker menunggu 1, 2, 4, 8, 16 lalu maksimum 30 detik. Saat sehat dan ada jadwal aktif, waktu tunggu dibatasi 30 detik. Saat kosong, worker menunggu sinyal lokal atau 15 menit.

Uji dengan `python -m pytest tests/test_automatic.py -q -p no:cacheprovider` pada profil local dan neon. Uji konflik paralel dan schema DDL terisolasi hanya berjalan lokal. Uji restart lifespan membatasi poll pada satu jadwal uji di dalam transaksi rollback, termasuk pada Neon. Jangan menjalankan worker tanpa filter terhadap database berisi jadwal pengguna untuk pengujian ini.

## Phase 12.4 Dynamic Prediction & Actual Comparison

GET `/api/v1/automatic/{id}` dan POST `/api/v1/automatic/{id}/control` mengembalikan `comparison` dari baris pada revisi yang sama. Hanya baris dengan `observationStatus=available` memiliki `errorBytes` (prediksi dikurangi aktual) dan `absoluteErrorBytes`. Aktual nol sah. Jam yang dilewati atau belum memiliki aktual tidak masuk perhitungan.

`evaluatedHours` menghitung pasangan valid. `maeBytes` dan `rmseBytes` menggunakan byte dan bernilai null jika belum ada pasangan. `wape` adalah jumlah galat absolut dibagi jumlah aktual, misalnya 0.12 berarti 12%. Nilainya null jika total aktual nol. Data aktual berasal dari replay historis CESNET. Tidak ada migrasi tambahan.

## Phase 12.5 Dynamic Explainable AI Integration

GET `/api/v1/automatic/{schedule_id}/runs/{run_id}/explanation` membaca penjelasan tersimpan tanpa menjalankan inferensi ulang atau mengambil trafik aktual. Respons menyertakan `scheduleId`, `sessionKey`, `runId`, `id_institution`, `hourStart` (UTC), `model`, `previousBytes` dan `predictedBytes`. Pasangan jadwal dan run yang tidak ditemukan menghasilkan HTTP 404.

Fusion menggunakan 25 faktor TreeSHAP dan 24 faktor Integrated Gradients. XGBoost fallback menggunakan 25 faktor TreeSHAP. Kontribusi sudah dibobot. Jumlah kontribusi, koreksi referensi, penyesuaian batas nol dan sisa numerik menghasilkan perubahan dari jam sebelumnya. Penjelasan menguraikan prediksi model dan tidak menyatakan penyebab perubahan trafik aktual. Tidak diperlukan migrasi baru.

## Phase 12.6 Dynamic Bandwidth Integration

GET `/api/v1/automatic/{schedule_id}` dan POST `/api/v1/automatic/{schedule_id}/control` mengembalikan keputusan kapasitas yang disimpan saat inferensi. Setiap baris memuat `allocation` (sumber, nilai dasar, margin, blok kalibrasi dan indikator fallback), `reservedBytes` dan `reservedMbps`. Mbps adalah rata-rata satu jam, dihitung dari byte dikali 8 dibagi 3.600.000.000.

Hanya baris dengan observasi tersedia yang memiliki `capacityUse`. Jika aktual melebihi kapasitas, selisih adalah `shortfallBytes` dan `congested` bernilai true. Jika aktual lebih kecil, selisih adalah `wasteBytes`. Kesamaan tidak dihitung sebagai kemacetan. Perhitungan menggunakan angka sebelum pembulatan.

Ringkasan `bandwidth.reservedBytes` mencakup semua rekomendasi. `congestion` berupa proporsi jam macet dari jam yang sudah dievaluasi. Nilai ini, total kekurangan dan total kapasitas tak terpakai bernilai null hingga ada observasi. Parameter margin berasal dari konfigurasi jadwal tersimpan. Tidak perlu migrasi tambahan.

## Phase 12.7 Session Model Evaluation

GET `/api/v1/automatic/{schedule_id}` dan POST `/api/v1/automatic/{schedule_id}/control` mengembalikan `evaluation` bersama `comparison` dari revisi yang sama. Setiap prediksi baru menyimpan `modelOutputs` di JSONB `input_reference` dari hasil inferensi saat itu. Tidak ada migrasi atau penghitungan ulang prediksi lama.

- `comparison` merangkum seluruh prediksi terpilih yang memiliki observasi.
- `evaluation.deployed` mengelompokkan prediksi terpilih menurut model, termasuk XGBoost Fallback secara terpisah.
- `evaluation.shared` membandingkan trafik jam sebelumnya, XGBoost, LSTM ensemble dan Fusion 50/50 pada jam identik dengan observasi dan keluaran semua model. `sharedHours` adalah ukuran kelompok ini.
- `legacyHours` menghitung pasangan yang sudah memiliki observasi tetapi belum menyimpan keluaran tiap model. Jam tersebut tetap masuk dalam deployed.

Galat dihitung sebelum margin alokasi. Bias adalah rata-rata prediksi dikurangi aktual dalam byte. Trafik nol tetap dievaluasi. WAPE bernilai null jika total aktual nol.

## Phase 12.8 Error Handling & Recovery

Endpoint `/api/v1/automatic` menggunakan `Cache-Control: no-store`. Respons kesalahan HTTP mempertahankan `error` serta menyertakan `code` dan `recovery`. Pada gangguan database sementara, 503 menyertakan `Retry-After` dalam detik. Kode `database_not_configured` meminta pemeriksaan konfigurasi. Hanya `schedule_not_found` pada GET detail yang mengonfirmasi jadwal hilang.

Gangguan koneksi SQL dan timeout pool saat inferensi membatalkan transaksi. Jam, revisi dan status sebelumnya tetap berlaku jika transaksi dibatalkan. Worker membaca ulang jadwal yang masih jatuh tempo setelah koneksi pulih. Kegagalan inferensi tetap menggunakan status failed agar jam yang sama dapat dicoba ulang.

Jika hasil POST kontrol tidak diketahui, gunakan GET detail dan periksa status serta revisi terbaru sebelum mengambil keputusan. Jangan mengirim ulang kontrol otomatis. Pada konflik 409, baca ulang detail. Untuk pembuatan jadwal, gunakan request_id yang sama saat mengulangi payload identik.

## Phase 12.9 Final Integration Validation

Dari folder Backend dengan PostgreSQL lokal aktif, profil ML lengkap, data CESNET, dependensi frontend dan Chromium Playwright tersedia, jalankan perintah berikut di PowerShell.

```powershell
.\.venv\Scripts\python.exe validate_local.py
```

Runner memakai profil local dengan host loopback. Alembic memeriksa skema tanpa menerapkan migrasi. Selanjutnya runner menjalankan pytest, typecheck, unit test, build dengan API relatif, pemeriksaan readiness dan Chromium. Periksa jumlah tes yang dilewati sebelum menyimpulkan cakupan pengujian.

Matriks tes API mencakup 24, 48 dan 72 jam pada kedua target kemacetan untuk institusi 241 mulai 10 Juli 2024 pukul 12 UTC. Setiap langkah menjalankan inferensi aktual melalui run_now. Tes memajukan tenggat observasi terakhir di dalam transaksi uji. Perhitungan pembanding memakai trafik Parquet, termasuk jam nol bila ada. Tes ini menguji seluruh urutan prediksi tanpa menunggu 72 jam nyata.

Untuk pengujian browser, server sementara memakai port loopback dinamis dan worker dinonaktifkan. Permintaan jadwal memakai skema PostgreSQL unik di dalam transaksi yang dibatalkan setelah pengujian. Halaman Model Evaluation dibuka setelah tiga langkah nyata. Respons simulasi digunakan untuk menguji gangguan jaringan, konflik dua tab dan pemulihan. Uji otomatis worker dan restart dijalankan tersendiri oleh pytest.
