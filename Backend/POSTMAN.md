# Pengujian API CESNET di Postman

1. Buka PowerShell di folder Backend dengan instalasi sesuai [README](README.md).
2. Jalankan perintah berikut. Biarkan terminal tetap terbuka.

```powershell
$env:CESNET_ENV = 'local'
pg_ctl -D .local/pgdata status
if ($LASTEXITCODE -eq 3) { pg_ctl -D .local/pgdata -l .local/postgres.log -w start }
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log
```

3. Buka http://127.0.0.1:8000/docs untuk memastikan server aktif.
4. Di Postman Desktop pilih Import, lalu pilih [koleksi CESNET](CESNET.postman_collection.json). Gunakan No Environment. Variabel baseUrl sudah tersedia dalam koleksi.
5. Buka request 01 dan klik Send. Lihat Body dan Test Results. Lanjutkan per folder atau gunakan Run pada koleksi dengan satu iterasi. Harapannya 23 request dan 46 tes lulus. Untuk pengujian manual pilih GET, No Auth, Body none. Ganti {{baseUrl}} dengan http://127.0.0.1:8000/api/v1 jika di luar koleksi.
6. Untuk membandingkan Neon, hentikan Uvicorn dengan Ctrl+C. Pilih `$env:CESNET_ENV = 'neon'` dan ulangi perintah Uvicorn di atas. Gunakan URL Postman yang sama. Jangan masukkan kredensial database ke Postman.

Waktu Z memakai UTC. Awal rentang termasuk dan akhir tidak termasuk. Jam 12 UTC pada 10 Juli 2024 sama dengan jam 14 di Praha. Contoh memakai satu jam agar riwayat, ringkasan, dan prediksi mudah dicocokkan. Untuk input Playground lengkap gunakan 168 jam sebelum target. Contoh format satu jam di bawah hanya memeriksa struktur respons.

Jika koneksi ditolak, periksa terminal dan port Uvicorn. Bila readiness menghasilkan 503, periksa nilai false pada checks. Jika history menghasilkan 503, periksa cache Phase 05. Profil Neon tetap memerlukan berkas penelitian di mesin FastAPI.

Respons berikut berasal dari pengujian profil lokal. Untuk permintaan 04, 14 dan 17, ringkasan menyajikan panjang array sebagai angka. Respons asli tetap berisi array.

## 01 Sistem

### 01 Kesehatan FastAPI

`GET {{baseUrl}}/system/health`

HTTP 200 · Contoh respons

```json
{
  "status": "ok"
}
```

### 02 Koneksi PostgreSQL

`GET {{baseUrl}}/system/database`

HTTP 200 · Contoh respons

```json
{
  "status": "ready",
  "checks": {
    "database": true
  }
}
```

### 03 Kesiapan sistem

`GET {{baseUrl}}/system/readiness`

HTTP 200 · Contoh respons

```json
{
  "status": "ready",
  "checks": {
    "history": true,
    "forecasts": true,
    "configuration": true,
    "xgboost": true,
    "lstm_42": true,
    "lstm_43": true,
    "lstm_44": true,
    "database": true
  }
}
```

## 02 Institusi

### 04 Daftar institusi

`GET {{baseUrl}}/institutions`

HTTP 200 · Ringkasan respons, angka menunjukkan panjang array terkait

```json
{
  "count": 283,
  "first": {
    "id": 0,
    "display_name": null
  }
}
```

### 05 Detail institusi 241

`GET {{baseUrl}}/institutions/241`

HTTP 200 · Contoh respons

```json
{
  "id": 241,
  "display_name": null
}
```

### 06 Cakupan institusi 241

`GET {{baseUrl}}/institutions/241/coverage`

HTTP 200 · Contoh respons

```json
{
  "id_institution": 241,
  "first": "2023-10-09T00:00:00Z",
  "last": "2024-07-14T21:00:00Z",
  "observations": 6717,
  "missing_inside_span": 1,
  "targets": {
    "train": 4699,
    "validation": 1008,
    "test": 1008
  }
}
```

## 03 Riwayat trafik

### 07 Riwayat per jam

`GET {{baseUrl}}/traffic/history?id_institution=241&start=2024-07-10T12:00:00Z&end=2024-07-10T13:00:00Z`

HTTP 200 · Contoh respons

```json
{
  "id_institution": 241,
  "start": "2024-07-10T12:00:00Z",
  "end": "2024-07-10T13:00:00Z",
  "observations": 1,
  "requested_hours": 1,
  "rows": [
    {
      "time": "2024-07-10T12:00:00Z",
      "n_bytes": 119643276,
      "n_flows": 1587,
      "n_packets": 391271,
      "tcp_udp_ratio_bytes": 0.76,
      "tcp_udp_ratio_packets": 0.72,
      "dir_ratio_bytes": 0.53,
      "dir_ratio_packets": 0.53
    }
  ]
}
```

### 08 Ringkasan

`GET {{baseUrl}}/traffic/summary?id_institution=241&start=2024-07-10T12:00:00Z&end=2024-07-10T13:00:00Z`

HTTP 200 · Contoh respons

```json
{
  "id_institution": 241,
  "start": "2024-07-10T12:00:00Z",
  "end": "2024-07-10T13:00:00Z",
  "observations": 1,
  "requested_hours": 1,
  "total_bytes": 119643276,
  "total_packets": 391271,
  "total_flows": 1587,
  "total_gb": 0.119643276,
  "mean_hourly_bytes": 119643276,
  "mean_mbps": 0.2658739466666667
}
```

### 09 Puncak trafik

`GET {{baseUrl}}/traffic/peak?id_institution=241&start=2024-07-10T12:00:00Z&end=2024-07-10T13:00:00Z`

HTTP 200 · Contoh respons

```json
{
  "id_institution": 241,
  "start": "2024-07-10T12:00:00Z",
  "end": "2024-07-10T13:00:00Z",
  "observations": 1,
  "requested_hours": 1,
  "peak": {
    "time": "2024-07-10T12:00:00Z",
    "n_bytes": 119643276,
    "n_flows": 1587,
    "n_packets": 391271,
    "tcp_udp_ratio_bytes": 0.76,
    "tcp_udp_ratio_packets": 0.72,
    "dir_ratio_bytes": 0.53,
    "dir_ratio_packets": 0.53
  },
  "peak_gb": 0.119643276,
  "peak_mbps": 0.2658739466666667
}
```

### 10 Pola per jam

`GET {{baseUrl}}/traffic/patterns?id_institution=241&start=2024-07-10T12:00:00Z&end=2024-07-10T13:00:00Z`

HTTP 200 · Contoh respons

```json
{
  "id_institution": 241,
  "start": "2024-07-10T12:00:00Z",
  "end": "2024-07-10T13:00:00Z",
  "observations": 1,
  "requested_hours": 1,
  "timezone": "Europe/Prague",
  "group_by": "hour",
  "buckets": [
    {
      "key": 14,
      "observations": 1,
      "mean_hourly_bytes": 119643276
    }
  ]
}
```

### 11 Rasio protokol

`GET {{baseUrl}}/traffic/protocols?id_institution=241&start=2024-07-10T12:00:00Z&end=2024-07-10T13:00:00Z`

HTTP 200 · Contoh respons

```json
{
  "id_institution": 241,
  "start": "2024-07-10T12:00:00Z",
  "end": "2024-07-10T13:00:00Z",
  "observations": 1,
  "requested_hours": 1,
  "rows": [
    {
      "time": "2024-07-10T12:00:00Z",
      "tcp_udp_ratio_bytes": 0.76,
      "tcp_udp_ratio_packets": 0.72
    }
  ]
}
```

### 12 Format Playground

`GET {{baseUrl}}/traffic/history?id_institution=241&start=2024-07-10T12:00:00Z&end=2024-07-10T13:00:00Z&format=playground`

HTTP 200 · Contoh respons

```json
{
  "id": "241",
  "target": 1720616400000,
  "rows": [
    [
      1720612800000,
      119643276,
      1587,
      391271,
      0.76,
      0.72,
      0.53,
      0.53
    ]
  ]
}
```

### 13 Pola per hari

`GET {{baseUrl}}/traffic/patterns?id_institution=241&start=2024-07-10T12:00:00Z&end=2024-07-10T13:00:00Z&group_by=weekday`

HTTP 200 · Contoh respons

```json
{
  "id_institution": 241,
  "start": "2024-07-10T12:00:00Z",
  "end": "2024-07-10T13:00:00Z",
  "observations": 1,
  "requested_hours": 1,
  "timezone": "Europe/Prague",
  "group_by": "weekday",
  "buckets": [
    {
      "key": 2,
      "observations": 1,
      "mean_hourly_bytes": 119643276
    }
  ]
}
```

## 04 Prediksi dan evaluasi

### 14 Katalog prediksi

`GET {{baseUrl}}/forecasts/institutions`

HTTP 200 · Ringkasan respons, angka menunjukkan panjang array terkait

```json
{
  "institutions": 280,
  "hours": 1008,
  "targets": 280826,
  "fallbacks": 2216
}
```

### 15 Fusion 50/50

`GET {{baseUrl}}/forecasts?id_institution=241&start=2024-07-10T12:00:00Z&end=2024-07-10T13:00:00Z`

HTTP 200 · Contoh respons

```json
[
  {
    "institutionId": "241",
    "hourStart": "2024-07-10T12:00:00Z",
    "observedBytes": 119643276,
    "previousBytes": 12611235,
    "xgbBytes": 31642999.939427376,
    "lstmBytes": 12594754.315719604,
    "gruBytes": 19200249.08314705,
    "fusionBytes": 22118877.12757349,
    "predictedBytes": 22118877.12757349,
    "fallback": false
  }
]
```

### 16 Fallback XGBoost

`GET {{baseUrl}}/forecasts?id_institution=8&start=2024-06-03T12:00:00Z&end=2024-06-03T13:00:00Z`

HTTP 200 · Contoh respons

```json
[
  {
    "institutionId": "8",
    "hourStart": "2024-06-03T12:00:00Z",
    "observedBytes": 7810,
    "previousBytes": 4342060,
    "xgbBytes": 25562278.390226364,
    "lstmBytes": null,
    "gruBytes": null,
    "fusionBytes": null,
    "predictedBytes": 25562278.390226364,
    "fallback": true
  }
]
```

### 17 Evaluasi model

`GET {{baseUrl}}/evaluations/models`

HTTP 200 · Ringkasan respons, angka menunjukkan panjang array terkait

```json
{
  "shared": {
    "targets": 278610,
    "busy": 10587,
    "institutions": 279,
    "scores": 6
  },
  "operational": {
    "targets": 280826,
    "busy": 10679,
    "institutions": 280,
    "scores": 3
  },
  "days": 42,
  "fallbacks": 2216
}
```

## 05 Validasi dan data kosong

### 18 Institusi tidak dikenal

`GET {{baseUrl}}/institutions/999999`

HTTP 404 · Contoh respons

```json
{
  "error": "Unknown institution"
}
```

### 19 Institusi prediksi tidak dikenal

`GET {{baseUrl}}/forecasts?id_institution=999999`

HTTP 404 · Contoh respons

```json
{
  "error": "Unknown forecast institution"
}
```

### 20 ID wajib diisi

`GET {{baseUrl}}/forecasts`

HTTP 422 · Contoh respons

```json
{
  "error": "Invalid request"
}
```

### 21 Jam tidak bulat

`GET {{baseUrl}}/traffic/history?id_institution=241&start=2024-07-10T12:30:00Z&end=2024-07-10T13:00:00Z`

HTTP 422 · Contoh respons

```json
{
  "error": "Use whole hours with a UTC offset"
}
```

### 22 Awal sama dengan akhir

`GET {{baseUrl}}/forecasts?id_institution=241&start=2024-07-10T12:00:00Z&end=2024-07-10T12:00:00Z`

HTTP 422 · Contoh respons

```json
{
  "error": "Expected increasing hourly boundaries"
}
```

### 23 Di luar periode uji

`GET {{baseUrl}}/forecasts?id_institution=241&start=2025-07-10T12:00:00Z&end=2025-07-10T13:00:00Z`

HTTP 200 · Contoh respons

```json
[]
```
