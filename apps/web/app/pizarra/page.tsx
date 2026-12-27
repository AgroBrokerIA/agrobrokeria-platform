"use client";

import {useEffect,useMemo,useState} from "react";
import {supabase} from "@/lib/supabase/client";

type Quote={id:string;price:number|null;currency:string|null;unit:string|null;price_type:string;market_date:string;obtained_at:string;variation:number|null;previous_value:number|null;position:string|null;freshness:string;status:string;commodity_id:string|null;product_id:number|null;market:string|null;port:string|null;payload?:Record<string,unknown>|null;};
type Row={code:string;name:string;q?:Quote};

const icon=(code:string)=>code==="SOJA"?"🫘":code==="MAIZ"?"🌽":code==="TRIGO"?"🌾":code==="GIRASOL"?"🌻":code.toLowerCase().includes("aceite")?"🫒":"🌾";
const money=(q?:Quote)=>q?.price==null?"—":`${q.currency||"Moneda"} ${Number(q.price).toLocaleString("es-AR",{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const MARKET_OPTIONS=[
 {value:"ROSARIO",label:"Bolsa de Comercio de Rosario",url:"https://www.bcr.com.ar/es/mercados/mercado-de-granos/cotizaciones/cotizaciones-locales-1",aliases:["ROSARIO","BCR","BCR/CAC"]},
 {value:"CHICAGO",label:"Chicago Board of Trade (CBOT)",url:"https://www.cmegroup.com/markets/agriculture.html",aliases:["CHICAGO","CBOT","CME","YAHOO FINANCE"]},
 {value:"BAHIA_BLANCA",label:"Bolsa de Cereales de Bahía Blanca",url:"https://www.bcp.org.ar/",aliases:["BAHIA BLANCA","BAHÍA BLANCA","BCBB","BAHIA_BLANCA","BAHIA_BLANC"]},
 {value:"BUENOS_AIRES",label:"Bolsa de Cereales de Buenos Aires",url:"https://www.bolsadecereales.com/",aliases:["BUENOS AIRES","BUENOS_AIRES","BCBA","BOLSA DE CEREALES DE BUENOS AIRES"]},
 {value:"CORDOBA",label:"Bolsa de Cereales de Córdoba",url:"https://www.bccba.org.ar/",aliases:["CORDOBA","CÓRDOBA","BCCBA"]},
 {value:"ENTRE_RIOS",label:"Bolsa de Cereales de Entre Ríos",url:"https://www.bolsacer.org.ar/",aliases:["ENTRE RIOS","ENTRE RÍOS","BOLSACER"]},
 {value:"SANTA_FE",label:"Bolsa de Comercio de Santa Fe",url:"https://www.bcsf.com.ar/",aliases:["SANTA FE","BCSF"]}
];


export default function PizarraPage(){
 const[quotes,setQuotes]=useState<Quote[]>([]),[productCodes,setProductCodes]=useState<Record<string,string>>({}),[productNames,setProductNames]=useState<Record<string,string>>({}),[productCategories,setProductCategories]=useState<Record<string,string>>({}),[loading,setLoading]=useState(true),[syncing,setSyncing]=useState(false),[error,setError]=useState(""),[syncMsg,setSyncMsg]=useState(""),[boardTab,setBoardTab]=useState("Granos"),[range,setRange]=useState("1D"),[compare,setCompare]=useState("SOJA"),[detail,setDetail]=useState<Quote|null>(null),[market,setMarket]=useState("ROSARIO"),[productFilter,setProductFilter]=useState("ALL"),[priceType,setPriceType]=useState("ALL");
 async function fetchAllMarketQuotes(marketAliases:string[]){
  const pageSize=1000;
  const all:Quote[]=[];
  for(let from=0;;from+=pageSize){
   const{data,error}=await supabase.from("market_quotes").select("id,price,currency,unit,price_type,market_date,obtained_at,variation,previous_value,position,freshness,status,commodity_id,product_id,market,port,payload").or("status.is.null,status.neq.INVALID").in("market",marketAliases).order("market_date",{ascending:false}).order("obtained_at",{ascending:false}).order("id",{ascending:true}).range(from,from+pageSize-1);
   if(error)return{data:all,error};
   const batch=(data||[]) as Quote[];
   all.push(...batch);
   if(batch.length<pageSize)break;
  }
  return{data:all,error:null};
 }
 async function load(marketValue=market){
  setLoading(true);setError("");
  const marketOption=MARKET_OPTIONS.find(x=>x.value===marketValue)||MARKET_OPTIONS[0];
  const marketAliases=Array.from(new Set([marketValue,...marketOption.aliases]));
  const[q,catalog]=await Promise.all([
   fetchAllMarketQuotes(marketAliases),
   supabase.from("productos").select("id,codigo,nombre,categoria").eq("activo",true)
  ]);
  if(q.error||catalog.error)setError(q.error?.message||catalog.error?.message||"No se pudo cargar la pizarra.");
  setQuotes((q.data||[]) as Quote[]);setProductCodes(Object.fromEntries((catalog.data||[]).map((x:any)=>[String(x.id),String(x.codigo||"").toUpperCase()])));setProductNames(Object.fromEntries((catalog.data||[]).map((x:any)=>[String(x.id),x.nombre] )));setProductCategories(Object.fromEntries((catalog.data||[]).map((x:any)=>[String(x.id),x.categoria||""])));setLoading(false);
 }
 useEffect(()=>{void load()},[]);
 const [clockNow,setClockNow]=useState<number|null>(null);
 useEffect(()=>{const tick=()=>setClockNow(Date.now());tick();const timer=window.setInterval(tick,60000);return()=>window.clearInterval(timer)},[]);

 async function sync(){
  setSyncing(true);setSyncMsg("");setError("");
  try{const{data:{session}}=await supabase.auth.getSession();if(!session)throw new Error("Necesitás iniciar sesión.");
   const{data:j,error:invokeError}=await supabase.functions.invoke("market-data-sync");
   if(invokeError)throw new Error(invokeError.message||"No se pudo actualizar BCR/CAC.");
   if(!j?.ok&&j?.status!=="PARTIAL")throw new Error(j?.error||"No se pudo actualizar BCR/CAC.");
   const warnings=[...(Array.isArray(j?.source_warnings)?j.source_warnings:[]),...(Array.isArray(j?.chicago_warnings)?j.chicago_warnings:[])].filter(Boolean);const partial=j?.status==="PARTIAL"||warnings.length>0;setSyncMsg(partial?`Actualización parcial: ${Number(j?.records_saved||0)} cotizaciones guardadas. Fuentes pendientes: ${warnings.join("; ")||"ver registro de sincronización"}. Histórico conservado y pizarra recargada.`:`Actualización completada: ${Number(j?.records_saved||0)} cotizaciones guardadas. Histórico conservado.`);await load();
  }catch(e){setError(e instanceof Error?e.message:"Error de actualización.")}finally{setSyncing(false)}
 }
 const payloadCodeFor=(q:Quote)=>{
  const raw=String(q.payload?.product||q.payload?.commodity||q.payload?.product_name||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
  if(raw.includes("ACEITE")&&raw.includes("GIRASOL"))return "ACEITE_GIRASOL";
  if(raw.includes("ACEITE")&&raw.includes("SOJA"))return "ACEITE_SOJA";
  if(raw.includes("HARINA")&&raw.includes("GIRASOL"))return "HARINA_GIRASOL";
  if(raw.includes("HARINA")&&raw.includes("SOJA")&&raw.includes("PELLET"))return "PELLETS_SOJA";
  if(raw.includes("HARINA")&&raw.includes("SOJA"))return "HARINA_SOJA";
  if(raw.includes("PELLET"))return "PELLETS_SOJA";
  if(raw.includes("EXPELLER"))return "EXPELLER_SOJA";
  if(raw.includes("AFRECHILLO"))return "AFRECHILLO_TRIGO";
  if(raw.includes("CASCARILLA"))return "CASCARILLA_SOJA";
  if(raw.includes("MAIZ"))return "MAIZ";
  if(raw.includes("TRIGO"))return "TRIGO";
  if(raw.includes("SOJA"))return "SOJA";
  if(raw.includes("GIRASOL"))return "GIRASOL";
  if(raw.includes("SORGO"))return "SORGO";
  if(raw.includes("CEBADA"))return "CEBADA";
  if(raw.includes("AVENA"))return "AVENA";
  if(raw.includes("MANI"))return "MANI";
  if(raw.includes("ARROZ"))return "ARROZ";
  return "";
 };
 const chicagoSymbolCodes:Record<string,string>={"ZS=F":"SOJA","ZC=F":"MAIZ","ZW=F":"TRIGO","ZM=F":"HARINA_SOJA","ZL=F":"ACEITE_SOJA","ZO=F":"AVENA"};
 const symbolCodeFor=(q:Quote)=>chicagoSymbolCodes[String(q.payload?.symbol||q.payload?.contract||"").trim().toUpperCase()]||"";
 const codeFor=(q:Quote)=>productCodes[String(q.product_id||"")]||payloadCodeFor(q)||symbolCodeFor(q)||productNames[String(q.product_id||"")]||q.product_id?.toString()||q.commodity_id||"OTRO";
 const categoryFor=(q:Quote)=>(productCategories[String(q.product_id||"")]||"").trim().toLowerCase();
 const commodityCodeFor=(q:Quote)=>String(productCodes[String(q.product_id||"")]||payloadCodeFor(q)||symbolCodeFor(q)||"").trim().toUpperCase();
 const sourceLabelFor=(q:Quote)=>{
  const labels:string[]=[];
  if(q.payload?.secondary_source===true)labels.push("Referencia secundaria BCCBA");
  if(q.payload?.estimated===true)labels.push("Precio estimado");
  return labels.length?labels.join(" · "):q.market||q.port||"Fuente BCR/CAC";
 };
 const productLabelFor=(q:Quote)=>productNames[String(q.product_id||"")]||({
  ACEITE_SOJA:"Aceite de soja",ACEITE_GIRASOL:"Aceite de girasol",HARINA_SOJA:"Harina de soja",AVENA:"Avena (CBOT)",
  HARINA_GIRASOL:"Harina de girasol",PELLETS_SOJA:"Pellets de soja",EXPELLER_SOJA:"Expeller de soja",
  AFRECHILLO_TRIGO:"Afrechillo de trigo",SOJA:"Soja",MAIZ:"Maíz",TRIGO:"Trigo",GIRASOL:"Girasol",SORGO:"Sorgo"
 } as Record<string,string>)[commodityCodeFor(q)]||String(q.payload?.product||q.payload?.commodity||codeFor(q));
 const inTab=(q:Quote)=>{
  const code=commodityCodeFor(q)||String(codeFor(q)).toUpperCase();
  const category=categoryFor(q);
  const name=String(productNames[String(q.product_id||"")]||q.payload?.product||q.payload?.commodity||"").toLowerCase();
  if(boardTab==="Granos")return ["cereal","oleaginosa","legumbre","pseudocereal y nicho","especialidad","semilla de cobertura","semilla forrajera"].includes(category)||["SOJA","MAIZ","TRIGO","GIRASOL","SORGO","CEBADA","AVENA","MANI","ARROZ"].includes(code);
  if(boardTab==="Aceites")return category.includes("aceite")||code.startsWith("ACEITE_")||name.includes("aceite");
  if(boardTab==="Harinas")return category.includes("harina")||code.startsWith("HARINA_")||name.includes("harina");
  if(boardTab==="Subproductos")return category.includes("subproducto")||["PELLET","EXPELLER","AFRECHILLO","SUBPRODUCTO","CAScarilla"].some(x=>code.includes(x.toUpperCase()))||["pellet","expeller","afrechillo","subproducto","cascarilla"].some(x=>name.includes(x));
  return true;
 };
 const selectedMarket=MARKET_OPTIONS.find(x=>x.value===market)||MARKET_OPTIONS[0];
 const filteredQuotes=useMemo(()=>quotes.filter(q=>{const marketText=[q.market,q.port,(q.payload as any)?.market,(q.payload as any)?.bolsa].filter(Boolean).join(" ").toLocaleUpperCase("es");const matchMarket=selectedMarket.aliases.some(a=>marketText.includes(a.toLocaleUpperCase("es")));const matchPriceType=priceType==="ALL"||(priceType==="FUTURES"?String(q.price_type||"").toUpperCase().includes("FUT"):q.price_type===priceType);return q.status!=="INVALID"&&q.price!=null&&Number(q.price)>0&&matchMarket&&matchPriceType&&(productFilter==="ALL"||codeFor(q)===productFilter)&&inTab(q)}),[quotes,productCodes,productNames,productCategories,priceType,productFilter,boardTab,market]);
 const latest=useMemo(()=>{const m=new Map<string,Quote>();for(const q of filteredQuotes){const code=codeFor(q);if(!m.has(code))m.set(code,q)}return m},[filteredQuotes,productCodes,productNames]);
 const wanted=useMemo(()=>Array.from(new Set(filteredQuotes.map(codeFor))),[filteredQuotes,productCodes,productNames]);
 const rows:Row[]=wanted.map(code=>({code,name:latest.get(code)?productLabelFor(latest.get(code)!):code,q:latest.get(code)}));
 const up=rows.filter(r=>(r.q?.variation||0)>0).length,down=rows.filter(r=>(r.q?.variation||0)<0).length,flat=rows.filter(r=>r.q?.variation===0).length,volume=filteredQuotes.length; const statsFor=(code:string)=>{const payload=(latest.get(code)?.payload||{}) as Record<string,unknown>;const numeric=(key:string)=>typeof payload[key]==="number"&&Number.isFinite(payload[key])?Number(payload[key]):null;return {open:numeric("open"),min:numeric("low"),max:numeric("high")};};
 const compareCodes=wanted.slice(0,4);
 const compareSelectedCode=compareCodes.includes(compare)?compare:(compareCodes.includes(productFilter)?productFilter:(compareCodes[0]||""));
 const rangeDays:Record<string,number>={"1D":1,"1S":7,"1M":30,"3M":90,"1A":365};
 const latestMarketDate=filteredQuotes[0]?.market_date;
 const cutoff=range==="Todo"||!latestMarketDate?null:new Date(Date.parse(`${latestMarketDate}T00:00:00Z`)-((rangeDays[range]||1)*24*60*60*1000)).toISOString().slice(0,10);
 const chartHistory=filteredQuotes.filter(q=>q.price!=null&&(!cutoff||q.market_date>=cutoff));
 const soja=chartHistory.filter(q=>codeFor(q)===compareSelectedCode).slice().sort((a,b)=>a.market_date.localeCompare(b.market_date)||a.obtained_at.localeCompare(b.obtained_at));
 const compareSeries=compareCodes.map(code=>({code,points:chartHistory.filter(q=>codeFor(q)===code).slice().sort((a,b)=>a.market_date.localeCompare(b.market_date)||a.obtained_at.localeCompare(b.obtained_at)).slice(-20)}));
 return <main className="board-reference">
  <header className="board-head"><div><h1>Pizarra de granos</h1><p>Cotizaciones de bolsas locales e internacionales · histórico conservado</p></div><div className="board-head-right"><span><i/> Datos de mercado</span><span>◷ {clockNow===null?"—":new Date(clockNow).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit"})} (GMT-3)</span><small>{selectedMarket.label}</small><a className="board-source" href={selectedMarket.url} target="_blank" rel="noreferrer">↗ &nbsp; Ver fuente oficial</a></div></header>
  {error&&<div className="module-alert module-alert-error">{error}</div>}{syncMsg&&<div className="module-alert">{syncMsg}</div>}
  <div className="board-toolbar"><nav>{["Granos","Aceites","Harinas","Subproductos"].map(x=><button className={boardTab===x?"active":""} onClick={()=>setBoardTab(x)} key={x}>{x}</button>)}</nav><span>Última actualización: {filteredQuotes[0]?.obtained_at?new Date(filteredQuotes[0].obtained_at).toLocaleString("es-AR",{dateStyle:"short",timeStyle:"short"}):"Sin sincronización"}</span><button className="board-refresh" onClick={sync} disabled={syncing}>⟳ &nbsp;{syncing?"Actualizando…":"Actualizar"}</button></div>
  <section className="board-layout">
   <section className="board-table-card"><div className="board-table-head"><span>PRODUCTO</span><span>DISPONIBLE</span><span>ÚLTIMO</span><span>VARIACIÓN</span><span>APERTURA</span><span>MÍNIMO</span><span>MÁXIMO</span><span>VOLUMEN</span><span>TENDENCIA</span><span>GRÁFICO</span></div>
    {loading?<div className="board-empty">Cargando pizarra…</div>:rows.length===0?<div className="board-empty"><strong>Sin cotizaciones cargadas para {selectedMarket.label}.</strong><p>Podés consultar la fuente oficial. Las cotizaciones de otras bolsas aparecerán aquí cuando se incorpore su sincronización.</p><a href={selectedMarket.url} target="_blank" rel="noreferrer">Abrir fuente oficial ↗</a></div>:rows.map(r=><div className="board-row" key={r.code}><span className="board-product"><b>{icon(r.code)}</b><strong>{r.name}</strong><small>{r.q?sourceLabelFor(r.q):"Fuente BCR/CAC"}</small></span><span>{r.q?.position||"—"}</span><strong>{money(r.q)}</strong><span className={(r.q?.variation||0)>=0?"positive":"negative"}>{r.q?.variation==null?"—":`${r.q.variation>=0?"+":""}${r.q.variation.toFixed(2)}`}<small className="board-var-pct">{r.q?.variation!=null&&r.q.previous_value?` (${r.q.variation>=0?"+":""}${((r.q.variation/Math.max(0.0001,r.q.previous_value))*100).toFixed(2)}%)`:""}</small> {r.q?.variation!=null?(r.q.variation>=0?"↗":"↘"):""}</span><span>{(()=>{const s=statsFor(r.code);return s.open==null?"—":Number(s.open).toLocaleString("es-AR",{minimumFractionDigits:2})})()}</span><span>{(()=>{const s=statsFor(r.code);return s.min==null?"—":Number(s.min).toLocaleString("es-AR",{minimumFractionDigits:2})})()}</span><span>{(()=>{const s=statsFor(r.code);return s.max==null?"—":Number(s.max).toLocaleString("es-AR",{minimumFractionDigits:2})})()}</span><span>{(()=>{const v=Number((r.q?.payload as any)?.volume);return Number.isFinite(v)&&v>0?`${v.toLocaleString("es-AR")} tn`:"—"})()}</span><span className="board-trend"><i/></span><button onClick={()=>setDetail(r.q||null)} disabled={!r.q}>Ver detalle</button></div>)}
   </section>
   <aside className="board-sidebar"><section><h2>Seleccionar mercado</h2><select value={market} onChange={e=>{const next=e.target.value;setMarket(next);void load(next)}}>{MARKET_OPTIONS.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</select><select value={productFilter} onChange={e=>setProductFilter(e.target.value)}><option value="ALL">Todos los productos</option>{wanted.map(code=><option key={code} value={code}>{rows.find((r)=>r.code===code)?.name||code}</option>)}</select><select value={priceType} onChange={e=>setPriceType(e.target.value)}><option value="PIZARRA_CAC">Pizarra CAC</option><option value="PIZARRA_BCCBA">Pizarra BCCBA (referencia)</option><option value="PIZARRA_DISPONIBLE">Mercado disponible</option><option value="FAS_THEORETICAL">FAS teórico</option><option value="FOB_MINAGRI">FOB</option><option value="PRECIO_ORIENTATIVO">Precios orientativos</option><option value="FUTURES">Futuros Chicago</option><option value="ALL">Todos los tipos de precio</option></select></section><section><h2>📊 &nbsp;Resumen del mercado</h2><dl><div><dt>Productos</dt><dd>{rows.length}</dd></div><div><dt>En alza</dt><dd className="positive">{up} ↗</dd></div><div><dt>En baja</dt><dd className="negative">{down} ↘</dd></div><div><dt>Sin cambios</dt><dd>{flat} →</dd></div><div><dt>Observaciones</dt><dd>{volume}</dd></div><div><dt>Última actualización</dt><dd>{quotes[0]?.obtained_at?new Date(quotes[0].obtained_at).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit"}):"—"}</dd></div></dl></section><section><h2>Variación diaria</h2><div className="board-donut"><div><strong>{rows.length?Math.round(up/Math.max(1,rows.length)*100):0}%</strong></div><ul><li><i className="up"/> En alza <b>{rows.length?Math.round(up/Math.max(1,rows.length)*100):0}%</b></li><li><i className="down"/> En baja <b>{rows.length?Math.round(down/Math.max(1,rows.length)*100):0}%</b></li><li><i className="flat"/> Sin cambios <b>{rows.length?Math.round(flat/Math.max(1,rows.length)*100):0}%</b></li></ul></div></section><section><div className="board-side-title"><h2>🔔 &nbsp;Alertas de precios</h2><a href="/notificaciones">Ver todas →</a></div><div className="board-alert-list">{rows.filter(r=>r.q?.variation!=null).slice(0,4).map(r=><div className="board-alert-item" key={r.code}><span className={r.q!.variation!>=0?"alert-up":"alert-down"}>{r.q!.variation!>=0?"↗":"↘"}</span><span><strong>{r.name}</strong> {r.q!.variation!>=0?"registró una suba":"registró una baja"}<small>Última cotización disponible</small></span></div>)}</div></section></aside>
  </section>
  <section className="board-bottom-grid"><section className="board-chart-card"><div className="board-section-title"><strong>Evolución de precios - {productNames[String(soja[0]?.product_id||"")]||compareSelectedCode||"Producto"}</strong><div>{["1D","1S","1M","3M","1A","Todo"].map(x=><button className={range===x?"active":""} onClick={()=>setRange(x)} key={x}>{x}</button>)}</div></div><div className="board-chart">{soja.length>1?<svg viewBox="0 0 900 260" preserveAspectRatio="none"><defs><linearGradient id="boardArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#28b879" stopOpacity=".3"/><stop offset="100%" stopColor="#28b879" stopOpacity=".02"/></linearGradient></defs><polyline fill="url(#boardArea)" stroke="none" points={`0,250 ${soja.map((q,i)=>{const vals=soja.map(x=>x.price||0),max=Math.max(...vals),min=Math.min(...vals);const x=20+i*860/Math.max(1,soja.length-1),y=225-(q.price==null?0:((q.price-min)/Math.max(1,max-min))*190);return x+","+y}).join(" ")} 900,250`}/><polyline fill="none" stroke="#16a96d" strokeWidth="3" points={soja.map((q,i)=>{const vals=soja.map(x=>x.price||0),max=Math.max(...vals),min=Math.min(...vals);const x=20+i*860/Math.max(1,soja.length-1),y=225-(q.price==null?0:((q.price-min)/Math.max(1,max-min))*190);return x+","+y}).join(" ")}/></svg>:<div className="board-empty">{soja.length===1?"Hay una sola cotización en el período seleccionado; se necesita otra fecha para dibujar la evolución.":"No hay cotizaciones históricas para este producto en el período seleccionado."}</div>}</div><div className="board-axis"><span>{soja[0]?.market_date?new Date(soja[0].market_date).toLocaleDateString("es-AR"):"—"}</span><span>{soja.at(-1)?.market_date?new Date(soja.at(-1)!.market_date).toLocaleDateString("es-AR"):"—"}</span></div></section><section className="board-compare"><div className="board-section-title"><strong>Comparativa de productos</strong></div><div className="board-product-tabs">{compareCodes.map(x=><button className={compare===x?"active":""} onClick={()=>setCompare(x)} key={x}>{productNames[x]||x}</button>)}</div><div className="board-compare-chart"><span>{compareCodes.map(code=><span key={code}>▪ {productNames[code]||code}　</span>)}</span>{compareSeries.some(s=>s.points.length>1)?<svg viewBox="0 0 500 190" preserveAspectRatio="none">{compareSeries.map((s,si)=>{const vals=s.points.map(q=>q.price||0),max=Math.max(...vals,...compareSeries.flatMap(x=>x.points.map(q=>q.price||0))),min=Math.min(...vals,...compareSeries.flatMap(x=>x.points.map(q=>q.price||0)));const pts=s.points.map((q,i)=>{const x=12+i*476/Math.max(1,s.points.length-1),y=165-((q.price||min)-min)/Math.max(0.0001,max-min)*135;return `${x},${y}`}).join(" ");return <polyline key={s.code} fill="none" stroke={["#18a96d","#f0bf18","#c97820","#f0d019"][si]} strokeWidth="2.5" points={pts}/>})}</svg>:<div className="board-empty">El histórico comparativo aparecerá cuando existan varias cotizaciones verificadas.</div>}</div></section></section>
 {detail&&<div className="board-detail-modal"><div><button onClick={()=>setDetail(null)}>×</button><h2>Detalle de cotización</h2><p><b>Producto:</b> {productNames[String(detail.product_id||"")]||productCodes[String(detail.product_id||"")]||detail.product_id||"Commodity"}</p><p><b>Precio:</b> {money(detail)}</p><p><b>Variación:</b> {detail.variation==null?"—":`${detail.variation>=0?"+":""}${detail.variation.toFixed(2)} ${detail.currency||""}${detail.previous_value?` (${((detail.variation/detail.previous_value)*100).toFixed(2)}%)`:""}`}</p><p><b>Mercado:</b> {detail.price_type==="PIZARRA_DISPONIBLE"?"BCR · Mercado disponible":detail.price_type==="PIZARRA_BCCBA"?"BCCBA · Pizarra (referencia secundaria)":"CAC · Pizarra"}</p><p><b>Fecha de mercado:</b> {new Date(detail.market_date).toLocaleDateString("es-AR")}</p><p><b>Actualizado:</b> {new Date(detail.obtained_at).toLocaleString("es-AR")}</p><button onClick={()=>{setCompare(codeFor(detail));setDetail(null);window.scrollTo({top:document.body.scrollHeight,behavior:"smooth"})}}>Ver evolución</button></div></div>}</main>
}