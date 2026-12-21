import { bootstrapInitialAdmin } from "./bootstrap-admin";
import { createDb } from "./index";

async function main() {
  const databaseUrl = process.env.DATABASE_URL_DIRECT ?? process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL_DIRECT atau DATABASE_URL wajib diisi untuk bootstrap Admin.");
  }

  const fullName = process.env.BOOTSTRAP_ADMIN_NAME ?? "";
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL ?? "";
  const username = process.env.BOOTSTRAP_ADMIN_USERNAME ?? "";
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? "";

  if (!fullName || !email || !username || !password) {
    throw new Error(
      "Variabel BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_USERNAME, dan BOOTSTRAP_ADMIN_PASSWORD wajib diisi.",
    );
  }

  const connection = createDb({ databaseUrl });
  try {
    const result = await bootstrapInitialAdmin(connection.db, {
      fullName,
      email,
      username,
      password,
    });

    if (result.status === "already_initialized") {
      console.log(
        `Bootstrap dilewati: sudah terdapat ${result.existingAdminCount} akun Admin aktif di database.`,
      );
      return;
    }

    // NEVER log password to stdout/stderr.
    console.log(
      `Admin awal berhasil dibuat: ${result.admin.fullName} <${result.admin.email}> (@${result.admin.username}) [id=${result.admin.id}]`,
    );
    console.log(
      "PENTING: Segera hapus BOOTSTRAP_ADMIN_PASSWORD dari shell atau file secret lokal Anda.",
    );
  } finally {
    await connection.close();
  }
}

main().catch((error) => {
  console.error("Bootstrap Admin gagal:", error instanceof Error ? error.message : error);
  process.exit(1);
});
