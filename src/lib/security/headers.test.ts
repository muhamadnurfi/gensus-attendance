import { describe, expect, it } from "vitest";
import { applySecurityHeaders, HSTS_HEADER_VALUE } from "./headers";

describe("HTTP security headers (Stage 10 — PRD Section 21)", () => {
  it("applies baseline OWASP headers including camera=(self) for QR scanner", async () => {
    const original = new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });

    const secured = applySecurityHeaders(
      original,
      "https://gensus-attendance-prod.muhamadnurfi.workers.dev/api/health",
    );

    expect(secured.status).toBe(200);
    expect(secured.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(secured.headers.get("X-Frame-Options")).toBe("DENY");
    expect(secured.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(secured.headers.get("Permissions-Policy")).toBe(
      "camera=(self), microphone=(), geolocation=()",
    );
    expect(secured.headers.get("Strict-Transport-Security")).toBe(HSTS_HEADER_VALUE);
    await expect(secured.json()).resolves.toEqual({ ok: true });
  });

  it("omits HSTS on non-HTTPS local development URLs", () => {
    const original = new Response("<html>ok</html>", {
      status: 200,
      headers: { "content-type": "text/html" },
    });

    const secured = applySecurityHeaders(original, "http://localhost:3000/dashboard");

    expect(secured.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(secured.headers.get("Strict-Transport-Security")).toBeNull();
  });

  it("preserves multiple Set-Cookie headers emitted by Better Auth without overwriting", () => {
    const headers = new Headers();
    headers.append("Set-Cookie", "better-auth.session_token=abc; Path=/; HttpOnly; SameSite=Lax");
    headers.append("Set-Cookie", "gensus.pref=1; Path=/");
    const original = new Response(null, { status: 302, headers });

    const secured = applySecurityHeaders(
      original,
      "https://gensus-attendance-prod.muhamadnurfi.workers.dev/api/auth/sign-in/email",
    );

    expect(secured.status).toBe(302);
    expect(secured.headers.getSetCookie()).toHaveLength(2);
    expect(secured.headers.get("X-Frame-Options")).toBe("DENY");
  });
});
