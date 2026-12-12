import { allText, hasSoapFault, nodeText } from "./xml.ts";

Deno.test("reads SOAP values with namespace prefixes", () => {
  const xml = '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><loginCmsResponse><loginCmsReturn><token>abc&amp;123</token><sign>signed</sign><expirationTime>2026-12-12T20:00:00-03:00</expirationTime></loginCmsReturn></loginCmsResponse></s:Body></s:Envelope>';
  if (nodeText(xml, "token") !== "abc&123") throw new Error("token not extracted or entity not decoded");
  if (nodeText(xml, "sign") !== "signed") throw new Error("sign not extracted");
});

Deno.test("reads repeated nested ARCA validation codes", () => {
  const xml = '<FECAESolicitarResponse><Errors><Err><Code>100</Code><Msg>first &amp; second</Msg></Err><Err><Code>101</Code><Msg>third</Msg></Err></Errors></FECAESolicitarResponse>';
  const codes = allText(xml, "Code");
  if (codes.length !== 2 || codes[0] !== "100" || codes[1] !== "101") throw new Error("validation codes not extracted");
  const messages = allText(xml, "Msg");
  if (messages[0] !== "first & second" || messages[1] !== "third") throw new Error("validation messages not decoded");
});

Deno.test("detects SOAP faults and handles missing tags", () => {
  const xml = '<soap:Fault xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><faultstring>Rejected</faultstring></soap:Fault>';
  if (!hasSoapFault(xml)) throw new Error("SOAP Fault not detected");
  if (nodeText("<root/>", "token") !== null) throw new Error("missing tag should return null");
  if (nodeText("<root><value>&#x41;&#66;</value></root>", "value") !== "AB") throw new Error("numeric entities not decoded");
});
