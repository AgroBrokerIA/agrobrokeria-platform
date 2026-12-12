import { wscpeNamespaceForMethod, wscpeSoapAction } from "./wscpe_protocol.ts";

Deno.test("ConsultarProvincias follows the documented HTTP namespace", () => {
  const expected = "http://serviciosjava.arca.gob.ar/wscpe/";
  if (wscpeNamespaceForMethod("ConsultarProvinciasReq") !== expected) {
    throw new Error("ConsultarProvincias namespace does not match the WSCPE manual");
  }
  if (wscpeSoapAction("ConsultarProvinciasReq") !== expected + "consultarProvincias") {
    throw new Error("ConsultarProvincias SOAPAction does not match the method namespace");
  }
});

Deno.test("other WSCPE methods retain the HTTPS namespace", () => {
  const expected = "https://serviciosjava.arca.gob.ar/wscpe/";
  if (wscpeNamespaceForMethod("ConsultarUltNroOrdenReq") !== expected) {
    throw new Error("Other WSCPE methods must retain the HTTPS namespace");
  }
  if (wscpeSoapAction("ConsultarUltNroOrdenReq") !== expected + "consultarUltNroOrden") {
    throw new Error("SOAPAction does not match the operation name");
  }
});
