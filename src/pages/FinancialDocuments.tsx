import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FileText, UploadCloud, RefreshCw, FolderOpen, Eye, Download, X, Search, Maximize2, Minimize2, ChevronRight } from "lucide-react";
import { account } from "../lib/appwrite";
type DriveFile = {id:string;name:string;mimeType:string;createdTime?:string;size?:string};
const ROOT="1rUojDL3fDN9pK253w2FbggCkw_1_4sXe";
const FOLDER="application/vnd.google-apps.folder";
const native=(f:DriveFile)=>["application/vnd.google-apps.document","application/vnd.google-apps.spreadsheet","application/vnd.google-apps.presentation"].includes(f.mimeType);
const canPreview=(f:DriveFile)=>native(f)||["application/pdf","image/png","image/jpeg","image/gif","image/webp"].includes(f.mimeType);
const canDownload=(f:DriveFile)=>native(f)||!f.mimeType.startsWith("application/vnd.google-apps.");
const btn="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-40";
async function request(query:URLSearchParams,body?:unknown,binary=false){
 const jwt=await account.createJWT();
 const res=await fetch("/api/financial-documents?"+query,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+jwt.jwt,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
 if(!res.ok){const data=await res.json().catch(()=>({}));throw new Error(data.error||"Não foi possível acessar o Google Drive.");}
 return binary?res.blob():res.json();
}
export default function FinancialDocuments(){
 const [crumbs,setCrumbs]=useState([{id:ROOT,name:"MW TECH — Documentos"}]);
 const folder=crumbs[crumbs.length-1].id;
 const [files,setFiles]=useState<DriveFile[]>([]),[next,setNext]=useState(""),[search,setSearch]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [file,setFile]=useState<File|null>(null),[viewer,setViewer]=useState<{file:DriveFile;url:string;type:string}|null>(null),[full,setFull]=useState(false);
 const load=async(id:string,page="")=>{setBusy(true);setError("");if(!page){setFiles([]);setNext("");}try{const data=await request(new URLSearchParams({folder:id,...(page?{page}:{})}));setFiles(old=>page?[...old,...data.files]:data.files||[]);setNext(data.nextPageToken||"");}catch(e){setError(e instanceof Error?e.message:"Falha ao carregar.");}finally{setBusy(false);}};
 useEffect(()=>{setSearch("");void load(folder);},[folder]);
 useEffect(()=>{if(!viewer)return;const key=(e:KeyboardEvent)=>{if(e.key==="Escape")setViewer(null);};window.addEventListener("keydown",key);const prev=document.body.style.overflow;document.body.style.overflow="hidden";return()=>{window.removeEventListener("keydown",key);document.body.style.overflow=prev;URL.revokeObjectURL(viewer.url);};},[viewer]);
 const open=async(f:DriveFile,download=false)=>{setBusy(true);setError("");try{const blob:Blob=await request(new URLSearchParams({file:f.id}),undefined,true);const url=URL.createObjectURL(blob);if(download){const a=document.createElement("a");a.href=url;a.download=native(f)?f.name+".pdf":f.name;document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);}else{setFull(false);setViewer({file:f,url,type:blob.type});}}catch(e){setError(e instanceof Error?e.message:"Falha ao obter arquivo.");}finally{setBusy(false);}};
 const upload=async()=>{if(!file)return;setBusy(true);setError("");setNotice("");try{if(!["application/pdf","image/png","image/jpeg"].includes(file.type)||file.size>3*1024*1024)throw new Error("Selecione PDF, PNG ou JPG de até 3 MB.");const encoded=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");reader.onerror=reject;reader.readAsDataURL(file);});await request(new URLSearchParams(),{folder,name:file.name,mimeType:file.type,data:encoded});setFile(null);setNotice("Documento salvo no Google Drive.");await load(folder);}catch(e){setError(e instanceof Error?e.message:"Falha no envio.");}finally{setBusy(false);}};
 const visible=files.filter(f=>f.name.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
 return <div className="space-y-5 pb-8">
 <header><p className="text-xs font-semibold uppercase tracking-widest text-slate-500">MW TECH — Financeiro</p><h1 className="mt-1 text-2xl font-semibold">Notas fiscais e documentos</h1><p className="text-sm text-slate-500">Gerencie os arquivos privados do Google Drive sem sair do sistema.</p></header>
 <section className="rounded-xl border border-slate-200 bg-white p-4">
 <div className="flex flex-wrap items-center gap-2">{crumbs.map((item,i)=><span key={item.id} className="inline-flex items-center gap-2">{i>0&&<ChevronRight size={14}/>}<button disabled={busy} onClick={()=>setCrumbs(crumbs.slice(0,i+1))} className="text-sm font-semibold text-blue-800 disabled:opacity-50">{item.name}</button></span>)}</div>
 <div className="mt-4 flex flex-wrap items-center gap-3"><input aria-label="Selecionar arquivo" type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={e=>setFile(e.target.files?.[0]||null)} className="min-w-0 flex-1 text-sm"/><button className={btn} disabled={busy||!file} onClick={()=>void upload()}><UploadCloud size={16}/>Salvar nesta pasta</button></div>
 <p className="mt-2 text-xs text-slate-500">Envio de PDF, PNG ou JPG até 3 MB. Visualização e download até 4 MB.</p>
 {error&&<p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}{notice&&<p role="status" className="mt-3 text-sm text-emerald-700">{notice}</p>}
 </section>
 <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
 <div className="flex flex-wrap items-center gap-3 border-b p-4"><FolderOpen size={20}/><h2 className="font-semibold">Arquivos e pastas</h2><label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border px-3 py-2"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Pesquisar nesta lista" className="w-full bg-transparent text-sm outline-none"/></label><button className={btn} disabled={busy} onClick={()=>void load(folder)}><RefreshCw size={15}/>Atualizar</button></div>
 <div className="divide-y divide-slate-100">{visible.map(f=><div key={f.id} className="flex flex-wrap items-center gap-3 px-4 py-3">{f.mimeType===FOLDER?<FolderOpen className="text-amber-600" size={20}/>:<FileText size={20} className="text-slate-500"/>}<button disabled={busy||(f.mimeType!==FOLDER&&!canPreview(f))} onClick={()=>f.mimeType===FOLDER?setCrumbs([...crumbs,{id:f.id,name:f.name}]):void open(f)} className="min-w-0 flex-1 text-left text-sm font-semibold break-words">{f.name}</button>{f.mimeType===FOLDER?<button className={btn} disabled={busy} onClick={()=>setCrumbs([...crumbs,{id:f.id,name:f.name}])}>Abrir <ChevronRight size={15}/></button>:<><button className={btn} disabled={busy||!canPreview(f)} onClick={()=>void open(f)}><Eye size={15}/>Visualizar</button><button className={btn} disabled={busy||!canDownload(f)} onClick={()=>void open(f,true)}><Download size={15}/>Download</button></>}</div>)}</div>
 {!visible.length&&<p className="p-8 text-center text-sm text-slate-500">{busy?"Carregando...":error?"Não foi possível listar os arquivos.":search?"Nenhum resultado.":"Pasta vazia."}</p>}
 {next&&<button className={btn+" m-4"} disabled={busy} onClick={()=>void load(folder,next)}>Carregar mais</button>}
 </section>
 {viewer&&createPortal(<div className="fixed inset-0 flex justify-end bg-slate-950/60" style={{position:"fixed",inset:0,display:"flex",justifyContent:"flex-end",zIndex:99999}} onMouseDown={e=>{if(e.target===e.currentTarget)setViewer(null);}}><aside role="dialog" aria-modal="true" aria-label={viewer.file.name} className="flex min-w-0 flex-col bg-white shadow-xl" style={{width:full?"100vw":"min(1100px, 92vw)",height:"100dvh",flex:"0 0 auto",backgroundColor:"#fff"}}><header className="flex flex-wrap items-center justify-between gap-2 border-b p-4"><strong className="min-w-0 truncate">{viewer.file.name}</strong><div className="flex gap-2"><a className={btn} href={viewer.url} download={native(viewer.file)?viewer.file.name+".pdf":viewer.file.name}><Download size={16}/>Download</a><button className={btn} onClick={()=>setFull(v=>!v)} aria-label={full?"Reduzir":"Ampliar"}>{full?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button><button className={btn} onClick={()=>setViewer(null)} aria-label="Fechar"><X size={18}/></button></div></header>{viewer.type.startsWith("image/")?<div className="min-h-0 flex-1 overflow-auto p-4"><img src={viewer.url} alt={viewer.file.name} className="mx-auto max-w-full"/></div>:<iframe title={viewer.file.name} src={viewer.url} style={{width:"100%",flex:"1 1 0",minHeight:0,border:0}}/>}</aside></div>,document.body)}
 </div>;
}
