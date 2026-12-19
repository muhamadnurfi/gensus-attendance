import { expect, test } from "@playwright/test";
import { E2E_ACCOUNTS, loginAs, logout, openNavAndGetRegion } from "./helpers";

test.describe("Authentication, RBAC & Responsive Layout (PRD 6, 7, 20)", () => {
  test("rejects wrong credentials and inactive Panitia accounts cleanly", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator('form[data-hydrated="true"]')).toBeVisible();

    // 1. Invalid password
    await page.getByLabel("Email atau Username").fill(E2E_ACCOUNTS.admin.username);
    await page.getByLabel("Password", { exact: true }).fill("WrongPass999!");
    await page.getByRole("button", { name: "Masuk", exact: true }).click();
    const wrongAlert = page.getByRole("alert");
    await expect(wrongAlert).toContainText("tidak cocok");

    // 2. Inactive account (panitia2)
    await page.getByLabel("Email atau Username").fill(E2E_ACCOUNTS.panitiaInactive.username);
    await page.getByLabel("Password", { exact: true }).fill(E2E_ACCOUNTS.panitiaInactive.password);
    await page.getByRole("button", { name: "Masuk", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText(/nonaktif|tidak cocok/i);
  });

  test("Admin sees Admin Dashboard, Admin-only navigation, and can log out", async ({ page }) => {
    await loginAs(page, E2E_ACCOUNTS.admin.username, E2E_ACCOUNTS.admin.password);

    await expect(page.getByText("Dashboard Admin")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ringkasan Kehadiran GENSUS" })).toBeVisible();

    const navRegion = await openNavAndGetRegion(page);
    await expect(navRegion.getByRole("link", { name: "Committee" })).toBeVisible();
    await expect(navRegion.getByRole("link", { name: "Audit Log" })).toBeVisible();

    // If mobile drawer is open, test Escape dismissal before logging out
    const mobileDrawer = page.getByRole("dialog", { name: "Menu navigasi mobile" });
    if (await mobileDrawer.isVisible()) {
      await page.keyboard.press("Escape");
      await expect(mobileDrawer).toBeHidden();
    }

    // Verify no accidental body horizontal overflow on desktop or mobile
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    expect(hasOverflow).toBe(false);

    await logout(page);
  });

  test("Panitia sees Panitia Dashboard and is blocked from Admin-only routes", async ({ page }) => {
    await loginAs(page, E2E_ACCOUNTS.panitia.username, E2E_ACCOUNTS.panitia.password);

    await expect(page.getByText("Dashboard Panitia")).toBeVisible();

    const navRegion = await openNavAndGetRegion(page);
    await expect(navRegion.getByRole("link", { name: "Committee" })).toHaveCount(0);
    await expect(navRegion.getByRole("link", { name: "Audit Log" })).toHaveCount(0);

    // Direct URL access to Admin-only routes redirects Panitia back to /dashboard
    await page.goto("/committees");
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto("/audit-logs");
    await expect(page).toHaveURL(/\/dashboard$/);

    await logout(page);
  });
});
