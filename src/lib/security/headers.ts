/**
 * Runtime-agnostic HTTP security headers applied to every SSR and API response.
 * Works identically on Cloudflare Workers and Node.js (Fetch Web Standard Response).
 */
export const BASE_SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ["X-Content-Type-Options", "nosniff"],
  ["X-Frame-Options", "DENY"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
  // `camera=(self)` is required so Panitia & Admin can scan QR codes via mobile/desktop camera.
  ["Permissions-Policy", "camera=(self), microphone=(), geolocation=()"],
];

export const HSTS_HEADER_VALUE = "max-age=31536000; includeSubDomains";

function isHttpsUrl(requestUrl: string): boolean {
  try {
    return new URL(requestUrl).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Returns a new Response with baseline security headers applied while preserving
 * existing headers (including multiple `Set-Cookie` headers) and the streaming body.
 */
export function applySecurityHeaders(response: Response, requestUrl: string): Response {
  if (response.status === 101) {
    return response;
  }

  const headers = new Headers(response.headers);

  for (const [name, value] of BASE_SECURITY_HEADERS) {
    if (!headers.has(name)) {
      headers.set(name, value);
    }
  }

  if (isHttpsUrl(requestUrl) && !headers.has("Strict-Transport-Security")) {
    headers.set("Strict-Transport-Security", HSTS_HEADER_VALUE);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
