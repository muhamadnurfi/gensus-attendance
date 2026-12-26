# GENSUS Attendance — Stage Handoff Summary

> Dokumen ini digunakan sebagai konteks untuk melanjutkan pekerjaan GENSUS Attendance di chat Antigravity berikutnya.
> Semua informasi berdasarkan kondisi repository aktual pada 2026-12-26, bukan asumsi atau klaim implementasi yang belum diverifikasi.

## 1. Project Information

- **Project:** GENSUS Attendance
- **Repository:** `gensus-attendance`
- **Current Stage:** Stage 13 — Attendance Analytics
- **Completed Substage:** Stage 13A (Audit & Planning), Stage 13B (Analytics Overview & Monthly Trends), & Stage 13C (Comparative & Participant Analytics)
- **Date:** 2026-12-26
- **Current Branch:** `main` (tracking `origin/main`)
- **Latest Commit:** `5f9ae7d` (`feat(auth,ui): enforce mandatory password reset, fix mobile sidebar Select, refine Daily Report filter`) — seluruh perubahan Stage 13B & Stage 13C saat ini **Not Committed**
- **Environment:** Development
- **Deployment Status:** Not Deployed (status deployment remote untuk commit sebelumnya: `Not Verified`)

## 2. Stage Objective & Implementation Status

**Objective:**
Melengkapi halaman Attendance Analytics (`/analytics`) dengan **Stage 13C — Comparative & Participant Analytics**, meliputi perbandingan Attendance Rate antarperiode (Period-over-Period comparison), statistik & visualisasi kehadiran per **Village / Desa** (bukan Group), analisis performa peserta (Top Performers, Kehadiran Terendah, dan tabel peserta lengkap dengan drill-down ke Participant Profile), serta kontrol filter UI untuk **Village / Desa**, **Batch**, dan **Status Peserta**, sambil mempertahankan seluruh business rules, shared reporting logic, Design System Eco-Tech Dark / Sage, dan query budget `<= 4` SQL queries.

**Status:**

- [x] Implemented (Stage 13A, Stage 13B, & Stage 13C)
- [x] Testing completed (Unit, PGLite Integration, Query Budget Guard, Boundary, TypeScript, Biome pada `src/`/`e2e/`/`scripts/`, dan local Vite Build `npm run build`)
- [x] Partially implemented (untuk keseluruhan Stage 13 — **Stage 13D** Export & E2E Testing belum dikerjakan)
- [x] Testing pending (Playwright E2E Desktop + Mobile dan Manual Browser Visual QA belum dijalankan)
- [x] Review pending (seluruh perubahan Stage 13B & Stage 13C belum di-review/di-commit)

**Features Implemented (Stage 13A–13C):**

- **Fondasi Stage 13A & 13B:** Halaman `/analytics`, sidebar menu `Analytics` di grup `Attendance` tepat di bawah `Monthly Recap`, breadcrumb `Dashboard > Analytics`, KPI Overview (6 cards), Komposisi Status Kehadiran, Closing Roll Call terpisah, grafik `MonthlyTrendChart`, dan tabel `Rincian Bulanan`.
- **Period-over-Period Comparison (Stage 13C):**
  - Resolusi otomatis jendela pembanding (`resolveComparisonPeriods`) untuk rentang calendar-aligned (1 bulan, 3 bulan, 6 bulan, 12 bulan), rentang harian parsial (durasi hari setara), mode `Semua Periode` (bulan terakhir dengan Session Selesai vs bulan sebelumnya), dan `unavailable` untuk rentang terbuka.
  - Perhitungan delta dalam percentage points (`computePeriodComparison`, `formatRateDelta`: `+X.X pp`, `-X.X pp`, `0 pp`, atau `N/A` saat salah satu periode berpenyebut 0 tanpa division-by-zero).
  - Panel UI **Perbandingan Antarperiode** di `/analytics` menampilkan Periode Berjalan, Periode Pembanding, dan Perubahan (ikon + teks, tidak bergantung pada warna saja).
- **Village / Desa Analytics (Stage 13C):**
  - Agregasi ketat berdasarkan **Village / Desa** (`aggregateVillageAnalytics`, bukan Group) dengan normalisasi nilai historis kosong/spasi ke `"Tidak Terklasifikasi"` (`__unclassified__`).
  - Komponen visualisasi `src/components/analytics/village-comparison-chart.tsx` dengan horizontal Attendance Rate bar, garis rata-rata keseluruhan, strip P/E/S/A, detail hitungan eksplisit + Closing Roll Call, serta interaksi klik untuk toggle filter desa.
- **Participant Analytics (Stage 13C):**
  - Agregasi per peserta (`aggregateParticipantAnalytics`) dengan tie-breaker deterministik untuk Top 5 (**Kehadiran Tertinggi**) dan Bottom 5 (**Kehadiran Terendah**).
  - Panel highlights 2 kolom + **Tabel Analisis Kehadiran Peserta** lengkap (`.eco-pill-table`) dengan pencarian instan (nama/ID/desa), pengurutan (`Rate Tertinggi`, `Rate Terendah`, `Absent Terbanyak`, `Nama A–Z`), pagination 15 baris/halaman, `ActiveStatusBadge`, serta tautan drill-down langsung ke `/participants/$participantId`.
- **Segment Filters (Stage 13C):**
  - Kontrol shadcn `Select` untuk **Desa (Village)** (termasuk `"Tidak Terklasifikasi"` jika ada), **Batch**, dan **Status Peserta** (`Aktif`/`Nonaktif`) terhubung ke URL search params, cache multi-dimensi di client, race-safety (`requestSeqRef`), dan tombol `Reset`.
- **Query Budget Efficiency:**
  - `queryAttendanceAnalytics` mengambil sesi periode aktif + periode pembanding dalam 1 SQL query gabungan lalu mempartisi di memory (total `<= 3` SQL round trips; teruji di `perf-budget.test.ts` dengan budget `<= 4` untuk mode all-time maupun kombinasi filter lengkap).

**Features Not Yet Implemented (Scope Stage 13D):**

- **Stage 13D — Filters, Export & Testing:**
  - Export **PDF**, **Excel (`.xlsx`)**, **CSV (`.csv`)**, dan **Print** khusus Admin (`report:export`) untuk `/analytics` dengan konsistensi 1-to-1 terhadap filter aktif (Periode, Village, Batch, Status Peserta).
  - Verifikasi Playwright E2E (Desktop + Mobile): akses Admin vs Panitia (tombol export hanya tampil untuk Admin, Panitia tetap read-only), alur filter & drill-down, dan validasi no horizontal overflow di mobile (`scrollWidth <= innerWidth + 2`).
  - Manual Browser Visual QA pada Desktop, Tablet, dan Mobile.

## 3. Technical Changes

> Seluruh perubahan di bawah ini mencerminkan diff aktual working tree sejak commit terakhir `5f9ae7d` (akumulasi Stage 13B + Stage 13C karena Stage 13B belum di-commit).

### Files Added

| File                                                    | Purpose                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/modules/reports/lib/analytics.ts`                  | Canonical DB query `queryAttendanceAnalytics` (Stage 13B+13C): hanya Completed sessions, `session_participants LEFT JOIN attendance`, virtual `Absent`, 1 query gabungan untuk periode aktif + pembanding (`<= 3` SQL round trips), validasi ketat semua filter, dan agregasi Overview, Period Comparison, Monthly Trends, Village, serta Participant. |
| `src/components/analytics/monthly-trend-chart.tsx`      | Komponen grafik tren kehadiran bulanan Eco-Tech berbasis SVG/CSS tanpa dependency eksternal (Stage 13B).                                                                                                                                                                                                                                               |
| `src/components/analytics/village-comparison-chart.tsx` | Komponen grafik perbandingan kehadiran per **Village / Desa** Eco-Tech dengan bar Attendance Rate, marker rata-rata keseluruhan, strip P/E/S/A, dukungan `"Tidak Terklasifikasi"`, dan toggle filter interaktif (Stage 13C).                                                                                                                           |
| `src/routes/_app/analytics.tsx`                         | Halaman `/analytics` lengkap dengan filter preset/custom/Village/Batch/Status, 6 KPI Summary cards, panel Perbandingan Antarperiode, Komposisi Status, Closing Roll Call terpisah, `MonthlyTrendChart`, tabel Rincian Bulanan, `VillageComparisonChart`, highlights Top/Bottom peserta, dan tabel peserta lengkap dengan drill-down profil.            |
| `src/modules/reports/tests/reports-analytics.test.ts`   | 9 unit & PGLite integration tests (5 test Stage 13B + 4 test Stage 13C mencakup period comparison windows/deltas/N/A, Village & Unclassified grouping, deterministic participant ranking, integrasi filter Village/Batch/Status, cross-report consistency, RBAC Panitia read-only, dan validasi input).                                                |
| `docs/roadmap/HANDOFF-TEMPLATE.md`                      | Template dokumentasi handoff proyek (sudah ada sebelumnya sebagai file untracked).                                                                                                                                                                                                                                                                     |
| `docs/roadmap/handoff-stage-13b.md`                     | Dokumen handoff Stage 13B.                                                                                                                                                                                                                                                                                                                             |
| `docs/roadmap/handoff-stage-13c.md`                     | Dokumen handoff Stage 13C ini.                                                                                                                                                                                                                                                                                                                         |

### Files Modified

| File                                           | Purpose                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/modules/reports/types.ts`                 | Menambahkan kontrak tipe Analytics Stage 13B & 13C (`AnalyticsDatePreset`, `AnalyticsFilters`, `AnalyticsSummary`, `AnalyticsMonthlyTrendPoint`, `AnalyticsComparisonMode`, `AnalyticsPeriodSnapshot`, `AnalyticsPeriodComparison`, `AnalyticsVillageStat`, `AnalyticsParticipantStat`, `AnalyticsResult`).                                      |
| `src/modules/reports/metrics.ts`               | Menambahkan shared constants & pure aggregators Analytics (`UNCLASSIFIED_LABEL`, `UNCLASSIFIED_FILTER_VALUE`, `formatRateDelta`, `normalizeClassificationLabel`, `buildContiguousMonthKeys`, `aggregateAnalyticsOverview`, `resolveComparisonPeriods`, `computePeriodComparison`, `aggregateVillageAnalytics`, `aggregateParticipantAnalytics`). |
| `src/modules/reports/server.ts`                | Mengekspor public entry point `getAttendanceAnalytics(db, actor, filters)` dengan `assertPermission(actor, "report:read")`.                                                                                                                                                                                                                      |
| `src/lib/server/reports.functions.ts`          | Menambahkan TanStack Start server function `getAttendanceAnalyticsFn` dengan `runWithAuthorizedDb("report:read", ...)`.                                                                                                                                                                                                                          |
| `src/routes/_app.tsx`                          | Menambahkan menu navigasi `Analytics` (`/analytics`, ikon `TrendingUp`) pada grup `Attendance` tepat di bawah `Monthly Recap`.                                                                                                                                                                                                                   |
| `src/components/shared/app-breadcrumb.tsx`     | Menambahkan `"/analytics"` ke `BreadcrumbRouteTarget` dan `STATIC_ROUTE_LABELS`.                                                                                                                                                                                                                                                                 |
| `src/components/shared/app-breadcrumb.test.ts` | Menambahkan unit test resolusi breadcrumb `/analytics` (`Dashboard > Analytics`).                                                                                                                                                                                                                                                                |
| `src/lib/db/perf-budget.test.ts`               | Menambahkan regression guard query budget (`<= 4` SQL queries) untuk `getAttendanceAnalytics` baik all-time maupun dengan kombinasi lengkap `dateFrom`, `dateTo`, `village`, `batch`, dan `participantStatus`.                                                                                                                                   |
| `src/routeTree.gen.ts`                         | Mendaftarkan route `/_app/analytics` pada route tree TanStack Router (dikonfirmasi sinkron saat `npm run build`).                                                                                                                                                                                                                                |

### Files Deleted

None

## 4. Database & Migration

- **Schema Changed:** No
- **Migration Created:** No
- **Migration Files:** None (migration terakhir di `drizzle/` tetap `0003_complex_bill_hollister.sql`)
- **Migration Applied:** No
- **Applied Environment:** None
- **Pending Migration:** None
- **Data Integrity Impact:** None — seluruh query Analytics bersifat strictly read-only (`SELECT`) dan tidak pernah menulis fake attendance record atau mengubah data historis.

## 5. Testing & Validation

| Test              | Status                             | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run check`   | FAIL (Unrelated / Docs Formatting) | `npx biome check .` gagal dengan 2 formatting error di luar source code aplikasi: `docs/roadmap/HANDOFF-TEMPLATE.md` (CRLF line endings) dan `docs/ui-references/eco-tech-dashboard.md` (untracked reference di luar scope Stage 13). Semua pemeriksaan source code lulus: `npx biome check src e2e scripts` (**PASS**, 133 files), `npx tsc --noEmit` (**PASS**, 0 errors), `node scripts/check-boundaries.mjs` (**PASS**, 165 modules / 757 deps, 0 violations). |
| Unit Tests        | PASS                               | `npx vitest run` lulus penuh, termasuk 6 pure unit tests di `reports-analytics.test.ts` (overview, month keys, period comparison, delta `pp`/`N/A`, Village/Unclassified grouping, participant ranking tie-breakers) dan 5 tests di `app-breadcrumb.test.ts`.                                                                                                                                                                                                      |
| Integration Tests | PASS                               | `npx vitest run` (in-memory PGLite): **18 test files passed, 85 tests passed**, termasuk 3 PGLite integration tests di `reports-analytics.test.ts` dan query budget guard (`<= 4` SQL queries untuk all-time & filtered) di `perf-budget.test.ts`.                                                                                                                                                                                                                 |
| E2E Tests         | NOT RUN                            | Belum dijalankan; dijadwalkan pada Stage 13D via Node.js (`npm run test:e2e`).                                                                                                                                                                                                                                                                                                                                                                                     |
| Build             | PASS                               | `npm run build` (`vite build`) lulus bersih dalam 16s (client + Cloudflare Worker SSR bundle; 2330 modules transformed; `src/routeTree.gen.ts` tetap sinkron tanpa perubahan tak terduga).                                                                                                                                                                                                                                                                         |
| Manual UI Testing | NOT RUN                            | Belum dilakukan inspeksi visual langsung di browser lokal pada Desktop/Tablet/Mobile.                                                                                                                                                                                                                                                                                                                                                                              |

**Failed Tests / Unresolved Errors:**
Tidak ada error pada kode sumber, build, maupun test Stage 13B/13C.

**Existing Unrelated Errors:**

- `docs/ui-references/eco-tech-dashboard.md` (untracked, di luar scope Stage 13) memicu 1 Biome formatting error saat menjalankan `biome check .` / `npm run check`.
- `docs/roadmap/HANDOFF-TEMPLATE.md` (untracked template dengan CRLF) memicu 1 Biome formatting error saat menjalankan `biome check .` / `npm run check`.

## 6. Business Rules & Architecture

Business rules yang dipertahankan dan diverifikasi pada Stage 13C:

- Hanya Session berstatus `completed` yang masuk ke perhitungan Analytics (`scheduled`, `ongoing`, dan `cancelled` dikecualikan).
- Populasi setiap Session `completed` di-anchor pada `session_participants LEFT JOIN attendance` sehingga peserta terdaftar tanpa record attendance otomatis dihitung sebagai `Absent` secara virtual tanpa membuat fake attendance record.
- `Excused` dan `Sick` tidak dihitung sebagai `Present` (tetap masuk penyebut Attendance Rate, bukan pembilang).
- Closing Roll Call (`stayedUntilEnd`: `TRUE`/`FALSE`/`NULL`) tetap dipisahkan dari Attendance Status dan hanya berlaku bagi `Present`.
- Menggunakan final attendance status setelah koreksi Admin (live read dari PostgreSQL).
- Analitik wilayah menggunakan **Village / Desa** (bukan Group); nilai historis kosong/spasi dipertahankan secara jujur sebagai `"Tidak Terklasifikasi"` tanpa mengarang atau mengubah data DB.
- Perbandingan antarperiode menerapkan filter segment aktif (`village`, `batch`, `participantStatus`) secara identik pada periode berjalan dan periode pembanding; jika salah satu periode memiliki penyebut 0, Attendance Rate dan Delta bernilai `null` (`N/A`) tanpa division-by-zero.
- Riwayat historis `Inactive Participant` tetap dipertahankan secara default (`Semua Status`) dan dapat difilter secara eksplisit melalui filter Status Peserta.

**Shared Logic Reused:**

- `calculateAttendanceRate`, `formatAttendanceRate`, `summarizeAttendanceRows`, `normalizeClassificationLabel` dari `src/modules/reports/metrics.ts`.
- `formatDateDdMmYyyy` dari `src/lib/format-date.ts` dan `formatBatchLabel` dari `src/modules/participants/types.ts`.
- `runWithAuthorizedDb` dari `src/lib/auth/authorized-db.server.ts` dan `assertPermission` dari `src/modules/auth-access/permissions.ts`.
- `PageHeader`, `EcoTableCard`, `EcoCardHeader`, `EcoAvatarChip`, `ActiveStatusBadge`, `FeedbackBanner`, `Badge`, `Button`, `Input`, `Label`, `Select` (`SELECT_ALL_VALUE`).

**New Logic Introduced:**

- `resolveComparisonPeriods`, `computePeriodComparison`, `formatRateDelta`, `aggregateVillageAnalytics`, dan `aggregateParticipantAnalytics` di `src/modules/reports/metrics.ts` sebagai pure aggregators yang dapat digunakan ulang oleh UI maupun modul Export pada Stage 13D.
- Pengambilan sesi periode aktif + pembanding dalam 1 query gabungan pada `queryAttendanceAnalytics` (`src/modules/reports/lib/analytics.ts`) agar query budget tetap `<= 3` SQL round trips.

**Architecture Changes:**

- None — tetap berada di dalam deep module `src/modules/reports/` (mematuhi `src/modules/README.md` dan `dependency-cruiser` 0 violations) tanpa dependency baru.

## 7. Security & Role Access

- **Admin Access:** Dapat membuka `/analytics`, menerapkan seluruh filter (Periode, Village, Batch, Status Peserta), melihat perbandingan antarperiode, analisis desa, dan drill-down ke profil peserta (`report:read`). Export khusus Admin (`report:export`) dijadwalkan di Stage 13D.
- **Panitia Access:** Dapat mengakses `/analytics` secara read-only (`report:read`) dengan hasil kalkulasi identik; tidak memiliki izin `report:export`.
- **Backend RBAC:** Verified — `getAttendanceAnalyticsFn` menggunakan `runWithAuthorizedDb("report:read", ...)` dan `getAttendanceAnalytics` memanggil `assertPermission(actor, "report:read")`; teruji di `reports-analytics.test.ts`.
- **Frontend Access Control:** Verified — route berada di bawah authenticated layout `/_app` (memeriksa sesi aktif & `mustChangePassword`), navigasi tampil untuk Admin & Panitia.
- **Input Validation:** Verified — format ISO `YYYY-MM-DD`, urutan `dateFrom <= dateTo`, `batch` integer `>= 1`, dan `participantStatus` (`"active"` | `"inactive"`) divalidasi di backend (`ValidationError`) serta di UI (`validateSearch` & inline `FeedbackBanner`).
- **Potential Security Issues:** None.

## 8. UI & Design System

- **Design System:** Eco-Tech Dark / Sage (dipertahankan penuh tanpa perubahan global theme atau CSS token di `src/styles/app.css`).
- **Existing Components Reused:** `PageHeader`, `EcoTableCard`, `EcoCardHeader`, `EcoAvatarChip`, `ActiveStatusBadge`, `FeedbackBanner`, `Badge`, `Button`, `Input`, `Label`, `Select` (`SelectTrigger`, `SelectContent`, `SelectItem`, `SelectValue`, `SELECT_ALL_VALUE`), serta utility classes `.eco-surface`, `.eco-display`, `.eco-metric-value`, `.eco-mono-label`, `.eco-inner-tile`, `.eco-pill-table`, `.eco-reveal`.
- **New Components Added:** `src/components/analytics/village-comparison-chart.tsx` (`VillageComparisonChart`) — melengkapi `MonthlyTrendChart` dari Stage 13B.
- **Responsive Status:** Desktop / Tablet / Mobile — dirancang responsif dengan grid adaptif, `min-w-0 max-w-full overflow-x-clip`, dan isolasi scroll horizontal pada grafik & tabel, namun **Playwright mobile overflow test & Manual Browser Visual QA belum dijalankan** (dijadwalkan pada Stage 13D).
- **UI Issues:** None terdeteksi secara statis maupun saat build; perlu verifikasi visual langsung di browser pada Stage 13D.

## 9. Known Issues & Technical Debt

| Issue                                                                                                                          | Severity | Status                  | Notes                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------ | -------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `npm run check` (`biome check .`) gagal pada `docs/ui-references/eco-tech-dashboard.md` dan `docs/roadmap/HANDOFF-TEMPLATE.md` | Low      | Open (Unrelated / Docs) | Keduanya file markdown untracked di luar source code aplikasi; `npx biome check src e2e scripts` lulus 0 error (133 files). |
| Playwright E2E & Manual Browser UI Testing belum dijalankan untuk Stage 13B–13C                                                | Medium   | Open                    | Dijadwalkan penuh pada Stage 13D (Desktop + Mobile, RBAC Export Admin vs Panitia, dan no horizontal overflow check).        |
| Duplikasi minor perhitungan loop di `dashboard.ts`, `recap.ts`, `sessions/lib/store.ts` (temuan audit 13A)                     | Low      | Open (Tech Debt)        | Sengaja tidak direfactor besar agar risiko regresi tetap rendah.                                                            |

**Incomplete Work:**

- Stage 13D: Export PDF, Excel (`.xlsx`), CSV (`.csv`), dan Print khusus Admin (`report:export`) pada `/analytics`, serta Playwright E2E Desktop + Mobile dan Manual Visual QA.

**Regression Risks:**

- Export Stage 13D harus menggunakan hasil `analytics` yang sesuai filter aktif (Periode, Village, Batch, Status Peserta, serta konsisten dengan formula Attendance Rate & Closing Roll Call terpisah) dan hanya muncul/aktif bagi Admin (`hasPermission(actor.role, "report:export")`).
- Penambahan tombol dropdown Export pada `PageHeader` `/analytics` tidak boleh memicu horizontal overflow di viewport mobile (`375px` / `390px`).
- Seluruh query baru/ubah pada Analytics harus tetap mematuhi query budget `<= 4` SQL queries di `perf-budget.test.ts`.

## 10. Git & Repository Status

- **Branch:** `main` (tracking `origin/main`)
- **Latest Commit:** `5f9ae7d`
- **Commit Message:** `feat(auth,ui): enforce mandatory password reset, fix mobile sidebar Select, refine Daily Report filter`
- **Committed Changes:** None (belum ada commit baru sejak `5f9ae7d`)
- **Uncommitted Changes (Modified, 9 files):**
  - `src/components/shared/app-breadcrumb.test.ts`
  - `src/components/shared/app-breadcrumb.tsx`
  - `src/lib/db/perf-budget.test.ts`
  - `src/lib/server/reports.functions.ts`
  - `src/modules/reports/metrics.ts`
  - `src/modules/reports/server.ts`
  - `src/modules/reports/types.ts`
  - `src/routeTree.gen.ts`
  - `src/routes/_app.tsx`
- **Untracked Files (8 files):**
  - Stage 13B/13C source & tests: `src/components/analytics/monthly-trend-chart.tsx`, `src/components/analytics/village-comparison-chart.tsx`, `src/modules/reports/lib/analytics.ts`, `src/modules/reports/tests/reports-analytics.test.ts`, `src/routes/_app/analytics.tsx`
  - Roadmap docs: `docs/roadmap/HANDOFF-TEMPLATE.md`, `docs/roadmap/handoff-stage-13b.md`, `docs/roadmap/handoff-stage-13c.md`
  - Unrelated reference: `docs/ui-references/eco-tech-dashboard.md`
- **Push Status:** Not Pushed
- **Deployment:** Not Deployed

Pastikan file unrelated (`docs/ui-references/eco-tech-dashboard.md`) tidak ikut di-commit tanpa persetujuan user.

## 11. Next Stage / Substage

- **Recommended Next Stage:** **Stage 13D — Filters, Export & Testing** (rekomendasi, menunggu persetujuan user sebelum implementasi).
- **Objective:** Melengkapi `/analytics` dengan Export PDF, Excel (`.xlsx`), CSV (`.csv`), dan Print khusus Admin (`report:export`) mengikuti pola export eksisting (`src/lib/export/*`), menyempurnakan print stylesheet untuk layout `/analytics`, serta menyelesaikan verifikasi Playwright E2E (Desktop + Mobile, RBAC Admin vs Panitia, filter, drill-down, no mobile overflow) dan final check.
- **Dependencies:** Fondasi Stage 13B & 13C (`AnalyticsResult`, `queryAttendanceAnalytics`, `/analytics`, `hasPermission(actor.role, "report:export")`).
- **Files Likely to Change:**
  - `src/lib/export/analytics-export.ts` (baru — export PDF, Excel `.xlsx`, & RFC-4180 CSV dengan unit test)
  - `src/routes/_app/analytics.tsx` (tombol DropdownMenu Export khusus Admin + `@media print` polish)
  - `src/modules/reports/tests/reports-analytics.test.ts` (unit test payload & RFC-4180 CSV export + RBAC `report:export`)
  - `e2e/` (Playwright E2E tests untuk `/analytics` pada Desktop + Mobile, Admin vs Panitia)
- **Database Impact:** No (tidak memerlukan perubahan schema atau migration).
- **Testing Requirements:** Unit test export payload/CSV & RBAC `report:export`, `npx biome check src e2e scripts`, `npx tsc --noEmit`, `node scripts/check-boundaries.mjs`, `npx vitest run`, `npm run build`, serta Playwright E2E via Node.js (`npm run test:e2e` — jangan di dalam Bun pada Windows).
- **Potential Risks:**
  - Risiko kebocoran akses UI Export ke Panitia jika lupa gating `hasPermission(actor.role, "report:export")` atau validasi sisi server bila ada endpoint export.
  - Risiko overflow horizontal di viewport mobile saat menambah dropdown Export di header `/analytics` atau saat menampilkan filter/tabel.
  - Perbedaan encoding/escaping CSV (RFC-4180) atau nilai `null` (`N/A`) pada export Excel/PDF jika tidak menggunakan helper bersama (`formatAttendanceRate`, `formatRateDelta`).

## 12. Important Project Constraints

Pertahankan batasan berikut saat melanjutkan project:

- Repository tetap `gensus-attendance`.
- Stack tetap React + TypeScript + TanStack Start + Cloudflare Workers + Neon PostgreSQL + Drizzle ORM + Better Auth.
- Gunakan Eco-Tech Dark / Sage sebagai Design System utama (jangan mengganti global theme atau token warna).
- Pertahankan seluruh business rules dan shared reporting logic yang sudah ada (`src/modules/reports/metrics.ts`).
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

Sebelum implementasi:

1. Periksa repository dan branch aktual (`git status`, `git log -n 3`).
2. Verifikasi file Stage 13B & 13C yang sudah ada (`analytics.ts`, `monthly-trend-chart.tsx`, `village-comparison-chart.tsx`, `analytics.tsx`, `reports-analytics.test.ts`).
3. Periksa perubahan yang belum di-commit (9 modified files + 5 source/test untracked files Stage 13B/13C).
4. Identifikasi dependency dan unresolved issues (termasuk `docs/ui-references/eco-tech-dashboard.md` dan `docs/roadmap/HANDOFF-TEMPLATE.md` pada `biome check .`).
5. Pastikan scope Stage 13D tidak mengganggu Dashboard, Daily Report, Monthly Recap, Session History, Participant Profile, maupun query budget (`<= 4` SQL queries).
6. Jangan mengulang implementasi Stage 13A–13C yang sudah selesai.
7. Jangan langsung melakukan commit, push, atau deployment.

**Mulai pekerjaan berikutnya hanya berdasarkan scope Stage yang telah disetujui.**

---

END OF HANDOFF SUMMARY
