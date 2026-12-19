# PRODUCT REQUIREMENTS DOCUMENT (PRD)

# GENSUS Attendance System

**Tagline:** Track Attendance. Manage Sessions. Understand Participation.

**Dokumen:** Master PRD / Development Reference

**Versi:** 2.0 — Technology Migration & Product Development

**Tanggal:** 19 Desember 2026

**Status:** Approved Master Reference — Active Development

---

## 1. Product Overview

### 1.1 Deskripsi Produk

GENSUS Attendance System merupakan aplikasi web untuk mendigitalkan dan menyederhanakan pengelolaan kehadiran kegiatan pengajian Generus Siap Untuk Sabilillah (GENSUS).

Aplikasi membantu Admin dan Panitia mengelola data peserta, sesi pengajian, pencatatan kehadiran, serta laporan kehadiran secara terstruktur.

GENSUS dirancang untuk mengurangi kesalahan pencatatan manual, menjaga konsistensi data, serta menyediakan informasi partisipasi peserta yang dapat dipertanggungjawabkan.

### 1.2 Tujuan Produk

- Mengelola master data peserta secara terpusat.
- Mempermudah pencatatan kehadiran menggunakan QR Code dan input manual.
- Mengelola sesi pengajian dengan lifecycle yang jelas.
- Mendukung penggunaan aplikasi melalui desktop dan perangkat mobile.
- Menerapkan Role-Based Access Control (RBAC).
- Menyediakan riwayat kehadiran dan rekapitulasi bulanan.
- Mencatat perubahan data penting melalui Audit Log.
- Menjaga integritas data melalui validasi backend dan database.
- Menjadi fondasi aplikasi yang dapat dikembangkan dan dipasarkan sebagai layanan berlangganan organisasi.

### 1.3 Target Pengguna

- **Admin:** Pengelola utama aplikasi yang memiliki wewenang penuh atas data peserta, panitia, sesi, attendance, laporan, dan Audit Log.
- **Panitia (Committee):** Petugas operasional yang membantu mengelola sesi dan mencatat kehadiran peserta.
- **Participant:** Peserta kegiatan GENSUS yang datanya dikelola oleh sistem. Participant tidak memiliki akun login.

### 1.4 Target Produk

- **Tahap awal:** Menyelesaikan aplikasi untuk kebutuhan organisasi pertama, stabil dan dapat digunakan, mendukung demo calon pelanggan, dan meminimalkan biaya pengembangan/operasional.
- **Tahap berikutnya:** Menjadikan GENSUS produk berlangganan, mendukung deployment organisasi lain, serta pengelolaan organisasi dan isolasi data bila diperlukan.

---

## 2. Technology Stack & Portability

- **Frontend:** React, TypeScript, TanStack Start, Tailwind CSS, shadcn/ui.
- **Backend:** TanStack Start Server Functions / Server Routes, Cloudflare Workers, Better Auth, Drizzle ORM.
- **Database:** Neon PostgreSQL + Drizzle ORM + Drizzle migrations.
- **Hosting:** Cloudflare Workers (Free untuk development & demo awal; Paid saat kapasitas/pelanggan membutuhkan).
- **Development Tools:** Bun, Biome, Vitest, Playwright, Git & GitHub.
- **Portability:** Business logic dan database schema dipisahkan dari fitur proprietary Cloudflare agar mudah dipindahkan ke provider/VPS lain.

---

## 3. Environment Strategy

- **Development:** Implementasi fitur, pengujian, debugging, dummy data. Menggunakan Neon database khusus development (`gensus-dev`).
- **Demo:** Demonstrasi kepada calon pelanggan menggunakan dummy data atau data berizin. Tidak boleh menggunakan data production tanpa izin.
- **Production:** Operasional organisasi menggunakan database (`gensus-prod`) dan environment variables terpisah, backup terencana, tidak digunakan untuk testing.

---

## 4. Scope of Application

### 4.1 Fitur Utama

1. Authentication dan User Session.
2. Dashboard Admin dan Panitia.
3. Participant Management.
4. Committee Management.
5. Session Management.
6. Attendance Management.
7. QR Code Attendance.
8. Manual Attendance.
9. Closing Roll Call.
10. Stayed Until the End.
11. Session Detail.
12. Session History.
13. Monthly Recap.
14. Attendance Rate.
15. Audit Log.
16. Reporting dan Export (Excel, PDF, Print).
17. Cross-device data synchronization.
18. Responsive Web Application.

### 4.2 Out of Scope pada Versi Awal

Akun login Participant, native Android/iOS app, payment gateway, subscription billing system, WhatsApp automation, predictive analytics, AI attendance prediction, multi-organization management UI, tenant self-service registration.

---

## 5. Domain Rules & Terminology

Lihat [GLOSSARY.md](../GLOSSARY.md) untuk definisi kanonik seluruh istilah domain (`Participant`, `Committee`, `Admin`, `Session`, `Attendance Status`, `Stayed Until the End`, `Closing Roll Call`, `Inactive Participant`, `Attendance Rate`).

- **Attendance Status:** `Present`, `Sick`, `Excused`, `Absent`.
- **Stayed Until the End:** Nullable boolean (`TRUE` = dikonfirmasi mengikuti sampai akhir, `FALSE` = dikonfirmasi tidak mengikuti sampai akhir, `NULL` = belum dikonfirmasi). Hanya aktif jika `Present`; berubah ke `Sick`/`Excused`/`Absent` mereset ke `NULL`. Participant yang pulang lebih awal tetap berstatus `Present`.
- **Attendance Rate:** `Jumlah Present / Jumlah Session Terlaksana × 100%`. `Sick`, `Excused`, dan `Absent` masuk sebagai pembagi. `Session Dibatalkan` dan `Session` belum selesai tidak dihitung. Jika tidak ada Session terlaksana, tampilkan `N/A`.

---

## 6. User Roles & RBAC

- **Admin:** Akses penuh seluruh fitur (Dashboard, Participant CRUD & QR regenerate, Committee CRUD & aktivasi/nonaktif & reset kredensial, Session CRUD/Start/Complete/Cancel/Delete, Attendance pada `Terjadwal`/`Berlangsung`/`Selesai`, Closing Roll Call & koreksi historis, History, Monthly Recap, Export Report, Audit Log).
- **Panitia:** Login/Logout, Dashboard Panitia, lihat Participant, lihat/buat/mulai/selesaikan Session, lihat Detail Session, catat & ubah Attendance ketika `Berlangsung`, ubah Stayed Until the End & Closing Roll Call ketika `Berlangsung`, lihat ringkasan & data historis read-only. **Dilarang:** kelola Participant, kelola Committee, batalkan/hapus Session, ubah Attendance pada `Terjadwal`/`Selesai`, akses Audit Log, ubah pengaturan sistem.
- **Aturan Otorisasi:** Seluruh RBAC wajib ditegakkan di backend berdasarkan session autentikasi valid.

---

## 7. Authentication & Security Rules

- Login dengan Email atau Username + Password menggunakan Better Auth.
- Tidak ada pendaftaran Admin publik; Admin mengontrol pembuatan akun Committee.
- Password tidak disimpan plaintext dan hash tidak pernah dikirim ke frontend.
- User nonaktif tidak dapat login; logout menginvalidasi session server-side.
- Secret hanya di environment variables (tidak pernah di source code).

---

## 8. Functional Specifications Summary

- **Dashboard Admin:** Total Participant, Total Participant Aktif, Total Committee, Total Session, Total Present/Sick/Excused/Absent periode berjalan, Attendance Rate, Session terakhir/berikutnya/berlangsung, aktivitas terbaru, grafik kehadiran bulanan.
- **Dashboard Panitia:** Informasi Session aktif (tanggal & waktu), total terdaftar/Present/Sick/Excused/Absent, Attendance Rate sementara, aktivitas terbaru, Quick Actions (Scan QR, Manual Attendance, Participant List, Closing Roll Call).
- **Participant Management:** Field `id`, `participantId` (unique), `fullName`, `group`, `village`, `qrToken` (unique & regenerable; token lama langsung invalid), `status` (`active`/`inactive`), `createdAt`, `updatedAt`. Search ID/Nama, filter Kelompok/Desa/Status, detail & attendance history, QR preview/print/regenerate. Participant Nonaktif tidak masuk Session baru namun tetap mempertahankan riwayat historis dan tidak dihapus permanen bila memiliki relasi historis.
- **Committee Management:** Field `id`, `fullName`, `email`, `username`, `role`, `accountStatus`, `createdAt`, `updatedAt`. CRUD, aktivasi/nonaktif, reset kredensial, semua mutasi tercatat di Audit Log.
- **Session Management:** Field `id`, `sessionName`, `sessionDate`, `startTime`, `endTime`, `status` (`Terjadwal`, `Berlangsung`, `Selesai`, `Dibatalkan`), `createdBy`, `createdAt`, `updatedAt`.
  - Lifecycle: `Terjadwal → Berlangsung → Selesai`; pembatalan `Terjadwal → Dibatalkan` atau `Berlangsung → Dibatalkan`; `Selesai` tidak dapat dibatalkan/dihapus lewat alur biasa.
  - Creation: Otomatis mendaftarkan semua Participant Aktif ke `session_participants` dan membuat record `attendance` awal berstatus `Absent` (`stayedUntilEnd = NULL`) dalam transaksi.
  - Deletion: Hanya `Terjadwal` (tanpa data historis yang harus dipertahankan) atau `Dibatalkan` oleh Admin, tercatat di Audit Log.
- **Attendance & Closing Roll Call:** QR Attendance (validasi `qrToken`, eligibility, keterdaftaran di Session, status `Berlangsung`, anti-duplikat), Manual Attendance, unique constraint `(sessionId, participantId)`, Closing Roll Call menampilkan peserta `Present` beserta status konfirmasi & progres.
- **Session History & Monthly Recap:** Session History menampilkan Session `Selesai` (search, filter tanggal, sort, pagination). Monthly Recap mendukung filter Bulan, Tahun, Participant, Kelompok, Desa, Attendance Status, serta Export **Excel, PDF, dan Print**.
- **Audit Log:** Append-only, read-only di UI, khusus Admin, dibuat server-side untuk seluruh 22 aktivitas:
  - Participant: `PARTICIPANT_CREATE`, `PARTICIPANT_UPDATE`, `PARTICIPANT_DEACTIVATE`, `PARTICIPANT_ACTIVATE`, `PARTICIPANT_DELETE`, `PARTICIPANT_QR_REGENERATE`
  - Committee: `COMMITTEE_CREATE`, `COMMITTEE_UPDATE`, `COMMITTEE_ACTIVATE`, `COMMITTEE_DEACTIVATE`
  - Session: `SESSION_CREATE`, `SESSION_UPDATE`, `SESSION_STATUS`, `SESSION_CANCEL`, `SESSION_DELETE`
  - Attendance: `ATTENDANCE_CREATE`, `ATTENDANCE_STATUS`, `ATTENDANCE_UPDATE`, `ATTENDANCE_STAYED`
  - Authentication: `LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGOUT`

---

## 9. Development Roadmap (10 Stages)

1. **Stage 1:** Project Setup & Architecture
2. **Stage 2:** Database Design
3. **Stage 3:** Authentication & Authorization
4. **Stage 4:** Core Management
5. **Stage 5:** Attendance & Closing Roll Call
6. **Stage 6:** History & Reporting
7. **Stage 7:** Audit Log
8. **Stage 8:** QA & Security
9. **Stage 9:** Demo Deployment
10. **Stage 10:** Production Readiness
