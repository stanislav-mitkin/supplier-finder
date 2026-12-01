import type { SearchEvent } from "@/lib/pipeline/events";
import { parseSearchQuery } from "@/lib/pipeline/query";
import { serveSearch } from "@/lib/snapshots/serve";
import { createServeDeps } from "@/lib/snapshots/serve-deps";
import { clientIp } from "@/lib/limits/limits";

// Upper bound of Vercel Hobby with Fluid compute. The pipeline stops itself
// earlier (TIME_BUDGET_MS) so the run record is saved and the stream closes
// cleanly with partial results.
export const maxDuration = 300;
const TIME_BUDGET_MS = 240_000;

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ errors: { category: "Некорректный запрос" } }, { status: 400 });
  }
  const parsed = parseSearchQuery(body);
  if (!parsed.ok) return Response.json({ errors: parsed.errors }, { status: 400 });
  // "fresh" skips replay of a recent snapshot (the "Обновить" button).
  const fresh = typeof body === "object" && body !== null && (body as { fresh?: unknown }).fresh === true;

  const budget = AbortSignal.timeout(TIME_BUDGET_MS);
  // Stop work when the client disconnects or the time budget is spent.
  const signal = AbortSignal.any([budget, req.signal]);
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: SearchEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The client is gone; keep running so the run record is still saved.
        }
      };
      await serveSearch(parsed.query, { fresh }, createServeDeps(parsed.query, signal, clientIp(req.headers)), emit);
      try {
        controller.close();
      } catch {
        // Already closed by a client disconnect.
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
