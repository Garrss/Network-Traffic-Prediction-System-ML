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
