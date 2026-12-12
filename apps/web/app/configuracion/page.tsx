"use client";
import Link from "next/link";
const cards=[
{href:"/configuracion/intereses",icon:"🌾",title:"Intereses comerciales",text:"Productos del catálogo, compras, ventas, volúmenes y condiciones para el motor de coincidencias IA."},\n{href:"/configuracion/membrete",icon:"🧾",title:"Membrete corporativo",text:"Logotipo, razón social, datos fiscales, domicilio y representante para FCO, SCO y LOI."},
{href:"/configuracion/arca",icon:"◎",title:"Configuración ARCA",text:"Punto de venta, ambiente y verificación real de la conexión."},
{href:"/configuracion/fiscal",icon:"▤",title:"Configuración fiscal",text:"Razón social, CUIT, IVA y domicilio utilizados en comprobantes."},
{href:"/configuracion/pagos",icon:"🏦",title:"Configuración de pagos",text:"Cuentas bancarias y datos de cobro."},
{href:"/idioma",icon:"🌐",title:"Idioma y traducción",text:"Idioma del usuario, preferencias de traducción y formato regional."},
{href:"/empresas",icon:"🏢",title:"Empresa",text:"Empresas vinculadas, usuarios y datos comerciales."},
{href:"/verificaciones",icon:"🛡️",title:"Verificaciones",text:"Estado, fuente y trazabilidad de comprobaciones oficiales."},
{href:"/videollamadas",icon:"🎥",title:"Videollamadas",text:"Reuniones comerciales vinculadas a operaciones."},
{href:"/mensajes",icon:"💬",title:"Mensajería comercial",text:"Canal restringido a comunicaciones de negocio."},
{href:"/documentos",icon:"📄",title:"Documentos",text:"Expedientes y documentos comerciales."},
{href:"/terminos",icon:"⚖️",title:"Legal",text:"Términos, privacidad y políticas por versión."},
{href:"/medios-cobro",icon:"🏦",title:"Medios de cobro",text:"Cuentas bancarias para tus operaciones."}
];
export default function ConfiguracionPage(){return <main className="module-page"><div className="module-hero"><div><span className="eyebrow">CUENTA</span><h1>Configuración</h1><p>Centro de control de cuenta, empresa, comunicación, idioma, seguridad y legal.</p></div><div className="module-pill">Centro de control</div></div><section className="settings-grid">{cards.map(c=><Link key={c.href} href={c.href} className="settings-card"><div className="settings-icon">{c.icon}</div><div><h2>{c.title}</h2><p>{c.text}</p></div><span className="settings-arrow">→</span></Link>)}</section></main>}
