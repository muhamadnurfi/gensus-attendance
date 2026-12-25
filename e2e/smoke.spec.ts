import { expect, test } from "@playwright/test";

test("redirects unauthenticated visitors to login and exposes health endpoint", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Masuk ke GENSUS" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveCount(0);

  await page.goto("/change-password");
  await expect(page).toHaveURL(/\/login$/);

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

test("maintains zero horizontal overflow, stable canvas, and >=16px mobile inputs across narrow viewports", async ({
  page,
}) => {
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Masuk ke GENSUS" })).toBeVisible();

    const metrics = await page.evaluate(() => {
      const htmlStyle = getComputedStyle(document.documentElement);
      const canvas = document.querySelector(".eco-shell-canvas");
      const canvasAttachment = canvas ? getComputedStyle(canvas).backgroundAttachment : "scroll";
      const input = document.querySelector("#login-identifier");
      const inputFontSize = input ? Number.parseFloat(getComputedStyle(input).fontSize) : 16;
      return {
        innerWidth: window.innerWidth,
        docScrollWidth: document.documentElement.scrollWidth,
        bodyScrollWidth: document.body.scrollWidth,
        htmlOverflowX: htmlStyle.overflowX,
        canvasAttachment,
        inputFontSize,
      };
    });

    expect(metrics.docScrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
    expect(metrics.bodyScrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
    expect(metrics.htmlOverflowX).toBe("clip");
    expect(metrics.canvasAttachment).not.toContain("fixed");
    expect(metrics.inputFontSize).toBeGreaterThanOrEqual(16);
  }
});
