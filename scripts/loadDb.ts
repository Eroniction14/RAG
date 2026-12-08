/**
 * One-off seeding from your machine:  npm run seed
 * The same ingestion runs on schedule in production via /api/cron/refresh.
 */
import "dotenv/config";
import { ensureCollection, seedAll } from "../lib/ingest";

async function main(): Promise<void> {
  await ensureCollection();
  const result = await seedAll();

  console.log("");
  for (const ok of result.ok) {
    console.log(
      ok.skipped
        ? `Unchanged, skipped: ${ok.url}`
        : `Stored ${ok.chunks} chunks (${ok.embedded} newly embedded) from ${ok.url}`,
    );
  }
  for (const f of result.failed) console.error(`Failed ${f.url}: ${f.error}`);

  if (result.failed.length > 0) {
    console.warn(`${result.failed.length} source(s) failed. Other sources were still seeded.`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("Seeding failed:", err);
  process.exit(1);
});