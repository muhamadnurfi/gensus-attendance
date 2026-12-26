# GENSUS Attendance — Stage Handoff Summary

> Dokumen ini digunakan sebagai konteks untuk melanjutkan pekerjaan GENSUS Attendance di chat Antigravity berikutnya.
> Semua informasi berdasarkan kondisi repository aktual pada 2026-12-26, bukan asumsi atau klaim implementasi yang belum diverifikasi.

## 1. Project Information

- **Project:** GENSUS Attendance
- **Repository:** `gensus-attendance`
- **Current Stage:** Stage 13 — Attendance Analytics
- **Completed Substage:** Stage 13A (Audit & Planning), Stage 13B (Analytics Overview & Monthly Trends), Stage 13C (Comparative & Participant Analytics), & Stage 13D (Filters, Export & Testing)
- **Date:** 2026-12-26
- **Current Branch:** `main` (tracking `origin/main`)
- **Latest Commit:** `5f9ae7d` (`feat(auth,ui): enforce mandatory password reset, fix mobile sidebar Select, refine Daily Report filter`) — seluruh perubahan Stage 13B, Stage 13C, & Stage 13D saat ini **Not Committed**
- **Environment:** Development
- **Deployment Status:** Not Deployed (status deployment remote untuk commit sebelumnya: `Not Verified`)

## 2. Stage Objective & Implementation Status

**Objective:**
Menyelesaikan **Stage 13D — Filters, Export & Testing** pada halaman Attendance Analytics (`/analytics`), meliputi Export **PDF**, **Excel (`.xlsx`)**, **CSV (`.csv`)**, dan **Print** khusus Admin (`report:export`) yang konsisten 1-to-1 dengan seluruh filter aktif (Periode, Village / Desa, Batch, Status Peserta), print stylesheet polish, unit & RBAC tests untuk export, serta verifikasi Playwright E2E Desktop + Mobile via Node.js tanpa mengubah Production environment, tanpa commit/push/deploy, dan tetap menjaga query budget `<= 4` SQL queries.

**Status:**

- [x] Implemented (Stage 13A, Stage 13B, Stage 13C, & Stage 13D)
- [x] Testing completed (Unit, PGLite Integration, Query Budget Guard, Boundary, TypeScript, Biome pada `src/`/`e2e/`/`scripts/`, Vite Build, dan Playwright E2E Desktop + Mobile untuk `analytics.spec.ts`, `auth-rbac.spec.ts`, & `smoke.spec.ts`)
- [ ] Partially implemented
- [x] Testing pending (`e2e/core-flows.spec.ts` belum dijalankan ulang pada sesi ini; Manual Browser Visual QA & verifikasi visual hasil file `.pdf`/`.xlsx`/Print oleh user belum dilakukan)
- [x] Review pending (seluruh akumulasi perubahan Stage 13B–13D belum di-review final, belum di-commit, belum di-push, dan belum di-deploy)

**Features Implemented (Stage 13A–13D):**

- **Fondasi Stage 13A–13C (tetap utuh):** Halaman `/analytics`, navigasi `Analytics` di grup `Attendance`, breadcrumb `Dashboard > Analytics`, filter preset + custom date + **Desa (Village)** (termasuk `"Tidak Terklasifikasi"`) + **Batch** + **Status Peserta**, 6 KPI cards, Perbandingan Antarperiode (`+X.X pp`/`-X.X pp`/`0 pp`/`N/A`), Komposisi Status Kehadiran, Closing Roll Call terpisah, `MonthlyTrendChart`, tabel Rincian Bulanan, `VillageComparisonChart`, Top 5 / Bottom 5 peserta, dan tabel peserta lengkap dengan drill-down ke `/participants/$participantId` dalam `<= 3` SQL round trips.
- **Analytics Client-Side Export Module (Stage 13D — `src/lib/export/analytics-export.ts`):**
  - Helper pure `buildAnalyticsFileSlug`, `buildAnalyticsFilterSummary`, dan `buildAnalyticsExportPayload` yang selalu sinkron 1-to-1 dengan `AnalyticsResult` sesuai filter aktif (Periode, Desa termasuk `"Tidak Terklasifikasi"`, Batch, Status Peserta) serta memakai `formatAttendanceRate`, `formatRateDelta`, dan `formatBatchLabel` (aman untuk penyebut 0 -> `N/A`).
  - **CSV (`.csv`):** `buildAnalyticsCsv` / `exportAnalyticsCsv` berformat RFC-4180 dengan UTF-8 BOM (`\uFEFF`) dan CRLF (`\r\n`), memuat Ringkasan KPI Kehadiran, Closing Roll Call terpisah, Perbandingan Antarperiode, Tren Kehadiran Bulanan, Analisis per Desa (Village), dan Analisis Kehadiran Peserta.
  - **Excel (`.xlsx`):** `buildAnalyticsExcelSheets` / `exportAnalyticsExcel` berbasis dynamic import `write-excel-file/browser` (0 ms CPU di Cloudflare Workers) dengan 4 worksheet (`Ringkasan`, `Tren Bulanan`, `Per Desa`, `Peserta`).
  - **PDF (`.pdf`):** `exportAnalyticsPdf` berbasis dynamic import `jspdf` + `jspdf-autotable` (0 ms Worker CPU), layout A4 landscape Eco-Tech (`#2F4B26` top bar & table headers, `#F1F3EC` summary tiles, Closing Roll Call terpisah, 3 tabel detail, dan footer nomor halaman akurat).
- **Admin-Only Export UI & Print Polish (Stage 13D):**
  - Menambahkan `DropdownMenu` **Export** (`Export Excel (.xlsx)`, `Export PDF (.pdf)`, `Export CSV (.csv)`, `Print / Cetak`) pada `PageHeader` `/analytics` yang hanya di-render saat `hasPermission(actor.role, "report:export")` bernilai `true` (**Admin saja**; Panitia tidak melihat tombol Export).
  - Menambahkan banner ringkasan filter aktif khusus cetak (`hidden print:block`), menyembunyikan search/sort/pagination tabel saat cetak (`print:hidden`), dan menambahkan `break-inside: avoid-page` pada `.eco-surface` di `@media print` (`src/styles/app.css`).
- **Testing & E2E Stabilization (Stage 13D):**
  - Menambahkan 2 test baru Stage 13D di `src/modules/reports/tests/reports-analytics.test.ts` (RBAC `report:export`, RFC-4180 escaping koma/kutip, UTF-8 BOM, `"Tidak Terklasifikasi"`, 4-sheet Excel, dan periode kosong `N/A`).
  - Menambahkan `e2e/analytics.spec.ts` dan mendaftarkannya di `playwright.config.ts` untuk kedua project `desktop-chromium` & `mobile-chromium` (Pixel 7).
  - Memperbaiki selector tombol submit `/login` (`Login`/`Masuk`) di `e2e/helpers.ts` & `e2e/auth-rbac.spec.ts`, serta race-condition deteksi drawer mobile pada `openNavAndGetRegion` di `e2e/helpers.ts`.

**Features Not Yet Implemented:**

- Tidak ada fitur inti Stage 13 yang tertinggal di kode aplikasi; yang tersisa hanya:
  - Manual Browser Visual QA (Desktop/Tablet/Mobile + inspeksi visual file `.pdf`/`.xlsx`/Print).
  - Penjalankan opsional `e2e/core-flows.spec.ts` (regresi penuh alur non-Analytics).
  - Review final, keputusan mengenai 2 file docs untracked di luar source code (`docs/ui-references/eco-tech-dashboard.md` dan CRLF pada `docs/roadmap/HANDOFF-TEMPLATE.md`), commit, push, serta deployment jika disetujui user.

## 3. Technical Changes

> Seluruh daftar di bawah mencerminkan diff aktual working tree sejak commit terakhir `5f9ae7d` (akumulasi Stage 13B + Stage 13C + Stage 13D karena belum di-commit).

### Files Added

| File                                                    | Purpose                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/export/analytics-export.ts`                    | **Stage 13D:** Modul export client-side Analytics: pure payload builder, file slug & filter summary, RFC-4180 CSV + UTF-8 BOM, 4-sheet Excel `.xlsx` (`write-excel-file/browser`), dan A4 landscape PDF (`jspdf` + `jspdf-autotable`) dengan 0 ms Cloudflare Worker CPU. |
| `e2e/analytics.spec.ts`                                 | **Stage 13D:** Playwright E2E Desktop & Mobile untuk `/analytics`: akses Admin via navigasi/breadcrumb, semua section, filter preset & Village + Reset, dropdown Export & unduhan `.csv`, drill-down Participant Profile, Panitia read-only tanpa Export, zero overflow. |
| `src/modules/reports/lib/analytics.ts`                  | Stage 13B+13C: Canonical DB query `queryAttendanceAnalytics` (`<= 3` SQL round trips, hanya Completed sessions, virtual Absent tanpa fake rows, validasi ketat filter).                                                                                                  |
| `src/components/analytics/monthly-trend-chart.tsx`      | Stage 13B: Grafik tren kehadiran bulanan Eco-Tech tanpa dependency chart eksternal.                                                                                                                                                                                      |
| `src/components/analytics/village-comparison-chart.tsx` | Stage 13C: Grafik perbandingan kehadiran per **Village / Desa** Eco-Tech dengan dukungan `"Tidak Terklasifikasi"` dan klik toggle filter desa.                                                                                                                           |
| `src/routes/_app/analytics.tsx`                         | Stage 13B+13C+13D: Halaman `/analytics` lengkap termasuk DropdownMenu Export khusus Admin (`report:export`) dan ringkasan filter cetak (`print:block`).                                                                                                                  |
| `src/modules/reports/tests/reports-analytics.test.ts`   | Stage 13B+13C+13D: 11 unit & PGLite integration tests (overview, period comparison, Village/Unclassified, participant ranking, filter integrasi, cross-report consistency, RBAC `report:read`/`report:export`, CSV RFC-4180, & 4-sheet Excel).                           |
| `docs/roadmap/HANDOFF-TEMPLATE.md`                      | Template dokumentasi handoff proyek (file untracked eksisting dengan CRLF).                                                                                                                                                                                              |
| `docs/roadmap/handoff-stage-13b.md`                     | Dokumen handoff Stage 13B.                                                                                                                                                                                                                                               |
| `docs/roadmap/handoff-stage-13c.md`                     | Dokumen handoff Stage 13C.                                                                                                                                                                                                                                               |
| `docs/roadmap/handoff-stage-13d.md`                     | Dokumen handoff Stage 13D ini.                                                                                                                                                                                                                                           |

### Files Modified

| File                                           | Purpose                                                                                                                                                                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/styles/app.css`                           | **Stage 13D:** Memperbarui `@media print` (cakupan Attendance Analytics + `break-inside: avoid-page` pada `.eco-surface`).                                                         |
| `playwright.config.ts`                         | **Stage 13D:** Memasukkan `analytics` pada `testMatch` project `mobile-chromium` (`/smoke\|auth-rbac\|analytics/`).                                                                |
| `e2e/helpers.ts`                               | **Stage 13D:** Memperbaiki selector tombol submit login (`/^(Login\|Masuk)$/`) dan menghilangkan race-condition deteksi navigasi mobile pada `openNavAndGetRegion`.                |
| `e2e/auth-rbac.spec.ts`                        | **Stage 13D:** Menyelaraskan selector tombol submit `/login` ke `/^(Login\|Masuk)$/`.                                                                                              |
| `src/modules/reports/types.ts`                 | Stage 13B+13C: Kontrak tipe Analytics (`AnalyticsFilters`, `AnalyticsResult`, `AnalyticsPeriodComparison`, `AnalyticsVillageStat`, `AnalyticsParticipantStat`, dll.).              |
| `src/modules/reports/metrics.ts`               | Stage 13B+13C: Shared constants & pure aggregators Analytics (`UNCLASSIFIED_LABEL`, `formatRateDelta`, `aggregateAnalyticsOverview`, `computePeriodComparison`, Village, Peserta). |
| `src/modules/reports/server.ts`                | Stage 13B: Mengekspor `getAttendanceAnalytics(db, actor, filters)` dengan `assertPermission(actor, "report:read")`.                                                                |
| `src/lib/server/reports.functions.ts`          | Stage 13B: Menambahkan `getAttendanceAnalyticsFn` dengan `runWithAuthorizedDb("report:read", ...)`.                                                                                |
| `src/routes/_app.tsx`                          | Stage 13B: Menambahkan menu navigasi `Analytics` (`/analytics`) di grup `Attendance` tepat di bawah `Monthly Recap`.                                                               |
| `src/components/shared/app-breadcrumb.tsx`     | Stage 13B: Menambahkan label breadcrumb `"/analytics"`.                                                                                                                            |
| `src/components/shared/app-breadcrumb.test.ts` | Stage 13B: Unit test breadcrumb `/analytics`.                                                                                                                                      |
| `src/lib/db/perf-budget.test.ts`               | Stage 13B+13C: Regression guard query budget `<= 4` SQL queries untuk `getAttendanceAnalytics` (all-time & filtered).                                                              |
| `src/routeTree.gen.ts`                         | Stage 13B: Pendaftaran route `/_app/analytics` pada TanStack Router (sinkron saat `npm run build`).                                                                                |

### Files Deleted

None

## 4. Database & Migration

- **Schema Changed:** No
- **Migration Created:** No
- **Migration Files:** None (migration terakhir di `drizzle/` tetap `0003_complex_bill_hollister.sql`)
- **Migration Applied:** No
- **Applied Environment:** None
- **Pending Migration:** None
- **Data Integrity Impact:** None — seluruh query & export Analytics bersifat read-only. Saat pengujian E2E terhadap Neon `development`, `npm run db:seed` otomatis rollback karena data historis sudah ada, sehingga pengujian dijalankan memakai akun E2E sementara di `development` (dilindungi `assertNotProduction`) yang sudah dihapus kembali secara bersih tepat setelah Playwright selesai; data peserta/sesi/kehadiran historis dan Production tidak disentuh.

## 5. Testing & Validation

| Test              | Status                             | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`   | FAIL (Unrelated / Docs Formatting) | `npx biome check .` (164 files) gagal hanya pada 2 file markdown untracked di luar source code: `docs/roadmap/HANDOFF-TEMPLATE.md` (CRLF) dan `docs/ui-references/eco-tech-dashboard.md` (untracked reference). Semua pemeriksaan kode sumber & test lulus penuh: `npx biome check src e2e scripts` (**PASS**, 135 files), `npx tsc --noEmit` (**PASS**, 0 errors), `node scripts/check-boundaries.mjs` (**PASS**, 166 modules / 768 deps, 0 violations). |
| Unit Tests        | PASS                               | `npx vitest run` lulus penuh, termasuk unit tests Stage 13B/13C/13D di `reports-analytics.test.ts` (overview, comparison, Village/Unclassified, ranking, RFC-4180 CSV, 4-sheet Excel, RBAC `report:export`, zero-denominator `N/A`) dan `app-breadcrumb.test.ts`.                                                                                                                                                                                         |
| Integration Tests | PASS                               | `npx vitest run` (in-memory PGLite): **18 test files passed, 87 tests passed**, termasuk query budget guard `<= 4` SQL queries di `perf-budget.test.ts`.                                                                                                                                                                                                                                                                                                  |
| E2E Tests         | PASS (Partial Suite — 14/14 Run)   | Dijalankan via Node.js (`npx playwright test`) pada `desktop-chromium` + `mobile-chromium` (Pixel 7): `e2e/analytics.spec.ts` (**4/4 PASS**), `e2e/auth-rbac.spec.ts` (**6/6 PASS**), `e2e/smoke.spec.ts` (**4/4 PASS**). `e2e/core-flows.spec.ts` (**NOT RUN** pada sesi ini).                                                                                                                                                                           |
| Build             | PASS                               | `npm run build` (`vite build`) lulus bersih dalam 11.01s (client + Cloudflare Worker SSR bundle; 2331 modules transformed).                                                                                                                                                                                                                                                                                                                               |
| Manual UI Testing | NOT RUN                            | Render Desktop/Mobile, download CSV, & zero horizontal overflow sudah terverifikasi via Playwright Chromium, tetapi inspeksi visual manual oleh user (termasuk tampilan file `.pdf`/`.xlsx` dan dialog Print) belum dilakukan.                                                                                                                                                                                                                            |

**Failed Tests / Unresolved Errors:**
Tidak ada test yang gagal pada kode sumber maupun suite yang dijalankan.

**Existing Unrelated Errors:**

- `docs/roadmap/HANDOFF-TEMPLATE.md` (untracked template dengan CRLF) memicu 1 Biome formatting error saat menjalankan `npx biome check .` / `npm run check`.
- `docs/ui-references/eco-tech-dashboard.md` (untracked reference di luar scope Stage 13) memicu 1 Biome formatting error saat menjalankan `npx biome check .` / `npm run check`.

## 6. Business Rules & Architecture

Business rules yang dipertahankan dan diverifikasi hingga Stage 13D:

- Hanya Session berstatus `completed` yang masuk ke Analytics & seluruh file Export (`scheduled`, `ongoing`, `cancelled` dikecualikan).
- Populasi tetap di-anchor pada `session_participants LEFT JOIN attendance` (peserta terdaftar tanpa record attendance dihitung `Absent` secara virtual tanpa membuat fake attendance record).
- `Excused` dan `Sick` tidak dihitung sebagai `Present` (tetap masuk penyebut Attendance Rate).
- Closing Roll Call (`stayedUntilEnd`: `Sampai Selesai`, `Pulang Awal`, `Belum Dikonfirmasi`) tetap dipisahkan secara ketat dari Attendance Status baik di UI maupun pada seluruh format Export (PDF, Excel, CSV).
- Analitik wilayah menggunakan **Village / Desa** (bukan Group); nilai historis kosong/spasi tetap `"Tidak Terklasifikasi"` di UI dan seluruh Export.
- Zero-denominator dihitung aman sebagai `null` dan diformat `N/A` (tidak pernah `NaN`/`Infinity`).
- Export berjalan 100% di sisi client (`write-excel-file/browser`, `jspdf`, `jspdf-autotable`, Blob CSV) sehingga 0 ms tambahan beban CPU di Cloudflare Workers Free dan 0 tambahan SQL query (query budget tetap `<= 3` SQL round trips / batas guard `<= 4`).

**Shared Logic Reused:**

- `formatAttendanceRate`, `formatRateDelta`, `UNCLASSIFIED_FILTER_VALUE`, `UNCLASSIFIED_LABEL` dari `src/modules/reports/metrics.ts`.
- `formatBatchLabel` dari `src/modules/participants/types.ts`.
- `hasPermission` dari `src/modules/auth-access/permissions.ts`.
- Pola export client-side konsisten dengan `src/lib/export/daily-report-export.ts`, `src/lib/export/monthly-recap-export.ts`, dan `src/lib/export/participant-profile-export.ts`.
- Komponen shadcn `DropdownMenu` (`DropdownMenuTrigger`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuLabel`, `DropdownMenuSeparator`).

**New Logic Introduced:**

- `src/lib/export/analytics-export.ts` — pure payload/CSV/multi-sheet Excel builders & PDF renderer untuk `AnalyticsResult`.

**Architecture Changes:**

- None — tetap mematuhi boundary deep module `src/modules/README.md` (`dependency-cruiser` 0 violations) tanpa dependency baru.

## 7. Security & Role Access

- **Admin Access:** Memiliki `report:read` dan `report:export`; dapat melihat `/analytics`, menggunakan seluruh filter, drill-down ke Participant Profile, dan mengekspor PDF, Excel (`.xlsx`), CSV (`.csv`), serta Print.
- **Panitia Access:** Memiliki `report:read` saja (tanpa `report:export`); dapat membuka `/analytics` secara read-only dengan hasil statistik identik, tanpa tombol `Export`.
- **Backend RBAC:** Verified — `getAttendanceAnalyticsFn` (`runWithAuthorizedDb("report:read", ...)`) dan `getAttendanceAnalytics` (`assertPermission(actor, "report:read")`), serta unit test matriks izin `report:export` di `reports-analytics.test.ts`.
- **Frontend Access Control:** Verified — tombol `DropdownMenu` Export di `src/routes/_app/analytics.tsx` di-gate dengan `hasPermission(actor.role, "report:export")` dan terverifikasi via Playwright E2E (`e2e/analytics.spec.ts` Desktop & Mobile: Admin melihat Export + bisa download CSV; Panitia `toHaveCount(0)`).
- **Input Validation:** Verified — seluruh parameter filter divalidasi di backend (`ValidationError`) dan UI (`validateSearch` & inline `FeedbackBanner`).
- **Potential Security Issues:** None.

## 8. UI & Design System

- **Design System:** Eco-Tech Dark / Sage (dipertahankan penuh; PDF & `@media print` memakai palet cetak Eco-Tech `#2F4B26` & `#F1F3EC` di atas kertas putih sesuai `DESIGN.md`).
- **Existing Components Reused:** `DropdownMenu`, `Button`, `PageHeader`, `EcoTableCard`, `EcoCardHeader`, `EcoAvatarChip`, `ActiveStatusBadge`, `FeedbackBanner`, `Badge`, `Input`, `Label`, `Select`.
- **New Components Added:** None pada Stage 13D (melanjutkan `MonthlyTrendChart` & `VillageComparisonChart` dari 13B–13C).
- **Responsive Status:** Desktop (`desktop-chromium`) & Mobile (`mobile-chromium` Pixel 7) **Verified via Playwright** dengan zero horizontal overflow (`scrollWidth <= innerWidth + 2`) untuk Admin maupun Panitia; Tablet & pratinjau cetak fisik menunggu Manual UI QA oleh user.
- **UI Issues:** None terdeteksi pada verifikasi otomatis.

## 9. Known Issues & Technical Debt

| Issue                                                                                                                          | Severity | Status                  | Notes                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------ | -------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run check` (`biome check .`) gagal pada `docs/ui-references/eco-tech-dashboard.md` dan `docs/roadmap/HANDOFF-TEMPLATE.md` | Low      | Open (Unrelated / Docs) | Keduanya file markdown untracked di luar source code aplikasi; `npx biome check src e2e scripts` lulus 0 error (135 files).                                              |
| Akun default `e2e/helpers.ts` (`admin`/`panitia1`) tidak cocok dengan akun aktual pada DB `development` yang sudah bermigrasi  | Low      | Open (Env Config)       | E2E authenticated pada DB dev bermigrasi memerlukan env var `E2E_ADMIN_*` / `E2E_PANITIA_*` atau akun uji sementara; `npm run db:seed` rollback aman pada DB bermigrasi. |
| Manual Visual QA (`.pdf`, `.xlsx`, Print, Tablet) & `e2e/core-flows.spec.ts` belum dijalankan pada sesi ini                    | Low      | Open                    | Disarankan dilakukan sebelum commit/deploy final Stage 13.                                                                                                               |
| Duplikasi minor perhitungan loop di `dashboard.ts`, `recap.ts`, `sessions/lib/store.ts` (temuan audit 13A)                     | Low      | Open (Tech Debt)        | Sengaja tidak direfactor besar agar risiko regresi tetap rendah.                                                                                                         |

**Incomplete Work:**

- Manual Visual QA oleh user terhadap tampilan `/analytics` (Desktop/Tablet/Mobile) dan hasil file export `.pdf`, `.xlsx`, `.csv`, serta Print.
- Review diff, keputusan staging file docs/unrelated, commit, push, dan deployment (menunggu persetujuan user).

**Regression Risks:**

- Jangan mengikutsertakan `docs/ui-references/eco-tech-dashboard.md` saat commit tanpa persetujuan user.
- Jika suatu saat menambah query pada `/analytics` atau modul laporan lain, jaga agar `perf-budget.test.ts` (`<= 4` SQL queries) tetap lulus.
- Saat menjalankan `e2e/core-flows.spec.ts` terhadap DB `development` yang berisi data historis, pastikan memakai env var akun dev yang benar dan pahami bahwa `core-flows.spec.ts` membuat lalu menghapus 1 participant & 1 session E2E sementara (tetapi mengandalkan `GNS-02`/`GNS-03` & token seed `qr-dev-gns-0002-v1` yang hanya ada pada DB hasil `db:seed`).

## 10. Git & Repository Status

- **Branch:** `main` (tracking `origin/main`)
- **Latest Commit:** `5f9ae7d`
- **Commit Message:** `feat(auth,ui): enforce mandatory password reset, fix mobile sidebar Select, refine Daily Report filter`
- **Committed Changes:** None (belum ada commit baru sejak `5f9ae7d`)
- **Uncommitted Changes (Modified, 13 files):**
  - `e2e/auth-rbac.spec.ts`
  - `e2e/helpers.ts`
  - `playwright.config.ts`
  - `src/components/shared/app-breadcrumb.test.ts`
  - `src/components/shared/app-breadcrumb.tsx`
  - `src/lib/db/perf-budget.test.ts`
  - `src/lib/server/reports.functions.ts`
  - `src/modules/reports/metrics.ts`
  - `src/modules/reports/server.ts`
  - `src/modules/reports/types.ts`
  - `src/routeTree.gen.ts`
  - `src/routes/_app.tsx`
  - `src/styles/app.css`
- **Untracked Files (12 files):**
  - Stage 13B–13D source & tests (7 files): `src/components/analytics/monthly-trend-chart.tsx`, `src/components/analytics/village-comparison-chart.tsx`, `src/lib/export/analytics-export.ts`, `src/modules/reports/lib/analytics.ts`, `src/modules/reports/tests/reports-analytics.test.ts`, `src/routes/_app/analytics.tsx`, `e2e/analytics.spec.ts`
  - Roadmap docs (4 files): `docs/roadmap/HANDOFF-TEMPLATE.md`, `docs/roadmap/handoff-stage-13b.md`, `docs/roadmap/handoff-stage-13c.md`, `docs/roadmap/handoff-stage-13d.md`
  - Unrelated reference (1 file): `docs/ui-references/eco-tech-dashboard.md`
- **Push Status:** Not Pushed
- **Deployment:** Not Deployed

Pastikan perubahan unrelated (`docs/ui-references/eco-tech-dashboard.md`) tidak ikut di-commit tanpa persetujuan user.

## 11. Next Stage / Substage

- **Recommended Next Stage:** **Stage 13 Final Review, Manual Visual QA, Commit & Release Readiness** (rekomendasi, menunggu persetujuan user sebelum eksekusi).
- **Objective:** Melakukan inspeksi visual manual pada `/analytics` (Desktop, Tablet, Mobile) beserta hasil unduhan `.pdf`, `.xlsx`, `.csv`, dan Print; memutuskan penanganan 2 file markdown untracked penyebab kegagalan `biome check .`; lalu melakukan review diff & commit rapi (terpisah untuk Stage 13) serta deploy ke DEV/PROD hanya jika disetujui eksplisit oleh user.
- **Dependencies:** Seluruh implementasi dan test otomatis Stage 13A–13D sudah lengkap dan lulus.
- **Files Likely to Change:** None pada source code aplikasi (kecuali ditemukan temuan polish saat Manual Visual QA atau keputusan formatting `docs/roadmap/HANDOFF-TEMPLATE.md`).
- **Database Impact:** No (tidak ada perubahan schema maupun migration).
- **Testing Requirements:** Manual Visual QA (`.pdf`, `.xlsx`, `.csv`, Print, responsive Desktop/Tablet/Mobile) dan verifikasi final `npm run check` & `npm run build` sebelum commit/deploy.
- **Potential Risks:**
  - Terbawa file unrelated (`docs/ui-references/eco-tech-dashboard.md`) jika menjalankan `git add .` secara membabi-buta.
  - Menjalankan `npm run db:seed` atau `e2e/core-flows.spec.ts` tanpa mengecek apakah DB target berisi data migrasi historis (jangan pernah jalankan terhadap Production).

## 12. Important Project Constraints

Pertahankan batasan berikut saat melanjutkan project:

- Repository tetap `gensus-attendance`.
- Stack tetap React + TypeScript + TanStack Start + Cloudflare Workers + Neon PostgreSQL + Drizzle ORM + Better Auth.
- Gunakan Eco-Tech Dark / Sage sebagai Design System utama.
- Pertahankan business rules dan shared reporting logic yang sudah ada (`src/modules/reports/metrics.ts`).
- Gunakan **Village / Desa** (bukan Group) untuk analitik wilayah; nilai kosong tetap `"Tidak Terklasifikasi"`.
- Jangan membuat data dummy atau mengarang data historis.
- Jangan melakukan refactor besar tanpa alasan dan persetujuan.
- Jangan mengubah Production environment, menjalankan Production migration, atau deploy Production tanpa persetujuan eksplisit.
- Jangan commit atau push tanpa instruksi.
- Jalankan Playwright E2E via Node.js (`npm run test:e2e` / `npx playwright test`), jangan di dalam Bun pada Windows.
- Verifikasi repository aktual sebelum melanjutkan pekerjaan.
- Jangan menganggap isi handoff sebagai bukti bahwa fitur atau test sudah berhasil.

## 13. Handoff Instruction

Gunakan dokumen ini sebagai konteks awal untuk melanjutkan pekerjaan.

Sebelum implementasi atau commit/deploy:

1. Periksa repository dan branch aktual (`git status`, `git log -n 3`).
2. Verifikasi seluruh file Stage 13B–13D yang masih uncommitted (13 modified + 7 source/test untracked + 4 docs roadmap untracked).
3. Pisahkan file unrelated (`docs/ui-references/eco-tech-dashboard.md`) sebelum staging/commit.
4. Identifikasi status `npm run check` (`biome check .`) terkait 2 file docs untracked di atas.
5. Pastikan Manual Visual QA untuk `/analytics` serta file `.pdf`/`.xlsx`/`.csv`/Print telah dikonfirmasi user sebelum release.
6. Jangan mengulang implementasi Stage 13A–13D yang sudah selesai.
7. Jangan langsung melakukan commit, push, atau deployment tanpa persetujuan eksplisit.

**Mulai pekerjaan berikutnya hanya berdasarkan scope Stage yang telah disetujui.**

---

END OF HANDOFF SUMMARY
