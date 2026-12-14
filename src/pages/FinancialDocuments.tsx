import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FolderOpen, Eye, Download, X, Search, Maximize2, Minimize2, RefreshCw, Plus, Trash2 } from "lucide-react";
const ROOT="1rUojDL3fDN9pK253w2FbggCkw_1_4sXe";
const KEY="mw-finance-public-drive-links-v1";
type Entry={id:string;name:string;kind:"file"|"folder";preview:string;download?:string};
const btn="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold";
function parse(raw:string,name:string):Entry|null {
 try {
 const u=new URL(raw.trim());if(u.protocol!=="https:"||!["drive.google.com","docs.google.com"].includes(u.hostname))return null;
 const key=u.searchParams.get("resourcekey");const extra=key?"&resourcekey="+encodeURIComponent(key):"";
 const folder=u.hostname==="drive.google.com"?u.pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([\w-]+)\/?$/):null;
 if(folder)return {id:folder[1],name,kind:"folder",preview:"https://drive.google.com/embeddedfolderview?id="+folder[1]+extra+"#list"};
 const doc=u.hostname==="docs.google.com"?u.pathname.match(/^\/(document|spreadsheets|presentation)\/d\/([\w-]+)(?:\/.*)?$/):null;
 if(doc){const base="https://docs.google.com/"+doc[1]+"/d/"+doc[2];return {id:doc[2],name,kind:"file",preview:base+"/preview"+(key?"?resourcekey="+encodeURIComponent(key):""),download:base+(doc[1]==="document"?"/export?format=pdf":doc[1]==="spreadsheets"?"/export?format=pdf":"/export/pdf?")+extra};}
 const id=u.hostname==="drive.google.com"?(u.pathname.match(/^\/file\/d\/([\w-]+)(?:\/.*)?$/)?.[1]||((u.pathname==="/open"||u.pathname==="/uc")?u.searchParams.get("id"):null)):null;
 if(!id||!/^[\w-]{10,150}$/.test(id))return null;
 return {id,name,kind:"file",preview:"https://drive.google.com/file/d/"+id+"/preview"+(key?"?resourcekey="+encodeURIComponent(key):""),download:"https://drive.google.com/uc?export=download&id="+id+extra};
 }catch{return null;}
}
const root:Entry={id:ROOT,name:"MW TECH — Documentos",kind:"folder",preview:"https://drive.google.com/embeddedfolderview?id="+ROOT+"#list"};
export default function FinancialDocuments(){
 const [draft,setDraft]=useState({tomador:"",documento:"",valor:"",competencia:"",descricao:""});
 const [review,setReview]=useState(false);
 const validDraft=draft.tomador.trim().length>0 && /^\d{14}$/.test(draft.documento.replace(/\D/g,"")) && /^\d+(?:[.,]\d{1,2})?$/.test(draft.valor) && Number(draft.valor.replace(",","."))>0 && Boolean(draft.competencia) && draft.descricao.trim().length>0;

 const [items,setItems]=useState<Entry[]>(()=>{try{const raw=JSON.parse(localStorage.getItem(KEY)||"[]");return Array.isArray(raw)?raw.flatMap(x=>{const p=parse(String(x.url||""),String(x.name||""));return p?[{...p}]:[];}):[];}catch{return [];}});
 const [links,setLinks]=useState<{name:string;url:string}[]>(()=>{try{const raw=JSON.parse(localStorage.getItem(KEY)||"[]");return Array.isArray(raw)?raw.filter(x=>typeof x?.name==="string"&&typeof x?.url==="string"):[];}catch{return [];}});
 const [viewer,setViewer]=useState<Entry|null>(null),[full,setFull]=useState(false),[refresh,setRefresh]=useState(0),[name,setName]=useState(""),[link,setLink]=useState(""),[search,setSearch]=useState(""),[notice,setNotice]=useState(""),[download,setDownload]=useState("");
 function open(item:Entry){setFull(false);setViewer(item);}
 useEffect(()=>{if(!viewer)return;const handler=(e:KeyboardEvent)=>{if(e.key==="Escape")setViewer(null);};const previous=document.body.style.overflow;document.body.style.overflow="hidden";window.addEventListener("keydown",handler);return()=>{window.removeEventListener("keydown",handler);document.body.style.overflow=previous;};},[viewer]);
 function persist(next:{name:string;url:string}[]){try{localStorage.setItem(KEY,JSON.stringify(next));setLinks(next);setItems(next.flatMap(x=>{const p=parse(x.url,x.name);return p?[p]:[];}));return true;}catch{setNotice("Não foi possível salvar os atalhos neste navegador.");return false;}}
 function add(){const entry=parse(link,name.trim());if(!entry||!name.trim()){setNotice("Informe o nome e um link válido do Google Drive.");return;}if(items.some(x=>x.id===entry.id)){setNotice("Este atalho já existe.");return;}if(persist([...links,{name:name.trim(),url:link.trim()}])){setName("");setLink("");setNotice("Atalho salvo neste navegador.");}}
 function baixar(item:Entry){if(!item.download)return;setDownload("");setNotice("Download solicitado ao Google. A disponibilidade depende das permissões e das verificações do arquivo.");window.setTimeout(()=>setDownload(item.download||""),0);}
 const visible=items.filter(x=>x.name.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
 return <div className="space-y-5 pb-8">
 <div><p className="text-xs font-semibold uppercase tracking-widest text-slate-500">MW TECH — Financeiro</p><h1 className="mt-1 text-2xl font-semibold text-slate-900">Notas fiscais e documentos</h1><p className="text-sm text-slate-600">Visualização de arquivos compartilhados por link, sem credenciais de API.</p></div>
 <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
 <div><h2 className="font-semibold">Preparar NFS-e</h2><p className="text-xs text-slate-600">Rascunho para conferência. A transmissão oficial ainda não está habilitada.</p></div>
 <form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();if(validDraft)setReview(true);}}>
 {([["tomador","Razão social do tomador"],["documento","CNPJ do tomador"],["valor","Valor do serviço (R$)"],["competencia","Competência"]] as const).map(([key,label])=><label key={key} className="text-sm space-y-1"><span>{label}</span><input className="input w-full" required type={key==="competencia"?"date":"text"} inputMode={key==="valor"?"decimal":key==="documento"?"numeric":undefined} value={draft[key]} onChange={e=>{setDraft(x=>({...x,[key]:e.target.value}));setReview(false);}}/></label>)}
 <label className="sm:col-span-2 text-sm space-y-1"><span>Descrição do serviço</span><textarea className="input w-full" required value={draft.descricao} onChange={e=>{setDraft(x=>({...x,descricao:e.target.value}));setReview(false);}}/></label>
 <div className="sm:col-span-2"><button className={btn} type="submit" disabled={!validDraft}>Conferir rascunho</button></div>
 </form>
 {review&&<div role="status" className="rounded-lg border p-3 text-sm space-y-1"><strong>Rascunho — não transmitido</strong><p>{draft.tomador} — {draft.documento}</p><p>{Number(draft.valor.replace(",",".")).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})} · {draft.competencia}</p><p className="whitespace-pre-wrap">{draft.descricao}</p><p className="text-slate-600">A emissão depende da validação fiscal, certificado A1 e motor oficial. Nenhuma numeração foi reservada.</p></div>}
 </section>
 <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
 <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><div className="flex items-center gap-2"><FolderOpen size={20}/><strong>Pasta do Google Drive</strong></div><div className="flex gap-2"><button className={btn} onClick={()=>setRefresh(x=>x+1)}><RefreshCw size={15}/>Atualizar</button><button className={btn} onClick={()=>open(root)}><Eye size={15}/>Visualizar pasta</button></div></div>
 <iframe key={refresh} title="Pasta de documentos" src={root.preview} className="w-full bg-white" style={{height:"520px",border:0}} referrerPolicy="strict-origin-when-cross-origin"/>
 <p className="border-t p-3 text-xs text-slate-500">A lista acima é controlada pelo Google e seus cliques podem abrir abas. Para visualizar e baixar sem abrir abas, adicione os links individuais abaixo.</p></section>
 <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"><h2 className="font-semibold">Arquivos e subpastas — acesso interno</h2><p className="text-xs text-slate-500">Cadastre atalhos públicos. Eles ficam salvos neste navegador, sem alterar os arquivos do Google Drive.</p>
 <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();add();}}><input className="input flex-1 min-w-[140px]" value={name} onChange={e=>setName(e.target.value)} placeholder="Nome do arquivo ou pasta" required/><input className="input flex-[2] min-w-[200px]" value={link} onChange={e=>setLink(e.target.value)} placeholder="Link público do Google Drive" required/><button className={btn} type="submit"><Plus size={15}/>Adicionar link</button></form>
 {notice&&<p role="status" className="text-xs text-slate-600">{notice}</p>}
 <label className="flex items-center gap-2 rounded-lg border px-3 py-2"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Pesquisar atalhos" className="w-full bg-transparent text-sm outline-none"/></label>
 <div className="divide-y">{visible.map(item=><div key={item.id} className="flex flex-wrap items-center gap-3 py-3"><span className="min-w-0 flex-1 text-sm font-semibold break-words">{item.name}</span><button className={btn} onClick={()=>open(item)}><Eye size={15}/>{item.kind==="folder"?"Abrir pasta":"Visualizar"}</button>{item.download&&<button className={btn} onClick={()=>baixar(item)}><Download size={15}/>Download</button>}<button className={btn} aria-label={"Remover atalho "+item.name} onClick={()=>{if(confirm("Remover apenas o atalho deste navegador?"))persist(links.filter(x=>parse(x.url,x.name)?.id!==item.id));}}><Trash2 size={15}/></button></div>)}</div>
 {!visible.length&&<p className="p-4 text-center text-sm text-slate-500">Nenhum atalho encontrado.</p>}</section>
 {download&&<iframe title="Solicitação de download" src={download} style={{display:"none"}}/>}
 {viewer&&createPortal(<div style={{position:"fixed",inset:0,display:"flex",justifyContent:"flex-end",zIndex:99999,background:"rgba(15,23,42,.6)"}} onMouseDown={e=>{if(e.target===e.currentTarget)setViewer(null);}}><aside role="dialog" aria-modal="true" aria-label={viewer.name} className="flex min-w-0 flex-col bg-white shadow-xl" style={{width:full?"100vw":"min(1100px, 92vw)",height:"100dvh",flex:"0 0 auto",backgroundColor:"#fff"}}><div className="flex flex-wrap items-center justify-between gap-2 border-b p-4"><strong className="min-w-0 truncate">{viewer.name}</strong><div className="flex gap-2">{viewer.download&&<button className={btn} onClick={()=>baixar(viewer)}><Download size={16}/>Download</button>}<button className={btn} onClick={()=>setFull(x=>!x)} aria-label={full?"Reduzir":"Ampliar"}>{full?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button><button className={btn} onClick={()=>setViewer(null)} aria-label="Fechar"><X size={18}/></button></div></div><iframe title={viewer.name} src={viewer.preview} style={{width:"100%",flex:"1 1 0",minHeight:0,border:0}} referrerPolicy="strict-origin-when-cross-origin"/><div className="border-t p-3 text-xs text-slate-500">A visualização e o download dependem das permissões e restrições do Google. {notice}</div></aside></div>,document.body)}
 </div>;
}
