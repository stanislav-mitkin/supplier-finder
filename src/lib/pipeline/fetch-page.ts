import { parse, type HTMLElement } from "node-html-parser";

export const FETCH_TIMEOUT_MS = 5000;
const MAX_BYTES = 1_500_000;
export const MAX_TEXT_CHARS = 12_000;

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

export interface FetchedPage {
  url: string;
  text: string;
  /** Same-site links that look like contacts / about pages. */
  contactLinks: string[];
}

export type FetchFailure = { url: string; reason: "timeout" | "http" | "not_html" | "too_large" | "network" | "empty"; detail?: string };

const CONTACT_PATTERN = /contact|kontakt|контакт|about|o-kompanii|o_kompanii|о компании|о нас|rekvizit|реквизит/i;

/** Converts HTML to plain text, keeping tel:/mailto: targets visible to the extractor. */
export function htmlToText(html: string): { text: string; root: HTMLElement } {
  const root = parse(html, { blockTextElements: { script: false, style: false, noscript: false } });
  root.querySelectorAll("script, style, noscript, svg, iframe, template").forEach((el) => el.remove());
  for (const a of root.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href") ?? "";
    if (/^(tel:|mailto:)/i.test(href)) {
      const target = decodeURIComponent(href.replace(/^(tel:|mailto:)/i, "")).split("?")[0];
      if (!a.text.includes(target)) a.insertAdjacentHTML("beforeend", ` ${target} `);
    }
  }
  const blockTags = /^(p|div|li|tr|br|h[1-6]|section|article|header|footer|td|th|dd|dt|address)$/i;
  for (const el of root.querySelectorAll("*")) {
    if (blockTags.test(el.tagName ?? "")) el.insertAdjacentHTML("afterend", "\n");
  }
  const text = root.textContent
    .replace(/&nbsp;/g, " ")
    .replace(/[ \t ]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
  return { text, root };
}

function findContactLinks(root: HTMLElement, pageUrl: string): string[] {
  const base = new URL(pageUrl);
  const found = new Set<string>();
  for (const a of root.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href") ?? "";
    if (!CONTACT_PATTERN.test(href) && !CONTACT_PATTERN.test(a.text)) continue;
    try {
      const url = new URL(href, base);
      if (url.hostname !== base.hostname || !/^https?:$/.test(url.protocol)) continue;
      url.hash = "";
      if (url.href !== base.href) found.add(url.href);
    } catch {
      // Ignore malformed hrefs.
    }
  }
  // Contacts pages carry phones/emails more often than "about" pages.
  const isContacts = (u: string) => /contact|kontakt|контакт/i.test(decodeURIComponent(u));
  return [...found].sort((a, b) => Number(isContacts(b)) - Number(isContacts(a))).slice(0, 5);
}

export async function fetchPage(
  url: string,
  parentSignal?: AbortSignal,
  timeoutMs: number = FETCH_TIMEOUT_MS,
): Promise<FetchedPage | FetchFailure> {
  const signal = parentSignal
    ? AbortSignal.any([parentSignal, AbortSignal.timeout(timeoutMs)])
    : AbortSignal.timeout(timeoutMs);
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, "Accept-Language": "ru-RU,ru;q=0.9", Accept: "text/html" },
      redirect: "follow",
      signal,
    });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return { url, reason: timedOut ? "timeout" : "network", detail: err instanceof Error ? err.message : String(err) };
  }
  if (!res.ok) return { url, reason: "http", detail: String(res.status) };
  if (!(res.headers.get("content-type") ?? "").includes("text/html")) return { url, reason: "not_html" };
  const length = Number(res.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) return { url, reason: "too_large" };

  let html: string;
  try {
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) return { url, reason: "too_large" };
    html = decodeHtml(buf, res.headers.get("content-type"));
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return { url, reason: timedOut ? "timeout" : "network" };
  }
  const finalUrl = res.url || url;
  const { text, root } = htmlToText(html);
  if (text.length < 50) return { url, reason: "empty" };
  return { url: finalUrl, text: text.slice(0, MAX_TEXT_CHARS), contactLinks: findContactLinks(root, finalUrl) };
}

/** Decodes the body honoring legacy Russian charsets (windows-1251 is still common). */
function decodeHtml(buf: ArrayBuffer, contentType: string | null): string {
  const headerCharset = /charset=([\w-]+)/i.exec(contentType ?? "")?.[1];
  const head = new TextDecoder("latin1").decode(buf.slice(0, 2048));
  const metaCharset = /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1];
  const charset = (headerCharset ?? metaCharset ?? "utf-8").toLowerCase();
  try {
    return new TextDecoder(charset).decode(buf);
  } catch {
    return new TextDecoder("utf-8").decode(buf);
  }
}

export function isFetchFailure(r: FetchedPage | FetchFailure): r is FetchFailure {
  return "reason" in r;
}
