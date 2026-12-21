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
  expect(healthResponse.headers()["x-content-type-options"]).toBe("nosniff");
  expect(healthResponse.headers()["x-frame-options"]).toBe("DENY");
  expect(healthResponse.headers()["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(healthResponse.headers()["permissions-policy"]).toBe(
    "camera=(self), microphone=(), geolocation=()",
  );
  const body = await healthResponse.json();
  expect(body.app).toBe("gensus-attendance");
});
