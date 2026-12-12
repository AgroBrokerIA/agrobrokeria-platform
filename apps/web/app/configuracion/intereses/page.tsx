"use client";

import {useCallback,useEffect,useState} from "react";
import type {CSSProperties} from "react";
import Link from "next/link";
import {supabase} from "@/lib/supabase/client";

type Product={id:number;nombre:string;categoria:string|null};
type Interest={id:string;producto_id:number;tipo_operacion:"COMPRA"|"VENTA";cantidad_minima:number|null;cantidad_maxima:number|null;precio_objetivo:number|null;moneda_id:number|null;provincia:string|null;localidad:string|null;puerto:string|null;incoterm_id:number|null;prioridad:number|null;activo:boolean|null};
type Currency={id:number;codigo:string};
type Incoterm={id:number;codigo:string};
type Draft={producto_id:string;tipo_operacion:"COMPRA"|"VENTA";cantidad_minima:string;cantidad_maxima:string;precio_objetivo:string;moneda_id:string;provincia:string;localidad:string;puerto:string;incoterm_id:string;prioridad:string};
const emptyDraft:Draft={producto_id:"",tipo_operacion:"COMPRA",cantidad_minima:"",cantidad_maxima:"",precio_objetivo:"",moneda_id:"",provincia:"",localidad:"",puerto:"",incoterm_id:"",prioridad:"5"};

export default function InteresesComercialesPage(){
 const[companyId,setCompanyId]=useState<string|null>(null);
 const[editingKey,setEditingKey]=useState<string|null>(null);
 const[products,setProducts]=useState<Product[]>([]);
 const[currencies,setCurrencies]=useState<Currency[]>([]);
 const[incoterms,setIncoterms]=useState<Incoterm[]>([]);
 const[items,setItems]=useState<Interest[]>([]);
 const[draft,setDraft]=useState<Draft>(emptyDraft);
 const[loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
 const[error,setError]=useState(""),[notice,setNotice]=useState("");

 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const {data:{user}}=await supabase.auth.getUser();
   if(!user)throw new Error("Iniciá sesión para administrar tus intereses comerciales.");
   const {data:profile,error:profileError}=await supabase.from("profiles").select("active_company_id").eq("id",user.id).maybeSingle();
   if(profileError)throw profileError;
   if(!profile?.active_company_id)throw new Error("Tu usuario no tiene una empresa activa vinculada.");
   setCompanyId(profile.active_company_id);
   const {data:map,error:mapError}=await supabase.from("company_empresa_map").select("empresa_id").eq("company_id",profile.active_company_id).maybeSingle();
   if(mapError)throw mapError;
   if(!map?.empresa_id)throw new Error("La empresa activa todavía no tiene una vinculación comercial válida.");
   const [pr,cu,inc,interest]=await Promise.all([
    supabase.from("productos").select("id,nombre,categoria").eq("activo",true).order("nombre"),
    supabase.from("monedas").select("id,codigo").order("codigo"),
    supabase.from("incoterms").select("id,codigo").order("codigo"),
    supabase.from("intereses_comerciales").select("id,producto_id,tipo_operacion,cantidad_minima,cantidad_maxima,precio_objetivo,moneda_id,provincia,localidad,puerto,incoterm_id,prioridad,activo").eq("empresa_id",map.empresa_id).eq("activo",true).order("creado_en",{ascending:false})
   ]);
   if(pr.error)throw pr.error;if(cu.error)throw cu.error;if(inc.error)throw inc.error;if(interest.error)throw interest.error;
   setProducts((pr.data||[]) as Product[]);setCurrencies((cu.data||[]) as Currency[]);setIncoterms((inc.data||[]) as Incoterm[]);setItems((interest.data||[]) as Interest[]);
  }catch(e){setError(e instanceof Error?e.message:"No se pudieron cargar las preferencias comerciales.");}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{void load()},[load]);

 const editItem=(x:Interest)=>{
  setEditingKey(x.producto_id+":"+x.tipo_operacion);
  setDraft({producto_id:String(x.producto_id),tipo_operacion:x.tipo_operacion,cantidad_minima:x.cantidad_minima==null?"":String(x.cantidad_minima),cantidad_maxima:x.cantidad_maxima==null?"":String(x.cantidad_maxima),precio_objetivo:x.precio_objetivo==null?"":String(x.precio_objetivo),moneda_id:x.moneda_id==null?"":String(x.moneda_id),provincia:x.provincia||"",localidad:x.localidad||"",puerto:x.puerto||"",incoterm_id:x.incoterm_id==null?"":String(x.incoterm_id),prioridad:String(x.prioridad??5)});
  setNotice("Modificá los datos y guardá para actualizar este interés.");
 };
 const save=async()=>{
  setError("");setNotice("");
  if(!companyId){setError("No se encontró una empresa activa.");return;}
  if(!draft.producto_id){setError("Seleccioná un producto del catálogo.");return;}
  const min=draft.cantidad_minima.trim()===""?null:Number(draft.cantidad_minima);
  const max=draft.cantidad_maxima.trim()===""?null:Number(draft.cantidad_maxima);
  const price=draft.precio_objetivo.trim()===""?null:Number(draft.precio_objetivo);
  const priority=Number(draft.prioridad);
  if((min!==null&&(!Number.isFinite(min)||min<0))||(max!==null&&(!Number.isFinite(max)||max<0))||(price!==null&&(!Number.isFinite(price)||price<0))){setError("Las cantidades y el precio deben ser números válidos y no negativos.");return;}
  if(min!==null&&max!==null&&min>max){setError("La cantidad mínima no puede superar la máxima.");return;}
  if(!Number.isInteger(priority)||priority<0||priority>10){setError("La prioridad debe estar entre 0 y 10.");return;}
  setSaving(true);
  try{
   const {error:rpcError}=await supabase.rpc("guardar_interes_comercial",{
    p_company_id:companyId,p_producto_id:Number(draft.producto_id),p_tipo_operacion:draft.tipo_operacion,
    p_cantidad_minima:min??undefined,p_cantidad_maxima:max??undefined,p_precio_objetivo:price??undefined,
    p_moneda_id:draft.moneda_id?Number(draft.moneda_id):undefined,
    p_provincia:draft.provincia||undefined,p_localidad:draft.localidad||undefined,p_puerto:draft.puerto||undefined,
    p_incoterm_id:draft.incoterm_id?Number(draft.incoterm_id):undefined,p_prioridad:priority
   });
   if(rpcError)throw rpcError;
   setNotice("Interés comercial guardado. El motor de compatibilidad podrá considerarlo en sus próximos cálculos.");
   setDraft(emptyDraft);setEditingKey(null);await load();
  }catch(e){setError(e instanceof Error?e.message:"No se pudo guardar el interés comercial.");}
  finally{setSaving(false);}
 };

 return <main className="module-page" style={{maxWidth:1120,margin:"0 auto"}}>
  <div className="module-hero"><div><span className="eyebrow">MERCADO · PERFIL COMERCIAL</span><h1>Intereses comerciales</h1><p>Indicá qué productos comprás o vendés y bajo qué condiciones para mejorar las coincidencias del motor IA.</p></div><Link href="/configuracion" className="module-pill">Volver a configuración</Link></div>
  {error&&<div role="alert" style={{padding:14,marginBottom:14,borderRadius:10,background:"#fff1f2",color:"#9f1239"}}>{error}</div>}
  {notice&&<div role="status" style={{padding:14,marginBottom:14,borderRadius:10,background:"#eff6ff",color:"#1e40af"}}>{notice}</div>}
  <section className="profile-card" style={{padding:22,marginBottom:20}}>
   <h2 style={{marginTop:0}}>Agregar o actualizar interés</h2>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:14}}>
    <label>Producto del catálogo<select disabled={editingKey!==null} value={draft.producto_id} onChange={e=>setDraft({...draft,producto_id:e.target.value})} style={fieldStyle}><option value="">Seleccionar producto</option>{products.map(x=><option key={x.id} value={x.id}>{x.nombre}{x.categoria?" · "+x.categoria:""}</option>)}</select></label>
    <label>Operación<select disabled={editingKey!==null} value={draft.tipo_operacion} onChange={e=>setDraft({...draft,tipo_operacion:e.target.value as Draft["tipo_operacion"]})} style={fieldStyle}><option value="COMPRA">Quiero comprar</option><option value="VENTA">Quiero vender</option></select></label>
    <label>Volumen mínimo (TN)<input type="number" min="0" step="0.01" value={draft.cantidad_minima} onChange={e=>setDraft({...draft,cantidad_minima:e.target.value})} style={fieldStyle}/></label>
    <label>Volumen máximo (TN)<input type="number" min="0" step="0.01" value={draft.cantidad_maxima} onChange={e=>setDraft({...draft,cantidad_maxima:e.target.value})} style={fieldStyle}/></label>
    <label>Precio objetivo<input type="number" min="0" step="0.01" value={draft.precio_objetivo} onChange={e=>setDraft({...draft,precio_objetivo:e.target.value})} style={fieldStyle}/></label>
    <label>Moneda<select value={draft.moneda_id} onChange={e=>setDraft({...draft,moneda_id:e.target.value})} style={fieldStyle}><option value="">Sin especificar</option>{currencies.map(x=><option key={x.id} value={x.id}>{x.codigo}</option>)}</select></label>
    <label>Provincia<input value={draft.provincia} onChange={e=>setDraft({...draft,provincia:e.target.value})} placeholder="Ej. Santa Fe" style={fieldStyle}/></label>
    <label>Localidad<input value={draft.localidad} onChange={e=>setDraft({...draft,localidad:e.target.value})} style={fieldStyle}/></label>
    <label>Puerto<input value={draft.puerto} onChange={e=>setDraft({...draft,puerto:e.target.value})} placeholder="Ej. Rosario" style={fieldStyle}/></label>
    <label>Incoterm<select value={draft.incoterm_id} onChange={e=>setDraft({...draft,incoterm_id:e.target.value})} style={fieldStyle}><option value="">Sin especificar</option>{incoterms.map(x=><option key={x.id} value={x.id}>{x.codigo}</option>)}</select></label>
    <label>Prioridad (0–10)<input type="number" min="0" max="10" step="1" value={draft.prioridad} onChange={e=>setDraft({...draft,prioridad:e.target.value})} style={fieldStyle}/></label>
   </div>
   <div style={{display:"flex",gap:10,marginTop:18,flexWrap:"wrap"}}><button type="button" onClick={()=>void save()} disabled={saving||loading} className="profile-edit">{saving?"Guardando…":"Guardar interés comercial"}</button><button type="button" onClick={()=>{setDraft(emptyDraft);setEditingKey(null);setNotice("")}} className="profile-editor-cancel">Cancelar / limpiar</button></div>
  </section>
  <section className="profile-card" style={{padding:22}}>
   <h2 style={{marginTop:0}}>Preferencias registradas</h2>
   {loading?<p>Cargando intereses…</p>:items.length===0?<p>Todavía no hay intereses comerciales registrados para la empresa activa.</p>:<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",textAlign:"left"}}><thead><tr>{["Producto","Operación","Volumen TN","Precio objetivo","Ubicación","Prioridad","Acción"].map(x=><th key={x} style={{padding:10,borderBottom:"1px solid #e2e8f0"}}>{x}</th>)}</tr></thead><tbody>{items.map(x=><tr key={x.id}><td style={cellStyle}>{products.find(p=>p.id===x.producto_id)?.nombre||"Producto "+x.producto_id}</td><td style={cellStyle}>{x.tipo_operacion}</td><td style={cellStyle}>{x.cantidad_minima??"—"} a {x.cantidad_maxima??"—"}</td><td style={cellStyle}>{x.precio_objetivo??"—"} {currencies.find(c=>c.id===x.moneda_id)?.codigo||""}</td><td style={cellStyle}>{[x.localidad,x.provincia,x.puerto].filter(Boolean).join(" · ")||"Sin especificar"}</td><td style={cellStyle}>{x.prioridad??5}/10</td><td style={cellStyle}><button type="button" onClick={()=>editItem(x)}>Editar</button></td></tr>)}</tbody></table></div>}
  </section>
 </main>;
}
const fieldStyle:CSSProperties={display:"block",width:"100%",marginTop:6,padding:"10px 12px",border:"1px solid #cbd5e1",borderRadius:8,background:"white",color:"#0f172a"};
const cellStyle:CSSProperties={padding:10,borderBottom:"1px solid #e2e8f0",whiteSpace:"nowrap"};
