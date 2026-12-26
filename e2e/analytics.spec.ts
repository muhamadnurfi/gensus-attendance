import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { E2E_ACCOUNTS, gotoApp, loginAs, logout, openNavAndGetRegion } from "./helpers";

test.describe("Stage 13 — Attendance Analytics (Desktop & Mobile, RBAC & Export)", () => {
  test("Admin accesses /analytics via navigation, uses filters & CSV export, drills down to participant, with zero overflow", async ({
    page,
  }) => {
    await loginAs(page, E2E_ACCOUNTS.admin.username, E2E_ACCOUNTS.admin.password);

    // 1. Navigate to Analytics via sidebar / mobile drawer
    const navRegion = await openNavAndGetRegion(page);
    const analyticsLink = navRegion.getByRole("link", { name: "Analytics" });
    await expect(analyticsLink).toBeVisible();
    await analyticsLink.click();

    await expect(page).toHaveURL(/\/analytics$/);
    await expect(page.getByRole("heading", { name: "Analisis Kehadiran GENSUS" })).toBeVisible();

    // Verify Breadcrumb: Dashboard > Analytics
    const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(breadcrumb.getByRole("link", { name: "Dashboard" })).toBeVisible();
    await expect(breadcrumb.getByText("Analytics")).toHaveAttribute("aria-current", "page");

    // 2. Verify core Analytics sections render cleanly
    await expect(page.getByRole("region", { name: "Ringkasan KPI Analytics" })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Perbandingan Attendance Rate antarperiode" }),
    ).toBeVisible();
    await expect(page.getByRole("region", { name: "Distribusi status kehadiran" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Ringkasan Closing Roll Call" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Grafik tren kehadiran bulanan" })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Perbandingan kehadiran per Desa (Village)" }),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Peserta dengan kehadiran tertinggi" }),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Peserta dengan kehadiran terendah" }),
    ).toBeVisible();

    // 3. Verify zero horizontal overflow on initial load (Desktop & Mobile)
    const initialOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth > window.innerWidth + 2 ||
        document.body.scrollWidth > window.innerWidth + 2,
    );
    expect(initialOverflow).toBe(false);

    // 4. Verify Admin-only Export DropdownMenu (Excel, PDF, CSV, Print) & actual CSV download
    const exportBtn = page.getByRole("button", { name: "Export" });
    await expect(exportBtn).toBeVisible();
    await exportBtn.click();

    await expect(page.getByRole("menuitem", { name: "Export Excel (.xlsx)" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Export PDF (.pdf)" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Export CSV (.csv)" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Print / Cetak" })).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("menuitem", { name: "Export CSV (.csv)" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^gensus-attendance-analytics-.*\.csv$/);
    const downloadPath = await download.path();
    if (downloadPath) {
      const csvContent = await readFile(downloadPath, "utf8");
      expect(csvContent.startsWith("\uFEFF")).toBe(true);
      expect(csvContent).toContain("GENSUS Attendance System — Attendance Analytics");
      expect(csvContent).toContain("ANALISIS PER DESA (VILLAGE)");
      expect(csvContent).toContain("ANALISIS KEHADIRAN PESERTA");
    }

    // 5. Test preset & Village segment filter + Reset
    const thisMonthBtn = page.getByRole("button", { name: "Bulan Ini" });
    await thisMonthBtn.click();
    await expect(thisMonthBtn).toHaveAttribute("aria-pressed", "true");

    const allPeriodsBtn = page.getByRole("button", { name: "Semua Periode" });
    await allPeriodsBtn.click();
    await expect(allPeriodsBtn).toHaveAttribute("aria-pressed", "true");

    await page.getByLabel("Filter Desa (Village)").click();
    const villageOptions = page.getByRole("option");
    const optionCount = await villageOptions.count();
    if (optionCount > 1) {
      const selectedVillageName = (await villageOptions.nth(1).textContent())?.trim() ?? "";
      await villageOptions.nth(1).click();
      if (selectedVillageName) {
        await expect(page.getByText(`Desa: ${selectedVillageName}`).first()).toBeVisible();
      }
      const resetBtn = page.getByRole("button", { name: "Reset" });
      await expect(resetBtn).toBeVisible();
      await resetBtn.click();
      await expect(resetBtn).toBeHidden();
    } else {
      await page.keyboard.press("Escape");
    }

    // 6. Test drill-down to Participant Profile when participants exist
    const firstParticipantLink = page.locator('a[href^="/participants/"]').first();
    if (await firstParticipantLink.isVisible()) {
      await firstParticipantLink.click();
      await expect(page).toHaveURL(/\/participants\/[^/]+$/);
      await expect(
        page.getByRole("heading", { name: "Participant Profile & Attendance History" }),
      ).toBeVisible();
    }

    await logout(page);
  });

  test("Panitia accesses /analytics strictly read-only without Export controls and zero overflow", async ({
    page,
  }) => {
    await loginAs(page, E2E_ACCOUNTS.panitia.username, E2E_ACCOUNTS.panitia.password);

    await gotoApp(page, "/analytics");
    await expect(page.getByRole("heading", { name: "Analisis Kehadiran GENSUS" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Ringkasan KPI Analytics" })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Perbandingan kehadiran per Desa (Village)" }),
    ).toBeVisible();

    // Panitia must NEVER see Export button (report:export is Admin-only)
    await expect(page.getByRole("button", { name: "Export" })).toHaveCount(0);

    // Zero horizontal overflow on both Desktop and Mobile
    const hasOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth > window.innerWidth + 2 ||
        document.body.scrollWidth > window.innerWidth + 2,
    );
    expect(hasOverflow).toBe(false);

    await logout(page);
  });
});
