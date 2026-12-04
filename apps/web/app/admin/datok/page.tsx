"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";

type Empresa = { id: string; razon_social: string | null; nombre_comercial: string | null; cuit: string | null; };
type Resultado = { ok?: boolean; empresa?: { razon_social?: string; cuit?: string }; verificacion?: { estado?: string; consultado_at?: string }; resultado?: unknown; error?: string; detail?: unknown; advertencia?: string; };

export default function DatokAdminPage() {
  const router = useRouter();
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [empresaId, setEmpresaId] = useState("");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [consultando, setConsultando] = useState(false);
  const [error, setError] = useState("");
  const [resultado, setResultado] = useState<Resultado | null>(null);

  useEffect(() => {
    (async () => {
      const { data: admin, error: adminError } = await supabase.rpc("es_administrador_plataforma");
      if (adminError || admin !== true) { router.replace("/dashboard"); return; }
      const { data, error: listError } = await supabase.from("empresas")
        .select("id,razon_social,nombre_comercial,cuit")
        .order("razon_social", { ascending: true }).limit(1000);
      if (listError) setError(listError.message);
      else {
        const rows = (data || []) as Empresa[];
        setEmpresas(rows);
        setEmpresaId(rows[0]?.id || "");
      }
      setLoading(false);
    })();
  }, [router]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return empresas.filter(e => !term || [e.razon_social, e.nombre_comercial, e.cuit].filter(Boolean).join(" ").toLowerCase().includes(term));
  }, [empresas, q]);

  async function consultar() {
    if (!empresaId) { setError("Seleccioná una empresa."); return; }
    setConsultando(true); setError(""); setResultado(null);
    const { data, error: invokeError } = await supabase.functions.invoke("datok-verificar-empresa", { body: { empresa_id: empresaId } });
    if (invokeError) {
      const context = (invokeError as any)?.context;
      const detail = context?.body || context?.statusText || invokeError.message;
      setError(typeof detail === "string" ? detail : JSON.stringify(detail));
    } else {
      const payload = data as Resultado;
      if (!payload?.ok) setError(payload?.error || "DATOK no pudo completar la consulta.");
      else setResultado(payload);
    }
    setConsultando(false);
  }

  const selected = empresas.find(e => e.id === empresaId);
  return <main style={{ maxWidth: 1180, margin: "0 auto", padding: "32px 22px", color: "var(--foreground, #172033)" }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
      <div><p style={{ margin: 0, color: "#64748b", fontSize: 12, fontWeight: 700, letterSpacing: 1 }}>ADMINISTRACIÓN · DUE DILIGENCE</p>
        <h1 style={{ margin: "8px 0", fontSize: 30, fontWeight: 800 }}>Consulta empresarial DATOK</h1>
        <p style={{ margin: 0, color: "#64748b" }}>Consulta complementaria de CUIT, situación fiscal, antecedentes financieros y estructura societaria.</p>
      </div>
      <Link href="/verificaciones" style={{ border: "1px solid #cbd5e1", borderRadius: 10, padding: "10px 14px", textDecoration: "none", color: "inherit" }}>← Volver a verificaciones</Link>
    </div>

    <section style={{ marginTop: 26, padding: 22, border: "1px solid #dbe2ea", borderRadius: 16, background: "var(--card, #fff)" }}>
      <label style={{ display: "block", fontWeight: 700, marginBottom: 8 }}>Buscar empresa por razón social o CUIT</label>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Ingresá nombre o CUIT" style={{ width: "100%", maxWidth: 520, padding: 12, border: "1px solid #cbd5e1", borderRadius: 9, marginBottom: 16 }} />
      <label style={{ display: "block", fontWeight: 700, marginBottom: 8 }}>Empresa a consultar</label>
      <select value={empresaId} onChange={e => { setEmpresaId(e.target.value); setResultado(null); }} disabled={loading} style={{ width: "100%", maxWidth: 680, padding: 12, border: "1px solid #cbd5e1", borderRadius: 9 }}>
        {filtered.map(e => <option key={e.id} value={e.id}>{e.nombre_comercial || e.razon_social || "Empresa sin nombre"} · {e.cuit || "Sin CUIT"}</option>)}
      </select>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 18 }}>
        <button onClick={consultar} disabled={loading || consultando || !empresaId} style={{ background: consultando ? "#64748b" : "#14532d", color: "#fff", border: 0, borderRadius: 10, padding: "12px 18px", fontWeight: 700, cursor: consultando ? "wait" : "pointer" }}>
          {loading ? "Cargando empresas…" : consultando ? "Consultando DATOK…" : "Consultar DATOK"}
        </button>
        {selected && <span style={{ color: "#64748b", fontSize: 13 }}>CUIT: {selected.cuit || "No informado"}</span>}
      </div>
      {error && <p role="alert" style={{ color: "#b91c1c", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: 12, marginTop: 18 }}>{error}</p>}
    </section>

    {resultado && <section style={{ marginTop: 22, padding: 22, border: "1px solid #bbf7d0", borderRadius: 16, background: "var(--card, #fff)" }}>
      <h2 style={{ margin: "0 0 8px", fontSize: 20 }}>Resultado recibido</h2>
      <p style={{ margin: "0 0 14px", color: "#64748b", fontSize: 13 }}>{resultado.empresa?.razon_social || selected?.razon_social || selected?.nombre_comercial} · CUIT {resultado.empresa?.cuit || selected?.cuit} · {resultado.verificacion?.consultado_at ? new Date(resultado.verificacion.consultado_at).toLocaleString("es-AR") : "Consulta recién ejecutada"}</p>
      {resultado.advertencia && <p style={{ padding: 12, borderRadius: 9, background: "#fffbeb", color: "#92400e", fontSize: 13 }}>{resultado.advertencia}</p>}
      <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 620, overflow: "auto", background: "#0f172a", color: "#e2e8f0", borderRadius: 10, padding: 16, fontSize: 12 }}>{JSON.stringify(resultado.resultado, null, 2)}</pre>
    </section>}
    <p style={{ marginTop: 20, color: "#64748b", fontSize: 12 }}>La respuesta se guarda en el historial de verificaciones de la empresa. DATOK es una fuente complementaria: no aprueba operaciones, no sustituye la revisión documental y no determina por sí sola la confiabilidad de un productor o proveedor.</p>
  </main>;
}
