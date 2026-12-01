"use client";

import { ExternalLink, Quote } from "lucide-react";
import type { ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Fact } from "@/lib/profile/types";

/** Renders a verified value; clicking it reveals the quote and the source page. */
export function FactValue({ fact, children }: { fact: Fact; children?: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger className="cursor-help rounded-sm text-left underline decoration-dotted decoration-muted-foreground/60 underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-ring">
        {children ?? fact.value}
      </PopoverTrigger>
      <PopoverContent className="w-80" side="top">
        <div className="flex gap-2 text-sm">
          <Quote className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <p className="italic leading-snug">{fact.evidence}</p>
        </div>
        <a
          href={fact.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 truncate text-xs text-muted-foreground hover:text-foreground"
        >
          <ExternalLink className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{fact.sourceUrl}</span>
        </a>
      </PopoverContent>
    </Popover>
  );
}

export function NotSpecified() {
  return <span className="text-muted-foreground/70">не указано</span>;
}

/** Comma-separated list of facts, or "не указано". */
export function FactList({ facts }: { facts: Fact[] }) {
  if (facts.length === 0) return <NotSpecified />;
  return (
    <span className="inline-flex flex-wrap gap-x-1">
      {facts.map((f, i) => (
        <span key={`${f.value}-${i}`}>
          <FactValue fact={f} />
          {i < facts.length - 1 ? "," : ""}
        </span>
      ))}
    </span>
  );
}
