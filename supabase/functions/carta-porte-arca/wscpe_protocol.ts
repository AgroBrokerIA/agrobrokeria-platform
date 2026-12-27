// ARCA WSCPE v2.2.3 SOAP namespace and SOAPAction helpers.
// The current official manual specifies the AFIP service namespace for all methods.
const WSCPE_NAMESPACE = "http://serviciosjava.afip.gob.ar/wscpe/";

export function wscpeNamespaceForMethod(_method: string): string {
  return WSCPE_NAMESPACE;
}

export function wscpeSoapAction(method: string): string {
  const operation = method.replace(/Req$/, "");
  return WSCPE_NAMESPACE + operation.charAt(0).toLowerCase() + operation.slice(1);
}

export function countWscpeProvinces(xml: string): number {
  return (xml.match(/<(?:[A-Za-z0-9_.-]+:)?provincia(?:\\s[^>]*)?>/gi) ?? []).length;
}
