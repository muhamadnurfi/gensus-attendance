import { assertNotProduction, getProcessRuntimeEnv } from "../../env";
import { createDb } from "../index";
import { seedDevelopmentData } from "./index";

async function main() {
  const env = getProcessRuntimeEnv();

  // Hard guardrail: NEVER allow seeding against production APP_ENV or gensus-prod URL.
  assertNotProduction(env);

  const connection = createDb(env);
  try {
    const summary = await seedDevelopmentData(connection.db);
    console.log("Development seed completed:", JSON.stringify(summary));
  } finally {
    await connection.close();
  }
}

main().catch((error) => {
  console.error("Seed failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
