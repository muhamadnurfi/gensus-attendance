# GENSUS Attendance System

Manajemen kehadiran peserta kegiatan pengajian Generus Siap Untuk Sabilillah (GENSUS) untuk Admin dan Panitia, mencakup pengelolaan peserta, sesi pengajian, pencatatan kehadiran, rekapitulasi, dan audit log.

## Language

### Aktor

**Admin**:
Pengguna dengan kewenangan penuh atas **Participant**, **Committee**, **Session**, **Attendance**, laporan, dan **Audit Log**.
_Avoid_: Superadmin, owner

**Committee**:
Petugas operasional (**Panitia**) yang membuat, memulai, dan menyelesaikan **Session**, serta mencatat **Attendance** dan **Closing Roll Call** selama **Session** berstatus Berlangsung.
_Avoid_: Staff, operator, moderator

**Participant**:
Peserta kegiatan pengajian GENSUS yang kehadirannya dicatat oleh sistem dan tidak memiliki akun login.
_Avoid_: User, member, siswa

**Inactive Participant**:
**Participant** berstatus Nonaktif yang tidak otomatis didaftarkan ke **Session** baru, tetapi seluruh riwayat **Attendance** historisnya tetap dipertahankan.
_Avoid_: Deleted participant, archived user

### Kegiatan & Kehadiran

**Session**:
Satu kegiatan pengajian GENSUS pada tanggal tertentu dengan waktu mulai, waktu selesai, dan siklus hidup Terjadwal, Berlangsung, Selesai, atau Dibatalkan.
_Avoid_: Event, schedule, meeting, login session

**Attendance Status**:
Status kehadiran satu **Participant** pada satu **Session**, bernilai `Present`, `Sick`, `Excused`, atau `Absent`.
_Avoid_: Check-in state, presence

**Stayed Until the End**:
Penanda nullable boolean (`TRUE`, `FALSE`, `NULL`) pada **Attendance Status** `Present` yang menyatakan apakah **Participant** dikonfirmasi mengikuti **Session** hingga selesai.
_Avoid_: Full attendance, completed flag

**Closing Roll Call**:
Proses konfirmasi akhir pada **Session** untuk menentukan nilai **Stayed Until the End** bagi setiap **Participant** yang berstatus `Present`.
_Avoid_: Checkout, final scan

**QR Token**:
Token unik milik satu **Participant** yang divalidasi backend untuk pencatatan kehadiran dan dapat diregenerasi (menginvalidasi token lama).
_Avoid_: QR ID, barcode

### Laporan & Akuntabilitas

**Attendance Rate**:
Persentase kehadiran **Participant** dengan rumus `Jumlah Present / Jumlah Session Terlaksana × 100%` (menampilkan `N/A` jika jumlah **Session** terlaksana adalah nol, dan mengabaikan **Session** Dibatalkan atau belum Selesai).
_Avoid_: Presence score, participation ratio

**Audit Log**:
Catatan permanen bersifat append-only yang dibuat di server untuk setiap mutasi penting dan peristiwa autentikasi sistem.
_Avoid_: Activity feed, history log
