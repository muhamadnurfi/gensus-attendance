import { expect, test } from "@playwright/test";
import { E2E_ACCOUNTS, gotoApp, loginAs, logout, selectDropdownOption } from "./helpers";

test.describe("Core GENSUS End-to-End Workflows (PRD 8–16)", () => {
  test("Admin manages Participants (CRUD, QR preview, status toggle) and views Committee list", async ({
    page,
  }) => {
    const suffix = String(Date.now()).slice(-6);
    const participantId = `GNS-E2E-${suffix}`;
    const fullName = `Peserta E2E ${suffix}`;

    await loginAs(page, E2E_ACCOUNTS.admin.username, E2E_ACCOUNTS.admin.password);

    // 1. Participants page
    await gotoApp(page, "/participants");
    await expect(page.getByRole("heading", { name: "Participants" })).toBeVisible();
    const participantsBreadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(participantsBreadcrumb.getByRole("link", { name: "Dashboard" })).toBeVisible();
    await expect(participantsBreadcrumb.getByText("Participants")).toHaveAttribute(
      "aria-current",
      "page",
    );

    await page.getByRole("button", { name: "Tambah Participant" }).click();
    const createDialog = page.getByRole("dialog", { name: "Tambah Participant" });
    await expect(createDialog).toBeVisible();

    await createDialog.getByLabel("ID Participant").fill(participantId);
    await createDialog.getByLabel("Batch").fill("2");
    await createDialog.getByLabel("Nama Lengkap").fill(fullName);
    await createDialog.getByLabel("Kelompok").fill("Remaja");
    await createDialog.getByLabel("Desa").fill("Desa QA");
    await createDialog.getByRole("button", { name: "Simpan Participant" }).click();

    await expect(createDialog).toBeHidden();
    await expect(page.getByRole("status")).toContainText(participantId);

    // Filter to the newly created participant & verify Batch badge
    await page.getByLabel("Cari ID atau Nama Participant").fill(participantId);
    const row = page.locator("tbody tr", { hasText: participantId });
    await expect(row).toBeVisible();
    await expect(row).toContainText("Batch 2");

    // Open QR Preview modal via row DropdownMenu and dismiss via Escape
    await row.getByRole("button", { name: `Aksi untuk ${fullName}` }).click();
    await page.getByRole("menuitem", { name: "Lihat QR Code" }).click();
    const qrDialog = page.getByRole("dialog", { name: "QR Code Participant" });
    await expect(qrDialog).toBeVisible();
    await expect(qrDialog.getByText("Kartu QR GENSUS")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(qrDialog).toBeHidden();

    // Toggle status Aktif -> Nonaktif via row DropdownMenu
    await row.getByRole("button", { name: `Aksi untuk ${fullName}` }).click();
    await page.getByRole("menuitem", { name: "Nonaktifkan" }).click();
    await expect(row).toContainText("Nonaktif");

    // Clean up temporary E2E participant via row DropdownMenu + ConfirmDialog
    await row.getByRole("button", { name: `Aksi untuk ${fullName}` }).click();
    await page.getByRole("menuitem", { name: "Hapus Participant" }).click();
    const deleteParticipantDialog = page.getByRole("dialog", { name: "Hapus Participant" });
    await expect(deleteParticipantDialog).toBeVisible();
    await deleteParticipantDialog.getByRole("button", { name: "Hapus Participant" }).click();
    await expect(page.getByRole("status")).toContainText(`Participant ${fullName} dihapus.`);

    // 2. Committee page
    await gotoApp(page, "/committees");
    await expect(page.getByRole("heading", { name: "Committee Management" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "admin@gensus.local" })).toBeVisible();
    await expect(page.locator("tbody tr", { hasText: /panitia/i }).first()).toBeVisible();

    await logout(page);
  });

  test("Admin runs Session lifecycle, 24h time, QR Attendance, Manual Attendance, and Closing Roll Call", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const suffix = String(Date.now()).slice(-6);
    const sessionName = `Pengajian E2E ${suffix}`;

    await loginAs(page, E2E_ACCOUNTS.admin.username, E2E_ACCOUNTS.admin.password);

    // 1. Create temporary Session using 24-hour time inputs (00.00-24.00, no AM/PM)
    await gotoApp(page, "/sessions");
    await expect(page.getByRole("heading", { name: "Session Management" })).toBeVisible();
    await page.getByRole("button", { name: "Buat Session" }).click();

    const createDialog = page.getByRole("dialog", { name: "Buat Session Baru" });
    await expect(createDialog).toBeVisible();
    await createDialog.getByLabel("Nama Session").fill(sessionName);
    await createDialog.getByLabel("Tanggal Session").fill("2026-12-25");
    await selectDropdownOption(page, createDialog, "Jam Waktu Mulai", "19");
    await selectDropdownOption(page, createDialog, "Menit Waktu Mulai", "00");
    await selectDropdownOption(page, createDialog, "Jam Waktu Selesai", "21");
    await selectDropdownOption(page, createDialog, "Menit Waktu Selesai", "00");
    await createDialog.getByRole("button", { name: "Buat Session" }).click();

    await expect(createDialog).toBeHidden();
    const sessionRow = page.locator("tbody tr", { hasText: sessionName });
    await expect(sessionRow).toBeVisible();
    // Verify dd-mm-yyyy date format and 24-hour time without AM/PM
    await expect(sessionRow).toContainText("25-12-2026");
    await expect(sessionRow).toContainText("19:00–21:00 WIB");

    // 2. Open Session Detail and verify nested Breadcrumb + start session (Terjadwal -> Berlangsung)
    await sessionRow.getByRole("link", { name: "Detail" }).click();
    await expect(page.getByRole("heading", { name: sessionName })).toBeVisible();
    const sessionBreadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(sessionBreadcrumb.getByRole("link", { name: "Sessions" })).toBeVisible();
    await expect(sessionBreadcrumb.getByText("Session Detail")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await page.getByRole("button", { name: "Mulai Session" }).click();
    await expect(page.getByRole("button", { name: "Scan QR" })).toBeVisible();

    // 3. QR Attendance workflow: invalid token rejected, valid token recorded, duplicate rejected
    await page.getByRole("button", { name: "Scan QR" }).click();
    const qrModal = page.getByRole("dialog", { name: "QR Code Attendance" });
    await expect(qrModal).toBeVisible();

    const tokenInput = qrModal.getByLabel(/Input Token QR/i);
    await tokenInput.fill("INVALID-QR-TOKEN-E2E");
    await qrModal.getByRole("button", { name: "Catat" }).click();
    await expect(qrModal.getByRole("alert")).toBeVisible();

    await tokenInput.fill("qr-dev-gns-0002-v1");
    await qrModal.getByRole("button", { name: "Catat" }).click();
    await expect(qrModal.getByRole("status")).toContainText("GNS-02");

    // Duplicate scan rejected cleanly
    await tokenInput.fill("qr-dev-gns-0002-v1");
    await qrModal.getByRole("button", { name: "Catat" }).click();
    await expect(qrModal.getByRole("alert")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(qrModal).toBeHidden();

    // 4. Manual Attendance update (GNS-03 Budi Santoso -> Sick -> Present)
    await selectDropdownOption(page, page, "Attendance status untuk Budi Santoso", "Sick");
    await expect(page.getByRole("status")).toContainText("SICK");
    await selectDropdownOption(page, page, "Attendance status untuk Budi Santoso", "Present");
    await expect(page.getByRole("status")).toContainText("PRESENT");

    // 5. Closing Roll Call (3-state Stayed Until the End without technical TRUE/FALSE/NULL labels)
    await page.getByRole("tab", { name: /Closing Roll Call/i }).click();
    await expect(page.getByText("(TRUE)")).toHaveCount(0);
    await expect(page.getByText("(FALSE)")).toHaveCount(0);
    await expect(page.getByText("(NULL)")).toHaveCount(0);
    const scannedItem = page.locator("li", { hasText: "GNS-02" });
    await expect(scannedItem).toBeVisible();
    await scannedItem.getByRole("button", { name: "Sampai Selesai" }).click();
    await expect(scannedItem).toContainText("Sampai Selesai");

    await scannedItem.getByRole("button", { name: "Pulang Awal" }).click();
    await expect(scannedItem).toContainText("Pulang Awal");

    // 6. Clean up temporary E2E session: Cancel -> Delete (via accessible ConfirmDialog)
    await page.getByRole("button", { name: "Batalkan" }).click();
    const cancelSessionDialog = page.getByRole("dialog", { name: "Batalkan Session" });
    await expect(cancelSessionDialog).toBeVisible();
    await cancelSessionDialog.getByRole("button", { name: "Batalkan Session" }).click();
    await expect(page.getByRole("status")).toContainText("Status Session diperbarui");

    // Navigate back via Breadcrumb parent link and clean up cancelled session via DropdownMenu
    await page
      .getByRole("navigation", { name: "Breadcrumb" })
      .getByRole("link", { name: "Sessions" })
      .click();
    await expect(page).toHaveURL(/\/sessions$/);
    const cancelledRow = page.locator("tbody tr", { hasText: sessionName });
    await expect(cancelledRow).toBeVisible();
    await cancelledRow.getByRole("button", { name: `Aksi untuk ${sessionName}` }).click();
    await page.getByRole("menuitem", { name: "Hapus Session" }).click();
    const deleteSessionDialog = page.getByRole("dialog", { name: "Hapus Session" });
    await expect(deleteSessionDialog).toBeVisible();
    await deleteSessionDialog.getByRole("button", { name: "Hapus Session" }).click();
    await expect(page.getByRole("status")).toContainText(`Session "${sessionName}" dihapus.`);

    await logout(page);
  });

  test("Admin reviews Session History, Monthly Recap, and read-only Audit Log", async ({
    page,
  }) => {
    await loginAs(page, E2E_ACCOUNTS.admin.username, E2E_ACCOUNTS.admin.password);

    // 1. Session History
    await gotoApp(page, "/history");
    await expect(page.getByRole("heading", { name: "Session History" })).toBeVisible();
    await expect(page.locator("tbody tr").first()).toBeVisible();

    // 2. Monthly Recap + Export DropdownMenu
    await gotoApp(page, "/recap");
    await expect(page.getByRole("heading", { name: /Monthly Recap/i })).toBeVisible();
    await page.getByRole("button", { name: "Export" }).click();
    await expect(page.getByRole("menuitem", { name: /Excel/i })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: /PDF/i })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: /Print|Cetak/i })).toBeVisible();
    await page.keyboard.press("Escape");

    // 3. Audit Log (strictly read-only + Detail modal)
    await gotoApp(page, "/audit-logs");
    await expect(page.getByRole("heading", { name: "Audit Log" })).toBeVisible();
    await expect(page.getByText("Append-only · Read-only")).toBeVisible();
    await expect(page.getByRole("button", { name: /^(Hapus|Delete|Edit)$/i })).toHaveCount(0);

    await selectDropdownOption(page, page, "Role Aktor", "Admin");
    await selectDropdownOption(page, page, "Tipe Aktivitas", "Login Berhasil");
    const firstLogRow = page.locator("tbody tr").first();
    await expect(firstLogRow).toBeVisible();

    await firstLogRow.getByRole("button").click();
    const detailDialog = page.getByRole("dialog", { name: "Detail Catatan Audit Log" });
    await expect(detailDialog).toBeVisible();
    await expect(detailDialog.getByText("LOGIN_SUCCESS")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(detailDialog).toBeHidden();

    await logout(page);
  });
});
