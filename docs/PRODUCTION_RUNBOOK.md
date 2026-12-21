# GENSUS Attendance System — Production Runbook (Stage 10)

Dokumen ini menjadi acuan operasional untuk menyiapkan, meluncurkan (_cutover_), memantau, mencadangkan (_backup_), dan memulihkan (_rollback/restore_) **GENSUS Attendance System** di environment production sesuai Master PRD v2.0 Bagian 3.3, 3.4, 21, dan Stage 10.

> **Aturan Keras Isolasi Environment**
> - **Development / Demo:** Neon `gensus-dev` + Worker `gensus-attendance-dev` + Hyperdrive `d8897012e4734c35a821d3401a8390d2`.
> - **Production:** Neon `gensus-prod` + Worker `gensus-attendance-prod` + Hyperdrive production terpisah.
> - **Dilarang keras** menjalankan `npm run db:seed`, Vitest, atau Playwright E2E terhadap `gensus-prod`. Guard `assertNotProduction` akan memblokir proses seed jika `APP_ENV=production` atau URL mengarah ke `gensus-prod`.

---

## 1. Topologi & Paket Layanan Awal (PRD 3.4)

| Komponen           | Konfigurasi Awal Production                                                   | Catatan                                                           |
| ------------------ | ----------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Runtime Hosting    | Cloudflare Workers (**Free Tier**)                                            | Worker terpisah: `gensus-attendance-prod`                         |
| URL Awal           | `https://gensus-attendance-prod.muhamadnurfi.workers.dev`                     | Siap dipetakan ke custom domain kapan saja tanpa ubah kode        |
| Database           | Neon PostgreSQL (**Free Tier**, Project `gensus-prod`)                        | Disarankan region **Singapore (`ap-southeast-1`)**                |
| Connection Pooling | Cloudflare Hyperdrive (`gensus-prod-hyperdrive`, **Query Caching: Disabled**) | Opsional tapi sangat disarankan untuk latensi < 0.7 detik         |
| Session Lifetime   | 12 jam (`disableSessionRefresh: true`)                                        | Divalidasi server-side di PostgreSQL (`auth_sessions.expires_at`) |
| Security Headers   | `src/server.ts` + `src/lib/security/headers.ts`                               | OWASP baseline + `Permissions-Policy: camera=(self)`              |

---

## 2. Langkah Provisioning & Cutover Production (Jalankan Saat Siap Go-Live)

### Langkah 2.1 — Buat Database Neon `gensus-prod`

1. Buka Neon Console dan buat **Project baru terpisah** bernama `gensus-prod` di region **AWS Asia Pacific (Singapore) `ap-southeast-1`**.
2. Catat dua connection string PostgreSQL:
   - **Pooled URL** (`-pooler`) → untuk `DATABASE_URL` dan Cloudflare Hyperdrive.
   - **Direct URL** (tanpa `-pooler`) → untuk `DATABASE_URL_DIRECT` (khusus `drizzle-kit migrate` dan `db:bootstrap-admin`).

### Langkah 2.2 — Buat Hyperdrive Production (Terpisah dari Dev)

1. Buka **Cloudflare Dashboard → Storage & Databases → Hyperdrive → Create configuration**.
2. Isi:
   - Name: `gensus-prod-hyperdrive`
   - Connection String: **Direct / Pooled Neon `gensus-prod` URL**
   - **Query Caching:** **Disabled** (wajib nonaktif agar update kehadiran real-time Panitia langsung terbaca lintas perangkat).
3. Salin **Hyperdrive Config ID** yang dihasilkan.

### Langkah 2.3 — Siapkan File `.prod-secrets` Lokal (Gitignored)

1. Salin template `.env.prod.example` menjadi `.prod-secrets` di root project (sudah terdaftar di `.gitignore` — **jangan pernah commit file ini**):

   ```powershell
   Copy-Item .env.prod.example .prod-secrets
   ```
2. Generate `BETTER_AUTH_SECRET` acak minimal 32 byte (64 karakter hex):

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```
3. Isi `.prod-secrets` dengan kredensial **Neon `gensus-prod`** dan `BETTER_AUTH_URL=https://gensus-attendance-prod.muhamadnurfi.workers.dev`.

### Langkah 2.4 — Jalankan Migrasi Skema ke `gensus-prod`

```powershell
npm run db:migrate:prod
```
Pastikan seluruh file di folder `drizzle/` (termasuk `0000_hot_captain_cross.sql` dan `0001_harsh_exodus.sql`) tereksekusi bersih tanpa error.

### Langkah 2.5 — Bootstrap Akun Admin Pertama (Satu Kali)

Karena pendaftaran publik Admin dimatikan (PRD 7.3) dan `db:seed` diblokir di production, buat akun Admin pertama menggunakan script khusus:

1. Set sementara variabel `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_USERNAME`, dan `BOOTSTRAP_ADMIN_PASSWORD` (minimal 12 karakter: huruf besar, huruf kecil, angka, simbol) di `.prod-secrets` atau sesi shell.
2. Jalankan:

   ```powershell
   npm run db:bootstrap-admin
   ```
3. Script bersifat **idempotent & anti-hijack**: jika sudah ada Admin aktif di database, script otomatis menolak menimpa atau membuat ulang Admin.
4. **WAJIB:** Segera hapus `BOOTSTRAP_ADMIN_*` (terutama `BOOTSTRAP_ADMIN_PASSWORD`) dari `.prod-secrets` dan riwayat shell setelah Admin berhasil dibuat.

### Langkah 2.6 — Build & Deploy Production Worker

```powershell
$env:CLOUDFLARE_PROD_HYPERDRIVE_ID = "<ID_HYPERDRIVE_PROD_ANDA>"
npm run build:prod
npx cf deploy --prebuilt --secrets-file .prod-secrets
```
_(Untuk rilis berikutnya melalui GitHub Actions, gunakan workflow manual `.github/workflows/deploy-prod.yml` dengan mengisi GitHub Environment `production` secrets: `DATABASE_URL_DIRECT`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, dan variable `CLOUDFLARE_PROD_HYPERDRIVE_ID`.)_

### Langkah 2.7 — Verifikasi Pasca-Rilis

1. Cek health endpoint:

   ```powershell
   curl.exe -sS https://gensus-attendance-prod.muhamadnurfi.workers.dev/api/health
   ```

   Harus mengembalikan `{"status":"ok","env":"production","database":{"status":"connected","source":"hyperdrive"}}`.
2. Cek HTTP Security Headers:

   ```powershell
   curl.exe -sS -I https://gensus-attendance-prod.muhamadnurfi.workers.dev/login
   ```

   Pastikan header berikut hadir:
   - `x-content-type-options: nosniff`
   - `x-frame-options: DENY`
   - `referrer-policy: strict-origin-when-cross-origin`
   - `permissions-policy: camera=(self), microphone=(), geolocation=()`
   - `strict-transport-security: max-age=31536000; includeSubDomains`
3. Uji login Admin di browser desktop & HP, uji akses kamera pada **Scan QR**, dan pastikan data production **kosong dari data dummy development**.

---

## 3. Strategi Penambahan Custom Domain di Masa Depan

Arsitektur GENSUS sudah memisahkan URL autentikasi melalui environment variable `BETTER_AUTH_URL` sehingga penambahan custom domain (mis. `absensi.domainanda.org`) **tidak memerlukan perubahan kode aplikasi**:

1. Pastikan domain sudah aktif di Cloudflare DNS.
2. Di **Cloudflare Dashboard → Workers & Pages → `gensus-attendance-prod` → Settings → Domains & Routes → Add Custom Domain**, tambahkan domain resmi (Cloudflare otomatis menerbitkan sertifikat SSL/TLS).
3. Perbarui secret `BETTER_AUTH_URL` di Worker `gensus-attendance-prod` menjadi `https://absensi.domainanda.org` (melalui `.prod-secrets` + `npx cf deploy` atau Dashboard Secrets).
4. Minta Admin & Panitia login ulang melalui domain baru agar cookie sesi diterbitkan untuk origin baru.

---

## 4. Backup, Uji Restore & Monitoring (PRD 21)

### 4.1 Backup Database Neon `gensus-prod`

- **Otomatis (Built-in Neon):** Neon menyediakan _Point-in-Time Recovery (PITR)_ / _History Retention_ (24 jam pada Neon Free; hingga 7–30 hari pada paket berbayar).
- **Backup Logis Berkala (Disarankan Mingguan/Bulanan):** Jalankan `pg_dump` terkompresi dari komputer Admin menggunakan `DATABASE_URL_DIRECT` dan simpan di penyimpanan aman terenkripsi (bukan di repo Git!):

  ```bash
  pg_dump "$DATABASE_URL_DIRECT" --format=custom --no-owner --no-acl -f "gensus-prod-$(date +%F).dump"
  ```

### 4.2 Restore Drill (Uji Pemulihan Berkala)

- **Jangan pernah** menguji restore langsung ke `gensus-prod` yang sedang berjalan.
- Buat **Neon Branch sementara** (mis. `restore-drill-YYYYMMDD`) di Neon Console, jalankan `pg_restore` atau pulihkan branch dari timestamp PITR, lalu verifikasi jumlah baris `participants`, `sessions`, `attendance`, dan `audit_logs`. Hapus branch drill setelah selesai.

### 4.3 Monitoring & Alerting

- **Cloudflare Workers Observability:** Sudah aktif (`observability: { enabled: true }` di `cloudflare.config.ts`). Pantau error rate, CPU time, dan log runtime di Cloudflare Dashboard.
- **Uptime Monitoring Gratis:** Daftarkan `GET https://gensus-attendance-prod.muhamadnurfi.workers.dev/api/health` pada layanan gratis (mis. UptimeRobot / Better Stack Free) dengan interval 5 menit dan alert email/Telegram jika status HTTP ≠ `200`.

---

## 5. Prosedur Rollback Cepat

1. **Rollback Worker (detik-an):**

   ```powershell
   npx cf workers versions list
   npx cf workers versions deploy <VERSION_ID_SEBELUMNYA>
   ```

   Atau melalui **Cloudflare Dashboard → `gensus-attendance-prod` → Deployments → Rollback**.
2. **Aturan Migrasi Database:** Selalu gunakan migrasi yang _backward-compatible_ (tambah kolom dengan `DEFAULT` atau nullable terlebih dahulu sebelum menghapus kolom lama) agar rollback Worker ke versi sebelumnya tetap kompatibel dengan skema PostgreSQL.

---

## 6. Keterbatasan Free Tier & Pemicu Upgrade (PRD 3.4)

| Layanan                     | Batas Free Tier                                                                    | Pemicu Upgrade ke Berbayar                                                                                                                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cloudflare Workers Free** | 100.000 request/hari; **10 ms CPU time/request** (I/O jaringan tidak dihitung CPU) | Mulai muncul HTTP `1102` (CPU time exceeded) saat trafik puncak, atau request harian mendekati 80.000/hari, atau saat sudah ada pelanggan berlangganan → Upgrade ke **Workers Paid (\$5/bln)**. |
| **Neon PostgreSQL Free**    | 0,5 GB storage, 100 CU-hours/bln, PITR 24 jam, auto-suspend saat idle              | Storage mendekati 400 MB, jam aktif bulanan mendekati batas, butuh retensi PITR ≥ 7 hari, atau butuh zero cold-start → Upgrade ke **Neon Launch**.                                              |

_Catatan:_ Export Excel & PDF sudah dijalankan 100% di browser klien (0 ms CPU Workers), dan `PBKDF2_ITERATIONS` dibatasi pada 100.000 iterasi (ADR 0002) agar tetap nyaman di bawah batas 10 ms CPU Workers Free.

---

## 7. Security Pre-Launch Checklist (PRD Bagian 21)

- [ ] `APP_ENV` production bernilai `"production"` (bukan `"development"`).
- [ ] `DATABASE_URL` & `HYPERDRIVE` production menunjuk ke `gensus-prod` (terpisah total dari `gensus-dev`).
- [ ] `BETTER_AUTH_SECRET` production unik, acak ≥ 32 karakter, berbeda dari dev, dan tidak pernah masuk Git.
- [ ] `BOOTSTRAP_ADMIN_PASSWORD` sudah dihapus dari `.prod-secrets` setelah bootstrap selesai.
- [ ] Pendaftaran publik (`/api/auth/sign-up/email`) ditolak (HTTP 4xx).
- [ ] Sesi login dibatasi maksimal 12 jam dan tervalidasi server-side di PostgreSQL.
- [ ] Seluruh header keamanan OWASP + `Permissions-Policy: camera=(self)` aktif di respons HTTPS.
- [ ] `npm run check` (Biome + TypeScript + Dependency Cruiser + seluruh Vitest) dan Playwright E2E lulus 100%.
- [ ] Uptime monitor `/api/health` dan jadwal backup `pg_dump` sudah disiapkan.

---

## 8. Referensi Terkait

- [PORTABILITY_AND_HOSTINGER_GUIDE.md](./PORTABILITY_AND_HOSTINGER_GUIDE.md) — Audit ketergantungan Cloudflare Workers & panduan migrasi ke Hostinger (Node.js) di masa depan.
- [USER_GUIDE.md](./USER_GUIDE.md) — Panduan penggunaan harian aplikasi untuk Admin dan Panitia.
- [DEPLOYMENT.md](./DEPLOYMENT.md) — Referensi teknis konfigurasi Worker & Hyperdrive.
