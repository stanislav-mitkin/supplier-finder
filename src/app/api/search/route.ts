import { createPipelineDeps } from "@/lib/pipeline/deps";
import type { SearchEvent } from "@/lib/pipeline/events";
import { parseSearchQuery } from "@/lib/pipeline/query";
import { runSearch } from "@/lib/pipeline/run";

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
      try {
        await runSearch(parsed.query, createPipelineDeps(signal), emit, signal);
      } catch (err) {
        // Only env parsing in createPipelineDeps can throw here; runSearch never does.
        emit({ type: "error", code: "config", message: `Ошибка конфигурации сервера: ${err instanceof Error ? err.message : String(err)}` });
        emit({ type: "done", status: "failed", suppliers: 0, durationMs: 0 });
      }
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
