import type { UsageReport } from "@/lib/pipeline/usage";

const nf = new Intl.NumberFormat("ru-RU");

/** "12 345 токенов · 4 поисковых запроса · 1 Extract · ≈ 3,20 ₽" */
export function formatUsage(u: UsageReport): string {
  const tokens = u.llm.fast.inputTokens + u.llm.fast.outputTokens + u.llm.extract.inputTokens + u.llm.extract.outputTokens;
  const parts = [`${nf.format(tokens)} токенов LLM`, `поисковых запросов: ${u.searchCalls}`];
  if (u.extractCalls > 0) parts.push(`Extract: ${u.extractCalls}`);
  if (u.costRub !== null) parts.push(`≈ ${u.costRub.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₽`);
  return parts.join(" · ");
}
