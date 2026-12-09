export type OrientativeReportMetadata = { date: string; currency: "USD" | "ARS" };

export function parseOrientativeReportHeader(header: string): OrientativeReportMetadata | null {
  const dateMatch = header.replace(/\s+/g, " ").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!dateMatch) return null;
  const date = dateMatch[3] + "-" + dateMatch[2].padStart(2, "0") + "-" + dateMatch[1].padStart(2, "0");
  const currency: "USD" | "ARS" | null =
    /(USD|U[$]S|US[$])/i.test(header) ? "USD" :
    /(ARS|[$])/i.test(header) ? "ARS" : null;
  if (!currency) return null;
  return { date, currency };
}

export function extractOrientativeCurrencyMatches(detail: string): RegExpMatchArray[] {
  const value = String.raw\`(?:\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d{2,6}(?:[.,]\d{1,2})?)\`;
  const pattern = "(U\\\\s*[$]\\\\s*S|US[$]|USD|[$])\\\\s*(" + value + "(?:\\\\s*-\\\\s*" + value + ")?)";
  return [...detail.matchAll(new RegExp(pattern, "gi"))];
}

export function currencyFromOrientativeMarker(marker: string): "USD" | "ARS" {
  return /^(U\s*[$]\s*S|US[$]|USD)$/i.test(marker.trim()) ? "USD" : "ARS";
}
