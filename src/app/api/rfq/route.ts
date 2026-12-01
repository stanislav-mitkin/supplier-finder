import { ConfigError } from "@/lib/env";
import { generateStructured } from "@/lib/llm/model";
import { RFQ_SYSTEM, rfqOutputSchema, rfqPrompt, rfqRequestSchema } from "@/lib/rfq/rfq";
import { clientIp, limitMessage } from "@/lib/limits/limits";
import { checkAndConsume } from "@/lib/limits/store";

export const maxDuration = 60;

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Некорректный запрос" }, { status: 400 });
  }
  const parsed = rfqRequestSchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      if (issue.path[0] === "request" && typeof issue.path[1] === "string" && !fieldErrors[issue.path[1]]) {
        fieldErrors[issue.path[1]] = issue.message;
      }
    }
    return Response.json({ error: "Проверьте параметры запроса", fieldErrors }, { status: 400 });
  }

  try {
    const decision = await checkAndConsume("rfq", clientIp(req.headers));
    if (!decision.ok) {
      return Response.json({ error: limitMessage(decision, "rfq") }, { status: 429, headers: { "Retry-After": String(decision.retryAfterSec) } });
    }
  } catch (err) {
    // Limits outage must not block the demo; the request is allowed.
    console.error(`[rfq] limit check failed: ${String(err)}`);
  }

  try {
    const { output } = await generateStructured({
      tier: "extract",
      schema: rfqOutputSchema,
      system: RFQ_SYSTEM,
      prompt: rfqPrompt(parsed.data.profile, parsed.data.request),
      abortSignal: AbortSignal.any([req.signal, AbortSignal.timeout(55_000)]),
    });
    return Response.json(output);
  } catch (err) {
    const message = err instanceof ConfigError ? "Сервис временно не настроен" : "Не удалось подготовить черновик, попробуйте ещё раз";
    return Response.json({ error: message }, { status: 502 });
  }
}
