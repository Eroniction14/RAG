/**
 * Retrieval evaluation. For each question, checks whether any retrieved chunk
 * contains the expected keyword. This measures whether the right information is
 * being found. It does not grade the model's final answer.
 *
 *   npm run eval
 *   EVAL_THRESHOLD=0.9 npm run eval
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { retrieve } from "../lib/rag";

type EvalCase = { question: string; expectKeyword: string };

async function main(): Promise<void> {
  const cases: EvalCase[] = JSON.parse(
    readFileSync(resolve(process.cwd(), "evals/questions.json"), "utf8"),
  );
  const threshold = Number(process.env.EVAL_THRESHOLD ?? 0.8);

  let hits = 0;
  for (const c of cases) {
    const chunks = await retrieve(c.question);
    const found = chunks.some((ch) =>
      ch.text.toLowerCase().includes(c.expectKeyword.toLowerCase()),
    );
    if (found) hits++;
    console.log(`${found ? "PASS" : "FAIL"}  ${c.question}  (expect: "${c.expectKeyword}")`);
  }

  const rate = cases.length ? hits / cases.length : 0;
  console.log(`\nRetrieval hit rate: ${(rate * 100).toFixed(0)}% (${hits}/${cases.length})`);
  if (rate < threshold) {
    console.error(`Below threshold of ${(threshold * 100).toFixed(0)}%`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("Evaluation failed:", err);
  process.exit(1);
});
