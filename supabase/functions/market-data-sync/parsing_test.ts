import {
  currencyFromOrientativeMarker,
  extractOrientativeCurrencyMatches,
  parseOrientativeReportHeader,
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
