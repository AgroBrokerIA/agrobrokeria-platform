export function decodeXmlText(value: string): string {
  return value
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (_match, code: string) =>
      String.fromCodePoint(code[0].toLowerCase() === "x" ? parseInt(code.slice(1), 16) : parseInt(code, 10))
    )
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

export function nodeText(xml: string, name: string): string | null {
  const tag = name;
  const match = xml.match(new RegExp(
    "<(?:[A-Za-z0-9_.-]+:)?" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[A-Za-z0-9_.-]+:)?" + tag + "\\s*>",
    "i"
  ));
  return match ? decodeXmlText(match[1].replace(/<[^>]+>/g, "")) : null;
}

export function allText(xml: string, name: string): string[] {
  const tag = name;
  const pattern = new RegExp(
    "<(?:[A-Za-z0-9_.-]+:)?" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[A-Za-z0-9_.-]+:)?" + tag + "\\s*>",
    "gi"
  );
  return Array.from(xml.matchAll(pattern), (match) => decodeXmlText(match[1].replace(/<[^>]+>/g, "")));
}

export function hasSoapFault(xml: string): boolean {
  return !!nodeText(xml, "faultstring") || !!nodeText(xml, "Fault");
}
