// ARCA WSCPE method-specific namespace and SOAPAction helpers.
// The official WSCPE v2.0.5 manual documents ConsultarProvincias with the
// HTTP namespace; other methods in the same manual use the HTTPS namespace.
export function wscpeNamespaceForMethod(method: string): string {
  return method === "ConsultarProvinciasReq"
    ? "http://serviciosjava.arca.gob.ar/wscpe/"
    : "https://serviciosjava.arca.gob.ar/wscpe/";
}

export function wscpeSoapAction(method: string): string {
  const operation = method.replace(/Req$/, "");
  return wscpeNamespaceForMethod(method)
    + operation.charAt(0).toLowerCase()
    + operation.slice(1);
}

export function countWscpeProvinces(xml: string): number {
  return (xml.match(/<(?:[A-Za-z0-9_.-]+:)?provincia(?:\s[^>]*)?>/gi) ?? []).length;
}
