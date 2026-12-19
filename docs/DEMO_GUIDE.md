# GENSUS Attendance System — Demo Guide

Dokumen ini menjadi panduan presentasi demo **GENSUS Attendance System** kepada calon pelanggan maupun pengurus organisasi menggunakan environment **Demo / Development** (`gensus-dev`).

> [!IMPORTANT]
> **Aturan Privasi & Isolasi Data (PRD 3.2)**
> Environment Demo wajib menggunakan **data dummy** pada database `gensus-dev`. Jangan pernah memasukkan data pribadi peserta asli atau menghubungkan environment Demo ke database production (`gensus-prod`).

---

## 1. Akun Demo Siap Pakai

Setelah menjalankan `npm run db:seed` pada database `gensus-dev`, akun berikut tersedia untuk demonstrasi:

| Role                   | Username   | Email                   | Password       | Status   | Kegunaan Demo                                                                                                    |
| ---------------------- | ---------- | ----------------------- | -------------- | -------- | ---------------------------------------------------------------------------------------------------------------- |
| **Admin**              | `admin`    | `admin@gensus.local`    | `Admin1234!`   | Aktif    | Akses penuh: Dashboard, Participants, Committee, Sessions, Attendance, Reports, Audit Log                        |
| **Panitia**            | `panitia1` | `panitia1@gensus.local` | `Panitia1234!` | Aktif    | Operasional lapangan: Dashboard Panitia, mulai/selesaikan Session, Scan QR, Manual Attendance, Closing Roll Call |
| **Panitia (Nonaktif)** | `panitia2` | `panitia2@gensus.local` | `Panitia1234!` | Nonaktif | Demonstrasi penolakan login untuk akun nonaktif (PRD 7.3) & pencatatan `LOGIN_FAILED`                            |

> **Catatan:** Participant (peserta pengajian) tidak memiliki akun login (PRD 1.3 & 5.1).

---

## 2. Token QR Dummy untuk Demo Scan QR

Untuk demonstrasi cepat tanpa harus mencetak kartu fisik, gunakan **Input Token QR (fallback)** di dalam modal **QR Code Attendance**, atau pindai QR Preview dari halaman **Participants**:

- `qr-dev-gns-0001-v1` (GNS-0001)
- `qr-dev-gns-0002-v1` (GNS-0002 — Siti Aisyah)
- `qr-dev-gns-0003-v1` (GNS-0003 — Budi Santoso)
- `qr-dev-gns-0004-v1` (GNS-0004 — Nadia Rahma)
- `qr-dev-gns-0005-v1` (GNS-0005 — Rizki Pratama)
- `qr-dev-gns-0006-v1` (GNS-0006 — Dewi Lestari)
- `qr-dev-gns-0007-v1` (GNS-0007 — Hafiz Ramadhan)

_(Jika token salah satu peserta pernah diregenerasi saat demo, token lama otomatis ditolak oleh backend — Anda bisa menunjukkan fitur keamanan regenerasi token ini langsung saat presentasi.)_

---

## 3. Skenario Presentasi Demo (10 Menit)

### Bagian A — Pengelolaan Master Data & Dashboard (Desktop, Login sebagai `admin`)

1. **Login & Keamanan:** Tunjukkan percobaan login menggunakan `panitia2` (akun nonaktif) yang langsung ditolak, lalu login dengan `admin` / `Admin1234!`.
2. **Dashboard Admin:** Tunjukkan KPI real-time dari PostgreSQL (Total Participant, Aktif, Committee, Session, Attendance Rate, grafik bulanan, serta aktivitas terbaru).
3. **Participant Management (`/participants`):**
   - Tunjukkan pencarian instan & filter Kelompok / Desa / Status.
   - Buka **QR Code** peserta → tunjukkan kartu QR & tombol **Cetak Kartu QR** serta **Regenerasi Token**.
   - Jelaskan bahwa peserta _Nonaktif_ tidak masuk Session baru, tetapi riwayat kehadirannya tetap aman tersimpan.
4. **Committee Management (`/committees`):** Tunjukkan pembuatan akun Panitia oleh Admin (tidak ada pendaftaran publik).

### Bagian B — Operasional Pengajian & Cross-Device Sync (Smartphone / Mobile, Login sebagai `panitia1`)

5. **Login di HP & RBAC:** Login sebagai `panitia1` di smartphone. Tunjukkan drawer navigasi mobile yang responsif dan bahwa menu **Committee** & **Audit Log** tidak muncul (dan akses langsung URL otomatis ditolak).
6. **Buat & Mulai Session (`/sessions`):**
   - Buat Session baru dengan input waktu 24 jam (`00.00–24.00 WIB`) → semua peserta aktif otomatis terdaftar dengan status awal **Absent**.
   - Klik **Mulai Session** (`Terjadwal` → `Berlangsung`).
7. **Scan QR & Pencegahan Duplikat:**
   - Buka **Scan QR**, pindai kartu QR atau masukkan token `qr-dev-gns-0002-v1` → notifikasi sukses tampil instan dan status berubah ke **Present**.
   - Coba pindai ulang token yang sama → backend menolak duplikasi dengan pesan jelas.
8. **Manual Attendance & Closing Roll Call:**
   - Ubah status peserta lain secara manual (`Sick`, `Excused`, `Present`).
   - Buka tab **Closing Roll Call** → tunjukkan 3 status konfirmasi _Stayed Until the End_ (`Belum Dikonfirmasi / NULL`, `Sampai Akhir / TRUE`, `Pulang Awal / FALSE` tetap berstatus `Present`).
9. **Selesaikan Session:** Klik **Selesaikan Session** → status menjadi _Selesai_, attendance terkunci bagi Panitia (read-only), sementara Admin di desktop tetap bisa melakukan koreksi historis.

### Bagian C — Laporan & Akuntabilitas (Desktop, Login sebagai `admin`)

10. **Session History (`/history`) & Monthly Recap (`/recap`):**
    - Tunjukkan rumus Attendance Rate PRD 15.5 (`Present / Session Terlaksana × 100%`, Session Dibatalkan tidak dihitung, `N/A` jika 0 session).
    - Demonstrasikan filter instan serta tombol export **Excel (.xlsx)**, **PDF**, dan **Print**.
11. **Audit Log (`/audit-logs`):**
    - Tunjukkan lencana **Append-only · Read-only** (tanpa tombol Edit/Hapus).
    - Filter berdasarkan Role (`Panitia` / `Admin`) atau Tipe Aktivitas, lalu klik **Detail** untuk melihat perbandingan `beforeValue` vs `afterValue`.

---

## 4. Memastikan Data Dummy Siap Sebelum Demo

Jalankan dari root proyek (hanya terhadap database `gensus-dev`; script otomatis menolak jika mengarah ke `gensus-prod`):

```bash
npm run db:migrate
npm run db:seed
```

---

## 5. Checklist Uji Akses Desktop & Mobile (Setelah Deploy)

- [ ] `GET https://<demo-url>/api/health` mengembalikan HTTP `200` dengan `"status": "ok"` dan `"database": { "status": "connected" }`.
- [ ] Login & Logout `admin` berhasil di browser Desktop (Chrome/Edge) melalui HTTPS (cookie `Secure` & `HttpOnly` aktif).
- [ ] Login `panitia1` di Smartphone (Android Chrome / iOS Safari): drawer mobile terbuka/tertutup mulus, tidak ada horizontal scroll pada halaman, dan halaman `/committees` serta `/audit-logs` mengarahkan kembali ke `/dashboard`.
- [ ] Scan QR kamera (HTTPS mengaktifkan `getUserMedia` di smartphone) dan fallback input token berfungsi normal.
- [ ] Export Excel & PDF pada `/recap` mengunduh file valid tanpa error.
