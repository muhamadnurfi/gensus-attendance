import { expect, type Locator, type Page } from "@playwright/test";

export const E2E_ACCOUNTS = {
  admin: {
    username: process.env.E2E_ADMIN_USERNAME ?? "admin",
    password: process.env.E2E_ADMIN_PASSWORD ?? "Admin1234!",
  },
  panitia: {
    username: process.env.E2E_PANITIA_USERNAME ?? "panitia1",
    password: process.env.E2E_PANITIA_PASSWORD ?? "Panitia1234!",
  },
  panitiaInactive: {
    username: process.env.E2E_PANITIA_INACTIVE_USERNAME ?? "panitia2",
    password: process.env.E2E_PANITIA_INACTIVE_PASSWORD ?? "Panitia1234!",
  },
} as const;

export async function waitForAppHydrated(page: Page): Promise<void> {
  await expect(page.locator('[data-hydrated="true"]').first()).toBeVisible();
}

export async function gotoApp(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await waitForAppHydrated(page);
}

export async function loginAs(page: Page, username: string, password: string): Promise<void> {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Masuk ke GENSUS" })).toBeVisible();
  await expect(page.locator('form[data-hydrated="true"]')).toBeVisible();
  await page.getByLabel("Email atau Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: /^(Login|Masuk)$/ }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await waitForAppHydrated(page);
}

export async function openNavAndGetRegion(page: Page) {
  await waitForAppHydrated(page);
  const mobileMenuBtn = page.getByRole("button", { name: "Buka menu navigasi" });
  const desktopNav = page.getByRole("complementary", { name: "Navigasi utama" });
  await expect(mobileMenuBtn.or(desktopNav)).toBeVisible();
  if (await mobileMenuBtn.isVisible()) {
    await mobileMenuBtn.click();
    const drawer = page.getByRole("dialog", { name: "Menu navigasi mobile" });
    await expect(drawer).toBeVisible();
    return drawer;
  }
  return desktopNav;
}

export async function selectDropdownOption(
  page: Page,
  scope: Page | Locator,
  label: string | RegExp,
  optionName: string | RegExp,
): Promise<void> {
  await scope.getByLabel(label).click();
  await page
    .getByRole("option", { name: optionName, exact: typeof optionName === "string" })
    .click();
}

export async function logout(page: Page): Promise<void> {
  const navRegion = await openNavAndGetRegion(page);
  const directLogoutButton = navRegion.getByRole("button", { name: "Keluar" });
  if (await directLogoutButton.isVisible()) {
    await directLogoutButton.click();
    await expect(page).toHaveURL(/\/login$/);
    return;
  }

  await navRegion.getByRole("button", { name: /Menu akun/i }).click();
  await page.getByRole("menuitem", { name: "Keluar" }).click();
  await expect(page).toHaveURL(/\/login$/);
}
