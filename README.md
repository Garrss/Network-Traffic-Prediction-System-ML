# Network-Traffic-Prediction-System-ML

Proyek tesis untuk memprediksi volume trafik setiap institusi satu jam ke depan menggunakan CESNET-TimeSeries24 dan mengevaluasi alokasi bandwidth melalui simulasi.

## Struktur proyek

| Folder | Isi | Pengelolaan di Git |
| --- | --- | --- |
| `notebooks/` | Notebook bernomor sesuai urutan eksperimen, dimulai dari [pemuatan data](notebooks/01_load_data.ipynb) | Dilacak |
| `Dataset/` | Arsip asli CESNET dan CSV pendukung | Lokal |
| `Extracted/` | Deret waktu dan metadata hasil ekstraksi | Lokal |
| `data/processed/` | Data siap latih, fitur, dan pembagian waktu | Hanya struktur folder |
| `src/` | Kode Python bersama untuk eksperimen dan simulasi | Dilacak |
| `models/` | Model terlatih dan transformasi fitur | Hanya struktur folder |
| `reports/figures/` | Grafik terpilih untuk laporan tesis | Dilacak |
| `reports/tables/` | Tabel evaluasi model dan simulasi | Dilacak |

## Menjalankan tahap pertama

Letakkan arsip sumber dan CSV pendukung di folder lokal `Dataset/` pada akar proyek. Konfigurasi institusi per jam menggunakan `institutions.tar.gz` dan `times.tar.gz`. Metadata relasi tersedia di `ids_relationship.csv` dan kalender di `weekends_and_holidays.csv`.

Jalankan notebook pertama dengan direktori kerja kernel di akar proyek atau di `notebooks/`. Hasil ekstraksi disimpan di `Extracted/`. File `.gitkeep` mempertahankan struktur folder kosong saat repositori diklon.
