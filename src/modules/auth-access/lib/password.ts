/**
 * ADR 0002 — WebCrypto PBKDF2-HMAC-SHA-256 password hasher for Cloudflare Workers Free Tier.
 *
 * Cloudflare `workerd` enforces a hard cap of 100,000 iterations for `crypto.subtle` PBKDF2
 * and executes it in native BoringSSL, keeping CPU time well below the 10ms Free Tier cap.
 *
 * Stored format: `pbkdf2_sha256$<iterations>$<salt_hex>$<hash_hex>`
 */
const ALGORITHM_TAG = "pbkdf2_sha256";
export const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const DERIVED_BITS = 256;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }

  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }

  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

async function derivePbkdf2Bits(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );

  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: salt as BufferSource,
      iterations,
    },
    keyMaterial,
    DERIVED_BITS,
  );

  return new Uint8Array(derived);
}

export async function hashPasswordPbkdf2(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const derived = await derivePbkdf2Bits(password, salt, PBKDF2_ITERATIONS);
  return `${ALGORITHM_TAG}$${PBKDF2_ITERATIONS}$${toHex(salt)}$${toHex(derived)}`;
}

export async function verifyPasswordPbkdf2(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 4) {
    return false;
  }

  const [tag, iterationsRaw, saltHex, expectedHex] = parts;
  if (tag !== ALGORITHM_TAG || !iterationsRaw || !saltHex || !expectedHex) {
    return false;
  }

  const iterations = Number.parseInt(iterationsRaw, 10);
  if (!Number.isInteger(iterations) || iterations <= 0 || iterations > PBKDF2_ITERATIONS) {
    return false;
  }

  const salt = fromHex(saltHex);
  const expected = fromHex(expectedHex);
  if (!salt || !expected) {
    return false;
  }

  const actual = await derivePbkdf2Bits(password, salt, iterations);
  return constantTimeEqual(actual, expected);
}
