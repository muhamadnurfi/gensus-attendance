# GENSUS Attendance — Stage Handoff Summary

> Dokumen ini digunakan sebagai konteks untuk melanjutkan pekerjaan GENSUS Attendance di chat Antigravity berikutnya.
> Semua informasi berdasarkan kondisi repository aktual pada 2026-12-26, bukan asumsi atau klaim implementasi yang belum diverifikasi.

## 1. Project Information

- **Project:** GENSUS Attendance
- **Repository:** `gensus-attendance`
- **Current Stage:** Stage 13 — Attendance Analytics
- **Completed Substage:** Stage 13A (Audit & Planning) & Stage 13B (Analytics Overview & Monthly Trends)
- **Date:** 2026-12-26
- **Current Branch:** `main` (tracking `origin/main`)
- **Latest Commit:** `5f9ae7d` (`feat(auth,ui): enforce mandatory password reset, fix mobile sidebar Select, refine Daily Report filter`) — perubahan Stage 13B saat ini **Not Committed**
- **Environment:** Development
- **Deployment Status:** Not Deployed (remote deployment status untuk commit sebelumnya: `Not Verified`)

## 2. Stage Objective & Implementation Status

**Objective:**
Menyelesaikan audit kesiapan codebase/data untuk Attendance Analytics (Stage 13A) dan mengimplementasikan fondasi halaman Analytics terpisah (`/analytics`), Summary KPI Analytics, serta Tren Kehadiran Bulanan (Stage 13B) secara konsisten dengan shared reporting logic dan UI Design System Eco-Tech Dark / Sage.

**Status:**

- [x] Implemented (Stage 13A & Stage 13B)
- [x] Testing completed (Unit, PGLite Integration, Boundary, TypeScript, Biome pada `src/`/`e2e/`/`scripts/`)
- [ ] Partially implemented (untuk keseluruhan Stage 13 — Stage 13C & Stage 13D belum dimulai)
- [ ] Testing pending (E2E Playwright, Production/Dev Build check, dan Manual Browser UI verification belum dijalankan)
- [ ] Review pending (perubahan Stage 13B belum di-review/di-commit)

**Features Implemented (Stage 13A & 13B):**

- Audit menyeluruh & penguncian keputusan desain Stage 13 (RBAC read-only Admin & Panitia dengan Export khusus Admin; menu sidebar `Analytics` di grup `Attendance` tepat di bawah `Monthly Recap`; `docs/ui-references/eco-tech-dashboard.md` dibiarkan di luar scope).
- Shared Analytics contracts (`AnalyticsDatePreset`, `AnalyticsFilters`, `AnalyticsSummary`, `AnalyticsMonthlyTrendPoint`, `AnalyticsResult`) dan pure aggregators (`normalizeClassificationLabel`, `buildContiguousMonthKeys`, `aggregateAnalyticsOverview`) berbasis `summarizeAttendanceRows` & `calculateAttendanceRate`.
- Canonical backend query `queryAttendanceAnalytics` (`<= 3` SQL round trips) & server function `getAttendanceAnalyticsFn` dengan proteksi RBAC `report:read`.
- Halaman terpisah `/analytics` dengan filter preset periode (`Semua Periode`, `Bulan Ini`, `3 Bulan Terakhir`, `6 Bulan Terakhir`, `Tahun Ini`), custom `Tanggal Mulai`–`Tanggal Akhir`, in-memory range cache, validasi rentang tanggal, 6 KPI Summary cards (`Sesi Selesai`, `Attendance Rate`, `Present`, `Excused`, `Sick`, `Absent`), panel Komposisi Status Kehadiran, panel Closing Roll Call terpisah, grafik tren kehadiran bulanan interaktif (`MonthlyTrendChart`), dan tabel Rincian Bulanan (`.eco-pill-table`).
- Item navigasi `Analytics` di desktop sidebar (termasuk collapsed mode) dan mobile drawer, serta breadcrumb `Dashboard > Analytics`.
- Unit & PGLite integration tests di `reports-analytics.test.ts`, test breadcrumb `/analytics`, dan guard query budget (`<= 4` SQL queries) di `perf-budget.test.ts`.

**Features Not Yet Implemented (Scope Stage 13C & 13D):**

- **Stage 13C — Comparative & Participant Analytics:**
  - Perbandingan attendance rate antarperiode (Period-over-Period comparison & delta persentase poin).
  - Statistik kehadiran berdasarkan **Village / Desa** (bukan Group), termasuk visualisasi perbandingan desa & penanganan bucket `"Tidak Terklasifikasi"`.
  - Analisis kehadiran peserta (daftar kehadiran tertinggi/Top Performers, terendah/Needs Attention, serta tabel peserta lengkap dengan drill-down ke `/participants/$participantId`).
  - Filter UI tambahan untuk Village / Desa, Batch, dan status keaktifan peserta (kontrak backend `AnalyticsFilters` sudah disiapkan, kontrol UI belum dipasang).
- **Stage 13D — Filters, Export & Testing:**
  - Export PDF, Excel (`.xlsx`), CSV (`.csv`), dan Print khusus Admin (`report:export`) pada `/analytics`.
  - Validasi end-to-end (Playwright Desktop + Mobile, verifikasi RBAC UI export, no mobile layout shift) dan build check (`npm run build`).

## 3. Technical Changes

### Files Added

| File                                                  | Purpose                                                                                                                                                                                                                                             |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/modules/reports/lib/analytics.ts`                | Canonical DB query `queryAttendanceAnalytics` (Completed sessions only, `session_participants LEFT JOIN attendance`, virtual `Absent`, validasi filter, ≤ 3 SQL query).                                                                             |
| `src/components/analytics/monthly-trend-chart.tsx`    | Komponen grafik tren kehadiran bulanan Eco-Tech berbasis SVG/CSS tanpa dependency chart eksternal, dengan bar Attendance Rate, strip komposisi P/E/S/A, dan inspektor bulan terpilih yang aksesibel keyboard.                                       |
| `src/routes/_app/analytics.tsx`                       | Halaman `/analytics` (filter preset & custom date range, KPI overview, distribusi status, Closing Roll Call terpisah, grafik tren bulanan, dan tabel rincian bulanan).                                                                              |
| `src/modules/reports/tests/reports-analytics.test.ts` | 5 unit & PGLite integration tests (pure helpers, exclusion sesi non-Completed, virtual Absent tanpa fake rows, koreksi Admin, konsistensi silang 1-to-1 vs Monthly Recap/Session History/Daily Report, RBAC Panitia read-only, dan validasi input). |
| `docs/roadmap/handoff-stage-13b.md`                   | Dokumen handoff Stage 13B ini.                                                                                                                                                                                                                      |

### Files Modified

| File                                           | Purpose                                                                                                                                                                                   |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/modules/reports/types.ts`                 | Menambahkan kontrak tipe Analytics (`AnalyticsDatePreset`, `AnalyticsFilters`, `AnalyticsSummary`, `AnalyticsMonthlyTrendPoint`, `AnalyticsResult`).                                      |
| `src/modules/reports/metrics.ts`               | Menambahkan konstanta `UNCLASSIFIED_LABEL` / `UNCLASSIFIED_FILTER_VALUE` serta pure helpers `normalizeClassificationLabel`, `buildContiguousMonthKeys`, dan `aggregateAnalyticsOverview`. |
| `src/modules/reports/server.ts`                | Mengekspor public entry point `getAttendanceAnalytics(db, actor, filters)` dengan `assertPermission(actor, "report:read")`.                                                               |
| `src/lib/server/reports.functions.ts`          | Menambahkan TanStack Start server function `getAttendanceAnalyticsFn` dengan `runWithAuthorizedDb("report:read", ...)`.                                                                   |
| `src/routes/_app.tsx`                          | Menambahkan menu navigasi `Analytics` (`/analytics`, ikon `TrendingUp`) pada grup `Attendance` tepat di bawah `Monthly Recap`.                                                            |
| `src/components/shared/app-breadcrumb.tsx`     | Menambahkan `"/analytics"` ke `BreadcrumbRouteTarget` dan `STATIC_ROUTE_LABELS`.                                                                                                          |
| `src/components/shared/app-breadcrumb.test.ts` | Menambahkan unit test resolusi breadcrumb `/analytics` (`Dashboard > Analytics`).                                                                                                         |
| `src/lib/db/perf-budget.test.ts`               | Menambahkan regression guard query budget untuk `getAttendanceAnalytics` (`<= 4` SQL round trips).                                                                                        |
| `src/routeTree.gen.ts`                         | Mendaftarkan route `/_app/analytics` pada route tree TanStack Router.                                                                                                                     |

### Files Deleted

None

## 4. Database & Migration

- **Schema Changed:** No
- **Migration Created:** No
- **Migration Files:** None (migration terakhir di repository tetap `drizzle/0003_complex_bill_hollister.sql`)
- **Migration Applied:** No
- **Applied Environment:** None
- **Pending Migration:** None
- **Data Integrity Impact:** None — seluruh query Analytics bersifat strictly read-only (`SELECT`) dan tidak pernah membuat fake attendance record. Index eksisting (`idx_sessions_date_status`, `idx_session_participants_*`, `idx_attendance_*`, `idx_participants_village`, `idx_participants_batch`) sudah mencukupi.

## 5. Testing & Validation

| Test              | Status                | Notes                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`   | FAIL (Unrelated File) | `biome check .` gagal dengan 1 formatting error hanya pada file untracked unrelated `docs/ui-references/eco-tech-dashboard.md` (sengaja dibiarkan di luar scope Stage 13). Semua check pada source lulus: `npx biome check src e2e scripts` (**PASS**, 132 files), `npx tsc --noEmit` (**PASS**, 0 errors), `node scripts/check-boundaries.mjs` (**PASS**, 164 modules / 746 deps, 0 violations). |
| Unit Tests        | PASS                  | `npx vitest run` lolos penuh, termasuk 3 pure unit tests di `reports-analytics.test.ts` dan 5 tests di `app-breadcrumb.test.ts`.                                                                                                                                                                                                                                                                  |
| Integration Tests | PASS                  | `npx vitest run` (in-memory PGLite): **18 test files passed, 81 tests passed**, termasuk 2 integration/cross-report consistency tests di `reports-analytics.test.ts` dan query budget guard di `perf-budget.test.ts`.                                                                                                                                                                             |
| E2E Tests         | NOT RUN               | Belum dijalankan; dijadwalkan lengkap pada Stage 13D via Node.js (`npm run test:e2e`).                                                                                                                                                                                                                                                                                                            |
| Build             | NOT RUN               | `npm run build` belum dijalankan pada Stage 13B (baru diverifikasi dengan `tsc --noEmit`).                                                                                                                                                                                                                                                                                                        |
| Manual UI Testing | NOT RUN               | Belum dilakukan inspeksi visual langsung di browser lokal pada Desktop/Tablet/Mobile.                                                                                                                                                                                                                                                                                                             |

**Failed Tests / Unresolved Errors:**
Tidak ada error pada kode Stage 13B.

**Existing Unrelated Errors:**

- `docs/ui-references/eco-tech-dashboard.md` (untracked) memicu 1 Biome formatting error saat menjalankan `npm run check` (`biome check .`). Sesuai instruksi user, file ini dibiarkan di luar scope Stage 13.

## 6. Business Rules & Architecture

Business rules yang dipertahankan dan diverifikasi pada Stage 13B:

- Hanya Session berstatus `completed` yang masuk ke perhitungan Analytics (`scheduled`, `ongoing`, dan `cancelled` dikecualikan).
- Populasi setiap Session `completed` di-anchor pada `session_participants LEFT JOIN attendance` sehingga seluruh peserta terdaftar tanpa record attendance otomatis dihitung sebagai `Absent` secara virtual tanpa membuat fake attendance record.
- `Excused` dan `Sick` tidak dihitung sebagai `Present` (masuk penyebut Attendance Rate, bukan pembilang).
- Closing Roll Call (`stayedUntilEnd`: `TRUE`/`FALSE`/`NULL`) ditampilkan dan dihitung terpisah dari Attendance Status, khusus untuk status `Present`.
- Menggunakan final attendance status setelah koreksi Admin (live read dari PostgreSQL).
- Historical records dengan nilai klasifikasi kosong/null tetap dikelompokkan sebagai `"Tidak Terklasifikasi"` tanpa mengarang atau memodifikasi nilai di DB.
- Rumus `Attendance Rate = Present / (Present + Excused + Sick + Absent) × 100` (`null` → `"N/A"` jika pembagi 0), 100% konsisten dengan Monthly Recap, Session History, Daily Report (untuk sesi selesai), dan Participant Profile.

**Shared Logic Reused:**

- `calculateAttendanceRate`, `formatAttendanceRate`, `summarizeAttendanceRows` dari `src/modules/reports/metrics.ts`.
- `formatDateDdMmYyyy` dari `src/lib/format-date.ts`.
- `runWithAuthorizedDb` dari `src/lib/auth/authorized-db.server.ts` dan `assertPermission` dari `src/modules/auth-access/permissions.ts`.
- `PageHeader`, `EcoTableCard`, `EcoCardHeader`, `EcoAvatarChip`, `FeedbackBanner`, `Badge`, `Button`, `Input`, `Label`.

**New Logic Introduced:**

- `normalizeClassificationLabel`, `buildContiguousMonthKeys`, dan `aggregateAnalyticsOverview` di `src/modules/reports/metrics.ts` sebagai pure aggregator bersama untuk seluruh fitur Analytics (Stage 13B–13D).
- `queryAttendanceAnalytics` di `src/modules/reports/lib/analytics.ts` sebagai single read-model query Analytics yang mematuhi batas deep-module boundary (`src/modules/README.md`) dan query budget Cloudflare Workers.

**Architecture Changes:**

- Tidak ada perubahan arsitektur global atau dependency baru; fitur Analytics ditambahkan secara modular ke dalam deep module existing `src/modules/reports/` dan route terpisah `/_app/analytics`.

## 7. Security & Role Access

- **Admin Access:** Dapat membuka `/analytics`, mengubah filter periode, dan membaca seluruh data Analytics (`report:read`). Export khusus Admin (`report:export`) dijadwalkan pada Stage 13D.
- **Panitia Access:** Dapat membuka `/analytics` secara read-only (`report:read`) dengan hasil kalkulasi identik; tidak memiliki izin `report:export`.
- **Backend RBAC:** Verified — `getAttendanceAnalyticsFn` menggunakan `runWithAuthorizedDb("report:read", ...)` dan `getAttendanceAnalytics` memanggil `assertPermission(actor, "report:read")`; teruji di `reports-analytics.test.ts`.
- **Frontend Access Control:** Verified — route berada di bawah authenticated layout `/_app` (memeriksa sesi aktif & `mustChangePassword`), menu tampil di sidebar untuk Admin & Panitia.
- **Input Validation:** Verified — format `YYYY-MM-DD`, urutan `dateFrom <= dateTo`, dan `batch >= 1` divalidasi di backend (`ValidationError`) serta di UI (`validateSearch` & inline `FeedbackBanner`).
- **Potential Security Issues:** None.

## 8. UI & Design System

- **Design System:** Eco-Tech Dark / Sage (dipertahankan penuh tanpa perubahan global theme atau token warna di `src/styles/app.css`).
- **Existing Components Reused:** `PageHeader`, `EcoTableCard`, `EcoCardHeader`, `EcoAvatarChip`, `FeedbackBanner`, `Badge`, `Button`, `Input`, `Label`, serta utility classes `.eco-surface`, `.eco-display`, `.eco-metric-value`, `.eco-mono-label`, `.eco-inner-tile`, `.eco-pill-table`, `.eco-reveal`.
- **New Components Added:** `src/components/analytics/monthly-trend-chart.tsx` (`MonthlyTrendChart`).
- **Responsive Status:** Desktop / Tablet / Mobile — dirancang responsif (grid adaptif, `min-w-0 max-w-full overflow-x-clip`, isolasi scroll horizontal pada grafik & tabel), namun **Manual Browser Visual QA & Playwright mobile overflow check belum dijalankan** (dijadwalkan di Stage 13D).
- **UI Issues:** None terdeteksi secara statis; perlu verifikasi visual langsung di browser pada Stage 13C/13D.

## 9. Known Issues & Technical Debt

| Issue                                                                                                      | Severity | Status           | Notes                                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------- | -------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check` gagal di `biome check .` karena `docs/ui-references/eco-tech-dashboard.md`                 | Low      | Open (Unrelated) | File untracked di luar scope Stage 13; `npx biome check src e2e scripts` lulus 0 error.                                                              |
| `src/routeTree.gen.ts` diperbarui manual untuk `/_app/analytics`                                           | Low      | Open             | Disarankan menjalankan `npm run build` atau `vite dev` sekali saat masuk Stage 13C/13D agar TanStack Router plugin mengonfirmasi regenerasi identik. |
| `npm run build`, Playwright E2E, dan Manual UI Testing belum dijalankan untuk Stage 13B                    | Medium   | Open             | Perlu diverifikasi pada lanjutan Stage 13C/13D sebelum commit/merge.                                                                                 |
| Duplikasi minor perhitungan loop di `dashboard.ts`, `recap.ts`, `sessions/lib/store.ts` (temuan audit 13A) | Low      | Open (Tech Debt) | Tidak memblokir Stage 13; biarkan tidak direfactor besar kecuali diminta agar risiko regresi tetap rendah.                                           |

**Incomplete Work:**

- Stage 13C (Period Comparison, Village / Desa Analytics, Participant Top/Bottom & Full Table, filter UI Village/Batch/Status).
- Stage 13D (Filter consistency polish, Export PDF/Excel/CSV/Print khusus Admin, Playwright E2E Desktop+Mobile, dan build verification).

**Regression Risks:**

- Menambah query tambahan pada `queryAttendanceAnalytics` di Stage 13C harus tetap menjaga batas `<= 4` SQL round trips pada `src/lib/db/perf-budget.test.ts`.
- Menambah panel Village & Participant di `/analytics` harus menjaga tidak ada horizontal overflow di mobile (`scrollWidth <= innerWidth + 2`).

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
- **Untracked Files:**
  - Stage 13B source/tests: `src/components/analytics/monthly-trend-chart.tsx`, `src/modules/reports/lib/analytics.ts`, `src/modules/reports/tests/reports-analytics.test.ts`, `src/routes/_app/analytics.tsx`
  - Roadmap docs: `docs/roadmap/HANDOFF-TEMPLATE.md`, `docs/roadmap/handoff-stage-13b.md`
  - Unrelated reference: `docs/ui-references/eco-tech-dashboard.md`
- **Push Status:** Not Pushed
- **Deployment:** Not Deployed

Pastikan file unrelated (`docs/ui-references/eco-tech-dashboard.md`) tidak ikut di-commit tanpa persetujuan user.

## 11. Next Stage / Substage

- **Recommended Next Stage:** **Stage 13C — Comparative & Participant Analytics** (rekomendasi, menunggu persetujuan user sebelum implementasi).
- **Objective:** Melengkapi `/analytics` dengan perbandingan attendance rate antarperiode, statistik kehadiran per **Village / Desa** (bukan Group), analisis peserta (kehadiran tertinggi, terendah, dan tabel peserta dengan tautan ke `/participants/$participantId`), serta kontrol filter Village / Desa, Batch, dan status peserta.
- **Dependencies:** Fondasi Stage 13B (`queryAttendanceAnalytics`, `aggregateAnalyticsOverview`, `/analytics`).
- **Files Likely to Change:**
  - `src/modules/reports/types.ts`
  - `src/modules/reports/metrics.ts`
  - `src/modules/reports/lib/analytics.ts`
  - `src/components/analytics/village-comparison-chart.tsx` (baru)
  - `src/routes/_app/analytics.tsx`
  - `src/modules/reports/tests/reports-analytics.test.ts`
- **Database Impact:** No (tidak memerlukan perubahan schema atau migration).
- **Testing Requirements:** Unit test period comparison delta (`pp` & `N/A`), unit test Village grouping & `"Tidak Terklasifikasi"`, unit test tie-breaking ranking peserta, PGLite integration test konsistensi filter Village/Batch/Status, serta tetap lulus `perf-budget.test.ts` (`<= 4` SQL queries).
- **Potential Risks:**
  - Denominator 0 pada periode pembanding (`null` → tampilkan `N/A`, jangan bagi nol).
  - Menjaga query periode aktif + pembanding tetap dalam `<= 4` SQL round trips (fetch gabungan 1 query rentang diperluas lalu partisi di memory).
  - Memastikan grouping wilayah selalu menggunakan **Village / Desa** (bukan Group) dan menangani nilai kosong/spasi tanpa mengarang data.

## 12. Important Project Constraints

Pertahankan batasan berikut saat melanjutkan project:

- Repository tetap `gensus-attendance`.
- Stack tetap React + TypeScript + TanStack Start + Cloudflare Workers + Neon PostgreSQL + Drizzle ORM + Better Auth.
- Gunakan Eco-Tech Dark / Sage sebagai Design System utama (jangan membuat theme baru atau mengganti warna global).
- Pertahankan seluruh business rules dan shared reporting logic yang sudah ada (`src/modules/reports/metrics.ts`).
- Gunakan **Village / Desa** (bukan Group) untuk analitik berdasarkan wilayah.
- Jangan membuat data dummy atau mengarang data historis; nilai kosong tetap `"Tidak Terklasifikasi"`.
- Jangan melakukan refactor besar tanpa alasan dan persetujuan.
- Jangan mengubah Production environment, menjalankan Production migration, atau deploy Production tanpa persetujuan eksplisit.
- Jangan commit atau push tanpa instruksi.
- Verifikasi repository aktual sebelum melanjutkan pekerjaan.
- Jangan menganggap isi handoff sebagai bukti bahwa fitur atau test sudah berhasil.

## 13. Handoff Instruction

Gunakan dokumen ini sebagai konteks awal untuk melanjutkan pekerjaan.

Sebelum implementasi:

1. Periksa repository dan branch aktual (`git status`, `git log -n 3`).
2. Verifikasi file Stage 13B yang sudah ada (`analytics.ts`, `monthly-trend-chart.tsx`, `analytics.tsx`, `reports-analytics.test.ts`).
3. Periksa perubahan yang belum di-commit (9 modified files + 4 untracked files Stage 13B).
4. Identifikasi dependency dan unresolved issues (termasuk `docs/ui-references/eco-tech-dashboard.md` di luar scope).
5. Pastikan scope Stage 13C tidak mengganggu Dashboard, Daily Report, Monthly Recap, Session History, Participant Profile, maupun query budget (`<= 4` SQL queries).
6. Jangan mengulang implementasi Stage 13A/13B yang sudah selesai.
7. Jangan langsung melakukan commit, push, atau deployment.

**Mulai pekerjaan berikutnya hanya berdasarkan scope Stage yang telah disetujui.**

---

END OF HANDOFF SUMMARY
