# CESNET Traffic Prediction API

Phase 02 menyediakan API sistem dengan FastAPI. Jalankan perintah berikut di PowerShell dari folder `Backend` pada worktree ini.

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
| [Readiness](http://127.0.0.1:8000/api/v1/system/readiness) | HTTP 200 jika tujuh pemeriksaan artefak lulus. HTTP 503 jika ada pemeriksaan yang gagal. |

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

Pada Phase 03, pisahkan koneksi dan sesi PostgreSQL dari pembacaan artefak lokal. Daftarkan router fitur berikutnya di bawah /api/v1 dan pertahankan kontrak health serta readiness. Gunakan fungsi pemeriksaan lokal tanpa dependensi HTTP untuk pengujian data. Jangan simpan .env, virtual environment, dataset atau checkpoint dalam Git.
