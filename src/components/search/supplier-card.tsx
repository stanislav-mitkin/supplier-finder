"use client";

import { Globe, Mail, MessageCircle, Phone } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import type { Fact, SupplierProfile } from "@/lib/profile/types";
import type { Assessment } from "@/lib/ranking/assessment";
import type { SupplierScore } from "@/lib/ranking/score";
import { AssessmentBlock } from "./assessment-block";
import { ScoreBadge } from "./score-badge";
import { FactList, FactValue, NotSpecified } from "./fact-value";

const SUPPLIER_TYPE_LABEL: Record<string, string> = {
  manufacturer: "Производитель",
  distributor: "Дистрибьютор",
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function Single({ fact }: { fact: Fact | null }) {
  return fact ? <FactValue fact={fact} /> : <NotSpecified />;
}

function formatPhone(e164: string): string {
  const m = /^\+7(\d{3})(\d{3})(\d{2})(\d{2})$/.exec(e164);
  return m ? `+7 (${m[1]}) ${m[2]}-${m[3]}-${m[4]}` : e164;
}

function Contacts({ profile }: { profile: SupplierProfile }) {
  const { phones, emails, messengers } = profile;
  if (phones.length + emails.length + messengers.length === 0) return <NotSpecified />;
  return (
    <ul className="flex flex-col gap-1">
      {phones.map((p) => (
        <li key={p.value} className="flex items-center gap-1.5">
          <Phone className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <a href={`tel:${p.value}`} className="font-medium hover:underline">{formatPhone(p.value)}</a>
          <FactValue fact={p}><span className="text-xs text-muted-foreground">источник</span></FactValue>
        </li>
      ))}
      {emails.map((e) => (
        <li key={e.value} className="flex items-center gap-1.5">
          <Mail className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <a href={`mailto:${e.value}`} className="truncate font-medium hover:underline">{e.value}</a>
          <FactValue fact={e}><span className="text-xs text-muted-foreground">источник</span></FactValue>
        </li>
      ))}
      {messengers.map((m) => (
        <li key={m.value} className="flex items-center gap-1.5">
          <MessageCircle className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <FactValue fact={m} />
        </li>
      ))}
    </ul>
  );
}

export function SupplierCard({
  profile,
  cached,
  score,
  assessment,
  actions,
}: {
  profile: SupplierProfile;
  cached: boolean;
  score?: SupplierScore;
  assessment?: Assessment;
  /** Extra controls (shortlist, RFQ) rendered in the card footer. */
  actions?: ReactNode;
}) {
  const typeLabel = profile.supplierType && SUPPLIER_TYPE_LABEL[profile.supplierType.value];
  const collected = new Date(profile.extractedAt).toLocaleDateString("ru-RU");

  return (
    <article className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {score && <ScoreBadge score={score} />}
          {profile.sourceType === "aggregator" ? (
            <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900">Агрегатор / каталог</Badge>
          ) : (
            <Badge variant="outline">Сайт компании</Badge>
          )}
          {typeLabel && profile.supplierType && (
            <Badge variant="secondary">
              <FactValue fact={profile.supplierType}>{typeLabel}</FactValue>
            </Badge>
          )}
          {cached && <span className="text-xs text-muted-foreground">данные от {collected}</span>}
        </div>
        <h3 className="text-lg font-semibold leading-tight">{profile.name}</h3>
        <a
          href={profile.website}
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-fit items-center gap-1 text-sm text-sky-700 hover:underline"
        >
          <Globe className="size-3.5" aria-hidden />
          {profile.domain}
        </a>
      </header>

      {profile.status === "no_data" ? (
        <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
          Данные не удалось извлечь: сайт не открылся или не содержит текста. Проверьте источник по ссылке.
        </p>
      ) : (
        <dl className="flex flex-col gap-2">
          <Row label="Контакты"><Contacts profile={profile} /></Row>
          <Row label="Находится"><Single fact={profile.location} /></Row>
          <Row label="Доставка в"><FactList facts={profile.deliveryRegions} /></Row>
          <Row label="Товары"><FactList facts={profile.categories} /></Row>
          <Row label="Мин. заказ"><Single fact={profile.moq} /></Row>
          <Row label="Цена"><Single fact={profile.price} /></Row>
          <Row label="Документы"><FactList facts={profile.certificates} /></Row>
          <Row label="Условия"><Single fact={profile.deliveryTerms} /></Row>
          <Row label="ИНН"><Single fact={profile.inn} /></Row>
        </dl>
      )}

      {assessment && <AssessmentBlock assessment={assessment} />}
      {actions && <footer className="mt-auto flex flex-wrap gap-2 border-t pt-3">{actions}</footer>}
    </article>
  );
}
