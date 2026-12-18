export function parseStrictDayFirstDate(value: string): string | null {
  const match = value.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;
  const day = Number(match[1]), month = Number(match[2]), year = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return null;
  return year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
}

export type OrientativeReportMetadata = { date: string; currency: "USD" | "ARS" };

export function parseOrientativeReportHeader(header: string): OrientativeReportMetadata | null {
  const dateMatch = header.replace(/\s+/g, " ").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!dateMatch) return null;
  const day = Number(dateMatch[1]), month = Number(dateMatch[2]), year = Number(dateMatch[3]);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (parsedDate.getUTCFullYear() !== year || parsedDate.getUTCMonth() !== month - 1 || parsedDate.getUTCDate() !== day) return null;
  const date = year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
  const currency: "USD" | "ARS" | null =
    /(USD|U[$]S|US[$])/i.test(header) ? "USD" :
    /(ARS|[$])/i.test(header) ? "ARS" : null;
  if (!currency) return null;
  return { date, currency };
}

export function extractOrientativeCurrencyMatches(detail: string): RegExpMatchArray[] {
  const value = "(?:\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d{2,6}(?:[.,]\\d{1,2})?)";
  const pattern = "(U\\s*[$]\\s*S|US[$]|USD|[$])\\s*(" + value + "(?:\\s*-\\s*" + value + ")?)";
  return [...detail.matchAll(new RegExp(pattern, "gi"))];
}

export function currencyFromOrientativeMarker(marker: string): "USD" | "ARS" {
  return /^(U\s*[$]\s*S|US[$]|USD)$/i.test(marker.trim()) ? "USD" : "ARS";
}

const COMMODITY_CATALOG_ALIASES: Record<string, string> = {
  ACEITE_SOJA: "Aceite de soja crudo",
  ACEITE_GIRASOL: "Aceite de girasol",
  HARINA_SOJA: "Harina / Pellets de soja de alta proteína (Forraje)",
  PELLETS_SOJA: "Harina / Pellets de soja de alta proteína (Forraje)",
  EXPELLER_SOJA: "Expeller de soja",
};

export function commodityCatalogName(name: string): string {
  const key = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
  return COMMODITY_CATALOG_ALIASES[key] ?? name;
}

export function normalizeBcrCommodityLabel(label: string): string | null {
  const normalized = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();

  if (/^(TRIGO|WHEAT)(?:\b|\s*\/)/.test(normalized)) return "Trigo";
  if (/^(CEBADA|BARLEY)(?:\b|\s*\/)/.test(normalized)) return "Cebada";
  if (/^(MAIZ|CORN)(?:\b|\s*\/)/.test(normalized)) return "Maíz";
  if (/^(SOJA|SOYBEANS?)(?:\b|\s*\/)/.test(normalized)) return "Soja";
  if (/^(GIRASOL|SUNFLOWER)(?:\b|\s*\/)/.test(normalized)) return "Girasol";
  if (/^(SORGO|SORG)(?:\b|\s*\/)/.test(normalized)) return "Sorgo";
  return null;
}

export function classifyOrientativePosition(context: string): "DISPONIBLE" | "FUTURO" | "SIN_POSICION" {
  const value = context.toLowerCase();
  if (/\b(disp|disponible)\b|entrega\s+inmediata|c\/desc/i.test(value)) return "DISPONIBLE";
  if (/\b(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic|futuro)\b|\b\d{1,2}\/\d{1,2}\b/i.test(value)) return "FUTURO";
  return "SIN_POSICION";
}

export type MarketSyncStatus = "ERROR" | "NO_DATA" | "PARTIAL" | "SUCCESS";

export function deriveMarketSyncStatus(recordsSeen: number, warningCount: number): MarketSyncStatus {
  if (recordsSeen <= 0) return warningCount > 0 ? "ERROR" : "NO_DATA";
  return warningCount > 0 ? "PARTIAL" : "SUCCESS";
}

export function normalizeBccbaProductLabel(label: string): { commodity: string; variety: string | null } | null {
  const value = label.normalize("NFD").split("").filter((character) => {
    const point = character.charCodeAt(0);
    return point < 768 || point > 879;
  }).join("").trim().toUpperCase().split(" ").filter(Boolean).join(" ");
  if (value.startsWith("TRIGO DURO")) return { commodity: "Trigo", variety: "DURO" };
  if (value.startsWith("TRIGO ART 12")) return { commodity: "Trigo", variety: "ART_12" };
  if (value.startsWith("MANI INDUSTRIA")) return { commodity: "Maní", variety: "INDUSTRIA" };
  if (value.startsWith("MANI RUNNER")) return { commodity: "Maní", variety: "RUNNER" };
  if (value.startsWith("CEBADA FORRAJERA")) return { commodity: "Cebada", variety: "FORRAJERA" };
  if (value === "CEBADA") return { commodity: "Cebada", variety: null };
  if (value === "TRIGO") return { commodity: "Trigo", variety: null };
  if (value === "MAIZ") return { commodity: "Maíz", variety: null };
  if (value === "GIRASOL") return { commodity: "Girasol", variety: null };
  if (value === "SOJA") return { commodity: "Soja", variety: null };
  if (value === "SORGO") return { commodity: "Sorgo", variety: null };
  return null;
}

export function catalogProductNameFromMarketLabel(label: string): string {
  const value = label.normalize("NFD").split("").filter((character) => {
    const point = character.charCodeAt(0);
    return point < 768 || point > 879;
  }).join("").trim().toUpperCase().split(" ").filter(Boolean).join(" ");
  const aliases: Record<string, string> = {
    "EXPELLER DE SOJA": "Expeller de soja",
    "MANI RUNNER": "Maní tipo runner",
    "MANI INDUSTRIA": "Maní industria",
    "MANI": "Maní",
    "CEBADA FORRAJERA": "Cebada Forrajera",
  };
  return aliases[value] ?? label.trim();
}
