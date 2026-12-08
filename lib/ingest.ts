import { createHash } from "node:crypto";
import * as cheerio from "cheerio";
import { RecursiveCharacterTextSplitter } from "langchain/text_splitter";
import { getCollection, getDb } from "./astra";
import { getEnv, env } from "./config";
import { embed } from "./rag";
import { SOURCES } from "./sources";

// Free embedding tiers are rate-limited. Small batches plus retry-on-429 stay
// under per-minute limits, and reusing stored vectors for unchanged chunks keeps
// refreshes cheap.
const EMBED_BATCH = 50;
const INSERT_BATCH = 20;
const MAX_RETRIES = 6;
// Bump this when chunking changes, so the next run doesn't skip pages as unchanged.
const INGEST_VERSION = "3";

const splitter = new RecursiveCharacterTextSplitter({
  chunkSize: 1000,
  chunkOverlap: 150,
});

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Thrown when the per-day quota is used up. Retrying won't help until it resets. */
export class DailyQuotaError extends Error {}

function retryDelayMs(err: unknown): number | null {
  const e = err as { status?: number; message?: string } | null;
  if (e?.status !== 429) return null;
  const message = e.message ?? "";
  if (/per day/i.test(message)) {
    throw new DailyQuotaError(
      "Daily embedding quota reached. It resets at midnight Pacific time. Run the seed again after that.",
    );
  }
  const match = /retry in ([\d.]+)s/i.exec(message);
  return match ? Math.ceil(Number(match[1]) * 1000) + 1000 : 60_000;
}

async function embedWithRetry(texts: string[]): Promise<number[][]> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await embed(texts, "passage");
    } catch (err) {
      const wait = retryDelayMs(err);
      if (wait === null || attempt >= MAX_RETRIES) throw err;
      console.log(`  Rate limited, waiting ${Math.round(wait / 1000)}s before retrying...`);
      await sleep(wait);
    }
  }
}

export async function ensureCollection(): Promise<void> {
  const name = getEnv("ASTRA_DB_COLLECTION");
  const db = getDb();
  const existing = await db.listCollections();
  if (existing.some((c) => c.name === name)) return;

  await db.createCollection(name, {
    vector: { dimension: env.embeddingDimension, metric: "cosine" },
  });
}

export async function fetchReadableText(url: string): Promise<{ title: string; text: string }> {
  const res = await fetch(url, {
    headers: { "User-Agent": "F1GPT-seeder/1.0 (https://github.com/Eroniction14/RAG)" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);

  const $ = cheerio.load(await res.text());
  const title = $("title").first().text().trim() || url;

  // Page chrome and Wikipedia boilerplate. Navigation boxes are the big link
  // tables at the bottom of each article; they are dense with F1 names and
  // would otherwise match almost every question.
  $(
    [
      "script, style, noscript, nav, footer, header, aside, form, iframe, svg",
      "sup.reference, .reference, .reflist, .references, .mw-references-wrap",
      ".navbox, .vertical-navbox, .navbox-styles, .sidebar, .metadata",
      ".hatnote, .mw-editsection, .catlinks, .toc, #toc, .portalbox, .sistersitebox",
    ].join(", "),
  ).remove();

  const root = ["main", "article", "#content", "body"]
    .map((sel) => $(sel).first())
    .find((el) => el.length > 0);
  if (!root) return { title, text: "" };

  const clean = (s: string) => s.replace(/\s+/g, " ").trim();
  const seen = new Set<string>();

  // Headings, paragraphs and list items become blocks. Table rows become one
  // line with cells separated by " | ", which keeps standings and results readable.
  const text = root
    .find("h1, h2, h3, h4, p, li, tr")
    .map((_, el) => {
      if (el.tagName === "tr") {
        // A row that wraps a nested table would repeat that table's text.
        if ($(el).find("table").length > 0) return "";
        return $(el)
          .find("th, td")
          .map((__, cell) => clean($(cell).text()))
          .get()
          .filter((t) => t.length > 0)
          .join(" | ");
      }
      return clean($(el).text());
    })
    .get()
    .filter((t) => {
      if (t.length === 0 || seen.has(t)) return false;
      seen.add(t);
      return true;
    })
    .join("\n\n");

  return { title, text };
}

export type SourceResult = {
  url: string;
  chunks: number;
  embedded: number;
  skipped: boolean;
};

/** Replaces all stored chunks for one URL, re-embedding only chunks whose text changed. */
export async function seedSource(url: string): Promise<SourceResult> {
  const { title, text } = await fetchReadableText(url);
  const rawChunks = await splitter.splitText(text);
  if (rawChunks.length === 0) throw new Error(`No text extracted from ${url}`);

  // Prefix each chunk with its page title, so a chunk from the 2026 season page
  // says "2026" even when its own text doesn't.
  const pageTitle = title.replace(/\s+-\s+Wikipedia$/, "");
  const chunks = rawChunks.map((chunk) => `${pageTitle}\n\n${chunk}`);

  const contentHash = sha256(`${INGEST_VERSION}\n${title}\n${text}`);
  const collection = getCollection();

  // Whole page unchanged: nothing to do.
  if (await collection.findOne({ url, contentHash })) {
    return { url, chunks: 0, embedded: 0, skipped: true };
  }

  // Reuse stored vectors for chunks whose text (and embedding settings) are unchanged.
  const keyFor = (chunk: string) => sha256(`${env.embeddingModel}:${env.embeddingDimension}:passage\n${chunk}`);
  const chunkHashes = chunks.map(keyFor);

  const stored = await collection
    .find({ url }, { projection: { chunkHash: 1, $vector: 1 } })
    .toArray();
  const cached = new Map<string, number[]>();
  for (const doc of stored) {
    if (typeof doc.chunkHash === "string" && Array.isArray(doc.$vector)) {
      cached.set(doc.chunkHash, doc.$vector as number[]);
    }
  }

  // Embed everything new before touching the database, so a failure leaves old data intact.
  const toEmbed = chunks.map((_, i) => i).filter((i) => !cached.has(chunkHashes[i]));
  const fresh = new Map<number, number[]>();
  for (let start = 0; start < toEmbed.length; start += EMBED_BATCH) {
    const batch = toEmbed.slice(start, start + EMBED_BATCH);
    const vectors = await embedWithRetry(batch.map((i) => chunks[i]));
    batch.forEach((chunkIndex, k) => fresh.set(chunkIndex, vectors[k]));
  }

  await collection.deleteMany({ url });

  const fetchedAt = new Date().toISOString();
  const docs = chunks.map((chunk, i) => ({
    $vector: fresh.get(i) ?? cached.get(chunkHashes[i])!,
    text: chunk,
    title,
    url,
    chunkIndex: i,
    chunkHash: chunkHashes[i],
    contentHash,
    fetchedAt,
  }));

  for (let i = 0; i < docs.length; i += INSERT_BATCH) {
    await collection.insertMany(docs.slice(i, i + INSERT_BATCH));
  }
  return { url, chunks: docs.length, embedded: toEmbed.length, skipped: false };
}

export type SeedResult = {
  ok: SourceResult[];
  failed: { url: string; error: string }[];
};

/** Seeds every source. One failing source doesn't stop the others, but the daily quota does. */
export async function seedAll(sources: string[] = SOURCES): Promise<SeedResult> {
  const result: SeedResult = { ok: [], failed: [] };
  for (let i = 0; i < sources.length; i++) {
    const url = sources[i];
    console.log(`Processing ${url}`);
    try {
      result.ok.push(await seedSource(url));
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      result.failed.push({ url, error });
      if (err instanceof DailyQuotaError) {
        for (const rest of sources.slice(i + 1)) {
          result.failed.push({ url: rest, error: "Not attempted: daily embedding quota reached." });
        }
        break;
      }
    }
  }
  return result;
}