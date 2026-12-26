# GENSUS Attendance — Stage Handoff Summary

> Dokumen ini digunakan sebagai konteks untuk melanjutkan pekerjaan GENSUS Attendance di chat Antigravity berikutnya.
> Semua informasi harus berdasarkan kondisi repository aktual, bukan asumsi atau klaim implementasi yang belum diverifikasi.

## 1. Project Information

- **Project:** GENSUS Attendance
- **Repository:** `gensus-attendance`
- **Current Stage:** [Stage Number & Name]
- **Completed Substage:** [Substage]
- **Date:** [YYYY-MM-DD]
- **Current Branch:** [Branch Name]
- **Latest Commit:** [Commit Hash / Not Committed]
- **Environment:** Development
- **Deployment Status:** Not Deployed / DEV Deployed / Other

## 2. Stage Objective & Implementation Status

**Objective:**
[Tujuan Stage atau Substage]

**Status:**

- [x] Implemented
- [x] Testing completed
- [ ] Partially implemented
- [ ] Testing pending
- [ ] Review pending

**Features Implemented:**

- [Fitur 1]
- [Fitur 2]
- [Fitur 3]

**Features Not Yet Implemented:**

- [Fitur yang belum selesai]
- [Alasan atau dependency]

## 3. Technical Changes

### Files Added

| File           | Purpose             |
| -------------- | ------------------- |
| `path/to/file` | Deskripsi perubahan |

### Files Modified

| File           | Purpose             |
| -------------- | ------------------- |
| `path/to/file` | Deskripsi perubahan |

### Files Deleted

| File           | Reason             |
| -------------- | ------------------ |
| `path/to/file` | Alasan penghapusan |

Jika tidak ada perubahan pada salah satu kategori, tuliskan `None`.

## 4. Database & Migration

- **Schema Changed:** Yes / No
- **Migration Created:** Yes / No
- **Migration Files:** [File names]
- **Migration Applied:** Yes / No
- **Applied Environment:** Development / Production / None
- **Pending Migration:** [List / None]
- **Data Integrity Impact:** [Description / None]

Jangan menganggap migration sudah dijalankan hanya karena file migration sudah dibuat.

## 5. Testing & Validation

| Test              | Status                | Notes  |
| ----------------- | --------------------- | ------ |
| `npm run check`   | PASS / FAIL / NOT RUN | Detail |
| Unit Tests        | PASS / FAIL / NOT RUN | Detail |
| Integration Tests | PASS / FAIL / NOT RUN | Detail |
| E2E Tests         | PASS / FAIL / NOT RUN | Detail |
| Build             | PASS / FAIL / NOT RUN | Detail |
| Manual UI Testing | PASS / FAIL / NOT RUN | Detail |

**Failed Tests / Unresolved Errors:**
[Detail error dan file terkait]

**Existing Unrelated Errors:**
[Error yang sudah ada sebelum Stage ini atau tidak terkait dengan perubahan]

## 6. Business Rules & Architecture

Business rules yang dipertahankan atau ditambahkan pada Stage ini:

- [Rule 1]
- [Rule 2]
- [Rule 3]

**Shared Logic Reused:**
[Service, query, repository, utility, atau komponen yang digunakan kembali]

**New Logic Introduced:**
[Logic baru dan alasan penambahannya]

**Architecture Changes:**
[Perubahan arsitektur / None]

## 7. Security & Role Access

- **Admin Access:** [Description]
- **Panitia Access:** [Description]
- **Backend RBAC:** Verified / Not Verified
- **Frontend Access Control:** Verified / Not Verified
- **Input Validation:** Verified / Not Verified
- **Potential Security Issues:** [Description / None]

## 8. UI & Design System

- **Design System:** Eco-Tech Dark / Sage
- **Existing Components Reused:** [List]
- **New Components Added:** [List]
- **Responsive Status:** Desktop / Tablet / Mobile
- **UI Issues:** [Description / None]

Jangan mengganti global theme atau design system tanpa persetujuan.

## 9. Known Issues & Technical Debt

| Issue   | Severity            | Status          | Notes  |
| ------- | ------------------- | --------------- | ------ |
| [Issue] | High / Medium / Low | Open / Resolved | Detail |

**Incomplete Work:**
[Detail pekerjaan yang belum selesai]

**Regression Risks:**
[Area yang perlu diperiksa saat melanjutkan]

## 10. Git & Repository Status

- **Branch:** [Name]
- **Latest Commit:** [Hash / None]
- **Commit Message:** [Message / None]
- **Committed Changes:** [Description]
- **Uncommitted Changes:** [Description]
- **Untracked Files:** [Description]
- **Push Status:** Pushed / Not Pushed
- **Deployment:** Not Deployed / DEV / Other

Pastikan perubahan unrelated tidak ikut di-commit tanpa persetujuan.

## 11. Next Stage / Substage

- **Recommended Next Stage:** [Stage]
- **Objective:** [Objective]
- **Dependencies:** [Dependencies]
- **Files Likely to Change:** [Files]
- **Database Impact:** [Yes / No / Unknown]
- **Testing Requirements:** [Requirements]
- **Potential Risks:** [Risks]

## 12. Important Project Constraints

Pertahankan batasan berikut saat melanjutkan project:

- Repository tetap `gensus-attendance`.
- Stack tetap React + TypeScript + TanStack Start + Cloudflare Workers + Neon PostgreSQL + Drizzle ORM + Better Auth.
- Gunakan Eco-Tech Dark / Sage sebagai Design System utama.
- Pertahankan business rules dan shared reporting logic yang sudah ada.
- Jangan membuat data dummy atau mengarang data historis.
- Jangan melakukan refactor besar tanpa alasan dan persetujuan.
- Jangan mengubah Production environment, menjalankan Production migration, atau deploy Production tanpa persetujuan eksplisit.
- Jangan commit atau push tanpa instruksi.
- Verifikasi repository aktual sebelum melanjutkan pekerjaan.
- Jangan menganggap isi handoff sebagai bukti bahwa fitur atau test sudah berhasil.

## 13. Handoff Instruction

Gunakan dokumen ini sebagai konteks awal untuk melanjutkan pekerjaan.

Sebelum implementasi:

1. Periksa repository dan branch aktual.
2. Verifikasi fitur yang disebut selesai.
3. Periksa perubahan yang belum di-commit.
4. Identifikasi dependency dan unresolved issues.
5. Pastikan scope Stage berikutnya tidak mengganggu fitur yang sudah ada.
6. Jangan mengulang implementasi yang sudah selesai.
7. Jangan langsung melakukan deployment.

**Mulai pekerjaan berikutnya hanya berdasarkan scope Stage yang telah disetujui.**

---

END OF HANDOFF SUMMARY
