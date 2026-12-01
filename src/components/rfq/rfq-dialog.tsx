"use client";

import { Copy, FileText, Loader2, Mail, Phone } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { buttonVariants, Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { SupplierProfile } from "@/lib/profile/types";
import { buildMailto, type RfqDraft, type RfqParams } from "@/lib/rfq/rfq";

type FieldErrors = Partial<Record<keyof RfqParams, string>>;

const FIELDS: Array<{ key: keyof RfqParams; label: string; placeholder: string; required?: boolean }> = [
  { key: "product", label: "Товар", placeholder: "Сыр моцарелла для пиццы", required: true },
  { key: "volume", label: "Объём", placeholder: "500 кг в месяц", required: true },
  { key: "deliveryCity", label: "Город доставки", placeholder: "Казань", required: true },
  { key: "dates", label: "Сроки", placeholder: "первая поставка до 15 января" },
];

export function RfqDialog({ profile, defaults }: { profile: SupplierProfile; defaults: { product: string; deliveryCity: string } }) {
  const [params, setParams] = useState<RfqParams>({ product: defaults.product, volume: "", deliveryCity: defaults.deliveryCity, dates: "", comment: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [draft, setDraft] = useState<RfqDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const email = profile.emails[0]?.value;

  const generate = async () => {
    setLoading(true);
    setError(null);
    setErrors({});
    try {
      const res = await fetch("/api/rfq", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile, request: params }),
      });
      const data = (await res.json()) as RfqDraft & { error?: string; fieldErrors?: FieldErrors };
      if (!res.ok) {
        const message = data.error ?? "Не удалось подготовить черновик";
        setErrors(data.fieldErrors ?? {});
        setError(message);
        toast.error("Черновик КП не подготовлен", { description: message });
        return;
      }
      setDraft({ subject: data.subject, body: data.body });
    } catch {
      setError("Нет связи с сервером, попробуйте ещё раз");
      toast.error("Черновик КП не подготовлен", { description: "Нет связи с сервером, попробуйте ещё раз" });
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(`${draft.subject}\n\n${draft.body}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast.success("Черновик скопирован");
    } catch {
      toast.error("Не удалось скопировать", { description: "Выделите текст письма и скопируйте вручную" });
    }
  };

  return (
    <Dialog>
      <DialogTrigger className={buttonVariants({ variant: "outline", size: "sm" })}>
        <FileText className="size-4" aria-hidden />
        Запрос КП
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Запрос КП: {profile.name}</DialogTitle>
          <DialogDescription>
            Черновик письма учтёт известные данные поставщика и попросит недостающие: цену, минимальный заказ, документы, доставку.
            Сервис ничего не отправляет сам.
          </DialogDescription>
        </DialogHeader>

        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            void generate();
          }}
        >
          {FIELDS.map((f) => (
            <div key={f.key} className="flex flex-col gap-1.5">
              <Label htmlFor={`rfq-${f.key}`}>{f.label}{f.required && " *"}</Label>
              <Input
                id={`rfq-${f.key}`}
                value={params[f.key]}
                placeholder={f.placeholder}
                onChange={(e) => setParams({ ...params, [f.key]: e.target.value })}
                aria-invalid={Boolean(errors[f.key])}
              />
              {errors[f.key] && <p className="text-xs text-destructive">{errors[f.key]}</p>}
            </div>
          ))}
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="rfq-comment">Комментарий</Label>
            <Textarea
              id="rfq-comment"
              value={params.comment}
              placeholder="Например: нужна фасовка по 2,5 кг, оплата по факту"
              onChange={(e) => setParams({ ...params, comment: e.target.value })}
              className="min-h-16"
            />
          </div>
          <Button type="submit" disabled={loading} className="sm:col-span-2">
            {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <FileText className="size-4" aria-hidden />}
            {draft ? "Сгенерировать заново" : "Подготовить черновик"}
          </Button>
        </form>

        {error && <p role="alert" className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{error}</p>}

        {draft && (
          <div className="flex flex-col gap-2">
            <Input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} aria-label="Тема письма" />
            <Textarea
              value={draft.body}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              className="min-h-64 text-sm"
              aria-label="Текст письма"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" onClick={() => void copy()}>
                <Copy className="size-4" aria-hidden />
                {copied ? "Скопировано" : "Копировать"}
              </Button>
              {email ? (
                <a href={buildMailto(email, draft)} className={buttonVariants({ variant: "default" })}>
                  <Mail className="size-4" aria-hidden />
                  Открыть в почте
                </a>
              ) : (
                <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  Email не найден.
                  {profile.phones.map((p) => (
                    <a key={p.value} href={`tel:${p.value}`} className="inline-flex items-center gap-1 text-foreground hover:underline">
                      <Phone className="size-3.5" aria-hidden />{p.value}
                    </a>
                  ))}
                </span>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
