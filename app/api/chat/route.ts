import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { env } from "@/lib/config";
import { checkRateLimit, clientKey } from "@/lib/rateLimit";
import { buildSystemMessage, openai, retrieve, standaloneQuery } from "@/lib/rag";
import type { ChatMessage } from "@/lib/types";

export const runtime = "nodejs";

const MAX_MESSAGES = 20;
const MAX_CHARS_PER_MESSAGE = 2000;

function isChatMessage(m: unknown): m is ChatMessage {
  if (typeof m !== "object" || m === null) return false;
  const { role, content } = m as Record<string, unknown>;
  return (
    (role === "user" || role === "assistant") &&
    typeof content === "string" &&
    content.trim().length > 0
  );
}

export async function POST(req: Request): Promise<Response> {
  const limit = checkRateLimit(clientKey(req));
  if (!limit.allowed) {
    return Response.json(
      { error: "Too many questions in a short time. Please wait a few minutes." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  const incoming = (body as { messages?: unknown })?.messages;
  if (!Array.isArray(incoming)) {
    return Response.json({ error: "Expected a messages array." }, { status: 400 });
  }

  // Keep only role/content and cap size so a single request can't run up costs.
  const history: ChatMessage[] = incoming
    .filter(isChatMessage)
    .slice(-MAX_MESSAGES)
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS_PER_MESSAGE) }));

  if (history.length === 0 || history[history.length - 1].role !== "user") {
    return Response.json({ error: "The last message must be from the user." }, { status: 400 });
  }

  try {
    const query = await standaloneQuery(history);
    const chunks = await retrieve(query);

    const messages: ChatCompletionMessageParam[] = [
      buildSystemMessage(chunks),
      ...history,
    ];

    const completion = await openai().chat.completions.create({
      model: env.chatModel,
      messages,
      stream: true,
    });

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const chunk of completion) {
            const text = chunk.choices[0]?.delta?.content;
            if (text) controller.enqueue(encoder.encode(text));
          }
        } catch (err) {
          console.error("Stream interrupted:", err);
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Chat request failed:", err);
    return Response.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 },
    );
  }
}