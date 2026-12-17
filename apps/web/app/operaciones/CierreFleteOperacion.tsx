"use client";

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";

type Props = {
  operacionId: string;
  esAdmin?: boolean;
  onCanCreateTrips: (enabled: boolean) => void;
};

type Demanda = {
  id: string;
  empresa_dadora_id: string;
  operacion_id: string | null;
  cantidad_camiones_necesitados: number;
  origen_carga: string;
  destino_carga: string;
  tarifa_estimada_ars: number | null;
  fecha_requerida: string | null;
  tipo_carroceria: string;
  estado: string;
};

type Oferta = {
  id: string;
  empresa_transportista_id: string;
  empresa_transportista: string;
  cantidad_camiones: number;
  ubicacion_actual: string;
  destino_solicitado: string | null;
  fecha_disponibilidad: string;
  tipo_carroceria: string;
  observaciones: string | null;
};

type Transportista = {
  id: string;
  profile_id: string;
  empresa_id: string;
  verificacion_estado: string;
  activo: boolean;
};

type Cierre = {
  id: string;
  codigo_operacion: string;
  operacion_id: string | null;
  id_oferta_flete: string;
  id_demanda_flete: string;
  empresa_transportista_id: string;
  empresa_dadora_id: string;
  cantidad_camiones: number;
  total_flete_pactado_ars: number;
  valor_flete_por_camion_ars: number | null;
  comision_logistica_pct: number;
  comision_logistica_ars: number;
  comision_logistica_por_camion_ars: number | null;
  estado_cierre: string;
  estado_pago_comision_logistica: string;
  url_comprobante_logistica: string | null;
  referencia_pago: string | null;
  fecha_cierre: string;
  motivo_revision: string | null;
};

const panel: CSSProperties = {
  display: "grid",
  gap: 12,
  padding: 15,
  border: "1px solid #dbe4ee",
  borderRadius: 12,
  background: "#fff",
};

const input: CSSProperties = {
  width: "100%",
  minWidth: 0,
  padding: "9px 10px",
  border: "1px solid #cbd5e1",
  borderRadius: 8,
  background: "#fff",
  color: "#0f172a",
  fontSize: 13,
};

const primary: CSSProperties = {
  padding: "9px 13px",
  borderRadius: 8,
  border: "1px solid #0f766e",
  background: "#0f766e",
  color: "#fff",
  fontWeight: 750,
  fontSize: 12,
  cursor: "pointer",
};

const secondary: CSSProperties = {
  padding: "8px 11px",
  borderRadius: 8,
  border: "1px solid #cbd5e1",
  background: "#fff",
  color: "#334155",
  fontWeight: 700,
  fontSize: 12,
  cursor: "pointer",
};

function createComprobanteStoragePath(cierreId: string, fileName: string) {\n  return `${cierreId}/${Date.now()}-${fileName}`;\n}\n\nconst money = (value: number | string | null | undefined) =>
  "$" + Number(value || 0).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const estadoPagoLabel = (estado: string) => {
  if (estado === "esperando_comprobante") return "Pendiente de comprobante";
  if (estado === "comprobante_enviado") return "Pendiente de revisión administrativa";
  if (estado === "aprobado") return "Comisión aprobada";
  if (estado === "rechazado") return "Comprobante rechazado";
  return estado;
};

export default function CierreFleteOperacion({ operacionId, esAdmin = false, onCanCreateTrips }: Props) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [userId, setUserId] = useState("");
  const [empresaDadoraId, setEmpresaDadoraId] = useState("");
  const [empresaDadoraNombre, setEmpresaDadoraNombre] = useState("");
  const [demandas, setDemandas] = useState<Demanda[]>([]);
  const [ofertas, setOfertas] = useState<Oferta[]>([]);
  const [cierres, setCierres] = useState<Cierre[]>([]);
  const [empresaNombres, setEmpresaNombres] = useState<Record<string, string>>({});
  const [miTransportista, setMiTransportista] = useState<Transportista | null>(null);
  const [viajesPorCierre, setViajesPorCierre] = useState<Record<string, number>>({});

  const [cantidadDemanda, setCantidadDemanda] = useState("1");
  const [origenDemanda, setOrigenDemanda] = useState("");
  const [destinoDemanda, setDestinoDemanda] = useState("");
  const [fechaDemanda, setFechaDemanda] = useState("");
  const [carroceriaDemanda, setCarroceriaDemanda] = useState("Granelero / Cerealero");
  const [tarifaDemanda, setTarifaDemanda] = useState("");
  const [adelantoCombustible, setAdelantoCombustible] = useState(true);
  const [observacionesDemanda, setObservacionesDemanda] = useState("");

  const [cantidadOferta, setCantidadOferta] = useState("1");
  const [ubicacionOferta, setUbicacionOferta] = useState("");
  const [destinoOferta, setDestinoOferta] = useState("");
  const [fechaOferta, setFechaOferta] = useState("");
  const [carroceriaOferta, setCarroceriaOferta] = useState("Granelero / Cerealero");
  const [observacionesOferta, setObservacionesOferta] = useState("");

  const [demandaSeleccionada, setDemandaSeleccionada] = useState("");
  const [ofertaSeleccionada, setOfertaSeleccionada] = useState("");
  const [fleteTotal, setFleteTotal] = useState("");
  const [referenciasPago, setReferenciasPago] = useState<Record<string, string>>({});

  const cargar = useCallback(async () => {
    setLoading(true);
    onCanCreateTrips(false);
    setError("");
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const uid = authData.user?.id || "";
      setUserId(uid);

      let mappedIds: string[] = [];
      if (uid) {
        const { data: profile } = await supabase.from("profiles").select("active_company_id").eq("id", uid).maybeSingle();
        if (profile?.active_company_id) {
          const { data: membership } = await supabase.from("company_users").select("company_id").eq("profile_id", uid).eq("company_id", profile.active_company_id).eq("activo", true).maybeSingle();
          if (membership) {
            const { data: mapped } = await supabase.from("company_empresa_map").select("empresa_id").eq("company_id", profile.active_company_id).eq("verified", true);
            mappedIds = (mapped || []).map((row: any) => String(row.empresa_id));
          }
        }
        const { data: ownTransportista } = await supabase.from("transportistas").select("id,profile_id,empresa_id,verificacion_estado,activo").eq("profile_id", uid).order("creado_en", { ascending: false }).limit(1).maybeSingle();
        setMiTransportista((ownTransportista as Transportista | null) || null);
      }

      const [{ data: participantes }, { data: demandRows }, { data: closureRows }, { data: tripRows }] = await Promise.all([
        supabase.from("operacion_participantes").select("empresa_id,rol").eq("operacion_id", operacionId),
        supabase.from("demandas_logistica").select("id,empresa_dadora_id,operacion_id,cantidad_camiones_necesitados,origen_carga,destino_carga,tarifa_estimada_ars,fecha_requerida,tipo_carroceria,estado").eq("operacion_id", operacionId).in("estado", ["PUBLICADA", "PARCIAL"]).order("creado_at", { ascending: false }),
        supabase.from("cierres_logistica").select("*").eq("operacion_id", operacionId).order("fecha_cierre", { ascending: false }),
        supabase.from("viajes").select("id,cierre_logistica_id").eq("operacion_id", operacionId),
      ]);

      const participantRows = (participantes || []) as { empresa_id: string; rol: string }[];
      const participantIds = [...new Set(participantRows.map(row => String(row.empresa_id)))];
      const dadora = participantRows.find(row => mappedIds.includes(String(row.empresa_id)) && ["VENDEDOR", "PRODUCTOR", "SELLER"].includes(String(row.rol).toUpperCase()))
        || participantRows.find(row => mappedIds.includes(String(row.empresa_id)));
      const dadoraId = dadora ? String(dadora.empresa_id) : "";
      setEmpresaDadoraId(dadoraId);
      if (dadoraId) {
        const { data: dadoraCompany } = await supabase.from("empresas").select("id,razon_social").eq("id", dadoraId).maybeSingle();
        setEmpresaDadoraNombre(dadoraCompany?.razon_social || "Empresa participante");
      } else {
        setEmpresaDadoraNombre("");
      }

      const demandData = (demandRows || []) as Demanda[];
      setDemandas(demandData);
      const closures = (closureRows || []) as Cierre[];
      setCierres(closures);

      const ids = [...new Set([
        ...participantIds,
        ...demandData.map(row => row.empresa_dadora_id),
        ...closures.flatMap(row => [row.empresa_dadora_id, row.empresa_transportista_id]),
      ])];
      if (ids.length) {
        const { data: companies } = await supabase.from("empresas").select("id,razon_social").in("id", ids);
        const names: Record<string, string> = {};
        (companies || []).forEach((company: any) => { names[String(company.id)] = String(company.razon_social || "Empresa"); });
        setEmpresaNombres(names);
      } else {
        setEmpresaNombres({});
      }

      const tripCounts: Record<string, number> = {};
      (tripRows || []).forEach((trip: any) => {
        if (trip.cierre_logistica_id) tripCounts[String(trip.cierre_logistica_id)] = (tripCounts[String(trip.cierre_logistica_id)] || 0) + 1;
      });
      setViajesPorCierre(tripCounts);
      const habilitado = closures.some(row =>
        row.estado_cierre === "cerrado_formal" &&
        row.estado_pago_comision_logistica === "aprobado" &&
        Number(row.cantidad_camiones) > (tripCounts[String(row.id)] || 0)
      );
      onCanCreateTrips(habilitado);

      setDemandaSeleccionada(current => demandData.some(row => row.id === current) ? current : (demandData.find(row => row.empresa_dadora_id === dadoraId)?.id || demandData[0]?.id || ""));
    } catch (err) {
      onCanCreateTrips(false);
      setError(err instanceof Error ? err.message : "No se pudo cargar el circuito de fletes.");
    } finally {
      setLoading(false);
    }
  }, [operacionId, onCanCreateTrips]);

  useEffect(() => { void cargar(); }, [cargar]);

  const cargarOfertas = useCallback(async (demandaId: string) => {
    if (!demandaId) {
      setOfertas([]);
      setOfertaSeleccionada("");
      return;
    }
    setError("");
    const { data, error: rpcError } = await supabase.rpc("listar_ofertas_logistica_para_demanda", { p_demanda_id: demandaId });
    if (rpcError) {
      setOfertas([]);
      setOfertaSeleccionada("");
      setError(rpcError.message);
      return;
    }
    const rows = (data || []) as Oferta[];
    setOfertas(rows);
    setOfertaSeleccionada(current => rows.some(row => row.id === current) ? current : (rows[0]?.id || ""));
  }, []);

  useEffect(() => {
    if (demandaSeleccionada) void cargarOfertas(demandaSeleccionada);
    else {
      setOfertas([]);
      setOfertaSeleccionada("");
    }
  }, [demandaSeleccionada, cargarOfertas]);

  const demandaActual = useMemo(() => demandas.find(row => row.id === demandaSeleccionada) || null, [demandas, demandaSeleccionada]);
  const ofertaActual = useMemo(() => ofertas.find(row => row.id === ofertaSeleccionada) || null, [ofertas, ofertaSeleccionada]);
  const cantidadCierre = demandaActual && ofertaActual ? Math.min(Number(demandaActual.cantidad_camiones_necesitados), Number(ofertaActual.cantidad_camiones)) : 0;
  const total = Number(fleteTotal || 0);
  const fletePorCamion = cantidadCierre > 0 && total > 0 ? Math.round((total / cantidadCierre) * 100) / 100 : 0;
  const comisionPorCamion = Math.round((fletePorCamion * 0.01) * 100) / 100;
  const comisionTotal = comisionPorCamion * cantidadCierre;

  async function crearDemanda() {
    if (!userId || !empresaDadoraId) return setError("Tu empresa activa debe ser participante de la operación para publicar la demanda de flete.");
    if (!Number(cantidadDemanda) || Number(cantidadDemanda) <= 0 || !origenDemanda.trim() || !destinoDemanda.trim()) return setError("Completá cantidad de camiones, origen y destino.");
    setSaving(true); setError(""); setNotice("");
    try {
      const { error: insertError } = await supabase.from("demandas_logistica").insert({
        empresa_dadora_id: empresaDadoraId,
        operacion_id: operacionId,
        cantidad_camiones_necesitados: Number(cantidadDemanda),
        origen_carga: origenDemanda.trim(),
        destino_carga: destinoDemanda.trim(),
        tarifa_estimada_ars: tarifaDemanda ? Number(tarifaDemanda) : null,
        fecha_requerida: fechaDemanda || null,
        tipo_carroceria: carroceriaDemanda,
        permite_adelanto_combustible: adelantoCombustible,
        observaciones: observacionesDemanda.trim() || null,
        estado: "PUBLICADA",
        creado_por: userId,
      });
      if (insertError) throw insertError;
      setNotice("Demanda de flete publicada y vinculada a esta operación.");
      setCantidadDemanda("1"); setOrigenDemanda(""); setDestinoDemanda(""); setFechaDemanda(""); setTarifaDemanda(""); setObservacionesDemanda("");
      await cargar();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo publicar la demanda de flete.");
    } finally { setSaving(false); }
  }

  async function crearOferta() {
    if (!userId || !miTransportista || miTransportista.verificacion_estado !== "VERIFICADO" || miTransportista.activo !== true) return setError("Solo un transportista verificado y activo puede publicar una oferta.");
    if (!Number(cantidadOferta) || Number(cantidadOferta) <= 0 || !ubicacionOferta.trim() || !fechaOferta) return setError("Completá camiones, ubicación actual y fecha de disponibilidad.");
    setSaving(true); setError(""); setNotice("");
    try {
      const { error: insertError } = await supabase.from("ofertas_logistica").insert({
        transportista_id: miTransportista.id,
        empresa_transportista_id: miTransportista.empresa_id,
        cantidad_camiones: Number(cantidadOferta),
        ubicacion_actual: ubicacionOferta.trim(),
        destino_solicitado: destinoOferta.trim() || null,
        fecha_disponibilidad: fechaOferta,
        tipo_carroceria: carroceriaOferta,
        observaciones: observacionesOferta.trim() || null,
        estado: "PUBLICADA",
        creado_por: userId,
      });
      if (insertError) throw insertError;
      setNotice("Disponibilidad de transporte publicada.");
      setCantidadOferta("1"); setUbicacionOferta(""); setDestinoOferta(""); setFechaOferta(""); setObservacionesOferta("");
      if (demandaSeleccionada) await cargarOfertas(demandaSeleccionada);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo publicar la oferta.");
    } finally { setSaving(false); }
  }

  async function cerrarFlete() {
    if (!demandaActual || !ofertaActual || !total || total <= 0) return setError("Seleccioná una demanda, una oferta y el flete total pactado en ARS.");
    if (demandaActual.empresa_dadora_id !== empresaDadoraId) return setError("Solo un miembro de la empresa dadora puede cerrar este flete.");
    if (demandaActual.empresa_dadora_id === ofertaActual.empresa_transportista_id) return setError("La empresa dadora y el transportista deben ser empresas distintas.");
    if (!window.confirm("Confirmá el cierre del flete. Se generará una comisión logística del 1% en ARS, que deberá pagarse y aprobarse antes de asignar camiones.")) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const { data, error: rpcError } = await supabase.rpc("cerrar_operacion_logistica_market", {
        p_oferta_id: ofertaActual.id,
        p_demanda_id: demandaActual.id,
        p_total_flete_ars: total,
      });
      if (rpcError) throw rpcError;
      setNotice("Flete cerrado. El transportista debe pagar la comisión logística y cargar el comprobante para revisión administrativa.");
      setFleteTotal("");
      await cargar();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cerrar el flete.");
    } finally { setSaving(false); }
  }

  async function cargarComprobante(cierre: Cierre, file: File | null) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return setError("El comprobante no puede superar 10 MB.");
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) return setError("El comprobante debe ser PDF, JPG o PNG.");
    if (!miTransportista || miTransportista.empresa_id !== cierre.empresa_transportista_id || miTransportista.verificacion_estado !== "VERIFICADO" || miTransportista.activo !== true) return setError("Solo el transportista verificado y activo de este cierre puede cargar el comprobante.");
    setSaving(true); setError(""); setNotice("");
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = createComprobanteStoragePath(cierre.id, safeName);
    try {
      const { error: uploadError } = await supabase.storage.from("logistica-comprobantes").upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      const { error: rpcError } = await supabase.rpc("registrar_comprobante_comision_logistica", {
        p_cierre_id: cierre.id,
        p_storage_path: path,
        p_referencia: (referenciasPago[cierre.id] || "").trim() || undefined,
      });
      if (rpcError) {
        await supabase.storage.from("logistica-comprobantes").remove([path]);
        throw rpcError;
      }
      setNotice("Comprobante enviado. La comisión queda pendiente de conciliación manual por Administración.");
      setReferenciasPago(current => ({ ...current, [cierre.id]: "" }));
      await cargar();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el comprobante.");
    } finally { setSaving(false); }
  }

  if (loading) return <section style={panel}><div style={{ fontWeight: 800 }}>Circuito de fletes</div><div style={{ fontSize: 12, color: "#64748b" }}>Cargando demandas, ofertas y cierres…</div></section>;

  return (
    <section style={panel}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 850, color: "#0f172a" }}>Cierre de flete y habilitación de camiones</div>
          <div style={{ marginTop: 3, fontSize: 12, color: "#64748b" }}>El cierre formal y la aprobación bancaria de la comisión logística son requisitos previos para asignar vehículos y choferes.</div>
        </div>
        {esAdmin && <Link href="/administracion/comisiones-logistica" style={{ ...secondary, textDecoration: "none" }}>Revisar comprobantes · Administración</Link>}
      </div>

      {error && <div role="alert" style={{ padding: 10, borderRadius: 8, border: "1px solid #fecaca", background: "#fff1f2", color: "#9f1239", fontSize: 12 }}>{error}</div>}
      {notice && <div role="status" style={{ padding: 10, borderRadius: 8, border: "1px solid #a7f3d0", background: "#ecfdf5", color: "#166534", fontSize: 12 }}>{notice}</div>}

      {cierres.map(cierre => {
        const esTransportistaDelCierre = Boolean(miTransportista && miTransportista.empresa_id === cierre.empresa_transportista_id && miTransportista.verificacion_estado === "VERIFICADO" && miTransportista.activo === true);
        const disponibles = Number(cierre.cantidad_camiones) - (viajesPorCierre[cierre.id] || 0);
        return (
          <div key={cierre.id} style={{ display: "grid", gap: 8, padding: 12, border: "1px solid #dbe4ee", borderRadius: 10, background: "#f8fafc" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 13 }}>Cierre: {cierre.codigo_operacion}</div>
                <div style={{ fontSize: 11, color: "#64748b" }}>{empresaNombres[cierre.empresa_dadora_id] || "Dador"} → {empresaNombres[cierre.empresa_transportista_id] || "Transportista"}</div>
              </div>
              <span style={{ fontSize: 11, fontWeight: 800, color: cierre.estado_pago_comision_logistica === "aprobado" ? "#166534" : "#92400e" }}>{estadoPagoLabel(cierre.estado_pago_comision_logistica)}</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(135px,1fr))", gap: 8 }}>
              <div><div style={{ fontSize: 10, color: "#64748b" }}>Camiones del cierre</div><div style={{ fontWeight: 800, fontSize: 13 }}>{cierre.cantidad_camiones}</div></div>
              <div><div style={{ fontSize: 10, color: "#64748b" }}>Flete total pactado</div><div style={{ fontWeight: 800, fontSize: 13 }}>{money(cierre.total_flete_pactado_ars)}</div></div>
              <div><div style={{ fontSize: 10, color: "#64748b" }}>Comisión logística ({Number(cierre.comision_logistica_pct)}%)</div><div style={{ fontWeight: 800, fontSize: 13 }}>{money(cierre.comision_logistica_ars)}</div></div>
              <div><div style={{ fontSize: 10, color: "#64748b" }}>Camiones disponibles</div><div style={{ fontWeight: 800, fontSize: 13 }}>{Math.max(disponibles, 0)}</div></div>
            </div>
            {cierre.estado_pago_comision_logistica === "rechazado" && <div style={{ color: "#9f1239", fontSize: 12 }}>Motivo de rechazo: {cierre.motivo_revision || "El comprobante no pudo conciliarse."}</div>}
            {esTransportistaDelCierre && ["esperando_comprobante", "rechazado"].includes(cierre.estado_pago_comision_logistica) && (
              <div style={{ display: "grid", gap: 8 }}>
                <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 700 }}>Referencia de transferencia (opcional)
                  <input value={referenciasPago[cierre.id] || ""} onChange={e => setReferenciasPago(current => ({ ...current, [cierre.id]: e.target.value }))} style={input} placeholder="Número de operación bancaria" />
                </label>
                <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 700 }}>Comprobante de pago (PDF, JPG o PNG · máximo 10 MB)
                  <input type="file" accept="application/pdf,image/jpeg,image/png" disabled={saving} onChange={e => { void cargarComprobante(cierre, e.target.files?.[0] || null); e.currentTarget.value = ""; }} style={{ fontSize: 12 }} />
                </label>
              </div>
            )}
            {cierre.estado_pago_comision_logistica === "comprobante_enviado" && <div style={{ fontSize: 12, color: "#92400e" }}>El comprobante fue enviado y espera conciliación manual por Administración.</div>}
            {cierre.estado_pago_comision_logistica === "aprobado" && disponibles > 0 && <div style={{ fontSize: 12, color: "#166534", fontWeight: 750 }}>Pago conciliado. La asignación de hasta {disponibles} camión(es) está habilitada.</div>}
            {cierre.estado_pago_comision_logistica === "aprobado" && disponibles <= 0 && <div style={{ fontSize: 12, color: "#64748b" }}>Todos los camiones de este cierre ya fueron asignados.</div>}
          </div>
        );
      })}

      {(!demandas.length || !demandas.some(row => row.empresa_dadora_id === empresaDadoraId)) && empresaDadoraId && (
        <div style={{ display: "grid", gap: 9, padding: 12, border: "1px dashed #94a3b8", borderRadius: 10 }}>
          <div style={{ fontWeight: 800, fontSize: 13 }}>Publicar demanda de transporte para esta operación</div>
          <div style={{ fontSize: 11, color: "#64748b" }}>Empresa dadora: {empresaDadoraNombre}. La demanda quedará vinculada a esta operación de granos.</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 8 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 700 }}>Cantidad de camiones
              <input type="number" min="1" step="1" value={cantidadDemanda} onChange={e => setCantidadDemanda(e.target.value)} style={input} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 700 }}>Tipo de carrocería
              <select value={carroceriaDemanda} onChange={e => setCarroceriaDemanda(e.target.value)} style={input}>
                <option>Granelero / Cerealero</option><option>Batea</option><option>Tolva</option><option>Otro</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 700 }}>Origen de carga
              <input value={origenDemanda} onChange={e => setOrigenDemanda(e.target.value)} style={input} placeholder="Localidad, provincia" />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 700 }}>Destino de descarga
              <input value={destinoDemanda} onChange={e => setDestinoDemanda(e.target.value)} style={input} placeholder="Puerto, acopio o planta" />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 700 }}>Fecha requerida
              <input type="date" value={fechaDemanda} onChange={e => setFechaDemanda(e.target.value)} style={input} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 700 }}>Flete estimado por camión (ARS, opcional)
              <input type="number" min="0" value={tarifaDemanda} onChange={e => setTarifaDemanda(e.target.value)} style={input} placeholder="0" />
            </label>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 11 }}><input type="checkbox" checked={adelantoCombustible} onChange={e => setAdelantoCombustible(e.target.checked)} /> Permite adelanto de combustible</label>
          <textarea value={observacionesDemanda} onChange={e => setObservacionesDemanda(e.target.value)} style={{ ...input, minHeight: 65 }} placeholder="Condiciones, horarios, requisitos documentales…" />
          <button type="button" disabled={saving} style={primary} onClick={() => void crearDemanda()}>Publicar demanda vinculada</button>
        </div>
      )}

      {demandas.length > 0 && (
        <div style={{ display: "grid", gap: 8 }}>
          <div style={{ fontWeight: 800, fontSize: 13 }}>Demandas de esta operación</div>
          {demandas.map(d => (
            <label key={d.id} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: 9, border: "1px solid #e2e8f0", borderRadius: 8, fontSize: 12 }}>
              <input type="radio" name={"demanda-" + operacionId} checked={demandaSeleccionada === d.id} onChange={() => setDemandaSeleccionada(d.id)} />
              <span><strong>{d.origen_carga} → {d.destino_carga}</strong><br />{d.cantidad_camiones_necesitados} camión(es) · {d.tipo_carroceria} · {empresaNombres[d.empresa_dadora_id] || "Empresa dadora"} · {d.estado}</span>
            </label>
          ))}
        </div>
      )}

      {demandaActual && demandaActual.empresa_dadora_id !== empresaDadoraId && (
        <div style={{ padding: 10, borderRadius: 8, background: "#fff7ed", color: "#9a3412", fontSize: 12 }}>
          Esta demanda pertenece a otra empresa participante. Solo un miembro activo de la empresa dadora puede cerrar el flete.
        </div>
      )}

      {demandaActual && (
        <div style={{ display: "grid", gap: 8, padding: 12, border: "1px solid #dbe4ee", borderRadius: 10 }}>
          <div style={{ fontWeight: 800, fontSize: 13 }}>Ofertas de transportistas verificadas</div>
          {ofertas.filter(o => o.empresa_transportista_id !== demandaActual.empresa_dadora_id).length === 0 && (
            <div style={{ fontSize: 12, color: "#92400e" }}>No hay ofertas verificadas de una empresa distinta a la dadora. No se puede cerrar un flete con la misma empresa. Un transportista de otra empresa debe verificar su perfil y publicar disponibilidad.</div>
          )}
          {ofertas.filter(o => o.empresa_transportista_id !== demandaActual.empresa_dadora_id).map(o => (
            <label key={o.id} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: 9, border: "1px solid #e2e8f0", borderRadius: 8, fontSize: 12 }}>
              <input type="radio" name={"oferta-" + operacionId} checked={ofertaSeleccionada === o.id} onChange={() => setOfertaSeleccionada(o.id)} />
              <span><strong>{o.empresa_transportista || "Transportista verificado"}</strong><br />{o.cantidad_camiones} camión(es) · {o.ubicacion_actual}{o.destino_solicitado ? " → " + o.destino_solicitado : ""} · Disponible: {o.fecha_disponibilidad} · {o.tipo_carroceria}</span>
            </label>
          ))}
          {ofertaActual && ofertaActual.empresa_transportista_id !== demandaActual.empresa_dadora_id && (
            <div style={{ display: "grid", gap: 8, borderTop: "1px solid #e2e8f0", paddingTop: 10 }}>
              <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 700 }}>Flete total pactado por {cantidadCierre} camión(es) (ARS)
                <input type="number" min="1" value={fleteTotal} onChange={e => setFleteTotal(e.target.value)} style={input} placeholder="Importe total acordado" />
              </label>
              {total > 0 && cantidadCierre > 0 && <div style={{ padding: 9, borderRadius: 8, background: "#f8fafc", fontSize: 12 }}>
                <div>Flete por camión: <strong>{money(fletePorCamion)}</strong></div>
                <div>Comisión logística configurada por el sistema: <strong>1%</strong></div>
                <div>Comisión por camión: <strong>{money(comisionPorCamion)}</strong></div>
                <div>Comisión total a transferir: <strong>{money(comisionTotal)}</strong></div>
                <div style={{ marginTop: 4, color: "#64748b", fontSize: 10 }}>El cierre reserva los camiones. La asignación queda bloqueada hasta que Administración concilie el comprobante bancario.</div>
              </div>}
              <button type="button" disabled={saving || !total || total <= 0 || demandaActual.empresa_dadora_id !== empresaDadoraId} style={primary} onClick={() => void cerrarFlete()}>Cerrar flete y generar comisión (1%)</button>
            </div>
          )}
        </div>
      )}

      {miTransportista?.verificacion_estado === "VERIFICADO" && miTransportista.activo === true && (
        <details style={{ borderTop: "1px solid #e2e8f0", paddingTop: 10 }}>
          <summary style={{ cursor: "pointer", fontSize: 12, fontWeight: 800 }}>Publicar disponibilidad de camiones (transportista verificado)</summary>
          <div style={{ display: "grid", gap: 8, marginTop: 9 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 8 }}>
              <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 700 }}>Cantidad de camiones
                <input type="number" min="1" value={cantidadOferta} onChange={e => setCantidadOferta(e.target.value)} style={input} />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 700 }}>Carrocería
                <select value={carroceriaOferta} onChange={e => setCarroceriaOferta(e.target.value)} style={input}><option>Granelero / Cerealero</option><option>Batea</option><option>Tolva</option><option>Otro</option></select>
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 700 }}>Ubicación actual
                <input value={ubicacionOferta} onChange={e => setUbicacionOferta(e.target.value)} style={input} placeholder="Localidad, provincia" />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 700 }}>Destino solicitado (opcional)
                <input value={destinoOferta} onChange={e => setDestinoOferta(e.target.value)} style={input} placeholder="Zona o puerto" />
              </label>
              <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 700 }}>Fecha de disponibilidad
                <input type="date" value={fechaOferta} onChange={e => setFechaOferta(e.target.value)} style={input} />
              </label>
            </div>
            <textarea value={observacionesOferta} onChange={e => setObservacionesOferta(e.target.value)} style={{ ...input, minHeight: 55 }} placeholder="Disponibilidad y condiciones…" />
            <button type="button" disabled={saving} style={primary} onClick={() => void crearOferta()}>Publicar oferta de transporte</button>
          </div>
        </details>
      )}

      {!empresaDadoraId && <div style={{ padding: 10, borderRadius: 8, background: "#fff7ed", color: "#9a3412", fontSize: 12 }}>Para publicar la demanda o cerrar el flete, ingresá con una empresa participante de la operación. Administración puede revisar comprobantes, pero no reemplaza la autorización de la empresa dadora.</div>}
      {esAdmin && <div style={{ fontSize: 11, color: "#64748b" }}>Administración: los comprobantes enviados se revisan en <Link href="/administracion/comisiones-logistica" style={{ color: "#0f766e", fontWeight: 750 }}>Comisiones logísticas</Link>.</div>}
      {saving && <div style={{ fontSize: 11, color: "#64748b" }}>Guardando…</div>}
    </section>
  );
}
