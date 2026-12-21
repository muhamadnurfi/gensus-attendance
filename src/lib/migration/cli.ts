import path from "node:path";
import { createDb } from "@/lib/db";
import { getProcessRuntimeEnv } from "@/lib/env";
import { cleanupDevDomainData, executeHistoricalMigration } from "./executor";
import { readSourceCsv } from "./parser";
import { buildHistoricalMigrationPlan } from "./transformer";

function parseArgs(argv: string[]) {
  const args = new Set(argv);
  const getArgValue = (flag: string): string | undefined => {
    const idx = argv.indexOf(flag);
    return idx >= 0 ? argv[idx + 1] : undefined;
  };

  return {
    cleanupDev: args.has("--cleanup-dev"),
    apply: args.has("--apply"),
    runImport: args.has("--import"),
    allowProduction: args.has("--allow-production"),
    masterPath:
      getArgValue("--master") ??
      path.join(process.cwd(), "data", "migration", "Master_Peserta.csv"),
    attendancePath:
      getArgValue("--attendance") ??
      path.join(process.cwd(), "data", "migration", "Absensi_Realtime.csv"),
    batchKey: getArgValue("--batch-key") ?? "gensus-historical-2026-batch1",
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const env = getProcessRuntimeEnv();

  // Mode 1: DEV dummy cleanup (dry-run by default; requires explicit --apply)
  if (opts.cleanupDev) {
    const conn = createDb(env);
    try {
      const result = await cleanupDevDomainData(conn.db, env, { apply: opts.apply });
      console.log(`=== DEV Domain Cleanup (${result.mode.toUpperCase()}) ===`);
      console.log(JSON.stringify(result, null, 2));
      if (!opts.apply) {
        console.log(
          "\nDry-run selesai (0 baris dihapus). Tambahkan --apply hanya setelah disetujui untuk mengeksekusi cleanup DEV.",
        );
      }
      return;
    } finally {
      await conn.close();
    }
  }

  // Mode 2: Default `validate` (strictly read-only, zero DB writes) or explicit `--import`
  const masterSource = readSourceCsv(opts.masterPath);
  const attendanceSource = readSourceCsv(opts.attendancePath);
  const plan = buildHistoricalMigrationPlan(masterSource, attendanceSource);

  console.log("=== GENSUS Historical Data Migration — Validation Summary ===");
  console.log("Source files:", JSON.stringify(plan.sourceFiles, null, 2));
  console.log("Summary:", JSON.stringify(plan.summary, null, 2));
  console.log("\nPer-Session Preview:");
  console.table(
    plan.perSessionSummary.map((s) => ({
      date: s.sessionDate,
      overnight: s.isOvernight ? "Ya" : "Tidak",
      enrolled: s.enrolled,
      noRecord: s.noRecord,
      present: s.present,
      true: s.presentTrue,
      false: s.presentFalse,
      null: s.presentNull,
      excused: s.excused,
      sick: s.sick,
      absent: s.absent,
      ignored: s.ignoredScans,
    })),
  );

  if (plan.ignoredScans.length > 0) {
    console.log("\nIgnored Source Scans (recorded in exception report):");
    console.table(plan.ignoredScans);
  }

  if (plan.blockingErrors.length > 0) {
    console.error("\nBLOCKING ERRORS FOUND:");
    for (const err of plan.blockingErrors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  if (!opts.runImport) {
    console.log(
      "\nMode default `validate` lulus tanpa blocking error (0 perubahan database). Gunakan flag `--import` secara eksplisit saat siap mengimpor.",
    );
    return;
  }

  const conn = createDb(env);
  try {
    const result = await executeHistoricalMigration(conn.db, env, plan, {
      mode: "import",
      allowProduction: opts.allowProduction,
      batchKey: opts.batchKey,
    });
    console.log("\n=== Historical Import Completed ===");
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await conn.close();
  }
}

main().catch((error) => {
  console.error("Migration Tool gagal:", error instanceof Error ? error.message : error);
  process.exit(1);
});
