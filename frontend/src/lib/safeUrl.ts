/** Web addresses that came from outside (scraped pages, vendors) are only linked when they are plain http(s): never javascript:, data: and the like. */
export function safeUrl(u: string | null | undefined): string | undefined {
  if (!u) return undefined;
  try {
    const p = new URL(u);
    return p.protocol === "https:" || p.protocol === "http:" ? p.href : undefined;
  } catch {
    return undefined;
  }
}
