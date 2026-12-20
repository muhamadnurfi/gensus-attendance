# GENSUS Attendance System — Demo Deployment Guide (Cloudflare Workers Free)

Panduan ini menjelaskan cara mendeploy environment **Demo / Development** (`gensus-attendance-dev`) ke **Cloudflare Workers Free** (\$0/bulan) dengan database **Neon PostgreSQL (`gensus-dev`)**.

---

## 1. Status Kesiapan Free Tier

| Komponen                           | Kebutuhan GENSUS Demo                            | Batas Free Tier                  | Status               |
| ---------------------------------- | ------------------------------------------------ | -------------------------------- | -------------------- |
| **Cloudflare Workers**             | Bundle Worker terkompresi **~1.19 MiB gzip**     | 3 MiB gzipped                    | Aman (40% kapasitas) |
| **Cloudflare Workers CPU**         | WebCrypto PBKDF2 100k iterasi + 1 SQL auth query | 10 ms CPU/request (Free)         | Aman (ADR 0002)      |
| **Neon PostgreSQL (`gensus-dev`)** | Schema relasional + data dummy                   | 0.5 GB storage, 100 CU-hours/bln | Aman                 |
| **Export Excel / PDF**             | Diproses penuh di browser client                 | 0 ms CPU Workers                 | Aman                 |

---

## 2. Prasyarat

1. Akun **Cloudflare** (paket Free sudah cukup — tidak perlu kartu kredit untuk Workers Free).
2. Database **Neon PostgreSQL** khusus development (`gensus-dev`) yang sudah dimigrasi & di-seed:

   ```bash
   npm run db:migrate
   npm run db:seed
   ```
3. Secret yang dibutuhkan (siapkan dari Neon Console & generator acak minimal 32 karakter):
   - `DATABASE_URL` — **Pooled** connection string dari Neon `gensus-dev` (mengandung `-pooler` dan `?sslmode=require`).
   - `BETTER_AUTH_SECRET` — string acak minimal 32 karakter (misalnya dari `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
   - `BETTER_AUTH_URL` — URL publik Worker demo, misalnya `https://gensus-attendance-dev.<subdomain>.workers.dev`.

---

## 3. Langkah Deploy Demo dari Lokal (CLI `cf`)

Proyek ini menggunakan `@cloudflare/vite-plugin@2.2.0` + [cloudflare.config.ts](../cloudflare.config.ts) yang menghasilkan output `.cloudflare/output/v1/` dan dideploy melalui **Cloudflare CLI (`cf`)**.

### Langkah 1 — Login ke Akun Cloudflare

```bash
npx cf auth login
```
Browser akan terbuka untuk otorisasi OAuth ke akun Cloudflare Anda.

### Langkah 2 — Uji Dry-Run Build & Bundle (Opsional)

```bash
npm run build:dev
npx cf deploy --prebuilt --dry-run
```
Pastikan output menampilkan Worker `gensus-attendance-dev` dengan `env.APP_ENV ("development")`.

### Langkah 3 — Deploy Awal untuk Mendapatkan URL `workers.dev`

```bash
npm run deploy:dev
```
Catat URL publik yang dicetak oleh CLI (contoh: `https://gensus-attendance-dev.<subdomain>.workers.dev`).

### Langkah 4 — Set 3 Secrets pada Worker `gensus-attendance-dev`

Set secret melalui CLI `cf` (atau melalui **Cloudflare Dashboard → Workers & Pages → `gensus-attendance-dev` → Settings → Variables and Secrets**):

```bash
npx cf workers secrets update gensus-attendance-dev --name DATABASE_URL --value "postgresql://<user>:<pass>@<host>-pooler.<region>.aws.neon.tech/<db>?sslmode=require"
npx cf workers secrets update gensus-attendance-dev --name BETTER_AUTH_SECRET --value "<MIN_32_CHAR_RANDOM_SECRET>"
npx cf workers secrets update gensus-attendance-dev --name BETTER_AUTH_URL --value "https://gensus-attendance-dev.<subdomain>.workers.dev"
```

> [!TIP]
> Alternatif sekali jalan: buat file lokal `.env.demo.secrets` (otomatis diabaikan oleh `.gitignore`) berisi 3 variabel di atas, lalu jalankan:
> ```bash
> npm run build:dev
> npx cf deploy --prebuilt --secrets-file .env.demo.secrets
> ```

### Langkah 5 — Verifikasi Live Deployment

1. Buka `https://gensus-attendance-dev.<subdomain>.workers.dev/api/health` — pastikan respons:

   ```json
   {
     "app": "gensus-attendance",
     "env": "development",
     "status": "ok",
     "database": { "status": "connected", "source": "direct-url" }
   }
   ```
2. Uji login di Desktop dan Smartphone menggunakan akun demo pada [DEMO_GUIDE.md](./DEMO_GUIDE.md).
3. Opsional — jalankan suite Playwright E2E langsung ke URL demo live:

   ```powershell
   $env:E2E_BASE_URL = "https://gensus-attendance-dev.<subdomain>.workers.dev"
   npm run test:e2e
   ```

---

## 4. Otomatisasi CI/CD via GitHub Actions (Opsional untuk Branch `develop`)

Workflow [.github/workflows/deploy-dev.yml](../.github/workflows/deploy-dev.yml) sudah disiapkan untuk deploy otomatis setiap kali ada push ke branch `develop`.

Untuk mengaktifkannya, tambahkan **Environment Secrets** pada GitHub repository (**Settings → Environments → `development`**):

- `DATABASE_URL_DIRECT` — Direct (non-pooled) Neon `gensus-dev` connection string untuk `drizzle-kit migrate`.
- `CLOUDFLARE_API_TOKEN` — API Token Cloudflare dengan izin _Edit Cloudflare Workers_.
- `CLOUDFLARE_ACCOUNT_ID` — Account ID dari dashboard Cloudflare.

---

## 5. Opsional: Mengaktifkan Cloudflare Hyperdrive (Pooling Edge)

Aplikasi sudah memiliki _seam_ Hyperdrive di [src/lib/db/index.ts](../src/lib/db/index.ts) (ADR 0001). Jika nanti ingin menurunkan latensi koneksi Neon lebih jauh tanpa mengubah kode domain:

1. Buat Hyperdrive config di Cloudflare menunjuk ke Neon `gensus-dev`.
2. Aktifkan blok `HYPERDRIVE: bindings.hyperdrive({ id: "..." })` di [cloudflare.config.ts](../cloudflare.config.ts).
3. Deploy ulang dengan `npm run deploy:dev`.
