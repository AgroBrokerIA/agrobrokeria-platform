import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": "https://agrobrokeria.com.ar",
        "access-control-allow-headers": "authorization, apikey, content-type",
        "access-control-allow-methods": "POST, OPTIONS",
        "vary": "Origin",
      },
    });
  }
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const datokKey = Deno.env.get("DATOK_API_KEY");
    if (!url || !serviceKey || !anonKey) return json({ error: "SUPABASE_ENV_NOT_CONFIGURED" }, 503);
    if (!datokKey) return json({ error: "DATOK_API_KEY_NOT_CONFIGURED" }, 503);

    const authorization = req.headers.get("authorization") || "";
    const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return json({ error: "AUTH_REQUIRED" }, 401);

    const userClient = createClient(url, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } } });
    const { data: { user }, error: authError } = await userClient.auth.getUser(token);
    if (authError || !user) return json({ error: "INVALID_SESSION" }, 401);

    const body = await req.json().catch(() => ({}));
    const empresaId = String(body?.empresa_id || "");
    if (!/^[0-9a-f-]{36}$/i.test(empresaId)) return json({ error: "EMPRESA_ID_INVALIDO" }, 400);

    const sb = createClient(url, serviceKey);
    const { data: profile, error: profileError } = await sb
      .from("profiles").select("active_company_id,tipo_usuario").eq("id", user.id).maybeSingle();
    if (profileError) throw profileError;

    const isAdmin = /ADMIN|ADMINISTRADOR|SUPERADMIN/i.test(String(profile?.tipo_usuario || ""));
    if (!isAdmin) {
      const activeCompanyId = String(profile?.active_company_id || "");
      if (!activeCompanyId) return json({ error: "COMPANY_OWNERSHIP_NOT_CONFIRMED" }, 403);
      const { data: mapping, error: mappingError } = await sb
        .from("company_empresa_map").select("empresa_id")
        .eq("company_id", activeCompanyId).eq("empresa_id", empresaId).maybeSingle();
      if (mappingError) throw mappingError;
      if (!mapping) return json({ error: "FORBIDDEN_COMPANY" }, 403);
    }

    const { data: company, error: companyError } = await sb
      .from("empresas").select("id,razon_social,nombre_comercial,cuit")
      .eq("id", empresaId).maybeSingle();
    if (companyError) throw companyError;
    if (!company) return json({ error: "EMPRESA_NO_ENCONTRADA" }, 404);

    const cuit = String(company.cuit || "").replace(/\D/g, "");
    if (!/^\d{11}$/.test(cuit)) return json({ error: "CUIT_INVALIDO", empresa_id: empresaId }, 422);

    const response = await fetch(`https://datok.com.ar/api/v1/empresa/${cuit}`, {
      method: "GET",
      headers: { "X-Api-Key": datokKey, "Accept": "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    const raw = await response.text();
    let result: unknown;
    try { result = raw ? JSON.parse(raw) : {}; } catch { result = { response_text: raw.slice(0, 4000) }; }

    if (!response.ok) {
      return json({
        error: "DATOK_UPSTREAM_ERROR",
        upstream_status: response.status,
        detail: result,
      }, response.status === 401 || response.status === 403 ? 502 : 503);
    }

    const now = new Date().toISOString();
    const { data: verification, error: insertError } = await sb
      .from("empresas_verificaciones")
      .insert({
        empresa_id: empresaId,
        organismo: "DATOK",
        tipo_consulta: "DATOK_EMPRESA_CUIT",
        estado: "DATOK_CONSULTADA",
        fecha_verificacion: now,
        observaciones: "Consulta informativa a DATOK. No constituye aprobación comercial ni verificación integral de AgroBrokerIA.",
        fuente_oficial: "DATOK API https://datok.com.ar",
        identificador_consulta: cuit,
        resultado: {
          proveedor: "DATOK",
          consultado_at: now,
          cuit_consultado: cuit,
          consulta_ejecutada: true,
          datos: result,
        },
        consultado_at: now,
        ejecutado_por: user.id,
      })
      .select("id,estado,consultado_at")
      .single();
    if (insertError) throw insertError;

    return json({
      ok: true,
      empresa: { id: company.id, razon_social: company.razon_social, cuit },
      verificacion: verification,
      resultado: result,
      advertencia: "La consulta DATOK es una fuente complementaria. Revisá fecha, fuente y contenido antes de tomar decisiones comerciales.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "INTERNAL_ERROR";
    return json({ error: message }, 500);
  }
});
