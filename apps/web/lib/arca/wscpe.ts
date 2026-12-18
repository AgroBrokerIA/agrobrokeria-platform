import { arcaConfig } from "./config";

const WSCPE_NS = "http://serviciosjava.arca.gob.ar/wscpe/";
const WSCPE_SOAP_ACTION_BASE = WSCPE_NS;

async function enviarSOAP(soap: string, soapAction?: string): Promise<{
  status: number;
  contentType: string | null;
  body: string;
}> {
  let response: Response;
  try {
    response = await fetch(arcaConfig.wscpeUrl, {
      method: "POST",
      headers: {
        "Content-Type": "text/xml; charset=utf-8",
        Accept: "text/xml",
        "User-Agent": "AgroBrokerIA/1.0",
        ...(soapAction !== undefined ? { SOAPAction: \`"\${soapAction}"\` } : {}),
      },
      body: soap,
      signal: AbortSignal.timeout(30000),
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new Error("Timeout comunicando con WSCPE ARCA.");
    }
    throw error;
  }

  return {
    status: response.status,
    contentType: response.headers.get("content-type"),
    body: await response.text(),
  };
}

function redactarXmlTag(xml: string, tag: string): string {
  let resultado = xml;
  let cursor = 0;

  while (true) {
    const apertura = resultado.indexOf("<" + tag, cursor);
    if (apertura < 0) break;

    const cierreApertura = resultado.indexOf(">", apertura);
    if (cierreApertura < 0) break;

    const cierre = resultado.indexOf("</" + tag + ">", cierreApertura);
    if (cierre < 0) break;

    resultado =
      resultado.slice(0, cierreApertura + 1) +
      "[REDACTED]" +
      resultado.slice(cierre);

    cursor = cierreApertura + 1 + "[REDACTED]".length + ("</" + tag + ">").length;
  }

  return resultado;
}

function validarRespuesta(
  response: { status: number; contentType: string | null; body: string },
  operacion: string
) {
  if (response.status < 200 || response.status >= 300) {
    const cuerpo = ["token", "sign", "auth", "cuit", "cuitRepresentada"].reduce(
      (texto, tag) => redactarXmlTag(texto, tag),
      response.body
    ).slice(0, 3000);

    throw new Error(
      `${operacion}: HTTP ${response.status}; Content-Type ${response.contentType ?? "desconocido"}; ` +
      `Respuesta: ${cuerpo || "[vacía]"}`
    );
  }

  if (/<(?:[A-Za-z0-9_.-]+:)?Fault\b/i.test(response.body)) {
    const fault = response.body.match(/<(?:[A-Za-z0-9_.-]+:)?(?:faultstring|Reason)(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z0-9_.-]+:)?(?:faultstring|Reason)\s*>/i)?.[1]?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 500) || "SOAP_FAULT_SIN_DETALLE";
    throw new Error(\`\${operacion}: SOAP Fault de ARCA: \${fault}\`);
  }

  if (!response.body.includes("Envelope")) {
    const cuerpo = ["token", "sign", "auth", "cuit", "cuitRepresentada"].reduce(
      (texto, tag) => redactarXmlTag(texto, tag),
      response.body
    ).slice(0, 1200);
    const bytes = new TextEncoder().encode(response.body).length;

    throw new Error(
      `${operacion}: ARCA no devolvió una respuesta SOAP válida. ` +
      `HTTP ${response.status}; Content-Type ${response.contentType ?? "desconocido"}; ` +
      `bytes=${bytes}; endpoint=${arcaConfig.wscpeUrl}; ` +
      `Respuesta: ${cuerpo || "[vacía]"}`
    );
  }
}

export async function probarWSCPE() {
  const soap = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/">
  <soapenv:Header/>
  <soapenv:Body/>
</soapenv:Envelope>`;

  const response = await enviarSOAP(soap);
  validarRespuesta(response, "WSCPE Dummy");
  return { ok: true, respuestaXml: response.body };
}

export async function probarWSCPEAutenticado() {
  const { obtenerCredencialesWSCPE } = await import("./credentials");
  const credenciales = await obtenerCredencialesWSCPE();

  const soap = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:wsc="${WSCPE_NS}">
  <soapenv:Header/>
  <soapenv:Body>
    <wsc:ConsultarProvinciasReq>
      <auth>
        <token>${credenciales.token}</token>
        <sign>${credenciales.sign}</sign>
        <cuit>${arcaConfig.cuit}</cuit>
      </auth>
    </wsc:ConsultarProvinciasReq>
  </soapenv:Body>
</soapenv:Envelope>`;

  const response = await enviarSOAP(soap, `${WSCPE_SOAP_ACTION_BASE}consultarProvincias`);
  validarRespuesta(response, "WSCPE ConsultarProvincias autenticado");
  return { ok: true, respuestaXml: response.body };
}

export async function consultarProvinciasWSCPE() {
  const { obtenerCredencialesWSCPE } = await import("./credentials");
  const credenciales = await obtenerCredencialesWSCPE();

  const soap = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:wsc="${WSCPE_NS}">
  <soapenv:Header/>
  <soapenv:Body>
    <wsc:ConsultarProvinciasReq>
      <auth>
        <token>${credenciales.token}</token>
        <sign>${credenciales.sign}</sign>
        <cuit>${arcaConfig.cuit}</cuit>
      </auth>
    </wsc:ConsultarProvinciasReq>
  </soapenv:Body>
</soapenv:Envelope>`;

  const response = await enviarSOAP(soap, `${WSCPE_SOAP_ACTION_BASE}consultarProvincias`);
  validarRespuesta(response, "WSCPE ConsultarProvincias");
  return { ok: true, respuestaXml: response.body };
}
