import { expect, test } from "@playwright/test";

test("redirects unauthenticated visitors to login and exposes health endpoint", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Masuk ke GENSUS" })).toBeVisible();

  const healthResponse = await request.get("/api/health");
  expect(healthResponse.ok()).toBe(true);
  const body = await healthResponse.json();
  expect(body.app).toBe("gensus-attendance");
});
