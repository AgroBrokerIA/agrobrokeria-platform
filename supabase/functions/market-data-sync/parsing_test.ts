import {
  currencyFromOrientativeMarker,
  extractOrientativeCurrencyMatches,
  parseOrientativeReportHeader,
  commodityCatalogName,
  parseStrictDayFirstDate,
  normalizeBcrCommodityLabel,
  classifyOrientativePosition,
  deriveMarketSyncStatus,
  normalizeBccbaProductLabel,
  catalogProductNameFromMarketLabel,
} from "./parsing.ts";

Deno.test("parses report date and USD currency", () => {
  const parsed = parseOrientativeReportHeader("Precios Orientativos 09/12/2026 Valores en USD");
  if (parsed?.date !== "2026-12-09" || parsed.currency !== "USD") throw new Error("USD header not parsed");
});

Deno.test("parses report date and ARS currency", () => {
  const parsed = parseOrientativeReportHeader("Informe 8/12/2026 - valores en $");
  if (parsed?.date !== "2026-12-08" || parsed.currency !== "ARS") throw new Error("ARS header not parsed");
});

Deno.test("rejects header without date or currency", () => {
  if (parseOrientativeReportHeader("Precios orientativos en pesos") !== null) throw new Error("header without date accepted");
  if (parseOrientativeReportHeader("Precios orientativos 09/12/2026") !== null) throw new Error("header without currency accepted");
  if (parseOrientativeReportHeader("Precios orientativos 32/12/2026 USD") !== null) throw new Error("invalid calendar date accepted");
});

Deno.test("extracts explicit currency values and price ranges", () => {
  const matches = extractOrientativeCurrencyMatches("Bahía Blanca U$S 180.000 - 185.000 / $ 250.000");
  if (matches.length !== 2) throw new Error(`expected 2 values, got ${matches.length}`);
  if (matches[0][2] !== "180.000 - 185.000") throw new Error("range was not preserved");
  if (currencyFromOrientativeMarker(matches[0][1]) !== "USD") throw new Error("USD marker misclassified");
  if (currencyFromOrientativeMarker(matches[1][1]) !== "ARS") throw new Error("ARS marker misclassified");
});

Deno.test("does not infer a currency when a row has no explicit marker", () => {
  if (extractOrientativeCurrencyMatches("Bahía Blanca 180.000").length !== 0) throw new Error("unmarked value accepted");
});

// Regression coverage for invalid dates returned by external market sources.
Deno.test("strictly validates day-first dates", () => {
  if (parseStrictDayFirstDate("9/12/2026") !== "2026-12-09") throw new Error("valid date not normalized");
  if (parseStrictDayFirstDate("31/04/2026") !== null) throw new Error("invalid month day accepted");
  if (parseStrictDayFirstDate("29/02/2025") !== null) throw new Error("invalid leap day accepted");
  if (parseStrictDayFirstDate("29/02/2024") !== "2024-02-29") throw new Error("valid leap day rejected");
});

Deno.test("resolves commodity catalog aliases to existing display names", () => {
  if (commodityCatalogName("ACEITE_SOJA") !== "Aceite de soja crudo") throw new Error("soybean oil alias missing");
  if (commodityCatalogName("HARINA_SOJA") !== "Harina / Pellets de soja de alta proteína (Forraje)") throw new Error("soybean meal alias missing");
  if (commodityCatalogName("EXPELLER_SOJA") !== "Expeller de soja") throw new Error("soybean expeller alias missing");
  if (commodityCatalogName("Maíz") !== "Maíz") throw new Error("unmapped commodity name changed");
});

Deno.test("normalizes bilingual BCR FOB/FAS commodity headers", () => {
  const cases: Array<[string, string]> = [
    ["Trigo / Wheat", "Trigo"],
    ["Maíz / Corn", "Maíz"],
    ["Soja / Soybeans", "Soja"],
    ["Girasol / Sunflower", "Girasol"],
    ["Sorg/Srg", "Sorgo"],
  ];
  for (const [input, expected] of cases) {
    if (normalizeBcrCommodityLabel(input) !== expected) {
      throw new Error("commodity label not normalized: " + input);
    }
  }
  if (normalizeBcrCommodityLabel("Fecha Embarque/Delivery date") !== null) {
    throw new Error("non-commodity header was classified as a commodity");
  }
});

Deno.test("normalizes bilingual BCR labels including barley", () => {
  const cases: Array<[string, string]> = [
    ["Soja / Soybean", "Soja"],
    ["Maíz / Corn", "Maíz"],
    ["Cebada / Barley", "Cebada"],
    ["Girasol / Sunflower", "Girasol"],
  ];
  for (const [input, expected] of cases) {
    if (normalizeBcrCommodityLabel(input) !== expected) {
      throw new Error("commodity label not normalized: " + input);
    }
  }
});

Deno.test("classifies BCP orientative delivery terms per quote", () => {
  const cases: Array<[string, string]> = [
    ["(entrega inmediata)/", "DISPONIBLE"],
    ["disp/", "DISPONIBLE"],
    ["dic/", "FUTURO"],
    ["ene-feb-mar", "FUTURO"],
    ["", "SIN_POSICION"],
  ];
  for (const [input, expected] of cases) {
    if (classifyOrientativePosition(input) !== expected) {
      throw new Error("unexpected position for: " + input);
    }
  }
});

Deno.test("derives partial market sync status when records are duplicates", () => {
  const cases: Array<[number, number, string]> = [
    [0, 0, "NO_DATA"],
    [0, 1, "ERROR"],
    [219, 0, "SUCCESS"],
    [219, 3, "PARTIAL"],
  ];
  for (const [seen, warnings, expected] of cases) {
    if (deriveMarketSyncStatus(seen, warnings) !== expected) {
      throw new Error("unexpected market sync status");
    }
  }
});

Deno.test("normalizes BCCBA product names to the commodity catalog", () => {
  const cases: Array<[string, string, string | null]> = [
    ["Trigo duro", "Trigo", "DURO"],
    ["Trigo art 12", "Trigo", "ART_12"],
    ["Maní Industria", "Maní", "INDUSTRIA"],
    ["Maní Runner", "Maní", "RUNNER"],
    ["Maíz", "Maíz", null],
    ["Soja", "Soja", null],
  ];
  for (const [input, commodity, variety] of cases) {
    const result = normalizeBccbaProductLabel(input);
    if (!result || result.commodity !== commodity || result.variety !== variety) {
      throw new Error("unexpected BCCBA product mapping: " + input);
    }
  }
});

// Regression coverage for source labels with accents and mixed case.
// Regression test for accent normalization and exact product resolution.
Deno.test("resolves source product labels to exact catalog products", () => {
  const cases: Array<[string, string]> = [
    ["Expeller de Soja", "Expeller de soja"],
    ["Maní Runner", "Maní tipo runner"],
    ["Maní Industria", "Maní industria"],
    ["Maní", "Maní"],
    ["Cebada Forrajera", "Cebada Forrajera"],
    ["Maíz", "Maíz"],
  ];
  for (const [input, expected] of cases) {
    if (catalogProductNameFromMarketLabel(input) !== expected) {
      throw new Error("source product label did not resolve: " + input);
    }
  }
});
