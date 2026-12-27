import { countWscpeProvinces, wscpeNamespaceForMethod, wscpeSoapAction } from "./wscpe_protocol.ts";

Deno.test("ConsultarProvincias follows the documented AFIP namespace", () => {
  const expected = "http://serviciosjava.afip.gob.ar/wscpe/";
  if (wscpeNamespaceForMethod("ConsultarProvinciasReq") !== expected) {
    throw new Error("ConsultarProvincias namespace does not match the WSCPE manual");
  }
  if (wscpeSoapAction("ConsultarProvinciasReq") !== expected + "consultarProvincias") {
    throw new Error("ConsultarProvincias SOAPAction does not match the method namespace");
  }
});

Deno.test("all WSCPE methods use the documented AFIP namespace", () => {
  const expected = "http://serviciosjava.afip.gob.ar/wscpe/";
  if (wscpeNamespaceForMethod("ConsultarUltNroOrdenReq") !== expected) {
    throw new Error("Other WSCPE methods must retain the HTTPS namespace");
  }
  if (wscpeSoapAction("ConsultarUltNroOrdenReq") !== expected + "consultarUltNroOrden") {
    throw new Error("SOAPAction does not match the operation name");
  }
});

Deno.test("province response counter accepts namespaced and plain province tags", () => {
  const xml = "<respuesta><provincia><codigo>1</codigo></provincia><ns2:provincia xmlns:ns2=\"urn:test\"><codigo>2</codigo></ns2:provincia></respuesta>";
  if (countWscpeProvinces(xml) !== 2) {
    throw new Error("Expected two province elements in the WSCPE response");
  }
  if (countWscpeProvinces("<respuesta/>") !== 0) {
    throw new Error("Empty WSCPE response must not be treated as a successful health check");
  }
});
