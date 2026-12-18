import { parseHTML } from "npm:linkedom@0.18.12";
import { commodityCatalogName, currencyFromOrientativeMarker, extractOrientativeCurrencyMatches, parseOrientativeReportHeader, parseStrictDayFirstDate, normalizeBcrCommodityLabel, classifyOrientativePosition, deriveMarketSyncStatus, normalizeBccbaProductLabel, catalogProductNameFromMarketLabel } from "./parsing.ts";
import DOMMatrixPolyfill from "npm:@thednp/dommatrix@2.0.12";
(globalThis as any).DOMMatrix=DOMMatrixPolyfill;
(globalThis as any).process=undefined;
Object.defineProperty(navigator,"platform",{value:"Linux",configurable:true});

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.112.1";
const URL=Deno.env.get("SUPABASE_URL")!,ANON=Deno.env.get("SUPABASE_ANON_KEY")!,SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,db=createClient(URL,SERVICE);
const BCR_LOCAL="https://www.bcr.com.ar/es/mercados/mercado-de-granos/cotizaciones/cotizaciones-locales-0",BCR_FOB="https://www.bcr.com.ar/es/mercados/mercado-de-granos/cotizaciones/cotizaciones-locales-1",BCR_AVAILABLE="https://www.bcr.com.ar/es/mercados/mercado-de-granos/cotizaciones/cotizaciones-locales-2",SOURCE="BCR/CAC";
const norm=(s:string)=>s.replace(/\s+/g," ").trim();
function num(s:string){const r=norm(s).replace(/[$u\$s\/tn]/gi,"").trim();if(!r||/^(S\/C|—|-)$/.test(r))return null;const m=r.match(/-?\d[\d.]*,?\d*/);if(!m)return null;const t=m[0],n=t.includes(",")?Number(t.replace(/\./g,"").replace(",", ".")):Number(t.replace(/\./g,""));return Number.isFinite(n)?n:null}
function dateFromText(s:string){const m=norm(s).match(/(\d{1,2}\/\d{1,2}\/\d{4})/);return m?parseStrictDayFirstDate(m[1]):null}
function documentFromHtml(body:string,errorCode:string):any{const parsed=parseHTML(body) as unknown as {document?:any};if(!parsed.document)throw new Error(errorCode);return parsed.document;}
function code(s:string){return s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase()}
async function commodityId(name:string){const {data:byCode}=await db.from("commodities").select("id").eq("codigo",code(name)).maybeSingle();if(byCode?.id)return byCode.id;const catalogName=commodityCatalogName(name);const {data:byName}=await db.from("commodities").select("id").eq("nombre",catalogName).maybeSingle();return byName?.id??null}
let recordsSeen=0;
let recordsSaved=0;
let duplicateRecordsSkipped=0;
let unmappedCommodityRecords=0;
async function save(q:any){recordsSeen++;if(q.product_id==null&&typeof q.payload?.product==="string"){const productName=catalogProductNameFromMarketLabel(q.payload.product);const {data:product,error:productError}=await db.from("productos").select("id").ilike("nombre",productName).maybeSingle();if(productError)throw productError;q.product_id=product?.id??null}if(q.product_id==null&&q.commodity_id){const {data:mappings,error:mappingError}=await db.from("commodity_product_map").select("product_id").eq("commodity_id",q.commodity_id).limit(2);if(mappingError)throw mappingError;if(mappings?.length===1)q.product_id=mappings[0].product_id}if(!q.commodity_id&&!q.product_id){unmappedCommodityRecords++;return 0}const stable={source:q.source,source_reference:q.source_reference,market_date:q.market_date,commodity_id:q.commodity_id,product_id:q.product_id,variety:q.variety,position:q.position,market:q.market,port:q.port,price_type:q.price_type,price:q.price,currency:q.currency,unit:q.unit,orientative_terms:q.price_type==="PRECIO_ORIENTATIVO"?{raw_value:q.payload?.raw_value??null,delivery_terms:q.payload?.delivery_terms??null}:null};const fp=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(stable)));q.fingerprint=Array.from(new Uint8Array(fp)).map(b=>b.toString(16).padStart(2,"0")).join("");const {data,error}=await db.from("market_quotes").upsert(q,{onConflict:"fingerprint",ignoreDuplicates:true}).select("id");if(error)throw error;const inserted=data?.length??0;if(inserted===0)duplicateRecordsSkipped++;else recordsSaved+=inserted;return inserted}
async function html(url:string){const origin=new globalThis.URL(url).origin;const r=await fetch(url,{headers:{"user-agent":"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36","accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","accept-language":"es-AR,es;q=0.9,en;q=0.8","referer":origin+"/","origin":origin},signal:AbortSignal.timeout(20000)});if(!r.ok)throw new Error("SOURCE_HTTP_"+r.status);return await r.text()}
async function authorized(req:Request){
 const cron=Deno.env.get("CRON_SECRET"),a=req.headers.get("authorization")||"";
 if(cron&&req.headers.get("x-cron-secret")===cron)return true;
 if(cron&&a==="Bearer "+cron)return true;
 if(SERVICE&&a==="Bearer "+SERVICE)return true;
 const token=a.match(/^Bearer\s+(.+)$/i)?.[1];
 if(!token)return false;
 const {data:cronValid,error:cronError}=await db.rpc("validar_cron_market_sync",{p_token:token});
 if(!cronError&&cronValid===true)return true;
 const c=createClient(URL,ANON,{global:{headers:{Authorization:"Bearer "+token}}});
 const {data:{user},error:userError}=await c.auth.getUser(token);
 if(userError||!user)return false;
 const {data:admin,error:adminError}=await db.from("platform_admins").select("user_id").eq("user_id",user.id).maybeSingle();
 return !adminError&&!!admin;
}
async function parseLocal(body:string,runId:string){const d=documentFromHtml(body,"BCR_HTML_PARSE_ERROR");const rows=(Array.from(d.querySelectorAll("tr")) as any[]);let dates:string[]=[],saved=0;for(const tr of rows){const cells=(Array.from(tr.querySelectorAll("th,td")) as any[]).map(x=>norm(x.textContent||""));if(cells.some(x=>/Fecha Negociación/i.test(x))){dates=cells.map(dateFromText).filter((x):x is string=>!!x);continue}const idx=cells.findIndex(x=>normalizeBcrCommodityLabel(x)!==null);if(idx<0||!dates.length)continue;const commodity=normalizeBcrCommodityLabel(cells[idx])!,id=await commodityId(commodity),values=cells.slice(idx+1),offset=num(values[0])===null?1:0,value=num(values[offset]),prev=num(values[offset+1]);if(value==null||value<=0)continue;saved+=await save({source:SOURCE,source_reference:BCR_LOCAL,market_date:dates[0],published_at:null,commodity_id:id,product_id:null,variety:null,position:"SPOT",market:"ROSARIO",port:"ROSARIO",price_type:"PIZARRA_CAC",price:value,currency:"ARS",unit:"T",status:"VALID",freshness:"UPDATED",previous_value:prev,variation:value!==null&&prev!==null?value-prev:null,payload:{commodity,dates,raw_cells:cells,run_id:runId}})}return saved}
async function parseAvailable(body:string,runId:string){
 const d=documentFromHtml(body,"BCR_HTML_PARSE_ERROR");
 const rows=(Array.from(d.querySelectorAll("tr")) as any[]);let commodity="",marketDate:string|null=null,saved=0;
 for(const tr of rows){
  const cells=(Array.from(tr.querySelectorAll("th,td")) as any[]).map(x=>norm(x.textContent||""));
  if(!cells.length)continue;
  const dateCell=cells.find(x=>/\d{2}\/\d{2}\/\d{4}/.test(x));if(dateCell)marketDate=dateFromText(dateCell)||marketDate;
  const heading=cells.map(normalizeBcrCommodityLabel).find((x):x is string=>!!x);if(heading){commodity=heading;continue}
  if(!commodity||!marketDate||cells.length<2)continue;
  const priceText=cells[cells.length-1],value=num(priceText);if(value==null||value<=0)continue;
  const currency=/u\$s|USD/i.test(priceText)?"USD":"ARS";
  const delivery=cells.slice(1,-1).filter(Boolean).join(" · ");
  const destination=cells[0]||"ROSARIO";
  const id=await commodityId(commodity);
  saved+=await save({source:SOURCE,source_reference:BCR_AVAILABLE,market_date:marketDate,published_at:null,commodity_id:id,product_id:null,variety:null,position:delivery||"SPOT",market:"ROSARIO",port:destination,price_type:"PIZARRA_DISPONIBLE",price:value,currency,unit:"T",status:"VALID",freshness:"UPDATED",previous_value:null,variation:null,payload:{commodity,destination,delivery,quality:cells.length>2?cells[cells.length-2]:null,raw_cells:cells,run_id:runId}});
 }
 return saved
}

const BCP_FAS_FOB="https://bcp.org.ar/cotizaciones/precios-fas-matba-fob.asp",BCP_ORIENTATIVOS="https://www.bcp.org.ar/precios_orientativos.asp",BCBA_QUOTES="https://www.bolsadecereales.com/precios-oficiales",BCCBA_HOME="https://bccba.org.ar/";
function commodityCode(label:string){const n=code(label);if(n.includes("ACEITE")&&n.includes("GIRASOL"))return "ACEITE_GIRASOL";if(n.includes("ACEITE")&&n.includes("SOJA"))return "ACEITE_SOJA";if(n.includes("PELLET"))return "PELLETS_SOJA";if(n.includes("HARINA"))return "HARINA_SOJA";if(n.includes("EXPeller".toUpperCase()))return "EXPELLER_SOJA";if(n.includes("MANI"))return "MANI";if(n.includes("CEBADA"))return "CEBADA";if(n.includes("GIRASOL"))return "GIRASOL";if(n.includes("SOJA"))return "SOJA";if(n.includes("MAIZ"))return "MAIZ";if(n.includes("TRIGO"))return "TRIGO";if(n.includes("SORGO"))return "SORGO";return n.replace(/[^A-Z0-9]+/g,"_");}
function pageDate(text:string){const matches=[...text.matchAll(/(\d{1,2}\/\d{1,2}\/\d{4})/g)];for(const match of matches){const parsed=parseStrictDayFirstDate(match[1]);if(parsed)return parsed}throw new Error("SOURCE_MARKET_DATE_NOT_FOUND_OR_INVALID")}
async function parseBahiaBlanca(body:string,runId:string,orientative=false){
 const d=documentFromHtml(body,"BCP_HTML_PARSE_ERROR");
 const cellText=(cell:any)=>norm((cell.textContent||"")+" "+Array.from(cell.querySelectorAll("img[alt]")).map((img:any)=>img.getAttribute("alt")||"").join(" "));
 const pageText=norm(d.body?.textContent||"")+" "+Array.from(d.querySelectorAll("img[alt]")).map((img:any)=>img.getAttribute("alt")||"").join(" ");
 const date=pageDate(pageText);const seenBefore=recordsSeen;let saved=0;
 const productPattern=/^(Cebada|Girasol|Ma[ií]z|Soja|Sorgo|Trigo|Aceite de soja|Aceite de girasol|Pellets de soja)$/i;
 for(const tr of (Array.from(d.querySelectorAll("tr")) as any[])){
  const cells=(Array.from(tr.querySelectorAll("th,td")) as any[]).map(cellText);if(cells.length<2)continue;
  const product=cells[0];if(!productPattern.test(product))continue;
  const raw=cells.slice(1).join(" ");const value=num(raw);if(value===null||value<=0)continue;
  const currency=/(?:u\s?\$\s?s|us\$|usd|\bus\s*\/\s*(?:tn|ton|tonelada)\b)/i.test(raw)?"USD":"ARS";
  const type=orientative?"PRECIO_ORIENTATIVO":currency==="USD"?"FOB_MINAGRI":"FAS_THEORETICAL";
  const rowDate=pageDate(cells.join(" ")+ " "+pageText);
  const id=await commodityId(commodityCode(product));
  saved+=await save({source:"Bolsa de Cereales y Productos de Bahía Blanca",source_reference:orientative?BCP_ORIENTATIVOS:BCP_FAS_FOB,market_date:rowDate||date,published_at:null,commodity_id:id,product_id:null,variety:null,position:"SPOT",market:"BAHIA_BLANCA",port:"BAHIA BLANCA",price_type:type,price:value,currency,unit:"T",status:"VALID",freshness:"UPDATED",previous_value:null,variation:null,payload:{product,raw_cells:cells,secondary_source:false,run_id:runId}});
 }
 if(recordsSeen===seenBefore)throw new Error(orientative?"BCP_ORIENTATIVOS_NO_VALID_ROWS":"BCP_FAS_FOB_NO_VALID_ROWS");
 return saved;
}
async function parseBahiaOrientatives(body:string,runId:string){
 const d=documentFromHtml(body,"BCP_ORIENTATIVOS_HTML_ERROR");
 const link=(Array.from(d.querySelectorAll("a")) as any[]).find((a:any)=>/Precios Orientativos al/i.test(norm(a.textContent||"")));
 const href=link?.getAttribute("href");if(!href)throw new Error("BCP_ORIENTATIVES_PDF_LINK_NOT_FOUND");
 const pdfUrl=new globalThis.URL(href,BCP_ORIENTATIVOS).toString();
 const response=await fetch(pdfUrl,{headers:{"user-agent":"Mozilla/5.0 AgroBrokerIA MarketDataService/1.0","accept":"application/pdf,*/*"}});
 if(!response.ok)throw new Error("BCP_ORIENTATIVES_PDF_HTTP_"+response.status);
 const bytes=new Uint8Array(await response.arrayBuffer());
 const pdfjsLib=await import("npm:pdfjs-dist@5.4.149/legacy/build/pdf.mjs");
 (pdfjsLib as any).GlobalWorkerOptions.workerSrc=import.meta.resolve("npm:pdfjs-dist@5.4.149/legacy/build/pdf.worker.mjs");
 const task=(pdfjsLib as any).getDocument({data:bytes,useSystemFonts:true,disableFontFace:true,isEvalSupported:false,verbosity:0});
 const pdf=await task.promise;const seenBefore=recordsSeen;let saved=0;
 for(let pageNo=1;pageNo<=pdf.numPages;pageNo++){
  const page=await pdf.getPage(pageNo);const content=await page.getTextContent();
  const grouped=new Map<number,{x:number,text:string}[]>();
  for(const item of content.items as any[]){
   if(!item.str||!item.str.trim())continue;
   const y=Math.round(item.transform?.[5]||0);const x=Number(item.transform?.[4]||0);
   const arr=grouped.get(y)||[];arr.push({x,text:item.str});grouped.set(y,arr);
  }
  const lines=[...grouped.entries()].sort((a,b)=>b[0]-a[0]).map(([y,items])=>({y,text:items.sort((a,b)=>a.x-b.x).map(x=>x.text).join(" ").replace(/\s+/g," ").trim()})).filter(x=>x.text);
  const reportHeader=lines.slice(0,12).map(x=>x.text).join(" ");
  const reportMetadata=parseOrientativeReportHeader(reportHeader);
  if(!reportMetadata)throw new Error("BCP_ORIENTATIVES_REPORT_DATE_NOT_FOUND");
  const reportDate=reportMetadata.date;
  let commodity="";
  const productMap:[RegExp,string][]=[
   [/^TRIGO\b/i,"TRIGO"],[/^CEBADA\b/i,"CEBADA"],[/^MA[IÍ]Z\b/i,"MAIZ"],[/^SOJA\b/i,"SOJA"],[/^GIRASOL\b/i,"GIRASOL"],[/^SORGO\b/i,"SORGO"]
  ];
  for(let idx=0;idx<lines.length;idx++){
   const line=lines[idx].text;
   const heading=productMap.find(([re])=>re.test(line));
   if(heading){commodity=heading[1];continue;}
   if(!commodity)continue;
   const locality=line.match(/^(Bah[ií]a Blanca|Necochea|Tres Arroyos|Pig[uü][eé]|Tandil|San Cayetano|Daireaux|Dorrego|Gral\.?\s*Pico(?:\/Villegas)?)(?:\s+[-*])?\s*(.*)$/i);
   if(!locality)continue;
   const localityName=locality[1].toUpperCase().replace(/\s+/g," ").replace("BAHIA BLANCA","BAHIA BLANCA");
   let detail=locality[2]||"";
   if(!detail&&lines[idx+1]&&!/^(Bah[ií]a Blanca|Necochea|Tres Arroyos|Pig[uü][eé]|Tandil|San Cayetano|Daireaux|Dorrego|Gral\.?\s*Pico)/i.test(lines[idx+1].text))detail=lines[idx+1].text;
   if(!detail||/^[-–—]+$/.test(detail))continue;
   const currencyMatches=extractOrientativeCurrencyMatches(detail);
   if(!currencyMatches.length)continue;
   const id=await commodityId(commodity);
   for(let q=0;q<currencyMatches.length;q++){
    const match=currencyMatches[q],raw=match[2].replace(/\s/g,"");const rangeValues=raw.split("-").map(part=>Number(part.replace(/\./g,"").replace(",","."))).filter(Number.isFinite);const value=rangeValues.length?Math.min(...rangeValues):NaN;const rangeHigh=rangeValues.length>1?Math.max(...rangeValues):null;
    const nextStart=q+1<currencyMatches.length?currencyMatches[q+1].index!:detail.length;
    const deliveryTerms=detail.slice(match.index!+match[0].length,nextStart).trim();
    if(!Number.isFinite(value)||value<=0)continue;
     const position=classifyOrientativePosition(deliveryTerms);
    const currency=currencyFromOrientativeMarker(match[1]);
    saved+=await save({source:"Bolsa de Cereales y Productos de Bahía Blanca - Precios Orientativos",source_reference:pdfUrl,market_date:reportDate,published_at:null,commodity_id:id,product_id:null,variety:null,position,market:"BAHIA_BLANCA",port:localityName,price_type:"PRECIO_ORIENTATIVO",price:value,currency,unit:"T",status:"VALID",freshness:"UPDATED",previous_value:null,variation:null,payload:{product:commodity,locality:localityName,position,raw_value:raw,raw_line:line,raw_detail:detail,range_high:rangeHigh,delivery_terms:deliveryTerms.slice(0,80),report_pdf:pdfUrl,run_id:runId,secondary_source:false}});
   }
  }
 }
 if(recordsSeen===seenBefore)throw new Error("BCP_ORIENTATIVES_PDF_NO_VALID_QUOTES");
 return saved;
}
async function parseBuenosAires(body:string,runId:string){
 const d=documentFromHtml(body,"BCBA_HTML_PARSE_ERROR");
 const text=norm(d.body?.textContent||"");const marketDate=pageDate(text);let saved=0;
 const products=["Aceite de Girasol","Aceite de Soja","Cebada","Girasol","Maiz","Pellets de Soja","Soja","Sorgo","Trigo Pan"];
 const productFor=(cell:string)=>{const n=code(cell);return products.find(p=>n.includes(code(p)))||null;};
 const tables=(Array.from(d.querySelectorAll("table")) as any[]);
 for(const table of tables){
  const rows=(Array.from(table.querySelectorAll("tr")) as any[]).map(tr=>(Array.from(tr.querySelectorAll("th,td")) as any[]).map(x=>norm(x.textContent||""))).filter(row=>row.length);
  if(!rows.length)continue;
  const fobHeaderIndex=rows.findIndex(row=>row.some(x=>/^Posici[oó]n$/i.test(x))&&row.some(x=>!!productFor(x)));
  if(fobHeaderIndex>=0){
   const header=rows[fobHeaderIndex];const productColumns=header.map(productFor);
   for(const cells of rows.slice(fobHeaderIndex+1)){
    const position=cells[0]||"";if(!/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\d{2}$/i.test(position))continue;
    for(let i=1;i<Math.min(cells.length,productColumns.length);i++){
     const product=productColumns[i],value=num(cells[i]);if(!product||value===null||value<=0)continue;
     const id=await commodityId(commodityCode(product));
     saved+=await save({source:"Bolsa de Cereales de Buenos Aires",source_reference:BCBA_QUOTES,market_date:marketDate,commodity_id:id,product_id:null,variety:null,position,market:"BUENOS_AIRES",port:null,price_type:"FOB_MINAGRI",price:value,currency:"USD",unit:"T",status:"VALID",freshness:"UPDATED",previous_value:null,variation:null,payload:{product,position,table:"FOB_LEY_21453",raw_cells:cells,run_id:runId}});
    }
   }
  }
  const fasHeaderIndex=rows.findIndex(row=>row.some(x=>/^Producto$/i.test(x))&&row.some(x=>/^Actual$/i.test(x))&&row.some(x=>/^Anterior$/i.test(x)));
  if(fasHeaderIndex>=0){
   for(const cells of rows.slice(fasHeaderIndex+1)){
    const productCell=cells.find(x=>!!productFor(x));if(!productCell)continue;
    const product=productFor(productCell)!;const productIndex=cells.indexOf(productCell);
    const values=cells.slice(productIndex+1).map(num).filter((v):v is number=>v!==null);
    const value=values[0];if(value===undefined||value<=0)continue;
    const id=await commodityId(commodityCode(product));
    saved+=await save({source:"Bolsa de Cereales de Buenos Aires",source_reference:BCBA_QUOTES,market_date:marketDate,commodity_id:id,product_id:null,variety:null,position:"SPOT",market:"BUENOS_AIRES",port:null,price_type:"FAS_THEORETICAL",price:value,currency:"ARS",unit:"T",status:"VALID",freshness:"UPDATED",previous_value:values[1]??null,variation:values[1]!==undefined?value-values[1]:null,payload:{product,table:"FAS_RES_42_2007",raw_cells:cells,run_id:runId}});
   }
  }
 }
 if(saved===0)throw new Error("BCBA_OFFICIAL_QUOTES_NOT_PARSED");
 return saved;
}
const BCR_BULLETIN="https://www.bcr.com.ar/es/mercados/boletin-diario/mercado-de-granos";
const BCBA_CHAMBER="https://www.bolsadecereales.com/camara-arbitral";
async function parseBcrBulletinChambers(body:string,runId:string){
 const d=documentFromHtml(body,"BCR_BULLETIN_HTML_PARSE_ERROR");
 const link=(Array.from(d.querySelectorAll("a[href]")) as any[])
  .find((a:any)=>/boletin-mercado-granos-\d+\.pdf/i.test(a.getAttribute("href")||""));
 const href=link?.getAttribute("href");
 if(!href)throw new Error("BCR_BULLETIN_PDF_LINK_NOT_FOUND");
 const pdfUrl=new globalThis.URL(href,BCR_BULLETIN).toString();
 const response=await fetch(pdfUrl,{headers:{"user-agent":"Mozilla/5.0 AgroBrokerIA MarketDataService/1.0","accept":"application/pdf,*/*"},signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw new Error("BCR_BULLETIN_PDF_HTTP_"+response.status);
 const bytes=new Uint8Array(await response.arrayBuffer());
 const pdfjsLib=await import("npm:pdfjs-dist@5.4.149/legacy/build/pdf.mjs");
 (pdfjsLib as any).GlobalWorkerOptions.workerSrc=import.meta.resolve("npm:pdfjs-dist@5.4.149/legacy/build/pdf.worker.mjs");
 const task=(pdfjsLib as any).getDocument({data:bytes,useSystemFonts:true,disableFontFace:true,isEvalSupported:false,verbosity:0});
 const pdf=await task.promise;
 const page=await pdf.getPage(1);
 const content=await page.getTextContent();
 const grouped=new Map<number,{x:number;width:number;text:string}[]>();
 for(const item of content.items as any[]){
  if(!item.str||!item.str.trim())continue;
  const y=Math.round(item.transform?.[5]||0);
  const x=Number(item.transform?.[4]||0);
  const values=grouped.get(y)||[];
  values.push({x,width:Number(item.width||0),text:item.str});
  grouped.set(y,values);
 }
 const lines=[...grouped.entries()]
  .sort((a,b)=>b[0]-a[0])
  .map(([y,items])=>({y,items:items.sort((a,b)=>a.x-b.x),text:items.sort((a,b)=>a.x-b.x).map(item=>item.text).join(" ").replace(/\s+/g," ").trim()}))
  .filter(line=>line.text);
 const firstPageText=lines.map(line=>line.text).join(" ");
 const dateMatch=firstPageText.match(/Precios pizarra del d[ií]a\s+(\d{1,2}\/\d{1,2}\/\d{4})/i);
 const marketDate=dateMatch?parseStrictDayFirstDate(dateMatch[1]):null;
 if(!marketDate)throw new Error("BCR_BULLETIN_MARKET_DATE_NOT_FOUND");
 const header=lines.find(line=>{
  const value=code(line.text);
  return value.includes("CAC BUENOS AIRES")&&value.includes("CAC BA")&&value.includes("CAC BAHIA")&&value.includes("CAC CORDOBA")&&value.includes("CAC SANTA FE");
 });
 if(!header)throw new Error("BCR_BULLETIN_CAC_HEADER_NOT_FOUND");
 const specs=[
  {term:"CAC BUENOS AIRES",market:"BUENOS_AIRES",port:"BUENOS_AIRES",label:"CAC Buenos Aires"},
  {term:"CAC BA P/QUEQUEN",market:"BUENOS_AIRES",port:"QUEQUEN",label:"CAC BA p/Quequén"},
  {term:"CAC BAHIA BLANCA",market:"BAHIA_BLANC",port:"BAHIA_BLANCA",label:"CAC Bahía Blanca"},
  {term:"CAC CORDOBA",market:"CORDOBA",port:"CORDOBA",label:"CAC Córdoba"},
  {term:"CAC SANTA FE",market:"SANTA_FE",port:"SANTA_FE",label:"CAC Santa Fe"},
 ];
 const columns=specs.map(spec=>{
  for(let i=0;i<header.items.length;i++){
   let joined="";
   for(let j=i;j<Math.min(i+4,header.items.length);j++){
    joined+=" "+code(header.items[j].text);
    if(joined.includes(spec.term)){
     const first=header.items[i],last=header.items[j];
     return {...spec,x:first.x,center:(first.x+last.x+last.width)/2};
    }
   }
  }
  return null;
 }).filter((column):column is {term:string;market:string;port:string;label:string;x:number;center:number}=>column!==null)
  .sort((a,b)=>a.center-b.center);
 if(columns.length!==specs.length)throw new Error("BCR_BULLETIN_CAC_COLUMN_MAP_INCOMPLETE");
 const productDefs=[
  {re:/^TRIGO\s+PAN\b/i,product:"Trigo Pan",commodity:"Trigo",variety:"PAN"},
  {re:/^TRIGO\s+ART\.?\s*12\b/i,product:"Trigo Art. 12",commodity:"Trigo",variety:"ART_12"},
  {re:/^MA[IÍ]Z\s+DURO\b/i,product:"Maíz duro",commodity:"Maíz",variety:"DURO"},
  {re:/^GIRASOL\b/i,product:"Girasol",commodity:"Girasol",variety:null},
  {re:/^SOJA\b/i,product:"Soja",commodity:"Soja",variety:null},
  {re:/^SORGO\b/i,product:"Sorgo",commodity:"Sorgo",variety:null},
  {re:/^CEBADA\b/i,product:"Cebada",commodity:"Cebada",variety:null},
 ];
 let saved=0;
 for(const line of lines){
  const product=productDefs.find(item=>item.re.test(line.text));
  if(!product)continue;
  const valueItems=line.items.filter(item=>item.x>=columns[0].x-20);
  const id=await commodityId(product.commodity);
  for(const column of columns){
   const cellText=valueItems.filter(item=>{
    const itemCenter=item.x+item.width/2;
    return columns.reduce((best,current)=>Math.abs(itemCenter-current.center)<Math.abs(itemCenter-best.center)?current:best,columns[0])===column;
   }).map(item=>item.text).join(" ").trim();
   const price=num(cellText);
   if(price===null||price<=0)continue;
   const currency=/U\$S|USD/i.test(cellText)?"USD":"ARS";
   saved+=await save({
    source:"BCR/CAC Boletín Diario - Cámaras Arbitrales",
    source_reference:pdfUrl,
    market_date:marketDate,
    published_at:null,
    commodity_id:id,
    product_id:null,
    variety:product.variety,
    position:"SPOT",
    market:column.market,
    port:column.port,
    price_type:"PIZARRA_CAC",
    price,
    currency,
    unit:"T",
    status:"VALID",
    freshness:"UPDATED",
    previous_value:null,
    variation:null,
    payload:{product:product.product,market_column:column.label,raw_line:line.text,pdf_url:pdfUrl,run_id:runId,official_cac_bulletin:true}
   });
  }
 }
 if(saved===0)throw new Error("BCR_BULLETIN_CAC_NO_QUOTES_PARSED");
 return saved;
}
async function parseBuenosAiresChamber(body:string,runId:string){
 const d=documentFromHtml(body,"BCBA_CHAMBER_HTML_PARSE_ERROR");
 const text=norm(d.body?.textContent||"");
 const labeledDate=text.match(/(?:Fecha|Precios Cámara del día)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i)?.[1]||null;
 const inputDate=(Array.from(d.querySelectorAll("input")) as any[])
  .map(input=>norm(input.getAttribute("value")||input.value||""))
  .find(value=>/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(value)||/^\d{4}-\d{2}-\d{2}$/.test(value))||null;
 const dateValue=labeledDate||inputDate;
 const explicitDate=dateValue
  ? dateFromText(/^\d{4}-\d{2}-\d{2}$/.test(dateValue)?dateValue.slice(8,10)+"/"+dateValue.slice(5,7)+"/"+dateValue.slice(0,4):dateValue)
  : null;
 const sectionByTitle:Record<string,{market:string;port:string;label:string}> = {
  "DARSENA":{market:"BUENOS_AIRES",port:"DARSENA",label:"Dársena"},
  "QUEQUEN":{market:"BUENOS_AIRES",port:"QUEQUEN",label:"Quequén"},
  "ROSARIO":{market:"ROSARIO",port:"ROSARIO",label:"Rosario"},
  "BAHIA BLANCA":{market:"BAHIA_BLANC",port:"BAHIA_BLANCA",label:"Bahía Blanca"},
  "CORDOBA":{market:"CORDOBA",port:"CORDOBA",label:"Córdoba"},
 };
 const ordered=Array.from(d.querySelectorAll("h1,h2,h3,h4,h5,strong,b,div,p,span,table")) as any[];
 let section:{market:string;port:string;label:string}|null=null;
 let saved=0;
 for(const node of ordered){
  const tagName=String(node.tagName||"").toUpperCase();
  if(tagName!=="TABLE"){
   const title=code(norm(node.textContent||""));
   if(sectionByTitle[title])section=sectionByTitle[title];
   else if(/^H[1-5]$/.test(tagName)&&title!=="CAMARA ARBITRAL")section=null;
   continue;
  }
  if(!section)continue;
  const tableText=code(norm(node.textContent||""));
  const currency=tableText.includes("DOLARES/TN")?"USD":tableText.includes("PESOS/TN")?"ARS":null;
  if(!currency)continue;
  const marketDate=dateFromText(tableText)||explicitDate;
  if(!marketDate)continue;
  const rows=(Array.from(node.querySelectorAll("tr")) as any[])
   .map(tr=>(Array.from(tr.querySelectorAll("th,td")) as any[]).map(cell=>norm(cell.textContent||"")))
   .filter(row=>row.length>0);
  const headerIndex=rows.findIndex(row=>row.some(cell=>code(cell)==="ACTUAL")&&row.some(cell=>code(cell)==="ANTERIOR"));
  if(headerIndex<0)continue;
  const actualIndex=rows[headerIndex].findIndex(cell=>code(cell)==="ACTUAL");
  const valueIndex=actualIndex>0?actualIndex:1;
  for(const cells of rows.slice(headerIndex+1)){
   const productLabel=cells[0]||"";
   const normalized=normalizeBccbaProductLabel(productLabel);
   if(!normalized)continue;
   const value=num(cells[valueIndex]||"");
   if(value===null||value<=0)continue;
   const previous=num(cells[valueIndex+1]||"");
   const commodity=normalized.commodity;
   const id=await commodityId(commodity);
   saved+=await save({
    source:"Bolsa de Cereales de Buenos Aires - Cámara Arbitral",
    source_reference:BCBA_CHAMBER,
    market_date:marketDate,
    published_at:null,
    commodity_id:id,
    product_id:null,
    variety:normalized.variety,
    position:"SPOT",
    market:section.market,
    port:section.port,
    price_type:"PIZARRA_CAC",
    price:value,
    currency,
    unit:"T",
    status:"VALID",
    freshness:"UPDATED",
    previous_value:previous,
    variation:previous!==null?value-previous:null,
    payload:{product:productLabel,section:section.label,table_currency:currency,raw_cells:cells,official_chamber:true,run_id:runId}
   });
  }
 }
 if(saved===0)throw new Error(explicitDate?"BCBA_CHAMBER_NO_VALID_QUOTES_PARSED":"BCBA_CHAMBER_MARKET_DATE_UNVERIFIED");
 return saved;
}
async function parseCordoba(body:string,runId:string){
 const htmlWithAlt=body.replace(/<img\b([^>]*?)\balt=(["'])(.*?)\2([^>]*)>/gi," $3 ");
 const d=documentFromHtml(htmlWithAlt,"BCCBA_HTML_PARSE_ERROR");
 const text=norm(d.body?.textContent||"");const seenBefore=recordsSeen;let saved=0;
 const defs=[
  {title:/Precios Pizarra Rosario/i,market:"ROSARIO",port:"ROSARIO"},
  {title:/Precios Pizarra Bah[ií]a Blanca/i,market:"BAHIA_BLANC",port:"BAHIA_BLANCA"},
  {title:/Precios Pizarra Buenos Aires - Quequ[eé]n/i,market:"BUENOS_AIRES",port:"QUEQUEN"},
  {title:/Precios Pizarra Buenos Aires - D[aá]rsena/i,market:"BUENOS_AIRES",port:"DARSENA"},
  {title:/Precios Pizarra C[oó]rdoba/i,market:"CORDOBA",port:"CORDOBA"}
 ];
 const headings=defs.map(def=>{const matches=[...text.matchAll(new RegExp(def.title.source+"\\s*-\\s*\\d{1,2}\\/\\d{1,2}\\/\\d{4}","gi"))];return {...def,start:matches.length?matches[matches.length-1].index!:-1};}).filter(x=>x.start>=0).sort((a,b)=>a.start-b.start);
 const productPattern=/(Trigo(?: duro| art 12)?|Ma[ií]z|Man[ií] Industria|Man[ií] Runner|Girasol|Soja|Sorgo)/gi;
 const seen=new Set<string>();
 for(let h=0;h<headings.length;h++){
  const sectionConfig=headings[h];const start=sectionConfig.start;
  const nextHeading=headings[h+1]?.start??text.length;
  const expellerIndex=text.toLowerCase().indexOf("expeller de soja",start);
  const end=Math.min(nextHeading,expellerIndex>=start?expellerIndex:text.length);
  const section=text.slice(start,end);
  const dateMatch=section.match(/(\d{1,2}\/\d{1,2}\/\d{4})/);
  if(!dateMatch)continue;const marketDate=dateFromText(dateMatch[1]);if(!marketDate)continue;
  const labels=[...section.matchAll(productPattern)];
  for(let i=0;i<labels.length;i++){
   const label=labels[i][1];const product=normalizeBccbaProductLabel(label);if(!product)continue;
   const from=(labels[i].index||0)+labels[i][0].lastIndexOf(label)+label.length;
   const to=i+1<labels.length?(labels[i+1].index||section.length):section.length;
   const snippet=section.slice(from,to);
   const prices=[...snippet.matchAll(/(U\$S|USD|\$)\s*([\d.]+(?:,\d+)?)/gi)];
   if(!prices.length)continue;
   const estimated=/S\/N|S\/C|estimad/i.test(snippet);
   const id=await commodityId(product.commodity);
   for(const selected of prices){
    const value=num(selected[2]);if(value===null||value<=0)continue;
    const currency=selected[1].toUpperCase()==="$"?"ARS":"USD";
    const key=[sectionConfig.market,sectionConfig.port,product.commodity,product.variety||"",marketDate,currency,value].join("|");
    if(seen.has(key))continue;seen.add(key);
    saved+=await save({source:"BCCBA (referencia secundaria)",source_reference:BCCBA_HOME,market_date:marketDate,published_at:null,commodity_id:id,product_id:null,variety:product.variety,position:"SPOT",market:sectionConfig.market,port:sectionConfig.port,price_type:"PIZARRA_BCCBA",price:value,currency,unit:"T",status:"VALID",freshness:"UPDATED",previous_value:null,variation:null,payload:{product:label,raw_excerpt:snippet.slice(0,500),secondary_source:true,estimated,source_disclaimer:"Referencia secundaria publicada por BCCBA; verificar con la bolsa de origen.",run_id:runId}});
   }
  }
 }
 if(saved===0&&recordsSeen===seenBefore)throw new Error("BCCBA_REGIONAL_QUOTES_NOT_PARSED");
 return saved;
}
async function syncChicago(runId:string){
 const contracts=[
  {symbol:"ZS=F",code:"SOJA",unit:"USD/bu"},
  {symbol:"ZC=F",code:"MAIZ",unit:"USD/bu"},
  {symbol:"ZW=F",code:"TRIGO",unit:"USD/bu"},
  {symbol:"ZM=F",code:"HARINA_SOJA",unit:"USD/short ton"},
  {symbol:"ZL=F",code:"ACEITE_SOJA",unit:"¢/lb"},
  {symbol:"ZO=F",code:"AVENA",unit:"USD/bu"},
 ];
 let saved=0;const errors:string[]=[];
 await Promise.all(contracts.map(async item=>{
  try{
   const endpoint="https://query1.finance.yahoo.com/v8/finance/chart/"+encodeURIComponent(item.symbol)+"?range=10d&interval=1d";
   const response=await fetch(endpoint,{headers:{"user-agent":"Mozilla/5.0 AgroBrokerIA MarketDataService/1.0","accept":"application/json"}});
   if(!response.ok)throw new Error("QUOTE_HTTP_"+response.status);
   const json=await response.json();const result=json?.chart?.result?.[0];if(!result)throw new Error("QUOTE_NOT_AVAILABLE");
   const meta=result.meta||{},timestamps=result.timestamp||[],quote=result.indicators?.quote?.[0]||{},closes=quote.close||[];
   const valid=closes.map((v:number|null,i:number)=>({value:v,time:timestamps[i],index:i})).filter((x:any)=>typeof x.value==="number"&&Number.isFinite(x.value));
   const last=valid[valid.length-1];if(!last)throw new Error("QUOTE_WITHOUT_PRICE");
   const candle=(key:string)=>{const value=quote[key]?.[last.index];return typeof value==="number"&&Number.isFinite(value)?value:null;};
   const previous=valid.length>1?valid[valid.length-2].value:(typeof meta.chartPreviousClose==="number"?meta.chartPreviousClose:null);
   const date=new Date((last.time||meta.regularMarketTime||Date.now())*1000).toISOString().slice(0,10);
   const id=await commodityId(item.code);
   const label=String(meta.shortName||meta.longName||item.symbol);
   saved+=await save({source:"Yahoo Finance / CBOT",source_reference:endpoint,market_date:date,published_at:null,commodity_id:id,product_id:null,variety:null,position:String(meta.contractSymbol||label),market:"CHICAGO",port:null,price_type:"FUTURES",price:last.value,currency:"USD",unit:item.unit,status:"VALID",freshness:"UPDATED",previous_value:previous,variation:previous==null?null:last.value-previous,payload:{symbol:item.symbol,contract:meta.contractSymbol||null,exchange:"CBOT",quote_time:new Date((last.time||Date.now())*1000).toISOString(),open:candle("open"),high:candle("high"),low:candle("low"),volume:candle("volume"),run_id:runId,delayed:true}});
  }catch(error){errors.push(item.symbol+":"+(error instanceof Error?error.message:"QUOTE_ERROR"))}
 }));
 return {saved,errors};
}

async function parseFob(body:string,runId:string){const d=documentFromHtml(body,"BCR_HTML_PARSE_ERROR");const rows=(Array.from(d.querySelectorAll("tr")) as any[]);let commodity="",delivery:string[]=[],marketDate:string|null=null,saved=0;for(const tr of rows){const cells=(Array.from(tr.querySelectorAll("th,td")) as any[]).map(x=>norm(x.textContent||""));if(!cells.length)continue;const text=cells.join(" | "),ds=text.match(/\d{2}\/\d{2}\/\d{4}/);if(ds)marketDate=dateFromText(ds[0])||marketDate;const cm=cells.map(normalizeBcrCommodityLabel).find((x):x is string=>!!x);if(cm){commodity=cm;delivery=[];continue}if(/^Fecha Embarque\/Delivery date/i.test(cells[0]||"")){delivery=cells.slice(1);continue}if(!commodity||!marketDate)continue;const metric=cells[0]||"";if(/^FOB ACEITE/i.test(metric)||/^FOB PELLETS/i.test(metric)){const specialCode=/^FOB ACEITE/i.test(metric)?"ACEITE_SOJA":"PELLETS_SOJA";const id=await commodityId(specialCode);let emitted=0;for(let i=1;i<cells.length&&emitted<2;i++){const value=num(cells[i]);if(value==null)continue;emitted++;saved+=await save({source:SOURCE,source_reference:BCR_FOB,market_date:marketDate,published_at:null,commodity_id:id,product_id:null,variety:null,position:delivery[i-1]||"SPOT",market:"ARGENTINA",port:"Up River",price_type:/^FOB ACEITE/i.test(metric)?"FOB_OIL":"FOB_MEAL",price:value,currency:"USD",unit:"T",status:"VALID",freshness:"UPDATED",previous_value:null,variation:null,payload:{commodity:specialCode,metric,delivery:delivery[i-1]||null,raw_cells:cells,run_id:runId}})}continue;}let type:string|null=null;if(/^FOB comprador/i.test(metric))type="FOB_BID";else if(/^FOB vendedor/i.test(metric))type="FOB_OFFER";else if(/^a\) Impuestos/i.test(metric))type="EXPORT_DUTIES";else if(/^b\) Gastos en puertos/i.test(metric))type="PORT_COST";else if(/^c\) Gtos/i.test(metric))type="MARKETING_COST";else if(/^Total USD/i.test(metric))type="TOTAL_COST";else if(/^FAS Te[oó]rico/i.test(metric))type="FAS_THEORETICAL";if(!type)continue;const id=await commodityId(commodity);for(let i=1;i<cells.length;i++){const value=num(cells[i]);if(value==null)continue;saved+=await save({source:SOURCE,source_reference:BCR_FOB,market_date:marketDate,published_at:null,commodity_id:id,product_id:null,variety:null,position:delivery[i-1]||"SPOT",market:"ARGENTINA",port:"SAGyP/UP RIVER",price_type:type,price:value,currency:"USD",unit:"T",status:"VALID",freshness:"UPDATED",previous_value:null,variation:null,payload:{commodity,metric:type,delivery:delivery[i-1]||null,raw_cells:cells,run_id:runId}})}}return saved}
function corsHeaders(req:Request){
 const origin=req.headers.get("origin")||"";
 const allowed=/^https:\/\/([a-z0-9-]+\.)?agrobrokeria\.com\.ar$/i.test(origin)
   || /^http:\/\/localhost(:\d+)?$/i.test(origin);
 const headers=new Headers({
  "Vary":"Origin",
  "Access-Control-Allow-Methods":"POST, OPTIONS",
  "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Max-Age":"86400"
 });
 if(allowed)headers.set("Access-Control-Allow-Origin",origin);
 return headers;
}
function jsonResponse(req:Request,body:unknown,status=200){
 const headers=corsHeaders(req);headers.set("content-type","application/json");
 return new Response(JSON.stringify(body),{status,headers});
}
Deno.serve(async req=>{let runId:string|null=null;try{if(req.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders(req)});if(req.method!=="POST")return jsonResponse(req,{error:"METHOD_NOT_ALLOWED"},405);if(!(await authorized(req)))return jsonResponse(req,{error:"AUTH_REQUIRED"},401);const {data:run,error:re}=await db.from("market_sync_runs").insert({source:SOURCE,status:"RUNNING"}).select("id").single();if(re)throw re;const currentRunId=run.id;runId=currentRunId;const sourceWarnings:string[]=[];const safeSource=async(label:string,task:()=>Promise<number>)=>{const seenBefore=recordsSeen;try{const count=await task();if(count===0&&recordsSeen===seenBefore)sourceWarnings.push(label+":NO_QUOTES_PARSED");return count}catch(error){sourceWarnings.push(label+":"+(error instanceof Error?error.message:"SOURCE_ERROR"));return 0}};const [a,b,c]=await Promise.all([safeSource("BCR_LOCAL",async()=>parseLocal(await html(BCR_LOCAL),currentRunId)),safeSource("BCR_FOB_FAS",async()=>parseFob(await html(BCR_FOB),currentRunId)),safeSource("BCR_AVAILABLE",async()=>parseAvailable(await html(BCR_AVAILABLE),currentRunId))]);const [bahia,orient,bsas,cordoba,bsasChamber]=await Promise.all([safeSource("BCP_FAS_FOB",async()=>parseBahiaBlanca(await html(BCP_FAS_FOB),currentRunId,false)),safeSource("BCP_ORIENTATIVOS",async()=>parseBahiaOrientatives(await html(BCP_ORIENTATIVOS),currentRunId)),safeSource("BCBA_OFICIAL",async()=>parseBuenosAires(await html(BCBA_QUOTES),currentRunId)),safeSource("BCCBA",async()=>parseCordoba(await html(BCCBA_HOME),currentRunId)),safeSource("BCR_CAC_BOLETIN",async()=>parseBcrBulletinChambers(await html(BCR_BULLETIN),currentRunId))]);const chicago=await syncChicago(currentRunId),total=a+b+c+bahia+orient+bsas+bsasChamber+cordoba+chicago.saved;if(total===0){const zeroWarnings=[...sourceWarnings,...chicago.errors];if(unmappedCommodityRecords)zeroWarnings.push("UNMAPPED_COMMODITY_RECORDS:"+unmappedCommodityRecords);const zeroStatus=deriveMarketSyncStatus(recordsSeen,zeroWarnings.length);await db.from("market_sync_runs").update({finished_at:new Date().toISOString(),status:zeroStatus,records_seen:recordsSeen,records_saved:recordsSaved,metadata:{duplicate_records_skipped:duplicateRecordsSkipped,unmapped_commodity_records:unmappedCommodityRecords},error_message:zeroWarnings.length?zeroWarnings.join("; ").slice(0,1000):null}).eq("id",runId);return jsonResponse(req,{ok:zeroWarnings.length===0,source:SOURCE,run_id:runId,status:zeroStatus,records_seen:recordsSeen,records_saved:0,no_data:zeroStatus==="NO_DATA",source_warnings:sourceWarnings,chicago_warnings:chicago.errors},zeroStatus==="ERROR"?502:200)}const warnings=[...sourceWarnings,...chicago.errors];if(unmappedCommodityRecords)warnings.push("UNMAPPED_COMMODITY_RECORDS:"+unmappedCommodityRecords);const syncStatus=deriveMarketSyncStatus(recordsSeen,warnings.length);await db.from("market_sync_runs").update({finished_at:new Date().toISOString(),status:syncStatus,records_seen:recordsSeen,records_saved:recordsSaved,metadata:{duplicate_records_skipped:duplicateRecordsSkipped,unmapped_commodity_records:unmappedCommodityRecords},error_message:warnings.length?warnings.join("; ").slice(0,1000):null}).eq("id",runId);
    const { error: refreshError } = await db.rpc("refresh_market_public_summary_data");
    if (refreshError) throw refreshError;return jsonResponse(req,{ok:true,source:SOURCE,run_id:runId,status:syncStatus,records_seen:recordsSeen,records_saved:recordsSaved,duplicate_records_skipped:duplicateRecordsSkipped,unmapped_commodity_records:unmappedCommodityRecords,chicago_records_saved:chicago.saved,bahia_blanca_records_saved:bahia+orient,buenos_aires_records_saved:bsas+bsasChamber,cordoba_records_saved:cordoba,chicago_warnings:chicago.errors,source_warnings:sourceWarnings})}catch(e){const msg=e instanceof Error?e.message:"MARKET_SYNC_ERROR";if(runId)await db.from("market_sync_runs").update({finished_at:new Date().toISOString(),status:"ERROR",error_code:msg.slice(0,80),records_seen:recordsSeen,records_saved:recordsSaved,metadata:{duplicate_records_skipped:duplicateRecordsSkipped,unmapped_commodity_records:unmappedCommodityRecords},error_message:msg}).eq("id",runId);return jsonResponse(req,{ok:false,error:msg,run_id:runId},502)}});