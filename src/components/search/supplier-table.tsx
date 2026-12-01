"use client";

import { Check, Minus } from "lucide-react";
import type { ReactNode } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SupplierProfile } from "@/lib/profile/types";
import { deliversToRegion, locatedInRegion } from "@/lib/ranking/score";
import type { RankedEntry } from "@/lib/ranking/view";
import { FactList, FactValue, NotSpecified } from "./fact-value";
import { ScoreBadge } from "./score-badge";

const TYPE: Record<string, string> = { manufacturer: "Производитель", distributor: "Дистрибьютор", unknown: "—" };

function Yes({ on, label }: { on: boolean; label: string }) {
  return on ? (
    <span className="inline-flex items-center gap-1 text-emerald-700"><Check className="size-4" aria-hidden />{label}</span>
  ) : (
    <Minus className="size-4 text-muted-foreground/60" aria-label="нет" />
  );
}

export function SupplierTable<T extends { profile: SupplierProfile }>({
  rows,
  region,
  renderActions,
}: {
  rows: RankedEntry<T>[];
  region: string;
  renderActions?: (profile: SupplierProfile) => ReactNode;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Балл</TableHead>
            <TableHead>Поставщик</TableHead>
            <TableHead>Тип</TableHead>
            <TableHead>Находится</TableHead>
            <TableHead>Доставка в регион</TableHead>
            <TableHead>Контакты</TableHead>
            <TableHead>Мин. заказ</TableHead>
            <TableHead>Цена</TableHead>
            <TableHead>Документы</TableHead>
            {renderActions && <TableHead><span className="sr-only">Действия</span></TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ entry: { profile: p }, score }) => (
            <TableRow key={p.domain} className="align-top">
              <TableCell><ScoreBadge score={score} /></TableCell>
              <TableCell className="min-w-44 whitespace-normal">
                <div className="font-medium">{p.name}</div>
                <a href={p.website} target="_blank" rel="noopener noreferrer" className="text-xs text-sky-700 hover:underline">{p.domain}</a>
                {p.sourceType === "aggregator" && <div className="text-xs text-amber-800">агрегатор</div>}
              </TableCell>
              <TableCell>{p.supplierType ? TYPE[p.supplierType.value] : <NotSpecified />}</TableCell>
              <TableCell className="min-w-28 whitespace-normal">{p.location ? <FactValue fact={p.location} /> : <NotSpecified />}</TableCell>
              <TableCell>
                <Yes on={locatedInRegion(p, region) || deliversToRegion(p, region)} label="да" />
              </TableCell>
              <TableCell className="whitespace-normal">
                <Yes on={p.phones.length > 0} label="тел." />{" "}
                <Yes on={p.emails.length > 0} label="email" />
              </TableCell>
              <TableCell className="min-w-24 whitespace-normal">{p.moq ? <FactValue fact={p.moq} /> : <NotSpecified />}</TableCell>
              <TableCell className="min-w-24 whitespace-normal">{p.price ? <FactValue fact={p.price} /> : <NotSpecified />}</TableCell>
              <TableCell className="min-w-28 whitespace-normal"><FactList facts={p.certificates} /></TableCell>
              {renderActions && <TableCell>{renderActions(p)}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
