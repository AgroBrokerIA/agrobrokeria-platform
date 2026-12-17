"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";

type Cierre = {
  id: string;
  codigo_operacion: string;
  empresa_transportista_id: string;
  empresa_dadora_id: string;
  cantidad_camiones: number;
  total_flete_pactado_ars: number;
  comision_logistica_pct: number;
  comision_logistica_ars: number;
  estado_cierre: string;
  estado_pago_comision_logistica: string;
  url_comprobante_logistica: string | null;
  referencia_pago: string | null;
  fecha_cierre: string;
  motivo_revision: string | null;
};

const money = (value: number | string | null | undefined) =>
  "$" + Number(value || 0).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function ComisionesLogisticaPage() {
  const [rows, setRows] = useState<Cierre[]>([]);
  const [companies, setCompanies] = useState<Record<string, string>>({});
  const [proofs, setProofs] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data: admin, error: adminError } = await supabase.rpc("es_administrador_plataforma");
    if (adminError || admin !== true) {
      setError("Acceso exclusivo para administradores de AgroBrokerIA.");
      setLoading(false);
      return;
    }

    const { data, error: queryError } = await supabase
      .from("cierres_logistica")
      .select("id,codigo_operacion,empresa_transportista_id,empresa_dadora_id,cantidad_camiones,total_flete_pactado_ars,comision_logistica_pct,comision_logistica_ars,estado_cierre,estado_pago_comision_logistica,url_comprobante_logistica,referencia_pago,fecha_cierre,motivo_revision")
      .order("fecha_cierre", { ascending: false });

    if (queryError) {
      setError(queryError.message);
      setRows([]);
      setLoading(false);
      return;
    }

    const closures = (data || []) as Cierre[];
    setRows(closures);
    const companyIds = [...new Set(closures.flatMap(row => [row.empresa_dadora_id, row.empresa_transportista_id]))];
    if (companyIds.length) {
      const { data: companyRows, error: companyError } = await supabase.from("empresas").select("id,razon_social").in("id", companyIds);
      if (companyError) setError(companyError.message);
      const names: Record<string, string> = {};
      (companyRows || []).forEach((row: any) => { names[String(row.id)] = String(row.razon_social || "Empresa"); });
      setCompanies(names);
    } else {
      setCompanies({});
    }

    const proofEntries = await Promise.all(closures.filter(row => row.url_comprobante_logistica).map(async row => {
      const { data: signed, error: signedError } = await supabase.storage.from("logistica-comprobantes").createSignedUrl(row.url_comprobante_logistica!, 300);
      return [row.id, signedError ? "" : (signed?.signedUrl || "")] as const;
    }));
    setProofs(Object.fromEntries(proofEntries));
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function review(row: Cierre, approve: boolean) {
    const reason = (reasons[row.id] || "").trim();
    if (!approve && !reason) {
      setError("Indicá el motivo del rechazo antes de continuar.");
      return;
    }
    const prompt = approve
      ? "Confirmás que verificaste en el home banking el ingreso efectivo, el importe y la referencia antes de aprobar esta comisión?"
      : "Confirmás el rechazo del comprobante? La asignación de camiones seguirá bloqueada.";
    if (!window.confirm(prompt)) return;

    setBusy(row.id);
    setError("");
    setMessage("");
    const { error: rpcError } = await supabase.rpc("revisar_comision_logistica", {
      p_cierre_id: row.id,
      p_aprobar: approve,
      p_motivo: approve ? undefined : (reason || undefined),
    });
    if (rpcError) {
      setError("No se pudo procesar el comprobante: " + rpcError.message);
    } else {
      setMessage(approve
        ? "Pago conciliado. La asignación de camiones quedó habilitada según el cierre."
        : "Comprobante rechazado. El transportista deberá presentar uno nuevo.");
      setReasons(current => ({ ...current, [row.id]: "" }));
      await load();
    }
    setBusy("");
  }

  return (
    <main className="module-page">
      <header className="module-hero">
        <div>
          <span className="eyebrow">ADMINISTRACIÓN FINANCIERA</span>
          <h1>Comisiones logísticas</h1>
          <p>Conciliá los comprobantes de comisión de fletes. La asignación de camiones se habilita únicamente después de aprobar el pago.</p>
        </div>
      </header>

      {error && <div className="module-alert module-alert-error">{error}</div>}
      {message && <div className="module-alert">{message}</div>}

      <section className="company-card">
        <h2>Control obligatorio</h2>
        <p>Verificá en el home banking que la transferencia haya ingresado efectivamente, que el importe coincida con la comisión del cierre y que la referencia bancaria corresponda. No apruebes basándote únicamente en una captura o en el comprobante adjunto.</p>
        <p>El cierre actual calcula una comisión logística del 1% del flete pactado. Es un concepto distinto de la comisión comercial de AgroBrokerIA de USD 1 por tonelada; no se debe confundir ni modificar sin una decisión comercial expresa.</p>
      </section>

      <section className="company-card">
        <h2>Cierres de flete y comprobantes</h2>
        {loading ? <p>Cargando…</p> : rows.length === 0 ? <p>No hay cierres logísticos registrados.</p> : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
              <thead>
                <tr>
                  {["Código de cierre","Dadora / Transportista","Camiones","Flete total","Comisión","Referencia bancaria","Comprobante","Estado","Acción"].map(label => (
                    <th key={label} style={{ textAlign: "left", padding: 9, borderBottom: "1px solid #ddd", fontSize: 11 }}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(row => (
                  <tr key={row.id}>
                    <td style={{ padding: 9, borderBottom: "1px solid #eee", fontSize: 12 }}>{row.codigo_operacion}</td>
                    <td style={{ padding: 9, borderBottom: "1px solid #eee", fontSize: 12 }}>
                      <strong>{companies[row.empresa_dadora_id] || "Dadora"}</strong><br />
                      <span style={{ color: "#64748b" }}>{companies[row.empresa_transportista_id] || "Transportista"}</span>
                    </td>
                    <td style={{ padding: 9, borderBottom: "1px solid #eee", fontSize: 12 }}>{row.cantidad_camiones}</td>
                    <td style={{ padding: 9, borderBottom: "1px solid #eee", fontSize: 12 }}>{money(row.total_flete_pactado_ars)}</td>
                    <td style={{ padding: 9, borderBottom: "1px solid #eee", fontSize: 12 }}>{Number(row.comision_logistica_pct)}%<br /><strong>{money(row.comision_logistica_ars)}</strong></td>
                    <td style={{ padding: 9, borderBottom: "1px solid #eee", fontSize: 12 }}>{row.referencia_pago || "—"}</td>
                    <td style={{ padding: 9, borderBottom: "1px solid #eee", fontSize: 12 }}>
                      {proofs[row.id] ? <a href={proofs[row.id]} target="_blank" rel="noreferrer" className="module-pill">Abrir comprobante</a> : "Sin comprobante"}
                    </td>
                    <td style={{ padding: 9, borderBottom: "1px solid #eee", fontSize: 11, fontWeight: 800 }}>{row.estado_pago_comision_logistica}</td>
                    <td style={{ padding: 9, borderBottom: "1px solid #eee", minWidth: 220 }}>
                      {row.estado_pago_comision_logistica === "comprobante_enviado" ? (
                        <div style={{ display: "grid", gap: 7 }}>
                          <button disabled={busy === row.id} onClick={() => void review(row, true)} className="module-pill">{busy === row.id ? "Procesando…" : "Aprobar pago conciliado"}</button>
                          <input
                            value={reasons[row.id] || ""}
                            onChange={event => setReasons(current => ({ ...current, [row.id]: event.target.value }))}
                            placeholder="Motivo obligatorio si rechazás"
                            style={{ padding: 7, border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 11 }}
                          />
                          <button disabled={busy === row.id} onClick={() => void review(row, false)} className="module-pill" style={{ background: "#fee2e2", color: "#991b1b" }}>Rechazar comprobante</button>
                        </div>
                      ) : row.estado_pago_comision_logistica === "rechazado" ? (
                        <span style={{ color: "#991b1b", fontSize: 11 }}>{row.motivo_revision || "Rechazado"}</span>
                      ) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
