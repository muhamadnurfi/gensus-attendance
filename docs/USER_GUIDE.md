# Panduan Pengguna — GENSUS Attendance System

Panduan operasional harian untuk **Admin** dan **Panitia** dalam menggunakan aplikasi **GENSUS Attendance System** (_Track Attendance. Manage Sessions. Understand Participation._) melalui desktop maupun smartphone.

---

## 1. Masuk, Sesi Login, dan Keluar

1. Buka alamat aplikasi GENSUS di browser (Chrome, Safari, atau Edge).
2. Masukkan **Email** atau **Username** beserta **Password** akun Anda, lalu klik **Masuk**.
3. Gunakan ikon mata di sisi kanan kolom password jika perlu memeriksa ketikan password.
4. **Batas Waktu Sesi (12 Jam):** Demi keamanan data peserta, sesi login berlaku maksimal **12 jam**. Setelah 12 jam berakhir, aplikasi akan meminta Anda masuk kembali secara otomatis.
5. Klik tombol **Keluar** di bagian bawah sidebar saat selesai menggunakan aplikasi, terutama pada perangkat bersama.

> **Catatan:** Peserta (_Participant_) tidak memiliki akun login. Seluruh pencatatan dilakukan oleh Admin dan Panitia.

---

## 2. Perbedaan Hak Akses (Admin vs Panitia)

| Fitur / Aksi                                             | Admin |    Panitia     |
| -------------------------------------------------------- | :---: | :------------: |
| Dashboard sesuai role                                    |  Ya   |       Ya       |
| Melihat daftar & detail Participant                      |  Ya   | Ya (Read-only) |
| Tambah / Edit / Aktif-Nonaktifkan / Hapus Participant    |  Ya   |     Tidak      |
| Regenerasi QR Token Participant                          |  Ya   |     Tidak      |
| Kelola akun Committee (Panitia)                          |  Ya   |     Tidak      |
| Buat, Mulai, dan Selesaikan Session                      |  Ya   |       Ya       |
| Batalkan atau Hapus Session                              |  Ya   |     Tidak      |
| Catat & ubah Attendance saat Session **Berlangsung**     |  Ya   |       Ya       |
| Ubah Attendance saat Session **Terjadwal** / **Selesai** |  Ya   |     Tidak      |
| Closing Roll Call saat Session **Berlangsung**           |  Ya   |       Ya       |
| Koreksi historis Closing Roll Call setelah **Selesai**   |  Ya   |     Tidak      |
| Session History & Monthly Recap (Excel/PDF/Print)        |  Ya   |       Ya       |
| Audit Log (Read-only)                                    |  Ya   |     Tidak      |

---

## 3. Panduan Operasional Panitia

### 3.1 Membuat dan Memulai Session

1. Buka menu **Sessions** → klik **Buat Session**.
2. Isi **Nama Session**, **Tanggal Session**, serta **Waktu Mulai** dan **Waktu Selesai** dalam format **24 jam (`00.00` hingga `24.00 WIB`)**.
3. Saat Session dibuat, seluruh Participant berstatus **Aktif** otomatis terdaftar dengan status awal **Absent** dan Closing Roll Call **Belum Dikonfirmasi**.
4. Klik **Detail** pada Session tersebut, lalu klik **Mulai Session** agar status berubah dari **Terjadwal** menjadi **Berlangsung**.

### 3.2 Mencatat Kehadiran via QR Code

1. Pada halaman Detail Session yang sedang **Berlangsung**, klik **Scan QR**.
2. Izinkan akses kamera browser saat diminta.
3. Arahkan kamera ke Kartu QR peserta. Status peserta otomatis berubah menjadi **Present** dengan notifikasi konfirmasi.
4. Jika kamera perangkat tidak tersedia, gunakan kolom **Input Token QR manual** di dalam dialog Scan QR.
5. Sistem otomatis menolak:
   - QR Token yang tidak valid atau sudah diregenerasi (token lama).
   - Pemindaian ganda pada peserta yang sudah tercatat **Present**.
   - Pemindaian pada Session yang belum dimulai, sudah selesai, atau dibatalkan.

### 3.3 Mencatat Kehadiran Manual

1. Di tab **Manual Attendance**, cari peserta menggunakan ID (mis. `GNS-01`) atau nama, atau filter berdasarkan status kehadiran.
2. Ubah dropdown **Attendance Status** ke `Present`, `Sick`, `Excused`, atau `Absent`.
3. Perubahan tersimpan langsung ke PostgreSQL dan tersinkronisasi ke perangkat Panitia/Admin lain secara otomatis.

### 3.4 Menjalankan Closing Roll Call (_Stayed Until the End_)

Closing Roll Call memastikan peserta berstatus **Present** mengikuti pengajian hingga akhir:

1. Buka tab **Closing Roll Call** (hanya menampilkan peserta **Present**).
2. Untuk setiap peserta, pilih status konfirmasi:
   - **Sampai Selesai** — Peserta mengikuti pengajian hingga akhir.
   - **Pulang Awal** — Peserta pulang lebih awal (**tetap berstatus Present**, tidak menjadi Absent).
   - **Belum Dikonfirmasi** — Status awal sebelum dikonfirmasi (gunakan tombol **Reset** jika perlu mengembalikan).
3. Indikator di bagian atas menunjukkan jumlah peserta yang belum dikonfirmasi hingga berstatus **Closing Roll Call Selesai**.

### 3.5 Menyelesaikan Session

Setelah pencatatan kehadiran dan Closing Roll Call selesai, klik **Selesaikan Session** dan konfirmasi. Status berubah menjadi **Selesai** dan otomatis masuk ke **Session History** serta perhitungan **Monthly Recap**.

---

## 4. Panduan Khusus Admin

### 4.1 Mengelola Participant, Batch, & Kartu QR

1. Buka menu **Participants** → klik **Tambah Participant**.
2. Isi **Nama Lengkap**, **Batch** (default `Batch 1`, dapat diubah misalnya `Batch 2`, `Batch 3`), **Kelompok**, dan **Desa**.
3. **ID Participant** dapat dikosongkan agar sistem membuat ID berurutan otomatis (`GNS-01`, `GNS-02`, …, `GNS-10`, …, `GNS-100`).
4. Gunakan filter **Batch**, **Kelompok**, **Desa**, dan **Status** untuk menyaring daftar peserta.
5. Klik ikon **QR Code** pada baris peserta untuk pratinjau, klik **Cetak Kartu QR** untuk mencetak kartu peserta, atau **Regenerasi Token** jika kartu hilang/bocor (token lama langsung tidak berlaku).
6. Participant yang sudah tidak mengikuti pengajian sebaiknya **dinonaktifkan** (bukan dihapus) agar riwayat kehadiran historis tetap terjaga.

### 4.2 Mengelola Akun Committee (Panitia)

1. Buka menu **Committee** → klik **Tambah Akun** untuk membuat akun Panitia/Admin baru.
2. Gunakan tombol **Nonaktifkan** untuk langsung mencabut akses login akun yang tidak lagi bertugas.
3. Gunakan tombol **Reset Password** jika Panitia lupa password.

### 4.3 Session History, Monthly Recap, & Export

1. **Session History:** Menampilkan seluruh Session berstatus **Selesai** dengan filter nama, rentang tanggal, dan urutan.
2. **Monthly Recap:** Pilih **Bulan** dan **Tahun**, lalu filter berdasarkan Participant, Kelompok, Desa, atau status.
   - Rumus **Attendance Rate:** `Jumlah Present / Jumlah Session Terlaksana × 100%` (Session Dibatalkan tidak dihitung; tampil `N/A` jika belum ada Session selesai).
   - Gunakan tombol **Export Excel**, **Export PDF**, atau **Print** untuk mengunduh/mencetak laporan langsung dari browser.

### 4.4 Audit Log

Buka menu **Audit Log** untuk meninjau riwayat perubahan data penting (Participant, Committee, Session, Attendance, Login/Logout). Audit Log bersifat permanen (_append-only_ dan _read-only_) dan tidak dapat diedit maupun dihapus.

---

## 5. Pemecahan Masalah Umum

- **Kamera QR tidak terbuka di HP:** Pastikan alamat situs dibuka melalui `https://`, lalu periksa izin kamera browser (Settings → Site Settings → Camera → Allow). Jika tetap terkendala, gunakan **Manual Attendance** atau input token manual.
- **Muncul pesan akun nonaktif saat login:** Hubungi Admin untuk memeriksa status akun di menu **Committee**.
- **Diminta login ulang di tengah hari:** Sesi login otomatis berakhir setelah 12 jam demi keamanan; cukup login kembali dan lanjutkan pekerjaan (data yang sudah tersimpan tetap aman di database).
- **Data di HP Panitia lain belum terlihat:** Tunggu beberapa detik (sinkronisasi otomatis berjalan tiap 4–6 detik) atau tekan tombol **Segarkan** di kanan atas halaman Detail Session.
