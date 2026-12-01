import type { LabelResult } from "./labeling";
import { FIELD_LABEL, FIELDS, totals, type ContactCheck, type QueryMetrics, type RelevanceCounts } from "./metrics";

const pct = (x: number) => `${Math.round(x * 100)}%`;

function relevanceLine(r: RelevanceCounts): string {
  const assessed = r.high + r.medium + r.low;
  if (assessed === 0) return "—";
  const base = `${pct(r.high / assessed)} / ${pct(r.medium / assessed)} / ${pct(r.low / assessed)}`;
  return r.none > 0 ? `${base} (не оценено: ${r.none})` : base;
}

/** Markdown report for docs/eval.md. */
export function renderReport(
  rows: QueryMetrics[],
  contacts: Record<ContactCheck, number>,
  meta: { runAt: string; model: string; searchProvider: string; environment: string; dataNote: string; avgCostRub?: number | null },
  labels: LabelResult | null = null,
): string {
  const t = totals(rows);
  const checked = contacts.confirmed + contacts.not_found + contacts.unreachable;
  const verifiable = contacts.confirmed + contacts.not_found;
  const lines: string[] = [
    "# Оценка качества поиска",
    "",
    `Прогон: ${meta.runAt}. Модель извлечения: \`${meta.model}\`, поиск: \`${meta.searchProvider}\`, окружение: ${meta.environment}.`,
    meta.dataNote,
    "",
    "## Итог",
    "",
    "| Метрика | Значение |",
    "|---|---|",
    `| Карточек поставщиков | ${t.cards} (в среднем ${(t.cards / Math.max(1, t.queries)).toFixed(1)} на запрос) |`,
    `| Источников без проверяемых данных | ${t.unavailable} |`,
    `| Карточек с проверенным телефоном или email | ${pct(t.contactShare)} |`,
    `| Значений, отклонённых проверкой цитат и форматов | ${t.rejectedShare === null ? "—" : `${pct(t.rejectedShare)} (по ${t.tracedRuns} прогонам с trace)`} |`,
    `| Контакты, подтверждённые повторной загрузкой страницы | ${verifiable ? pct(contacts.confirmed / verifiable) : "—"} (${contacts.confirmed} из ${verifiable}; ещё ${contacts.unreachable} из ${checked} — страница не открылась) |`,
    `| Релевантность поставщиков (оценка ИИ): продают искомое / смежное / не то | ${relevanceLine(t.relevance)} |`,
    `| Среднее время поиска | ${t.avgDurationSec === null ? "—" : `${t.avgDurationSec.toFixed(0)} с`} |`,
    `| Среднее число токенов LLM на поиск | ${Math.round(t.avgTokens).toLocaleString("ru-RU")} |`,
    ...(meta.avgCostRub != null
      ? [`| Средняя стоимость поиска (LLM + Tavily, по тарифам из env) | ≈ ${meta.avgCostRub.toLocaleString("ru-RU", { maximumFractionDigits: 0 })} ₽ |`]
      : []),
    "",
    ...labelSection(labels),
    "## Заполненность полей (доля карточек)",
    "",
    `| ${FIELDS.map((f) => FIELD_LABEL[f]).join(" | ")} |`,
    `|${FIELDS.map(() => "---").join("|")}|`,
    `| ${FIELDS.map((f) => pct(t.fieldShare[f])).join(" | ")} |`,
    "",
    "## По запросам",
    "",
    "| Запрос | Регион | Источник данных | Карточек | С контактами | Релевантность high/medium/low | Без данных | Отклонено значений | Время, с |",
    "|---|---|---|---|---|---|---|---|---|",
    ...rows.map(
      (r) =>
        `| ${r.category} | ${r.region} | ${r.source} | ${r.cards} | ${r.withContacts} | ${r.relevance.high}/${r.relevance.medium}/${r.relevance.low} | ${r.unavailable} | ${r.rejectedValues === null ? "—" : `${r.rejectedValues} из ${r.acceptedValues + r.rejectedValues}`} | ${r.durationMs === null ? "—" : Math.round(r.durationMs / 1000)} |`,
    ),
    "",
    "## Как читать",
    "",
    "- «Отклонено значений» — значения, которые модель предложила, но код не нашёл их цитату на странице или формат не прошёл проверку (телефон, email, ИНН). Такие значения пользователю не показываются.",
    "- Релевантность — оценка ИИ по проверенным фактам: high — поставщик явно продаёт искомый товар, medium — смежный ассортимент или неясно, low — товара нет. Это не разметка человека.",
    "- Повторная проверка контактов заново загружает страницу-источник и ищет на ней цифры телефона или email. «Страница не открылась» не считается ошибкой извлечения.",
    "- Заполненность MOQ и цены отражает рынок: многие поставщики пишут «цена по запросу», и сервис честно показывает «не указано».",
    "",
  ];
  return lines.join("\n");
}

function labelSection(labels: LabelResult | null): string[] {
  if (!labels || labels.precision === null) {
    return ["## Точность извлечения по ручной разметке", "", "Разметка ещё не выполнена: `docs/labeling/sample.md`.", ""];
  }
  return [
    "## Точность извлечения по ручной разметке",
    "",
    `Человек проверил, что значение верно извлечено из цитаты и относится к своему полю. Выборка: ${labels.labeled} размеченных фактов` +
      (labels.unlabeled ? `, ещё ${labels.unlabeled} не размечено` : "") +
      " (`docs/labeling/sample.md`).",
    "",
    "| Группа полей | Верно | Точность |",
    "|---|---|---|",
    ...Object.entries(labels.byGroup)
      .filter(([, g]) => g.labeled > 0)
      .map(([name, g]) => `| ${name} | ${g.correct} из ${g.labeled} | ${pct(g.correct / g.labeled)} |`),
    `| **Всего** | **${labels.correct} из ${labels.labeled}** | **${pct(labels.precision)}** |`,
    "",
    ...(labels.errors?.length
      ? [
          "Ошибки, найденные разметкой:",
          "",
          ...labels.errors.map((e) => `- №${e.n}, ${e.field} «${e.value}»${e.comment ? ` — ${e.comment}` : ""}`),
          "",
        ]
      : []),
  ];
}
