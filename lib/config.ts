// Read environment variables lazily so importing this module never throws
// (for example during `next build`). Missing values fail when first used.
export function getEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return value && Number.isInteger(n) && n > 0 ? n : fallback;
}

// Chat defaults to Google's Gemini API free tier, embeddings to Jina AI's free
// tokens. Both use OpenAI-compatible endpoints, so any compatible provider works
// by changing these values.
export const env = {
  llmBaseUrl: process.env.LLM_BASE_URL ?? "https://generativelanguage.googleapis.com/v1beta/openai/",
  chatModel: process.env.CHAT_MODEL ?? "gemini-3.5-flash-lite",
  embeddingBaseUrl: process.env.EMBEDDING_BASE_URL ?? "https://api.jina.ai/v1",
  embeddingModel: process.env.EMBEDDING_MODEL ?? "jina-embeddings-v5-text-small",
  // Must match the embedding model's output and the Astra collection's dimension.
  embeddingDimension: positiveInt(process.env.EMBEDDING_DIMENSION, 1024),
  retrievalK: 10,
};