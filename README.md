# F1GPT

A Formula 1 chatbot built with retrieval-augmented generation (RAG). Ask about drivers, teams, rules and results, and it answers from up-to-date Wikipedia and news pages rather than only the model's training data. It runs entirely on free tiers.

## How it works

1. **Ingestion.** `npm run seed` fetches each page in `lib/sources.ts`, strips navigation boxes, references and other boilerplate, and splits the text into ~1,000-character chunks. Each chunk is prefixed with its page title (so a chunk from the 2026 season page says "2026") and embedded.
2. **Incremental refresh.** Unchanged pages are skipped, and on changed pages only the edited chunks are re-embedded. Stored vectors are reused for the rest, so a refresh usually costs a few dozen embeddings instead of hundreds.
3. **Retrieval.** For each question, follow-ups like "what team does he drive for?" are first rewritten into a standalone query. The query is embedded and the 10 closest chunks are pulled from the vector database.
4. **Answering.** The model gets those chunks and today's date, answers from them, says which season a "current" answer comes from, and flags when it has to fall back on its own knowledge. The answer streams to the browser.

## Stack

| Part | Service | Free tier |
| --- | --- | --- |
| App and hosting | Next.js 15 on [Vercel](https://vercel.com) Hobby | Free for personal projects, including one cron job run per day |
| Vector database | [DataStax Astra DB](https://astra.datastax.com) | Monthly free credits. The database is suspended if they run out. |
| Embeddings | [Jina AI](https://jina.ai) `jina-embeddings-v5-text-small` | 10 million free tokens per API key (one-time). Models are licensed for non-commercial use. |
| Chat model | [Google Gemini](https://aistudio.google.com/apikey) `gemini-3.5-flash-lite` | Free tier with per-minute and per-day limits. Free-tier prompts may be used by Google to improve its products outside the EU, UK and Switzerland. |

Chat and embeddings both use OpenAI-compatible APIs, so either can be swapped for another provider by changing environment variables. Free-tier limits change often, so check each provider's current terms.

## Running locally

Requirements: Node.js 20+, plus accounts with Astra DB, Jina AI and Google AI Studio.

```bash
npm install
cp .env.example .env    # fill in your keys
npm run seed            # load the data (a few minutes the first time)
npm run dev             # http://localhost:3000
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run seed` | Ingests all sources. Safe to re-run: unchanged content isn't re-embedded. |
| `npm run eval` | Checks that retrieval finds the expected fact for each question in `evals/questions.json`. Fails below `EVAL_THRESHOLD` (default 0.8). |
| `npm run dev` / `build` / `start` | Standard Next.js commands |

Run `npm run eval` after changing sources, chunking or the embedding model. The DRS question is a known weak spot: the term barely appears in the current sources, and vector search handles short acronyms poorly.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `ASTRA_DB_APPLICATION_TOKEN` | Astra DB token |
| `ASTRA_DB_API_ENDPOINT` | Astra DB API endpoint URL |
| `ASTRA_DB_NAMESPACE` | Keyspace name, usually `default_keyspace` |
| `ASTRA_DB_COLLECTION` | Collection name. Created automatically on the first seed. |
| `LLM_API_KEY` | Gemini API key |
| `LLM_BASE_URL` | Chat endpoint. Defaults to Gemini's OpenAI-compatible URL. |
| `CHAT_MODEL` | Chat model name |
| `EMBEDDING_API_KEY` | Jina API key |
| `EMBEDDING_BASE_URL` | Embedding endpoint. Defaults to Jina. |
| `EMBEDDING_MODEL` | Embedding model name |
| `EMBEDDING_DIMENSION` | Vector size. Must match the collection. |
| `CRON_SECRET` | Protects `/api/cron/refresh`. Vercel Cron sends it as a bearer token. |

Changing `EMBEDDING_MODEL` or `EMBEDDING_DIMENSION` requires a new collection name and a full re-seed, because vectors from different models can't be compared.

## Deploying to Vercel

1. Push the repository to GitHub. `.env` is git-ignored, so keys stay out of the repo.
2. In Vercel, choose **Add New → Project** and import the repository.
3. Add every variable from `.env.example` under **Settings → Environment Variables**.
4. Deploy. `vercel.json` schedules `/api/cron/refresh` daily at 06:00 UTC.

Run `npm run seed` locally once before the first deploy, so the database already has data. Later refreshes only process what changed.

## Project structure

```
app/
  page.tsx              Chat interface
  api/chat/route.ts     Retrieval + streamed answers, rate limited
  api/cron/refresh/     Scheduled re-ingestion
lib/
  rag.ts                Embeddings, query rewriting, retrieval, prompt
  ingest.ts             Fetching, cleaning, chunking, incremental embedding
  sources.ts            Pages to ingest
  config.ts             Environment and defaults
  rateLimit.ts          Per-IP request limiter
scripts/                Seed and evaluation scripts
evals/questions.json    Retrieval test questions
```

## Limitations

- **No authentication.** Anyone with the URL can use the chatbot and your free-tier quota. Each IP is limited to 20 questions per 10 minutes, but limits are kept in memory per server instance, so they're approximate on Vercel.
- **Freshness depends on the refresh.** Answers are only as current as the last successful ingestion.
- **Sources can change or block bots.** Sites that blocked scraping were removed. Check terms of use and `robots.txt` before adding new sources.