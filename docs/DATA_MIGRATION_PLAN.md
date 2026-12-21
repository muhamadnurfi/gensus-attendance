# GENSUS Attendance System — Data Migration Plan

**Status:** Keputusan Aturan Migrasi **FINAL** — menunggu file `data/migration/Master_Peserta.csv` dan persetujuan implementasi teknis  
**Target tahap ini:** Development database (`gensus-dev`)  
**Production (`gensus-prod`):** **DILARANG** disentuh pada tahap ini (dieksekusi terpisah saat Go-Live)  
**Timezone:** Asia/Jakarta

---

## 1. Tujuan

Memigrasikan data historis kehadiran GENSUS dari Google Spreadsheet/AppSheet ke **GENSUS Attendance System** (PostgreSQL) secara akurat, dapat diaudit, idempotent, dan tanpa mengubah business logic inti PRD.

- Migrasi pertama ditargetkan ke `gensus-dev` untuk pengujian end-to-end dan demonstrasi.
- Migrasi ke `gensus-prod` nanti dijalankan ulang secara terpisah terhadap database production yang bersih menggunakan pipeline validasi dan mapping yang sama (**dilarang** menyalin dump database DEV ke PROD).

---

## 2. Status Keputusan: Final vs Masih Menunggu Data/Verifikasi

### 2.1 Keputusan yang Sudah Final `[FINAL]`

1. **Sumber Absensi Terverifikasi:** `data/migration/Absensi_Realtime.csv` (852 baris data, 852 `ID_Scan` unik, SHA-256 `c61da7dcbbc87a0935c639b1c78d705d36679cb4e54b4631034390b15434dfb0`, **0 baris tahun 1900**).
2. **Master 34 Peserta Resmi:** Menjadi sumber kebenaran untuk nama lengkap resmi, kelompok, desa, batch (`1`), dan status (`Aktif`/`Nonaktif`) melalui format file `data/migration/Master_Peserta.csv`. QR token dibuat ulang oleh aplikasi.
3. **Penggabungan 2 Sesi Menginap (_Overnight_):**
   - `22–23 Agustus 2026` → 1 Session historis.
   - `21–22 November 2026` → 1 Session historis.
   - Total target: **16 Session historis** (`11 Juli 2026` – `19 Desember 2026`).
4. **Aturan Transformasi Attendance:** Tidak menggunakan kategori `Tepat Waktu` / `Terlambat`; seluruh scan `Datang` valid = `Present`, konfirmasi sampai akhir melalui `Stayed Until the End` (`TRUE` / `FALSE` / `NULL`).
5. **Penyelesaian 7 Exception Audit:** Seluruh 7 kasus konkret (`GNS16`, `GNS14`, `GNS24`, `GNS06`, `GNS28`, `GNS12`, dan 9 baris `Tanpa Keterangan`) memiliki keputusan pemetaan final; baris sumber yang diabaikan (`L697`, `L314`) tetap dicatat di laporan exception dengan `ID_Scan` dan alasan tanpa menghapus data sumber.
6. **Peserta Tanpa Record:** Jika peserta tidak memiliki record tervalidasi pada suatu sesi, **tidak dibuatkan record attendance** (jangan menyimpulkan `Absent`).
7. **Penyesuaian Schema yang Disetujui Secara Prinsip (Belum Dieksekusi):**
   - `participants.group_name` → nullable.
   - `sessions.start_time` & `sessions.end_time` → nullable (hanya untuk sesi historis tanpa jam resmi; sesi baru tetap wajib lolos validasi waktu aplikasi).
   - Tabel baru `migration_runs` & `migration_records` untuk tracking dan idempotensi.
8. **Pembersihan Data Dummy `gensus-dev` (Belum Dieksekusi):** Sebelum import ke DEV, bersihkan 9 peserta dummy `GNS-01`–`GNS-09` beserta data domain dummy terkait dengan urutan FK aman, sambil **mempertahankan seluruh akun login Admin/Panitia dan tabel autentikasi**.

### 2.2 Hal yang Masih Memerlukan Data atau Verifikasi `[MENUNGGU]`

1. **Penyesuaian Format `data/migration/Master_Peserta.csv`:** File sudah tersedia dan lulus audit silang (34 peserta `GNS01`–`GNS34`, 34 `Aktif`, 0 `Nonaktif`, 0 konflik ID), namun **kolom `participant_id` (`GNS-01`–`GNS-34`) belum tersedia** (header saat ini masih `ID_Peserta,Nama Lengkap,Kelompok,Desa,Batch,Status,QR_Code`) dan beberapa nama masih singkat (`Farah`, `Salma`, `Salwa`, `Wanda`, `Fatir Alkahfi`). Menunggu persetujuan penyesuaian header ke `legacy_id,participant_id,full_name,group_name,village,batch,status`.
2. **Konfirmasi Nama & Status Sesi Historis:** Apakah seluruh 16 sesi menggunakan penamaan standar `Pertemuan GENSUS - DD MMMM YYYY` (dan `Pertemuan GENSUS (Menginap) - 22–23 Agustus 2026` / `21–22 November 2026`) dengan status `completed` (`Selesai`), atau ada nama kegiatan khusus? _(Catatan: `19 Desember 2026` hanya memiliki 19 peserta tercatat — perlu konfirmasi singkat bahwa sesi tersebut memang berstatus `Selesai`.)_
3. **Konfirmasi Detail Daftar Data Dummy `gensus-dev`:** Sebelum menjalankan rencana pembersihan DEV, verifikasi terakhir terhadap 4 session & 9 peserta saat ini di `gensus-dev` bahwa seluruhnya adalah data testing (bukan data yang ingin disimpan).
4. **Persetujuan Eksekusi Bertahap:** Persetujuan terpisah sebelum mengubah schema, menjalankan cleanup DEV, dan menjalankan import DEV.

---

## 3. Batasan dan Aturan Keselamatan `[FINAL]`

1. Seluruh pekerjaan tahap ini **hanya** menggunakan `gensus-dev`.
2. Dilarang membaca, menulis, mengubah, atau melakukan migrasi ke `gensus-prod`.
3. Jangan mengubah atau menghapus file sumber asli (`data/migration/Absensi_Realtime.csv` dan `data/migration/Master_Peserta.csv`).
4. Jangan menebak nama lengkap, kelompok, desa, jam sesi, atau status kehadiran yang tidak terbukti dari sumber.
5. Jangan memasukkan data pribadi di luar scope PRD (tanggal lahir, telepon, alamat rumah, kontak wali, URL tanda tangan).
6. Jangan mengubah business logic inti PRD (RBAC, QR validation, session lifecycle, Stayed Until the End, Attendance Rate, Audit Log).
7. Semua proses harus dapat diaudit, menghasilkan laporan validasi + exception, dan idempotent (aman dijalankan ulang tanpa duplikasi).
8. File CSV peserta dilindungi `.gitignore` (`data/migration/*.csv`, `data/**/*.csv`) dan dilarang masuk Git.

---

## 4. Sumber Data

### 4.1 Master 34 Peserta — Format `data/migration/Master_Peserta.csv` `[TERSEDIA — PERLU KOLOM participant_id]`

Master resmi 34 peserta menjadi satu-satunya sumber kebenaran identitas peserta. Spesifikasi format target `data/migration/Master_Peserta.csv` (UTF-8, dipisahkan koma `,`) adalah:

```csv
legacy_id,participant_id,full_name,group_name,village,batch,status
```

| Kolom            | Tipe / Aturan                                                                       | Contoh Valid                 | Catatan                                                                                          |
| ---------------- | ----------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------ |
| `legacy_id`      | Wajib, unik, format `GNS01`–`GNS34`                                                 | `GNS01`                      | **Hanya** untuk pencocokan attendance sistem lama (jangan digunakan sebagai Participant ID baru) |
| `participant_id` | Wajib, unik, minimal 2 digit tanpa batas maksimum (`GNS-01`–`GNS-34`, `GNS-100`, …) | `GNS-01`                     | ID publik baru di aplikasi GENSUS; pemetaan 1-ke-1 dengan `legacy_id` dan tidak ambigu           |
| `full_name`      | Wajib, nama lengkap resmi                                                           | `Putri Sidly Harmoko`        | Sumber kebenaran nama peserta                                                                    |
| `group_name`     | Opsional (boleh kosong)                                                             | `Agung Barokah` / ``         | Boleh angka atau nama; **jika kosong wajib dibiarkan kosong** (`NULL` di DB)                     |
| `village`        | Wajib, ejaan resmi                                                                  | `Jati Kramat` / `Jatikramat` | Jangan digabung atau dinormalisasi ejaan otomatis tanpa persetujuan                              |
| `batch`          | Wajib, integer `1` (atau label `Batch 1` yang diparse ketat ke `1`)                 | `1`                          | Semua 34 peserta saat ini berada pada **Batch 1** (termasuk `GNS34`)                             |
| `status`         | Wajib: `Aktif` atau `Nonaktif` (atau `active`/`inactive`)                           | `Aktif`                      | Divalidasi ketat; tidak boleh ditebak jika kosong                                                |

Aturan tambahan:

- QR token baru dibuat otomatis oleh aplikasi (format `gns_...` acak tervalidasi backend); QR lama tidak dipakai ulang.
- Spasi di awal/akhir teks (_leading/trailing whitespace_) di-`trim()`, tetapi variasi ejaan antar desa tetap dipertahankan sesuai master resmi.

### 4.2 File Absensi `data/migration/Absensi_Realtime.csv` `[TERVERIFIKASI]`

Hasil audit read-only terhadap ekspor terbaru (`data/migration/Absensi_Realtime.csv`, SHA-256 `c61da7dcbbc87a0935c639b1c78d705d36679cb4e54b4631034390b15434dfb0`):

| Metrik Audit                 |                                                                                               Hasil Final CSV |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------: |
| Jumlah kolom                 | 8 (`ID_Scan`, `ID_Peserta`, `Nama_Murid`, `Desa`, `Waktu_Masuk`, `Status_Kehadiran`, `Tanggal`, `Tipe_Absen`) |
| Total baris data             |                                                                           852 (0 baris kosong, 0 kolom rusak) |
| `ID_Scan` unik / duplikat    |                                                                                         852 unik / 0 duplikat |
| Baris percobaan tahun `1900` |                                               **0** (`20/09/1900` & `20/10/1900` terkonfirmasi sudah dihapus) |
| Tanggal / timestamp invalid  |                                                                               0 (seluruhnya valid tahun 2026) |
| `ID_Peserta` unik ditemukan  |                                                                                          34 (`GNS01`–`GNS34`) |
| Tanggal kalender unik        |                      18 (`2026-07-11` s/d `2026-12-19`) → **16 Session setelah penggabungan 2 sesi menginap** |
| Tipe `Datang` / `Pulang`     |                                                                                                     477 / 375 |

Distribusi mentah `(Tipe_Absen × Status_Kehadiran)` pada CSV terbaru:

| `Tipe_Absen` | `Status_Kehadiran` | Jumlah Baris |
| ------------ | ------------------ | -----------: |
| `Datang`     | `🔴 TERLAMBAT`     |          371 |
| `Datang`     | `🟢 TEPAT WAKTU`   |           40 |
| `Pulang`     | `🟢 SELESAI ACARA` |          361 |
| `Pulang`     | `Izin`             |           13 |
| `Datang`     | `Izin`             |           42 |
| `Datang`     | `Sakit`            |           13 |
| `Datang`     | `Tanpa Keterangan` |            9 |
| `Datang`     | `🟢 SELESAI ACARA` |            2 |
| `Pulang`     | `Sakit`            |            1 |
| **Total**    |                    |      **852** |

---

## 5. Identitas Peserta dan Mapping ID `[FINAL]`

- Pemetaan deterministik 1-ke-1: `GNS01` → `GNS-01`, …, `GNS34` → `GNS-34`.
- Primary key internal tetap UUID (`participants.id`); foreign key `session_participants` dan `attendance` tetap mengacu pada UUID internal.
- Pencocokan baris absensi **selalu berdasarkan `ID_Peserta` lama**, bukan nama (sehingga variasi nama seperti `Farah` vs `Farah Aulia Rizqika`, `Fatir Alkahfi` vs `Fatih Alkahfi`, `Salma` vs `Salma Wafa Kamila` tidak pernah membuat peserta ganda).
- `legacy_id` disimpan di tabel tracking migrasi (`migration_records`) untuk traceability penuh.

---

## 6. Aturan Transformasi Attendance & 7 Keputusan Exception `[FINAL]`

### 6.1 Prinsip Utama

Aplikasi GENSUS saat ini **tidak lagi membedakan `Tepat Waktu` vs `Terlambat`**. Seluruh scan `Datang` yang valid dipetakan menjadi `Present`, sedangkan kepastian mengikuti acara sampai selesai disimpan melalui `stayed_until_end` (`TRUE` / `FALSE` / `NULL`).

### 6.2 Tabel Pemetaan Final

| Kondisi Sumber                                                                             | `attendance_status`                                                        | `stayed_until_end`                   | Keterangan                                                                |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------- |
| `Datang` + `Tepat Waktu` (strip emoji `🟢`)                                                | `present`                                                                  | `NULL` (s/d ada konfirmasi `Pulang`) | Hadir                                                                     |
| `Datang` + `Terlambat` (strip emoji `🔴`)                                                  | `present`                                                                  | `NULL` (s/d ada konfirmasi `Pulang`) | Hadir                                                                     |
| `Pulang` + `Selesai Acara` (strip emoji `🟢`)                                              | `present`                                                                  | `TRUE`                               | Hadir sampai selesai                                                      |
| `Pulang` + `Izin`                                                                          | `present`                                                                  | `FALSE`                              | Hadir, pulang lebih awal (**bukan `excused`**)                            |
| `Pulang` + `Sakit` (jika ada `Datang` pada sesi yang sama)                                 | `present`                                                                  | `FALSE`                              | Hadir, pulang lebih awal karena sakit (**bukan `sick`**)                  |
| `Datang` + `Izin` (input manual panitia)                                                   | `excused`                                                                  | `NULL`                               | Tidak hadir karena izin                                                   |
| `Datang` + `Sakit` (input manual panitia)                                                  | `sick`                                                                     | `NULL`                               | Tidak hadir karena sakit                                                  |
| `Datang` + `Tanpa Keterangan` (9 baris terkonfirmasi pada 11 & 18 Juli 2026)               | `absent`                                                                   | `NULL`                               | Tidak hadir tanpa keterangan                                              |
| Tidak ada record tervalidasi pada sesi (peserta aktif terdaftar di `session_participants`) | **Tidak dibuat baris `attendance` palsu** (`LEFT JOIN` → default `absent`) | `NULL`                               | Tanpa scan palsu; peserta aktif terdaftar tampil sebagai `Absent` default |

### 6.3 Keputusan Final 7 Exception Audit

Seluruh 7 kasus khusus hasil audit `Absensi_Realtime.csv` ditangani secara eksplisit (deterministik berdasarkan `ID_Scan` / sesi) dan tetap dicatat pada laporan exception:

|   # | Peserta                 | Sesi                     | Baris / `ID_Scan` Sumber                                                                                                                          | Keputusan Final     | Catatan Audit / Exception                                                                     |
| --: | ----------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------- |
|   1 | `GNS16`                 | `22–23 Agu 2026`         | L274 (`98d0efe8`, `Datang \| 🟢 SELESAI ACARA`) + L327 (`e8b458d3`, `Pulang \| 🟢 SELESAI ACARA`)                                                 | `present` / `TRUE`  | Catat L274 sebagai anomali label status saat datang                                           |
|   2 | `GNS14`                 | `21–22 Nov 2026`         | L677 (`b72d3bb1`), L697 (`023b199b`), L698 (`eba54902`)                                                                                           | `present` / `TRUE`  | **Abaikan L697 (`023b199b`)** sebagai scan salah klik; catat di exception log                 |
|   3 | `GNS24`                 | `22–23 Agu 2026`         | L279 (`a1e54502`), L306 (`9ff1a990`), L314 (`68cb905e`)                                                                                           | `present` / `TRUE`  | **Abaikan L314 (`68cb905e`)** sebagai scan salah klik (inversi waktu); catat di exception log |
|   4 | `GNS06`                 | `22–23 Agu 2026`         | L305 (`179d36e6`, `23/08 06:05:55`, `Datang \| Izin`)                                                                                             | `excused` / `NULL`  | Input manual izin masuk ke sesi menginap `22–23 Agu 2026`                                     |
|   5 | `GNS28`                 | `12 Sep 2026`            | L350 (`c327c3c8`, `Datang`) + L362 (`1ae7ba2f`, `Pulang \| Sakit`)                                                                                | `present` / `FALSE` | Hadir lalu pulang awal karena sakit                                                           |
|   6 | `GNS12`                 | `15 Agu 2026`            | L269 (`902b753f`, `21:25:47`, `Pulang \| 🟢 SELESAI ACARA`)                                                                                       | `present` / `TRUE`  | Diterima meski scan `Datang` tidak ditemukan; catat di exception log                          |
|   7 | `GNS03, 09, 10, 27, 33` | `11 Jul` & `18 Jul 2026` | 9 baris `Datang \| Tanpa Keterangan` (`b0d24bfc`, `4aadc71c`, `83f7645a`, `8f21420e`, `13579524`, `7c304cdf`, `d262c62f`, `c68354f1`, `853ecee9`) | `absent` / `NULL`   | Pemetaan eksplisit hanya untuk 9 baris terkonfirmasi ini                                      |

Aturan perlindungan exception baru:

- Jika pada ekspor ulang di masa depan muncul `ID_Scan` konflik baru, kombinasi tak terpetakan baru, atau tanggal tahun `1900`, script **wajib berhenti dan melaporkan exception** (tidak boleh diam-diam menebak).
- Baris yang diabaikan (`L697`, `L314`) **tidak pernah dihapus** dari file sumber dan selalu tercatat pada laporan exception + tabel `migration_records` (`outcome = "ignored_exception"`).

---

## 7. Pembentukan 16 Session Historis `[FINAL: JUMLAH & PENGGABUNGAN]`

|   # | `session_date` (DB) | Cakupan Tanggal Sumber     | Nama Awal Kandidat `[MENUNGGU KONFIRMASI NAMA]`     | `start_time` / `end_time` | Status      |
| --: | ------------------- | -------------------------- | --------------------------------------------------- | ------------------------- | ----------- |
|   1 | `2026-07-11`        | `11/07/2026`               | `Pertemuan GENSUS - 11 Juli 2026`                   | `NULL` / `NULL`           | `completed` |
|   2 | `2026-07-18`        | `18/07/2026`               | `Pertemuan GENSUS - 18 Juli 2026`                   | `NULL` / `NULL`           | `completed` |
|   3 | `2026-07-25`        | `25/07/2026`               | `Pertemuan GENSUS - 25 Juli 2026`                   | `NULL` / `NULL`           | `completed` |
|   4 | `2026-08-08`        | `08/08/2026`               | `Pertemuan GENSUS - 08 Agustus 2026`                | `NULL` / `NULL`           | `completed` |
|   5 | `2026-08-15`        | `15/08/2026`               | `Pertemuan GENSUS - 15 Agustus 2026`                | `NULL` / `NULL`           | `completed` |
|   6 | `2026-08-22`        | **`22/08` + `23/08/2026`** | `Pertemuan GENSUS (Menginap) - 22–23 Agustus 2026`  | `NULL` / `NULL`           | `completed` |
|   7 | `2026-09-12`        | `12/09/2026`               | `Pertemuan GENSUS - 12 September 2026`              | `NULL` / `NULL`           | `completed` |
|   8 | `2026-09-19`        | `19/09/2026`               | `Pertemuan GENSUS - 19 September 2026`              | `NULL` / `NULL`           | `completed` |
|   9 | `2026-09-26`        | `26/09/2026`               | `Pertemuan GENSUS - 26 September 2026`              | `NULL` / `NULL`           | `completed` |
|  10 | `2026-10-10`        | `10/10/2026`               | `Pertemuan GENSUS - 10 Oktober 2026`                | `NULL` / `NULL`           | `completed` |
|  11 | `2026-10-17`        | `17/10/2026`               | `Pertemuan GENSUS - 17 Oktober 2026`                | `NULL` / `NULL`           | `completed` |
|  12 | `2026-11-14`        | `14/11/2026`               | `Pertemuan GENSUS - 14 November 2026`               | `NULL` / `NULL`           | `completed` |
|  13 | `2026-11-21`        | **`21/11` + `22/11/2026`** | `Pertemuan GENSUS (Menginap) - 21–22 November 2026` | `NULL` / `NULL`           | `completed` |
|  14 | `2026-11-28`        | `28/11/2026`               | `Pertemuan GENSUS - 28 November 2026`               | `NULL` / `NULL`           | `completed` |
|  15 | `2026-12-12`        | `12/12/2026`               | `Pertemuan GENSUS - 12 Desember 2026`               | `NULL` / `NULL`           | `completed` |
|  16 | `2026-12-19`        | `19/12/2026`               | `Pertemuan GENSUS - 19 Desember 2026`               | `NULL` / `NULL`           | `completed` |

Catatan:

- Nama Session tetap dapat disunting Admin dari UI setelah migrasi.
- Seluruh peserta master berstatus **Aktif** (34 peserta) didaftarkan pada `session_participants` untuk ke-16 sesi historis (`16 × 34 = 544` baris). Tabel `attendance` **hanya** menyimpan 476 record hasil validasi CSV (tanpa membuat scan/baris `attendance` palsu). Peserta terdaftar yang belum memiliki baris `attendance` ditampilkan dan dihitung sebagai **`Absent` default** secara konsisten melalui `session_participants LEFT JOIN attendance`. Peserta berstatus **Nonaktif** tidak otomatis didaftarkan ke sesi di mana ia tidak memiliki record historis.

---

## 8. Pemeriksaan Konsistensi dengan Business Logic & Rencana Penyesuaian Schema `[DISETUJUI SECARA PRINSIP — BELUM DIEKSEKUSI]`

Hasil pemeriksaan kode aplikasi saat ini ([domain.ts](file:///d:/projects/gensus-attendance/src/lib/db/schema/domain.ts), [recap.ts](file:///d:/projects/gensus-attendance/src/modules/reports/lib/recap.ts), [store.ts](file:///d:/projects/gensus-attendance/src/modules/sessions/lib/store.ts), dan seluruh route UI) menunjukkan aturan migrasi **selaras dengan business logic PRD**, dengan 3 penyesuaian teknis terukur sebelum import:

### 8.1 Penyesuaian Schema (Via Drizzle Migration Baru — Belum Dijalankan)

1. **`participants.group_name` menjadi nullable (`text("group_name")`):**
   - Memenuhi aturan _"Kelompok kosong harus tetap kosong"_.
   - Dampak UI/query (tanpa ubah business logic): filter facet kelompok menyaring nilai `NULL`, tampilan tabel/detail/QR Card/export merender `—` (atau kosong) saat `group === null`, dan form Create/Edit Participant menjadikan Kelompok opsional.
2. **`sessions.start_time` & `sessions.end_time` menjadi nullable (`time("start_time")`, `time("end_time")`):**
   - CHECK constraint diperbarui dari `end_time > start_time` menjadi:
     `(start_time IS NULL AND end_time IS NULL) OR (start_time IS NOT NULL AND end_time IS NOT NULL AND end_time > start_time)`
     sehingga menolak data setengah-kosong sekaligus menjamin integritas urutan waktu.
   - **Validasi sesi baru tidak berubah:** `CreateSessionInputSchema` & `UpdateSessionInputSchema` tetap mewajibkan `startTime` dan `endTime` (`00:00`–`24:00`, `endTime > startTime`).
   - Dampak UI/sorting (null-safety): 5 halaman (`sessions/index.tsx`, `sessions/$sessionId.tsx`, `dashboard.tsx`, `history.tsx`, `participants.tsx`) yang saat ini memanggil `.slice(0, 5)` / `localeCompare` pada `startTime`/`endTime` perlu helper formatter null-safe (mis. menampilkan `Waktu tidak tercatat` atau `—` jika `null`).
3. **Tabel Tracking & Idempotensi Baru (`migration_runs` & `migration_records`):**
   - `migration_runs`: menyimpan `id` (UUID), `batch_key`, `target_env` (`development` / `production`), `source_files` (JSONB berisi nama file + SHA-256 checksum), `mode` (`validate` / `import`), `status`, `summary` (JSONB), `started_at`, `finished_at`.
   - `migration_records`: menyimpan `id`, `run_id` (FK ke `migration_runs`), `entity_type` (`participant` / `session` / `attendance` / `scan_source`), `source_key` (**UNIQUE** per `(entity_type, source_key)` untuk idempotensi mutlak, mis. `GNS01`, `2026-08-22`, `ID_Scan`), `target_id` (UUID domain), `outcome` (`inserted` / `skipped` / `ignored_exception`), `note`, `created_at`.

### 8.2 Verifikasi Kompatibilitas Business Logic Eksisting

- **`chk_attendance_stayed_only_when_present`:** Seluruh hasil transformasi final 100% patuh (`stayed_until_end` hanya bernilai `TRUE`/`FALSE`/`NULL` ketika `attendance_status = 'present'`, dan selalu `NULL` untuk `sick`, `excused`, `absent`).
- **Session Detail, Session History, Monthly Recap, Dashboard, Participant Detail & Attendance Rate:** Seluruh query baca dan rekap berakar pada `session_participants LEFT JOIN attendance`, sehingga setiap peserta terdaftar yang tidak memiliki record `attendance` otomatis ditampilkan dan dihitung sebagai `Absent` default tanpa membuat scan palsu (mis. 19 Des 2026: 34 terdaftar = 19 Present, 0 Excused, 0 Sick, 15 Absent, Rate `55.9%`). Peserta Nonaktif yang tidak terdaftar pada `session_participants` tetap tidak dihitung.
- **QR Validation, RBAC, Session Lifecycle, Audit Log:** Tidak berubah sama sekali.

---

## 9. Rencana Pembersihan Data Dummy `gensus-dev` `[BELUM DIEKSEKUSI]`

Karena `gensus-dev` saat ini memuat 9 peserta dummy (`GNS-01` Dimas Khoironi s/d `GNS-09` Fathurrohman) yang bentrok pada `participant_id` dengan 34 peserta asli (`GNS-01` Putri Sidly Harmoko s/d `GNS-34`), pembersihan khusus DEV direncanakan sebagai berikut:

1. **Guard Keras Environment:** Script cleanup wajib memanggil `assertNotProduction(env)` — otomatis abort jika `APP_ENV=production` atau URL mengandung `gensus-prod`.
2. **Tabel yang DIPERTAHANKAN UTUH (Dilarang Dihapus):**
   - `auth_users` (akun login Admin & Panitia)
   - `auth_accounts` (kredensial password hash)
   - `auth_sessions` & `auth_verifications`
   - `audit_logs` (tetap append-only sesuai PRD 16.2)
3. **Urutan Penghapusan Aman Foreign Key (Dalam 1 Transaksi Atomik):**
   - Prasyarat: tampilkan daftar data domain yang akan dihapus dalam mode `--dry-run` terlebih dahulu.
   - Karena `attendance.participant_id` dan `session_participants.participant_id` memakai `ON DELETE RESTRICT`:
     1. `DELETE FROM attendance` (baris dummy DEV)
     2. `DELETE FROM session_participants` (baris dummy DEV)
     3. `DELETE FROM sessions` (4 sesi dummy DEV)
     4. `DELETE FROM participants` (9 peserta dummy `GNS-01`–`GNS-09`)
   - Catat 1 entri `audit_logs` (`actorRole: "system"`) merangkum jumlah baris dummy DEV yang dibersihkan.
4. **Dilarang dieksekusi** sebelum rencana teknis dan daftar data DEV yang dihapus disetujui user.

---

## 10. Strategi Teknis Migrasi & Idempotensi `[FINAL]`

Alur eksekusi bertahap (setelah seluruh prasyarat disetujui):

1. **Tahap 1 — Schema & UI Null-Safety:** Tambah Drizzle migration (`participants.group_name` nullable, `sessions.start_time`/`end_time` nullable + CHECK baru, `migration_runs` + `migration_records`), perbarui null-safety UI & test (`npm run check` lulus 100%).
2. **Tahap 2 — Migration Tool (`validate` default, `--apply` eksplisit):**
   - Mode default `validate` (read-only): membaca `Master_Peserta.csv` + `Absensi_Realtime.csv`, menghitung SHA-256, menerapkan seluruh aturan Bagian 5–7, dan menghasilkan validation + exception report.
   - Mode `import` (harus eksplisit, dengan guard target environment): menyisipkan 34 peserta, 16 sesi, `session_participants`, `attendance`, serta jejak `migration_runs` & `migration_records` dalam transaksi atomik.
   - Menjalankan ulang `import` pada sumber yang sama menghasilkan `0 inserted / N skipped` tanpa duplikasi atau penimpaan.
3. **Tahap 3 — Cleanup DEV + Dry-Run + Import `gensus-dev`:** Jalankan cleanup DEV (dry-run → apply) → `validate` → `import` ke `gensus-dev`.
4. **Tahap 4 — Verifikasi UI & Database DEV:** Cocokkan angka UI (34 peserta, Batch 1, 16 sesi, Closing Roll Call, Monthly Recap, export Excel/PDF) dengan validation report.
5. **Tahap 5 — PROD (Nanti Saat Go-Live Terpisah):** Jalankan ulang pipeline `validate` → `import` yang sama pada `gensus-prod` yang bersih setelah persetujuan eksplisit user.

---

## 11. Checklist Persetujuan Sebelum Implementasi & Import

- [x] `Absensi_Realtime.csv` terbaru tersedia dan teraudit (852 baris, 0 baris 1900).
- [x] Aturan penggabungan 2 sesi menginap (`22–23 Agu` & `21–22 Nov` → 16 sesi) final.
- [x] Aturan transformasi attendance & 7 keputusan exception final.
- [x] Kebijakan peserta tanpa record (tidak auto-`Absent`) final.
- [x] Penyesuaian schema (`group_name`, `start_time`/`end_time`, `migration_runs`/`migration_records`) disetujui secara prinsip.
- [x] Rencana cleanup data dummy `gensus-dev` disusun dengan perlindungan akun autentikasi.
- [ ] File resmi `data/migration/Master_Peserta.csv` (34 peserta) tersedia dan tervalidasi.
- [ ] Konfirmasi nama/status 16 sesi historis (termasuk `19 Desember 2026`).
- [ ] Persetujuan eksekusi perubahan schema & pembangunan Migration Tool.
- [ ] Dry-run validation report + cleanup preview DEV diperiksa dan disetujui sebelum import `gensus-dev`.
