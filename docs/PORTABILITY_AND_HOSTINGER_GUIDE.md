# Portability Audit & Hostinger (Node.js) Migration Guide

Dokumen ini merangkum hasil audit ketergantungan **GENSUS Attendance System** terhadap Cloudflare Workers (PRD Bagian 2.6) serta panduan teknis jika di masa depan aplikasi dipindahkan ke infrastruktur milik klien menggunakan **Hostinger (Node.js) + Cloudflare DNS/Proxy**.

> **Status Saat Ini:** Aplikasi tetap berjalan di **Cloudflare Workers + Neon PostgreSQL**. Tidak ada migrasi hosting atau perubahan stack teknologi yang dilakukan pada Stage 10 — dokumen ini memastikan aplikasi tetap _portable_ dan siap dipindahkan dengan usaha minimal kapan pun dibutuhkan.

---

## 1. Hasil Audit Ketergantungan Cloudflare Workers

Seluruh business logic (`src/modules/*`), skema & migrasi database (`src/lib/db/schema/*`, `drizzle/*`), UI React (`src/routes/*`, `src/components/*`), dan autentikasi (`Better Auth` + WebCrypto PBKDF2) **100% bebas dari API proprietary Cloudflare**. Aplikasi **tidak menggunakan** Cloudflare D1, KV, R2, Durable Objects, Queues, maupun Workers AI.

Komponen yang menyentuh Cloudflare terisolasi rapi hanya pada **5 titik kecil**:

| #   | Lokasi File                                                 | Ketergantungan Cloudflare                                                             | Tingkat Dampak Migrasi ke Node.js                                                                                                                                                  |
| --- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `vite.config.ts`                                            | Plugin `@cloudflare/vite-plugin` (`cloudflare({ viteEnvironment: { name: "ssr" } })`) | **Rendah** — cukup ganti plugin build adapter ke Node.js (mis. Nitro/Node preset TanStack Start).                                                                                  |
| 2   | `cloudflare.config.ts` & `package.json`                     | Konfigurasi Worker (`cf` CLI, `wrangler`, binding `HYPERDRIVE` & secrets)             | **Rendah** — hanya dipakai saat deploy ke Cloudflare Workers; tidak diimpor oleh kode aplikasi runtime.                                                                            |
| 3   | `src/lib/env.server.ts` & `src/lib/cloudflare-workers.d.ts` | Dynamic `await import("cloudflare:workers")` untuk membaca binding Workers            | **Sangat Rendah (Sudah Portable)** — sudah dibungkus `try/catch` yang otomatis _fallback_ ke `process.env` pada Node.js.                                                           |
| 4   | `src/lib/db/index.ts`                                       | Membaca opsional `env.hyperdrive.connectionString` sebelum fallback ke `DATABASE_URL` | **Sangat Rendah (Sudah Portable)** — menggunakan driver standar `pg` (`drizzle-orm/node-postgres`). Tanpa Hyperdrive, otomatis terhubung ke PostgreSQL apa pun via `DATABASE_URL`. |
| 5   | `src/modules/auth-access/lib/better-auth.ts`                | `ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"]`                           | **Nol** — mendukung Cloudflare Proxy (`cf-connecting-ip`) maupun reverse proxy standar Hostinger/Nginx (`x-forwarded-for`).                                                        |

---

## 2. Bukti Portabilitas Komponen Inti

- **Server Entry (`src/server.ts` & `src/lib/security/headers.ts`):** Menggunakan Web Standard `Request` / `Response` murni (`@tanstack/react-start/server`). Berjalan identik di Cloudflare Workers maupun Node.js 22+.
- **Password Hashing (`src/modules/auth-access/lib/password.ts`):** Menggunakan standar WebCrypto `crypto.subtle` (PBKDF2-HMAC-SHA-256, 100.000 iterasi). Hash password yang dibuat di Cloudflare Workers **100% kompatibel** dan langsung dapat diverifikasi di Node.js 22+ tanpa reset password pengguna.
- **Database & ORM (`Drizzle ORM` + `pg`):** Menggunakan SQL standar PostgreSQL 16/17. Data dapat dipindahkan mulus antara Neon PostgreSQL, Hostinger VPS PostgreSQL, maupun managed PostgreSQL lain melalui `pg_dump` / `pg_restore`.
- **Export Laporan (`src/lib/export/monthly-recap-export.ts`):** Berjalan 100% di sisi browser klien (`write-excel-file` & `jspdf`), tidak bergantung pada filesystem server maupun runtime Workers.

---

## 3. Penyesuaian Jika Pindah ke Hostinger (Node.js) + Cloudflare

Jika suatu saat klien memutuskan memindahkan aplikasi dari Cloudflare Workers ke **Hostinger (VPS / Cloud Hosting dengan Node.js 22+)** sambil tetap memakai **Cloudflare sebagai DNS & Proxy SSL**, hanya 4 penyesuaian kecil berikut yang diperlukan:

### 3.1 Ganti Adapter Build di `vite.config.ts`

- Hapus plugin `cloudflare(...)` di `vite.config.ts` dan gunakan adapter server Node.js untuk TanStack Start (mis. `nitro` preset `node-server` atau server HTTP Node.js standar yang membungkus `src/server.ts`).
- `src/server.ts` tetap dipakai sehingga seluruh Security Headers (`applySecurityHeaders`) tetap aktif di Hostinger.

### 3.2 Optimasi Connection Pooling `pg.Pool` untuk Proses Long-Lived (Opsional, Disarankan)

- Di Cloudflare Workers (short-lived isolate), `src/lib/db/index.ts` membuat `new Pool(...)` per request lalu menutupnya di `finally` (`pool.end()`) agar tidak ada dangling socket.
- Di Node.js long-lived (Hostinger VPS dengan PM2/systemd), cukup ubah `createDb` di `src/lib/db/index.ts` (sekitar 15 baris) agar memakai satu **singleton `pg.Pool`** bersama (`max: 10`, `idleTimeoutMillis: 30_000`) dan `close` menjadi no-op. Seluruh modul domain (`src/modules/*`) tidak perlu diubah sama sekali karena hanya bergantung pada interface `Database`.

### 3.3 Konfigurasi Environment Variables di Hostinger

Pasang environment variables standar berikut (identik dengan `.env.prod.example`, tanpa perlu `CLOUDFLARE_PROD_HYPERDRIVE_ID`):

```env
NODE_ENV=production
APP_ENV=production
PORT=3000
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/gensus_prod?sslmode=require
DATABASE_URL_DIRECT=postgresql://USER:PASSWORD@HOST:5432/gensus_prod?sslmode=require
BETTER_AUTH_SECRET=<secret-minimal-32-karakter>
BETTER_AUTH_URL=https://domain-resmi-klien.org
```

- Jika PostgreSQL tetap di Neon: isi `DATABASE_URL` dengan Neon Pooled URL.
- Jika PostgreSQL dipindahkan ke VPS Hostinger: dump dari Neon (`pg_dump --format=custom`), restore ke PostgreSQL Hostinger (`pg_restore`), lalu arahkan `DATABASE_URL` ke PostgreSQL Hostinger.

### 3.4 Reverse Proxy, HTTPS & Cloudflare DNS

- Jalankan proses Node.js di balik **PM2** atau **systemd** dengan auto-restart dan health check ke `GET http://127.0.0.1:3000/api/health`.
- Jika memakai Nginx/LiteSpeed di Hostinger di belakang Cloudflare Proxy:
  - Teruskan header `Host`, `X-Forwarded-Proto: https`, `X-Forwarded-For`, dan `CF-Connecting-IP`.
  - Aktifkan mode SSL **Full (Strict)** di Cloudflare Dashboard agar cookie `Secure` Better Auth dan header `Strict-Transport-Security` bekerja optimal.
- _Catatan Penting:_ Hosting shared PHP biasa di Hostinger tidak menjalankan server Node.js SSR jangka panjang secara optimal; gunakan paket **Hostinger Node.js Web App** (Node 22+) atau **Hostinger VPS (KVM)** untuk performa dan stabilitas terbaik.

---

## 4. Ringkasan Estimasi Usaha Migrasi di Masa Depan

- **Perubahan Business Logic / Domain Modules:** `0 file`
- **Perubahan UI / React Components:** `0 file`
- **Perubahan Skema Database / Migrasi Drizzle:** `0 file`
- **Perubahan Adapter & Pool (Runtime Seam):** `2–3 file` (`vite.config.ts`, `src/lib/db/index.ts`, dan script start di `package.json`)
