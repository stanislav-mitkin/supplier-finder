import type { SearchQuery } from "@/lib/pipeline/query";

/**
 * Demo example queries. The UI shows them as chips and the warm-up script
 * stores seed snapshots for them, so clicking a chip is instant and free.
 */
export const EXAMPLES: SearchQuery[] = [
  { category: "крафт-упаковка для еды", region: "Екатеринбург" },
  { category: "сыр моцарелла", region: "Казань" },
  { category: "специи и приправы", region: "Краснодар" },
  { category: "одноразовая посуда для кафе", region: "Нижний Новгород" },
];
