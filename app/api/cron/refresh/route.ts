import { ensureCollection, seedAll } from "@/lib/ingest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Re-ingests all sources. Triggered on a schedule by Vercel Cron (see vercel.json),
 * which sends `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return Response.json({ error: "CRON_SECRET is not configured." }, { status: 500 });
  }
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await ensureCollection();
    const result = await seedAll();
    return Response.json(result, { status: result.failed.length ? 207 : 200 });
  } catch (err) {
    console.error("Refresh failed:", err);
    return Response.json({ error: "Refresh failed." }, { status: 500 });
  }
}
