"use client";

import {useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {supabase} from "@/lib/supabase/client";

type Opportunity={id:string;publicacion_id:string;empresa_id:string;indice_compatibilidad:number;estado:string;creada_en:string;distancia_km:number|null;contactPublicationId?:string;detalles?:Record<string,unknown>|null;publicacion?:Publication};
type Publication={id:string;empresa_id:string|null;intermediario_empresa_id?:string|null;publicador_profile_id?:string|null;creada_en?:string|null;tipo:string;cantidad_tn:number;precio_tn:number|null;moneda_id:number;provincia?:string|null;localidad?:string|null;puerto?:string|null;incoterms?:{id?:number|null;codigo?:string|null}|null;productos?:{nombre?:string|null}|null;paises?:{nombre?:string|null;codigo_iso?:string|null}|null;empresas?:{razon_social?:string|null;empresa_company_id?:string|null;intermediario_company_id?:string|null;intermediario_empresa_id?:string|null;tipo_empresa?:string|null;verificada?:boolean|null;reputacion_score?:number|null;operaciones_realizadas?:number|null;toneladas_operadas?:number|null;representado_razon_social?:string|null;representado_cuit?:string|null;representado_sisa_categoria?:string|null;intermediario_razon_social?:string|null;intermediario_cuit?:string|null;publicador_nombre?:string|null;publicador_tipo_usuario?:string|null;publicador_company_id?:string|null}|null};

const flag=(iso?:string|null)=>iso&&iso.length===2?iso.toUpperCase().split("").map(c=>String.fromCodePoint(127397+c.charCodeAt(0))).join(""):"🌎";
const roleColor=(type?:string|null)=>({ACOPIO:"#15803D",COOPERATIVA:"#15803D",BROKER:"#2563EB",CORREDOR:"#2563EB",INTERMEDIARIO:"#EA580C",PRODUCTOR:"#CA8A04",COMPRADOR:"#CA8A04",EXPORTADOR:"#7C3AED",INDUSTRIA:"#7C3AED",MOLINO:"#7C3AED",LABORATORIO:"#475569",LOGISTICA:"#475569"} as Record<string,string>)[String(type||"").toUpperCase()]||"#475569";
const icon=(n?:string|null)=>{const x=(n||"").toLowerCase();return x.includes("soja")?"🫘":x.includes("maíz")||x.includes("maiz")?"🌽":x.includes("trigo")?"🌾":x.includes("girasol")?"🌻":x.includes("aceite")?"🫒":x.includes("harina")?"🌾":"📦"};

export default function OportunidadesPage(){
 const[items,setItems]=useState<Opportunity[]>([]),[monedas,setMonedas]=useState<Record<number,string>>({}),[catalogProducts,setCatalogProducts]=useState<string[]>([]),[catalogCountries,setCatalogCountries]=useState<string[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[producto,setProducto]=useState(""),[tipo,setTipo]=useState(""),[origen,setOrigen]=useState(""),[destino,setDestino]=useState(""),[scoreMin,setScoreMin]=useState(""),[tab,setTab]=useState("Todas las oportunidades"),[volMin,setVolMin]=useState(""),[volMax,setVolMax]=useState(""),[priceMin,setPriceMin]=useState(""),[priceMax,setPriceMax]=useState(""),[sort,setSort]=useState("opportunity");
 const[detalle,setDetalle]=useState<Opportunity|null>(null),[propuestaBusy,setPropuestaBusy]=useState(false),[propuestaMessage,setPropuestaMessage]=useState("");

 useEffect(()=>{
  let active=true;
  const load=async()=>{setLoading(true);setError("");try{
  const{data:u}=await supabase.auth.getUser(); if(!u.user){setItems([]);return}
  const[{data:ms,error:me},{data:allProducts,error:productError},{data:allCountries,error:countryError},{data:allIncoterms,error:incotermError},{data:ownIds,error:ownError}]=await Promise.all([
   supabase.from("monedas").select("id,codigo"),
   supabase.from("productos").select("id,nombre").eq("activo",true).order("nombre"),
   supabase.from("paises").select("id,nombre,codigo_iso").eq("activo",true).order("nombre"),
   supabase.from("incoterms").select("id,codigo"),
   supabase.rpc("publicaciones_propias_ids")
  ]);
  if(me)throw me;if(productError)throw productError;if(countryError)throw countryError;if(incotermError)throw incotermError;if(ownError)throw ownError;
  setMonedas(Object.fromEntries((ms||[]).map((m:any)=>[m.id,m.codigo])));
  setCatalogProducts((allProducts||[]).map((x:any)=>String(x.nombre)));
  setCatalogCountries((allCountries||[]).map((x:any)=>String(x.nombre)));
  const incotermCodes=new Map<number,string>((allIncoterms||[]).map((x:any)=>[Number(x.id),String(x.codigo||"").toUpperCase()]));
  const ownPublicationIds=new Set<string>((ownIds||[]).map((id:any)=>String(id)));
  const{data:ps,error:pe}=await supabase.rpc("listar_publicaciones_activas_oportunidades");
  if(pe)throw pe;
  const pubs=(ps||[]) as unknown as Publication[];
  const norm=(v?:string|null)=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s*\([^)]*\)/g,"").replace(/\s+/g," ").trim().toLowerCase();
  const isBuy=(v:string)=>["COMPRA","DEMANDA","BUY","PURCHASE","NECESIDAD"].includes(norm(v).toUpperCase());
  const isSell=(v:string)=>["VENTA","OFERTA","SELL","SELLING"].includes(norm(v).toUpperCase());
  const ownPublications=pubs.filter(p=>ownPublicationIds.has(p.id));
  if(!ownPublications.length){
   const {data:profile,error:profileError}=await supabase.from("profiles").select("active_company_id").eq("id",u.user.id).maybeSingle();
   if(profileError)throw profileError;
   if(!profile?.active_company_id){if(active)setItems([]);return}
   const {data:companyMap,error:mapError}=await supabase.from("company_empresa_map").select("empresa_id").eq("company_id",profile.active_company_id).maybeSingle();
   if(mapError)throw mapError;
   if(!companyMap?.empresa_id){if(active)setItems([]);return}
   const [{data:interests,error:interestError},{data:company,error:companyError}]=await Promise.all([
    supabase.from("intereses_comerciales").select("id,producto_id,tipo_operacion,cantidad_minima,cantidad_maxima,precio_objetivo,moneda_id,provincia,localidad,puerto,incoterm_id,prioridad").eq("empresa_id",companyMap.empresa_id).eq("activo",true),
    supabase.from("empresas").select("razon_social").eq("id",companyMap.empresa_id).maybeSingle()
   ]);
   if(interestError)throw interestError;if(companyError)throw companyError;
   const productNames=new Map<number,string>((allProducts||[]).map((x:any)=>[Number(x.id),String(x.nombre)]));
   const preferenceMatches:Opportunity[]=[];
   for(const interest of interests||[]){
    const interestIsBuy=String(interest.tipo_operacion).toUpperCase()==="COMPRA";
    const productName=productNames.get(Number(interest.producto_id));
    if(!productName)continue;
    for(const publication of pubs){
     if(publication.empresa_id===companyMap.empresa_id||publication.empresas?.intermediario_empresa_id===companyMap.empresa_id)continue;
     if(interestIsBuy?!isSell(publication.tipo):!isBuy(publication.tipo))continue;
     if(norm(publication.productos?.nombre)!==norm(productName))continue;
     if(interest.moneda_id&&publication.moneda_id&&Number(interest.moneda_id)!==publication.moneda_id)continue;
     const preferredIncoterm=interest.incoterm_id==null?null:incotermCodes.get(Number(interest.incoterm_id));
     if(preferredIncoterm&&String(publication.incoterms?.codigo||"").toUpperCase()!==preferredIncoterm)continue;
     const quantity=Number(publication.cantidad_tn||0);
     if(quantity<=0)continue;
     if(interest.cantidad_minima!=null&&quantity<Number(interest.cantidad_minima))continue;
     if(interest.cantidad_maxima!=null&&quantity>Number(interest.cantidad_maxima))continue;
     const target=interest.precio_objetivo==null?null:Number(interest.precio_objetivo);
     const publishedPrice=publication.precio_tn==null?null:Number(publication.precio_tn);
     let priceScore=70;
     if(target!==null&&publishedPrice!==null){
      priceScore=interestIsBuy?(target>=publishedPrice?100:Math.max(0,Math.min(100,target/publishedPrice*100))):(publishedPrice>=target?100:Math.max(0,Math.min(100,publishedPrice/target*100)));
     }
     const preferredLocation=norm([interest.provincia,interest.localidad,interest.puerto].filter(Boolean).join(" "));
     const publicationLocation=norm([publication.provincia,publication.localidad,publication.puerto].filter(Boolean).join(" "));
     const locationScore=!preferredLocation?70:!!publicationLocation&&(publicationLocation.includes(preferredLocation)||preferredLocation.includes(publicationLocation))?100:50;
     const quantityScore=interest.cantidad_minima!=null||interest.cantidad_maxima!=null?100:70;
     const baseScore=40+quantityScore*.25+priceScore*.20+locationScore*.15;
     const priorityAdjustment=(Number(interest.prioridad??5)-5);
     const score=Math.round(Math.max(0,Math.min(100,baseScore+priorityAdjustment)));
     const purchaseCompany=interestIsBuy?(company?.razon_social||"Mi empresa"):(publication.empresas?.representado_razon_social||publication.empresas?.razon_social||"Empresa compradora");
     const saleCompany=interestIsBuy?(publication.empresas?.representado_razon_social||publication.empresas?.razon_social||"Empresa vendedora"):(company?.razon_social||"Mi empresa");
     const buyId=interestIsBuy?"":publication.id;
     const sellId=interestIsBuy?publication.id:"";
     preferenceMatches.push({id:"interest:"+interest.id+":"+publication.id,publicacion_id:publication.id,contactPublicationId:publication.id,empresa_id:publication.empresa_id||"",indice_compatibilidad:Math.max(0,Math.min(100,score)),estado:"ACTIVA",creada_en:publication.creada_en||"",distancia_km:null,detalles:{compra_id:buyId,venta_id:sellId,publicacion_propia_id:null,preferencia_id:interest.id,interest_operation:interest.tipo_operacion,preference_only:true,cantidad_lote_venta:quantity,compra_empresa:purchaseCompany,venta_empresa:saleCompany,producto:productName,compra_pais:interestIsBuy?null:publication.paises?.nombre,venta_pais:interestIsBuy?publication.paises?.nombre:null,precio_compra:interestIsBuy?target:publishedPrice,precio_venta:interestIsBuy?publishedPrice:target,explicacion:"Coincidencia calculada contra un interés comercial registrado; todavía no existe una publicación propia para formalizar la propuesta."},publicacion:publication});
    }
   }
   if(active)setItems(Array.from(new Map(preferenceMatches.map(x=>[x.id,x])).values()).sort((a,b)=>b.indice_compatibilidad-a.indice_compatibilidad));
   return;
  }
  const scored=await Promise.all(ownPublications.map(async own=>{
   const {data:ranked,error:rankError}=await supabase.rpc("procesar_smart_match_publicacion",{p_publicacion_id:own.id});
   if(rankError){console.warn("No se pudo persistir el matching del servidor",own.id,rankError.message);return [] as Opportunity[];}
   const candidates=(ranked||[]).map((row:any)=>({
    empresa_id:String(row.buyer_company_id||""),
    empresa:String(row.comprador||""),
    puntaje_total:Number(row.match_score)||0,
    recomendada:true
   })).filter((row:any)=>row.empresa_id);
   const ownIsBuy=isBuy(own.tipo);
   const counterparts=pubs.filter(other=>{
    if(ownPublicationIds.has(other.id))return false;
    if(own.id===other.id)return false;
    if(ownIsBuy?!isSell(other.tipo):!isBuy(other.tipo))return false;
    if(norm(own.productos?.nombre)!==norm(other.productos?.nombre))return false;
    if(own.moneda_id&&other.moneda_id&&own.moneda_id!==other.moneda_id)return false;
    const counterpartCompanyIds=[other.empresas?.empresa_company_id,other.empresas?.intermediario_company_id,other.empresas?.publicador_company_id].filter((value):value is string=>Boolean(value));
    return candidates.some(candidate=>counterpartCompanyIds.includes(candidate.empresa_id));
   });
   return counterparts.flatMap(other=>{
    const counterpartCompanyIds=[other.empresas?.empresa_company_id,other.empresas?.intermediario_company_id,other.empresas?.publicador_company_id].filter((value):value is string=>Boolean(value));
    const candidate=candidates.find(x=>counterpartCompanyIds.includes(x.empresa_id));
    if(!candidate||!candidate.recomendada)return [];
    const buy=ownIsBuy?own:other, sell=ownIsBuy?other:own;
    const score=Math.max(0,Math.min(100,Number(candidate.puntaje_total)||0));
    return [{id:[buy.id,sell.id].sort().join(":"),publicacion_id:other.id,contactPublicationId:other.id,empresa_id:other.empresa_id||other.empresas?.intermediario_empresa_id||"",indice_compatibilidad:score,estado:"ACTIVA",creada_en:own.creada_en||other.creada_en||"",distancia_km:null,detalles:{compra_id:buy.id,venta_id:sell.id,publicacion_propia_id:own.id,cantidad_lote_venta:sell.cantidad_tn,compra_empresa:buy.empresas?.representado_razon_social||buy.empresas?.razon_social||"Publicador no identificado",venta_empresa:sell.empresas?.representado_razon_social||sell.empresas?.razon_social||"Publicador no identificado",compra_intermediario:buy.empresas?.intermediario_razon_social||null,venta_intermediario:sell.empresas?.intermediario_razon_social||null,compra_representado_cuit:buy.empresas?.representado_cuit||null,venta_representado_cuit:sell.empresas?.representado_cuit||null,compra_publicador_id:buy.publicador_profile_id,venta_publicador_id:sell.publicador_profile_id,producto:buy.productos?.nombre,compra_pais:buy.paises?.nombre,venta_pais:sell.paises?.nombre,precio_compra:buy.precio_tn,precio_venta:sell.precio_tn,explicacion:"Puntaje calculado por el motor de compatibilidad del servidor",empresa_match:candidate.empresa},publicacion:other} as Opportunity];
   });
  }));
  const matches=Array.from(new Map(scored.flat().map(x=>[x.id,x])).values());
  // Las preferencias se suman al matching de publicaciones propias: no se ocultan
  // cuando la empresa ya tiene publicaciones activas.
  const {data:activeProfile}=await supabase.from("profiles").select("active_company_id").eq("id",u.user.id).maybeSingle();
  if(activeProfile?.active_company_id){
   const {data:activeMap,error:activeMapError}=await supabase.from("company_empresa_map").select("empresa_id").eq("company_id",activeProfile.active_company_id).maybeSingle();
   if(activeMapError)throw activeMapError;
   if(activeMap?.empresa_id){
    const [{data:activeInterests,error:activeInterestError},{data:activeCompany,error:activeCompanyError}]=await Promise.all([
     supabase.from("intereses_comerciales").select("id,producto_id,tipo_operacion,cantidad_minima,cantidad_maxima,precio_objetivo,moneda_id,provincia,localidad,puerto,incoterm_id,prioridad").eq("empresa_id",activeMap.empresa_id).eq("activo",true),
     supabase.from("empresas").select("razon_social").eq("id",activeMap.empresa_id).maybeSingle()
    ]);
    if(activeInterestError)throw activeInterestError;if(activeCompanyError)throw activeCompanyError;
    const productNames=new Map<number,string>((allProducts||[]).map((x:any)=>[Number(x.id),String(x.nombre)]));
    for(const interest of activeInterests||[]){
     const wantsBuy=String(interest.tipo_operacion).toUpperCase()==="COMPRA";
     const productName=productNames.get(Number(interest.producto_id));if(!productName)continue;
     for(const publication of pubs){
      if(publication.empresa_id===activeMap.empresa_id||publication.empresas?.intermediario_empresa_id===activeMap.empresa_id)continue;
      if(wantsBuy?!isSell(publication.tipo):!isBuy(publication.tipo))continue;
      if(norm(publication.productos?.nombre)!==norm(productName))continue;
      if(interest.moneda_id&&publication.moneda_id&&Number(interest.moneda_id)!==publication.moneda_id)continue;
     const preferredIncoterm=interest.incoterm_id==null?null:incotermCodes.get(Number(interest.incoterm_id));
     if(preferredIncoterm&&String(publication.incoterms?.codigo||"").toUpperCase()!==preferredIncoterm)continue;
      const quantity=Number(publication.cantidad_tn||0);if(quantity<=0)continue;
      if(interest.cantidad_minima!=null&&quantity<Number(interest.cantidad_minima))continue;
      if(interest.cantidad_maxima!=null&&quantity>Number(interest.cantidad_maxima))continue;
      const target=interest.precio_objetivo==null?null:Number(interest.precio_objetivo);
      const publishedPrice=publication.precio_tn==null?null:Number(publication.precio_tn);
      let priceScore=70;
      if(target!==null&&publishedPrice!==null)priceScore=wantsBuy?(target>=publishedPrice?100:Math.max(0,Math.min(100,target/publishedPrice*100))):(publishedPrice>=target?100:Math.max(0,Math.min(100,publishedPrice/target*100)));
      const preferredLocation=norm([interest.provincia,interest.localidad,interest.puerto].filter(Boolean).join(" "));
      const publicationLocation=norm([publication.provincia,publication.localidad,publication.puerto].filter(Boolean).join(" "));
      const locationScore=!preferredLocation?70:!!publicationLocation&&(publicationLocation.includes(preferredLocation)||preferredLocation.includes(publicationLocation))?100:50;
      const quantityScore=interest.cantidad_minima!=null||interest.cantidad_maxima!=null?100:70;
      const baseScore=40+quantityScore*.25+priceScore*.20+locationScore*.15;
     const priorityAdjustment=(Number(interest.prioridad??5)-5);
     const score=Math.round(Math.max(0,Math.min(100,baseScore+priorityAdjustment)));
      // Solo vinculamos el interés a una publicación propia cuando el motor ya
      // confirmó esa misma pareja; así evitamos habilitar propuestas sobre pares no validados.
      const confirmedPair=ownPublications.find(own=>{
       if(wantsBuy?!isBuy(own.tipo):!isSell(own.tipo))return false;
       if(norm(own.productos?.nombre)!==norm(productName))return false;
       if(own.moneda_id&&publication.moneda_id&&own.moneda_id!==publication.moneda_id)return false;
       const buyId=wantsBuy?own.id:publication.id;
       const sellId=wantsBuy?publication.id:own.id;
       return matches.some(match=>String(match.detalles?.compra_id||"")===buyId&&String(match.detalles?.venta_id||"")===sellId);
      });
      const buyId=confirmedPair?(wantsBuy?confirmedPair.id:publication.id):(wantsBuy?"":publication.id);
      const sellId=confirmedPair?(wantsBuy?publication.id:confirmedPair.id):(wantsBuy?publication.id:"");
      const pairId=buyId&&sellId?[buyId,sellId].sort().join(":"):"interest:"+interest.id+":"+publication.id;
      matches.push({id:pairId,publicacion_id:publication.id,contactPublicationId:publication.id,empresa_id:publication.empresa_id||"",indice_compatibilidad:Math.max(0,Math.min(100,score)),estado:"ACTIVA",creada_en:publication.creada_en||"",distancia_km:null,detalles:{compra_id:buyId,venta_id:sellId,publicacion_propia_id:confirmedPair?.id||null,preferencia_id:interest.id,interest_operation:interest.tipo_operacion,preference_only:!confirmedPair,cantidad_lote_venta:quantity,compra_empresa:wantsBuy?(activeCompany?.razon_social||"Mi empresa"):(publication.empresas?.representado_razon_social||publication.empresas?.razon_social||"Empresa compradora"),venta_empresa:wantsBuy?(publication.empresas?.representado_razon_social||publication.empresas?.razon_social||"Empresa vendedora"):(activeCompany?.razon_social||"Mi empresa"),producto:productName,precio_compra:wantsBuy?target:publishedPrice,precio_venta:wantsBuy?publishedPrice:target,explicacion:confirmedPair?"Interés comercial y publicaciones confirmados por el motor de compatibilidad.":"Coincidencia calculada contra un interés comercial registrado; todavía no existe una publicación propia compatible para formalizar la propuesta."},publicacion:publication});
     }
    }
   }
  }
  // Recuperar oportunidades persistidas por el motor cuando el matching en vivo
  // no devuelve una pareja visible para la empresa activa. La RLS de ai_opportunities
  // limita estas filas a miembros de la empresa involucrada.
  if(activeProfile?.active_company_id){
   const activeCompanyId=String(activeProfile.active_company_id);
   const {data:storedOpportunities,error:storedOpportunityError}=await supabase
    .from("ai_opportunities")
    .select("id,company_id,offer_id,buyer_company_id,opportunity_type,title,description,score,confidence,estimated_volume,reasoning,status,detected_at,created_at")
    .or(`company_id.eq.${activeCompanyId},buyer_company_id.eq.${activeCompanyId}`)
    .in("status",["NEW","ACTIVE"])
    .order("score",{ascending:false});
   if(storedOpportunityError)throw storedOpportunityError;
   for(const stored of (storedOpportunities||[]) as any[]){
    const offer=pubs.find(publication=>publication.id===String(stored.offer_id||""));
    if(!offer)continue;
    const activeIsPublisher=String(stored.company_id||"")===activeCompanyId;
    const currentSideIsBuy=activeIsPublisher?isBuy(offer.tipo):isSell(offer.tipo);
    const counterpartCompanyId=activeIsPublisher?String(stored.buyer_company_id||""):activeCompanyId;
    const counterpart=pubs.find(other=>{
     if(other.id===offer.id||!counterpartCompanyId)return false;
     const ids=[other.empresas?.empresa_company_id,other.empresas?.intermediario_company_id,other.empresas?.publicador_company_id].filter((value):value is string=>Boolean(value));
     return ids.includes(counterpartCompanyId)
      && (currentSideIsBuy?!isBuy(other.tipo):!isSell(other.tipo))
      && norm(other.productos?.nombre)===norm(offer.productos?.nombre)
      && (!other.moneda_id||!offer.moneda_id||other.moneda_id===offer.moneda_id);
    });
    const buyPublication=isBuy(offer.tipo)?offer:counterpart&&isBuy(counterpart.tipo)?counterpart:null;
    const sellPublication=isSell(offer.tipo)?offer:counterpart&&isSell(counterpart.tipo)?counterpart:null;
    const score=Math.max(0,Math.min(100,Number(stored.score)||0));
    matches.push({
     id:buyPublication&&sellPublication?[buyPublication.id,sellPublication.id].sort().join(":"):"ai:"+String(stored.id),
     publicacion_id:offer.id,
     contactPublicationId:offer.id,
     empresa_id:activeIsPublisher?String(stored.buyer_company_id||""):String(stored.company_id||""),
     indice_compatibilidad:score,
     estado:String(stored.status||"NEW"),
     creada_en:String(stored.detected_at||stored.created_at||offer.creada_en||""),
     distancia_km:null,
     detalles:{
      compra_id:buyPublication?.id||"",
      venta_id:sellPublication?.id||"",
      publicacion_propia_id:counterpart?.id||null,
      preference_only:!counterpart,
      interest_operation:currentSideIsBuy?"COMPRA":"VENTA",
      cantidad_lote_venta:Number(sellPublication?.cantidad_tn||offer.cantidad_tn||0),
      compra_empresa:buyPublication?.empresas?.representado_razon_social||buyPublication?.empresas?.razon_social||(currentSideIsBuy?"Mi empresa":"Comprador verificado"),
      venta_empresa:sellPublication?.empresas?.representado_razon_social||sellPublication?.empresas?.razon_social||(!currentSideIsBuy?"Mi empresa":"Vendedor verificado"),
      producto:offer.productos?.nombre||"Producto",
      precio_compra:buyPublication?.precio_tn??(currentSideIsBuy?null:offer.precio_tn),
      precio_venta:sellPublication?.precio_tn??(!currentSideIsBuy?null:offer.precio_tn),
      explicacion:String(stored.description||"Oportunidad detectada y persistida por el motor Smart Match.")
     },
     publicacion:offer
    });
   }
  }
  // Consolidar por pareja compra/venta, no por origen del cálculo. Si el mismo
  // par llega por publicaciones e intereses, conservar la variante formal y el mejor score.
  const uniqueMatches=Array.from(matches.reduce((dedup,match)=>{
   const buyId=String(match.detalles?.compra_id||"");
   const sellId=String(match.detalles?.venta_id||"");
   const key=buyId&&sellId?[buyId,sellId].sort().join(":"):match.id;
   const previous=dedup.get(key);
   if(!previous){dedup.set(key,match);return dedup;}
   const preferred=previous.detalles?.preference_only&&!match.detalles?.preference_only?match:previous;
   dedup.set(key,{
    ...preferred,
    indice_compatibilidad:Math.max(previous.indice_compatibilidad,match.indice_compatibilidad),
    detalles:{
     ...(previous.detalles||{}),
     ...(match.detalles||{}),
     preference_only:Boolean(previous.detalles?.preference_only)&&Boolean(match.detalles?.preference_only),
     publicacion_propia_id:previous.detalles?.publicacion_propia_id||match.detalles?.publicacion_propia_id||null
    }
   });
   return dedup;
  },new Map<string,Opportunity>()).values());
  if(active){setItems(uniqueMatches.sort((a,b)=>b.indice_compatibilidad-a.indice_compatibilidad));await Promise.all(uniqueMatches.filter(x=>!x.detalles?.preference_only).map(x=>supabase.rpc("registrar_alerta_oportunidad",{p_publicacion_compra_id:String(x.detalles?.compra_id||""),p_publicacion_venta_id:String(x.detalles?.venta_id||"")} ).then(({error})=>{if(error)console.warn("No se pudo registrar alerta de oportunidad",error.message)})));}
 }catch(e){if(active)setError(e instanceof Error?e.message:"No se pudieron calcular las oportunidades.")}finally{if(active)setLoading(false)}};
 void load();
 const channel=supabase.channel("oportunidades-publicaciones")
  .on("postgres_changes",{event:"*",schema:"public",table:"publicaciones"},()=>{void load()})
  .subscribe();
 return()=>{active=false;void supabase.removeChannel(channel)};
 },[]);

 const products=useMemo(()=>Array.from(new Set([...catalogProducts,...items.map(x=>x.publicacion?.productos?.nombre).filter(Boolean) as string[]])).sort((a,b)=>a.localeCompare(b,"es")),[catalogProducts,items]);
 const countries=useMemo(()=>Array.from(new Set([...catalogCountries,...items.map(x=>x.publicacion?.paises?.nombre).filter(Boolean) as string[]])).sort((a,b)=>a.localeCompare(b,"es")),[catalogCountries,items]);
 const baseFiltered=useMemo(()=>items.filter(x=>{const p=x.publicacion;const s=Number(x.indice_compatibilidad);const vol=Number(p?.cantidad_tn||0);const price=Number(p?.precio_tn||0);return(!producto||p?.productos?.nombre===producto)&&(!tipo||(x.detalles?.preference_only?String(x.detalles?.interest_operation||"")===tipo:p?.tipo===tipo))&&(!origen||String(x.detalles?.venta_pais||"")===origen)&&(!destino||String(x.detalles?.compra_pais||"")===destino)&&(!scoreMin||s>=Number(scoreMin))&&(!volMin||vol>=Number(volMin))&&(!volMax||vol<=Number(volMax))&&(!priceMin||price>=Number(priceMin))&&(!priceMax||price<=Number(priceMax))}),[items,producto,tipo,origen,destino,scoreMin,volMin,volMax,priceMin,priceMax]);
 const filtered=useMemo(()=>{const base=baseFiltered.filter(x=>{const p=x.publicacion;const s=Number(x.indice_compatibilidad);return tab==="Todas las oportunidades"||(tab==="Coincidencias"&&s>=85)||(tab==="Nuevos mercados"&&Boolean(p?.paises?.codigo_iso)&&p?.paises?.codigo_iso!=="AR")||(tab==="Oportunidades logísticas"&&Boolean(p?.puerto))||(tab==="Alertas de precio"&&p?.precio_tn!=null)||(tab==="Tendencias IA"&&s>=70)});return [...base].sort((a,b)=>sort==="recent"?new Date(b.creada_en).getTime()-new Date(a.creada_en).getTime():sort==="volume"?Number(b.publicacion?.cantidad_tn||0)-Number(a.publicacion?.cantidad_tn||0):Number(b.indice_compatibilidad)-Number(a.indice_compatibilidad))},[baseFiltered,tab,sort]);
 const active=baseFiltered.length, matches=baseFiltered.filter(x=>Number(x.indice_compatibilidad)>=85).length, markets=new Set(baseFiltered.filter(x=>x.publicacion?.paises?.codigo_iso&&x.publicacion.paises.codigo_iso!=="AR").map(x=>x.publicacion?.paises?.nombre).filter(Boolean)).size, volume=baseFiltered.reduce((a,x)=>a+Number(x.publicacion?.cantidad_tn||0),0), potential=baseFiltered.reduce((a,x)=>a+Number(x.publicacion?.precio_tn||0)*Number(x.publicacion?.cantidad_tn||0),0);
 const potentialCurrencies=Array.from(new Set(baseFiltered.map(x=>x.publicacion?.moneda_id).filter((x):x is number=>typeof x==="number").map(x=>monedas[x]||"Moneda no identificada")));
 const clear=()=>{setProducto("");setTipo("");setOrigen("");setDestino("");setScoreMin("");setVolMin("");setVolMax("");setPriceMin("");setPriceMax("");setSort("opportunity");};

 if(loading)return <main className="ai-reference"><div className="ai-loading">Analizando oportunidades comerciales…</div></main>;
 return <main className="ai-reference">
  <header className="ai-head"><div><h1>Oportunidades IA</h1><p>La inteligencia artificial encuentra y conecta oportunidades reales de negocio</p>{error&&<p role="status" style={{marginTop:8,color:"#64748b",fontSize:12}}>{error}</p>}</div><div className="ai-head-actions"><div className="ai-updated"><i/>Consulta realizada<br/><b>{new Date().toLocaleDateString("es-AR")} {new Date().toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit"})}</b></div><button className="ai-alert-button" onClick={()=>window.location.href="/notificaciones"}>♧ Configurar alertas IA</button></div></header>
  <section className="ai-kpis"><Kpi icon="🎯" value={active.toLocaleString("es-AR")} label="Oportunidades activas" trend="Calculado con los resultados actuales" tone="green"/><Kpi icon="🤝" value={matches.toLocaleString("es-AR")} label="Coincidencias de alto valor" trend="Compatibilidad ≥85%" tone="blue"/><Kpi icon="🌐" value={markets.toLocaleString("es-AR")} label="Nuevos mercados" trend="Calculado con los resultados actuales" tone="purple"/><Kpi icon="📊" value={potentialCurrencies.length===1?`${(potential/1000000).toFixed(1)} M ${potentialCurrencies[0]}`:potentialCurrencies.length>1?"Varias monedas":"—"} label="Volumen potencial" trend="Precio × toneladas" tone="orange"/></section>
  <nav className="ai-tabs">{["Todas las oportunidades","Coincidencias","Nuevos mercados","Alertas de precio","Oportunidades logísticas","Tendencias IA"].map(x=><button key={x} className={tab===x?"active":""} onClick={()=>setTab(x)}>{x}</button>)}</nav>
  <section className="ai-layout"><div className="ai-main"><div className="ai-table-card"><div className="ai-table-title"><div><h2>Oportunidades identificadas por IA</h2><p>La inteligencia artificial analiza las publicaciones disponibles y calcula compatibilidades.</p></div><label>Ordenar por <select value={sort} onChange={e=>setSort(e.target.value)}><option value="opportunity">Mayor oportunidad</option><option value="recent">Más recientes</option><option value="volume">Mayor volumen</option></select></label></div><div className="ai-table-scroll"><div className="ai-table-head"><span>PRODUCTO</span><span>TIPO</span><span>VOLUMEN</span><span>PRECIO OBJETIVO</span><span>ORIGEN</span><span>DESTINO</span><span>COINCIDENCIA</span><span>OPORTUNIDAD</span><span>ACCIÓN</span></div>{filtered.slice(0,8).map(x=>{const p=x.publicacion,s=Number(x.indice_compatibilidad),high=s>=85;return <div className="ai-row" key={x.id}><span className="ai-product"><b>{icon(p?.productos?.nombre)}</b><strong>{p?.productos?.nombre||"Producto no informado"}</strong><small>Compra: {String(x.detalles?.compra_empresa||"Empresa compradora")}</small><small>Venta: {String(x.detalles?.venta_empresa||p?.empresas?.razon_social||"Empresa vendedora")}</small>{typeof x.detalles?.compra_intermediario==="string"&&<small>Intermediario de compra: {String(x.detalles.compra_intermediario)}</small>}{typeof x.detalles?.venta_intermediario==="string"&&<small>Intermediario de venta: {String(x.detalles.venta_intermediario)}</small>}</span><span><em className="ai-offer">{x.detalles?.preference_only?`Interés de ${String(x.detalles?.interest_operation||"").toLowerCase()}`:"Compra + venta"}</em></span><span><strong>{Number(p?.cantidad_tn||0).toLocaleString("es-AR")} TN</strong></span><span><strong>{p?.precio_tn==null?"—":`${monedas[p.moneda_id]||"Moneda"} ${Number(p.precio_tn).toLocaleString("es-AR",{minimumFractionDigits:2})}/tn`}</strong><small>{p?.incoterms?.codigo||"Condición no informada"}</small></span><span>{flag(p?.paises?.codigo_iso)} <small>{p?.localidad||p?.provincia||p?.paises?.nombre||"Ubicación no informada"}<br/>{p?.paises?.nombre||""}<br/>{x.distancia_km!=null?`${Number(x.distancia_km).toLocaleString("es-AR",{maximumFractionDigits:1})} km de distancia`:"Distancia no disponible"}</small></span><span>🌎 <small>{p?.puerto||"Destino no informado"}<br/>{p?.paises?.nombre||"País no informado"}</small></span><span><strong>{s}%</strong><div className="score-track"><i style={{width:`${Math.min(100,s)}%`}}/></div></span><span><em className={high?"ai-high":"ai-medium"}>{high?"Alta":"Media"}</em></span><button type="button" className="ai-detail" onClick={()=>setDetalle(x)}>Ver oportunidad</button></div>})}{!filtered.length&&<div className="ai-empty">No hay oportunidades que coincidan con los filtros seleccionados.</div>}</div></div></div>
   <aside className="ai-filters"><div className="ai-filter-title"><h2>Filtros de oportunidades</h2><button onClick={clear}>Limpiar filtros</button></div><Filter label="Producto"><select value={producto} onChange={e=>setProducto(e.target.value)}><option value="">Todos los productos</option>{products.map(x=><option key={x}>{x}</option>)}</select></Filter><Filter label="Tipo de oportunidad"><select value={tipo} onChange={e=>setTipo(e.target.value)}><option value="">Todas</option><option value="COMPRA">Demanda</option><option value="VENTA">Oferta</option></select></Filter><Filter label="País de origen"><select value={origen} onChange={e=>setOrigen(e.target.value)}><option value="">Todos los países</option>{countries.map(x=><option key={x}>{x}</option>)}</select></Filter><Filter label="País de destino"><select value={destino} onChange={e=>setDestino(e.target.value)}><option value="">Todos los países</option>{countries.map(x=><option key={x}>{x}</option>)}</select></Filter><Filter label="Rango de volumen (TN)"><div className="ai-two"><input value={volMin} onChange={e=>setVolMin(e.target.value)} placeholder="Mínimo"/><input value={volMax} onChange={e=>setVolMax(e.target.value)} placeholder="Máximo"/></div></Filter><Filter label="Rango de precio"><div className="ai-two"><input value={priceMin} onChange={e=>setPriceMin(e.target.value)} placeholder="Mínimo"/><input value={priceMax} onChange={e=>setPriceMax(e.target.value)} placeholder="Máximo"/></div></Filter><Filter label="Nivel de coincidencia"><select value={scoreMin} onChange={e=>setScoreMin(e.target.value)}><option value="">Todos</option><option value="80">80% o más</option><option value="90">90% o más</option></select></Filter><button className="ai-apply" onClick={()=>setScoreMin(scoreMin)}>⌑ Aplicar filtros</button></aside>
  </section>
  {detalle&&<div className="ai-opportunity-backdrop" role="dialog" aria-modal="true" aria-labelledby="ai-opportunity-title" onClick={()=>setDetalle(null)}><section className="ai-opportunity-modal" onClick={e=>e.stopPropagation()}><header><div><small>OPORTUNIDAD COMERCIAL · {detalle.indice_compatibilidad}% DE COINCIDENCIA</small><h2 id="ai-opportunity-title">{detalle.publicacion?.productos?.nombre||"Oportunidad comercial"}</h2></div><button type="button" aria-label="Cerrar" onClick={()=>setDetalle(null)}>✕</button></header><div className="ai-opportunity-facts"><div><small>Compra</small><strong>{String(detalle.detalles?.compra_empresa||"Empresa compradora")}</strong></div><div><small>Venta</small><strong>{String(detalle.detalles?.venta_empresa||"Empresa vendedora")}</strong></div><div><small>Volumen publicado</small><strong>{Number(detalle.publicacion?.cantidad_tn||0).toLocaleString("es-AR")} TN</strong></div><div><small>Precio publicado</small><strong>{detalle.publicacion?.precio_tn==null?"A consultar":`${monedas[detalle.publicacion.moneda_id]||"Moneda"} ${Number(detalle.publicacion.precio_tn).toLocaleString("es-AR",{minimumFractionDigits:2})}/TN`}</strong></div><div><small>Ubicación</small><strong>{[detalle.publicacion?.localidad,detalle.publicacion?.provincia,detalle.publicacion?.paises?.nombre].filter(Boolean).join(", ")||"No informada"}</strong></div><div><small>Entrega / puerto</small><strong>{detalle.publicacion?.puerto||"A coordinar"}</strong></div><div><small>Condición</small><strong>{detalle.publicacion?.incoterms?.codigo||"A convenir"}</strong></div><div><small>Compatibilidad</small><strong>{detalle.indice_compatibilidad}%</strong></div></div><div className="ai-contact-box"><h3>Propuesta formal</h3><p>Enviar una propuesta a la contraparte y reservar temporalmente el volumen disponible durante 30 minutos. La reserva se libera automáticamente al vencer si no se convierte en operación.</p><button type="button" className="ai-detail" disabled={propuestaBusy||Boolean(detalle.detalles?.preference_only)} onClick={async()=>{setPropuestaBusy(true);setPropuestaMessage("");try{const{data,error}=await supabase.rpc("enviar_propuesta_formal_oportunidad",{p_publicacion_compra_id:String(detalle.detalles?.compra_id||""),p_publicacion_venta_id:String(detalle.detalles?.venta_id||""),p_cantidad_tn:Number(detalle.detalles?.cantidad_lote_venta||0),p_mensaje:"Propuesta formal enviada desde IA Matching. Solicito avanzar con la revisión comercial y documental."});if(error)throw error;setPropuestaMessage("Propuesta enviada. Reserva temporal registrada: "+String(data).slice(0,8)+". El comprador recibirá una notificación.");}catch(e){const err=e as {message?:string;details?:string;hint?:string;code?:string};const raw=err?.message||err?.details||"Error desconocido";const known:Record<string,string>={AUTH_REQUIRED:"Tu sesión venció. Volvé a iniciar sesión.",ACTIVE_MEMBERSHIP_REQUIRED:"Tu usuario no tiene una empresa activa asignada.",SENDER_COMPANY_NOT_MAPPED:"La empresa activa no está vinculada al registro comercial.",BUY_PUBLICATION_NOT_AVAILABLE:"La demanda ya no está disponible.",SELL_PUBLICATION_NOT_AVAILABLE:"La oferta ya no está disponible.",PUBLICATION_TYPES_INVALID:"La oportunidad ya no contiene una oferta y una demanda compatibles.",PRODUCT_MISMATCH:"Los productos de la oferta y la demanda no coinciden.",SAME_COMPANY_NOT_ALLOWED:"No se puede enviar una propuesta a la misma empresa.",QUANTITY_EXCEEDS_LOT:"La cantidad solicitada supera el lote publicado.",SENDER_NOT_PARTICIPANT_IN_OPPORTUNITY:"La empresa de tu usuario no participa en esta oportunidad.",TARGET_COMPANY_INVALID:"No se pudo identificar la empresa destinataria.",TARGET_COMPANY_NOT_MAPPED:"La empresa destinataria no tiene una cuenta vinculada en AgroBrokerIA.",INSUFFICIENT_AVAILABLE_STOCK:"El volumen disponible ya fue reservado o comprometido.",MESSAGE_LENGTH_INVALID:"El mensaje de la propuesta no cumple la longitud requerida."};const code=Object.keys(known).find(k=>raw.includes(k));setPropuestaMessage(known[code||""]||("No se pudo enviar la propuesta: "+raw));}finally{setPropuestaBusy(false);}}}>{detalle.detalles?.preference_only?"Publicá tu contraparte para habilitar la propuesta":propuestaBusy?"Enviando y reservando…":"🤝 Enviar propuesta formal y reservar stock"}</button>{propuestaMessage&&<p role="status" style={{marginTop:10,fontSize:12}}>{propuestaMessage}</p>}</div>
 <div className="ai-contact-box"><h3>Contactar por esta oportunidad</h3><p>Podés iniciar una conversación directa con quien publicó la contraparte. Si esta oportunidad surgió de tus preferencias, primero necesitás publicar tu oferta o demanda para formalizar una propuesta.</p><Link className="ai-detail" href={"/mensajes/publicacion/"+String(detalle.contactPublicationId||detalle.publicacion_id)}>✉ Enviar mensaje</Link></div></section></div>}
  <section className="ai-bottom"><Bottom title="Distribución de oportunidades"><div className="ai-world">🌎</div><div className="ai-legend">🟢 Ofertas ({filtered.filter(x=>x.publicacion?.tipo==="VENTA").length})　🔵 Demandas ({filtered.filter(x=>x.publicacion?.tipo==="COMPRA").length})<br/>🟠 Alta compatibilidad ({filtered.filter(x=>Number(x.indice_compatibilidad)>=85).length})　🔴 Nuevos mercados ({filtered.filter(x=>x.publicacion?.paises?.codigo_iso&&x.publicacion.paises.codigo_iso!=="AR").length})</div></Bottom><Bottom title="Productos con más oportunidades"><Bars items={products.slice(0,7).map(x=>{const n=filtered.filter(y=>y.publicacion?.productos?.nombre===x).length;return [icon(x)+" "+x,String(n),active?`${Math.round(n/active*100)}%`:"0%"]})}/></Bottom><Bottom title="Países con más oportunidades"><Bars items={countries.slice(0,7).map(x=>{const n=filtered.filter(y=>y.publicacion?.paises?.nombre===x).length;return [flag(items.find(y=>y.publicacion?.paises?.nombre===x)?.publicacion?.paises?.codigo_iso)+" "+x,String(n),active?`${Math.round(n/active*100)}%`:"0%"]})}/></Bottom><Bottom title="Señales calculadas por IA"><div className="ai-trends"><p>🔵 Coincidencias de alta compatibilidad <b>{matches} oportunidades ≥85%</b></p><p>🌽 Volumen potencial filtrado <b>{volume.toLocaleString("es-AR")} TN</b></p><p>🟢 Mercados internacionales detectados <b>{markets}</b></p><p>🟠 Oportunidades con logística definida <b>{filtered.filter(x=>!!x.publicacion?.puerto).length}</b></p><p>🔷 Precio objetivo disponible <b>{filtered.filter(x=>x.publicacion?.precio_tn!=null).length}</b></p></div></Bottom></section>
 </main>;
}
function Kpi({icon,value,label,trend,tone}:{icon:string;value:string;label:string;trend:string;tone:string}){return <div className={`ai-kpi ${tone}`}><b>{icon}</b><span><strong>{value}</strong><small>{label}</small><i>{trend}</i></span></div>}
function Filter({label,children}:{label:string;children:React.ReactNode}){return <label className="ai-filter">{label}{children}</label>}
function Bottom({title,children}:{title:string;children:React.ReactNode}){return <section className="ai-bottom-card"><h2>{title}</h2>{children}</section>}
function Bars({items}:{items:string[][]}){return <div className="ai-bars">{items.map((x,i)=><div key={i}><span>{x[0]}</span><i style={{width:x[2]||"0%"}}/><b>{x[1]}</b></div>)}</div>}
