import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Trash2, Download, Upload, BookOpen, Clock, Bold, Italic, Underline, List, ListOrdered, Highlighter, AlignLeft, Printer, Strikethrough } from "lucide-react";
import { useAuth } from "../lib/auth";
import InkNotebook from "../components/InkNotebook";
import TaskBoard from "../components/AgendaTasks";
import { readAgendaCloud, writeAgendaCloud, type AgendaSnapshot } from "../services/agendaSync";
import { listAgendaSupabase, saveAgendaSupabase, deleteAgendaSupabase } from "../services/agendaSupabase";

type EventItem={id:string;date:string;time:string;title:string;category:string;notes:string;done:boolean};
type View="mes"|"semana"|"dia";
const categories=["Trabalho e Licitações","MW TECH","Despachante","Faculdade de Direito","Pessoal"];
const format=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
const parse=(iso:string)=>new Date(iso+"T12:00:00");
const nextDay=(date:Date,n:number)=>{const d=new Date(date);d.setDate(d.getDate()+n);return d;};
const dateTitle=(d:Date)=>d.toLocaleDateString("pt-BR",{month:"long",year:"numeric"});
export default function Agenda(){
 const {session}=useAuth();
 const key="mw-agenda-local-v1:"+String(session?.$id||"guest");
 const [items,setItems]=useState<EventItem[]>([]);
 const [pages,setPages]=useState<Record<string,string>>({});
 const editor=useRef<HTMLDivElement|null>(null);
 const [notebook,setNotebook]=useState(false);
 const [tasksView,setTasksView]=useState(false);
 const [inkMode,setInkMode]=useState(false);
 const [pageInfo,setPageInfo]=useState("");
 const [cloudBusy,setCloudBusy]=useState(false);
 const [cloudMessage,setCloudMessage]=useState("");
 const [ready,setReady]=useState(false);
 const [view,setView]=useState<View>("mes");
 const [selected,setSelected]=useState(format(new Date()));
 const [title,setTitle]=useState("");
 const [time,setTime]=useState("09:00");
 const [category,setCategory]=useState(categories[0]);
 const [notes,setNotes]=useState("");
 const [editing,setEditing]=useState<string|null>(null);
 const [query,setQuery]=useState("");
 const [message,setMessage]=useState("");
 useEffect(()=>{setReady(false);try{const saved=JSON.parse(localStorage.getItem(key)||"[]");setItems(Array.isArray(saved)?saved:[]);}catch{setItems([]);}try{const raw=JSON.parse(localStorage.getItem(key+":pages")||"{}");setPages(raw&&typeof raw==="object"&&!Array.isArray(raw)?raw:{});}catch{setPages({});}setReady(true);},[key]);
 useEffect(()=>{if(!ready)return;listAgendaSupabase().then(cloud=>{setItems(prev=>{const ids=new Set(prev.map(x=>x.id));const novos=cloud.filter(x=>!ids.has(x.id));return novos.length?[...prev,...novos]:prev;});setCloudMessage("Agenda ligada ao Supabase e ao Google Agenda.");}).catch(()=>{});},[ready]);
 useEffect(()=>{if(!ready)return;try{localStorage.setItem(key,JSON.stringify(items));}catch{setMessage("Espaço do navegador insuficiente para salvar.");}},[items,ready,key]);
 useEffect(()=>{if(!ready)return;try{localStorage.setItem(key+":pages",JSON.stringify(pages));setPageInfo("Anotações salvas neste navegador");}catch{setPageInfo("Não foi possível salvar as anotações.");}},[pages,ready,key]);
 function safeHtml(html:string){
  const doc=new DOMParser().parseFromString(html,"text/html");
  const allowed=new Set(["P","DIV","BR","B","STRONG","I","EM","U","S","STRIKE","UL","OL","LI","SPAN","FONT","H2","H3","MARK"]);
  const clean=(node:Element)=>{for(const child of Array.from(node.children)){if(!allowed.has(child.tagName)){child.replaceWith(...Array.from(child.childNodes));continue;}for(const attr of Array.from(child.attributes)){if(attr.name==="style"){const color=child.getAttribute("style")?.match(/(?:^|;)\\s*(?:color|background-color)\\s*:\\s*(#[0-9a-f]{3,8}|rgb\\([\\d,\\s]+\\))/i);if(color)child.setAttribute("style",color[0].replace(/^;/,""));else child.removeAttribute("style");}else child.removeAttribute(attr.name);}clean(child);}};
  clean(doc.body);return doc.body.innerHTML;
 }
 useEffect(()=>{if(editor.current)editor.current.innerHTML=safeHtml(pages[selected]||"");},[selected,notebook,key]);
 const apply=(command:string,value?:string)=>{editor.current?.focus();document.execCommand(command,false,value);if(editor.current)setPages(p=>({...p,[selected]:safeHtml(editor.current?.innerHTML||"")}));};
 const date=parse(selected);
 const list=useMemo(()=>items.filter(x=>!query||[x.title,x.category,x.notes].some(t=>t.toLowerCase().includes(query.toLowerCase()))).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)),[items,query]);
 const monthStart=new Date(date.getFullYear(),date.getMonth(),1);
 const cells=Array.from({length:42},(_,i)=>nextDay(monthStart,i-monthStart.getDay()));
 const weekStart=nextDay(date,-date.getDay());
 const shownDays=view==="mes"?cells:view==="semana"?Array.from({length:7},(_,i)=>nextDay(weekStart,i)):[date];
 const dayItems=list.filter(x=>x.date===selected);
 const move=(diff:number)=>{const d=new Date(date);if(view==="mes")d.setMonth(d.getMonth()+diff,1);else d.setDate(d.getDate()+(view==="semana"?7:1)*diff);setSelected(format(d));};
 function save(e:React.FormEvent){e.preventDefault();if(!title.trim())return;
 const item:EventItem={id:editing||crypto.randomUUID(),date:selected,title:title.trim(),time,category,notes:notes.trim(),done:items.find(x=>x.id===editing)?.done||false};
 setItems(v=>editing?v.map(x=>x.id===editing?item:x):[...v,item]);saveAgendaSupabase(item).catch(()=>setCloudMessage("Salvo neste dispositivo; nuvem indisponível agora."));setTitle("");setNotes("");setTime("09:00");setEditing(null);setMessage("Compromisso salvo neste dispositivo.");}
 const loadItem=(x:EventItem)=>{setSelected(x.date);setTitle(x.title);setTime(x.time);setCategory(x.category);setNotes(x.notes);setEditing(x.id);};
 const btn="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50";
 const input="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#b69a6c]";
 function snapshot():AgendaSnapshot {
  const ink:Record<string,unknown[]>={};
  const prefix=key+":ink:";
  for(let i=0;i<localStorage.length;i++){
   const itemKey=localStorage.key(i);if(!itemKey?.startsWith(prefix))continue;
   try{const value=JSON.parse(localStorage.getItem(itemKey)||"[]");if(Array.isArray(value))ink[itemKey.slice(prefix.length)]=value;}catch{/* ignore malformed local stroke */}
  }
  let tasks:unknown[]=[];try{const saved=JSON.parse(localStorage.getItem(key+":tasks")||"[]");if(Array.isArray(saved))tasks=saved;}catch{}return {version:3,items,pages,ink,tasks};
 }
 async function sendCloud(){
  setCloudBusy(true);setCloudMessage("");
  try{
   const existing=await readAgendaCloud();
   if(existing&&!confirm("Já existe agenda salva na nuvem. Substituir pelos dados deste dispositivo? Faça backup antes."))return;
   await writeAgendaCloud(snapshot(),existing?.revision||"");
   setCloudMessage("Agenda enviada para a nuvem antiga (Appwrite).");
  }catch(e){setCloudMessage("Não foi possível enviar: "+(e instanceof Error?e.message:String(e)));}
  finally{setCloudBusy(false);}
 }
 async function receiveCloud(){
  setCloudBusy(true);setCloudMessage("");
  try{
   const cloud=await readAgendaCloud();
   if(!cloud){setCloudMessage("Ainda não existem dados da Agenda no Appwrite.");return;}
   if(!confirm("Substituir os compromissos, textos e páginas manuscritas deste dispositivo pelos dados da nuvem? Faça backup antes."))return;
   setItems(cloud.data.items as EventItem[]);
   setPages(cloud.data.pages);
   if(Array.isArray(cloud.data.tasks)){localStorage.setItem(key+":tasks",JSON.stringify(cloud.data.tasks));window.dispatchEvent(new Event("mw-agenda-tasks-refresh"));}
   const prefix=key+":ink:";
   const oldKeys=Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter((k):k is string=>!!k&&k.startsWith(prefix));
   oldKeys.forEach(k=>localStorage.removeItem(k));
   for(const [date,strokes] of Object.entries(cloud.data.ink)){if(/^\\d{4}-\\d{2}-\\d{2}$/.test(date)&&Array.isArray(strokes))localStorage.setItem(prefix+date,JSON.stringify(strokes));}
   setCloudMessage("Dados baixados. Reabra o caderno para atualizar a escrita manuscrita.");
  }catch(e){setCloudMessage("Não foi possível baixar: "+(e instanceof Error?e.message:String(e)));}
  finally{setCloudBusy(false);}
 }
 function exportData(){const ink=Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith(key+":ink:")).map(k=>[k.slice((key+":ink:").length),JSON.parse(localStorage.getItem(k)||"[]")]));let tasks:unknown[]=[];try{tasks=JSON.parse(localStorage.getItem(key+":tasks")||"[]");}catch{}const blob=new Blob([JSON.stringify({version:3,items,pages,ink,tasks},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="agenda-mw-tech-backup.json";a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
 async function importData(e:React.ChangeEvent<HTMLInputElement>){const file=e.target.files?.[0];if(!file)return;try{const parsed=JSON.parse(await file.text());if(![1,2,3].includes(parsed.version)||!Array.isArray(parsed.items)||!parsed.items.every((x:unknown)=>!!x&&typeof x==="object"&&typeof (x as EventItem).id==="string"&&typeof (x as EventItem).date==="string"&&typeof (x as EventItem).title==="string"))throw Error("Arquivo inválido");if(!confirm("Substituir compromissos locais pelo arquivo importado? Faça um backup antes."))return;setItems(parsed.items);if(parsed.pages&&typeof parsed.pages==="object"&&!Array.isArray(parsed.pages))setPages(Object.fromEntries(Object.entries(parsed.pages).map(([k,v])=>[k,safeHtml(String(v))])));if(parsed.ink&&typeof parsed.ink==="object"){for(const [day,strokes] of Object.entries(parsed.ink)){if(/^\\d{4}-\\d{2}-\\d{2}$/.test(day)&&Array.isArray(strokes))localStorage.setItem(key+":ink:"+day,JSON.stringify(strokes));}}if(Array.isArray(parsed.tasks)){localStorage.setItem(key+":tasks",JSON.stringify(parsed.tasks));window.dispatchEvent(new Event("mw-agenda-tasks-refresh"));}setMessage("Backup importado. Reabra a página para visualizar a escrita à mão.");}catch{setMessage("Não foi possível importar este arquivo.");}finally{e.target.value="";}}
 return <div className="mx-auto max-w-7xl space-y-5">
 <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-5 shadow-sm"><div className="min-w-0 space-y-1"><p className="text-xs font-bold uppercase tracking-[.18em] text-[#95734d]">MW TECH CONTROL</p><h1 className="flex items-center gap-2 text-2xl font-extrabold text-[#122452]"><CalendarDays size={28} className="text-[#a18357]"/> Minha Agenda</h1><p className="text-sm text-slate-500">Planejamento de compromissos e registros do dia</p></div><div className="flex flex-wrap gap-2"><button onClick={exportData} className={btn}><Download size={15} className="mr-1 inline"/>Backup</button><label className={btn+" cursor-pointer"}><Upload size={15} className="mr-1 inline"/>Importar<input type="file" accept="application/json" className="hidden" onChange={e=>void importData(e)}/></label></div></header>
 <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Os dados permanecem neste navegador até você enviar para a nuvem. Configure a tabela agenda_dados no Appwrite antes de usar os botões. A sincronização inicial é manual.</div>
 <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#d9c4a2] bg-[#faf8f4] p-3"><span className="mr-auto text-xs font-semibold text-[#64513a]">Appwrite — Agenda independente</span><button disabled={cloudBusy} onClick={()=>void sendCloud()} className={btn+" disabled:opacity-50"}>Enviar agenda para nuvem</button><button disabled={cloudBusy} onClick={()=>void receiveCloud()} className={btn+" disabled:opacity-50"}>Baixar agenda da nuvem</button>{cloudMessage&&<p className="w-full text-xs text-[#795b39]" role="status">{cloudMessage}</p>}</div>
 <div className="flex flex-wrap gap-2"><button className={btn+(notebook?" !bg-[#122452] !text-white":"")} onClick={()=>{setNotebook(false);setTasksView(false);}}>Calendário e compromissos</button><button className={btn+(notebook?" !bg-[#122452] !text-white":"")} onClick={()=>{setNotebook(true);setTasksView(false);}}><BookOpen size={15} className="mr-1 inline"/>Caderno de anotações</button><button className={btn+(tasksView?" !bg-[#122452] !text-white":"")} onClick={()=>{setTasksView(true);setNotebook(false);}}>Quadro de tarefas</button></div>
 {tasksView?<TaskBoard storageKey={key} date={selected}/>:notebook?<div className="mx-auto w-full max-w-5xl rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"><div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-bold uppercase tracking-widest text-[#987754]">Caderno digital MW TECH</p><h2 className="text-xl font-extrabold text-[#122452]">Anotações de {date.toLocaleDateString("pt-BR")}</h2></div><div className="flex items-center gap-2"><button type="button" className={btn} onClick={()=>setSelected(format(nextDay(date,-1)))}><ChevronLeft size={17}/></button><input type="date" className={input+" !w-auto"} value={selected} onChange={e=>setSelected(e.target.value)}/><button type="button" className={btn} onClick={()=>setSelected(format(nextDay(date,1)))}><ChevronRight size={17}/></button></div></div>
<div className="mb-3 flex flex-wrap gap-2"><button type="button" className={btn+(inkMode?"":" !bg-[#122452] !text-white")} onClick={()=>setInkMode(false)}>Digitar e formatar</button><button type="button" className={btn+(inkMode?" !bg-[#122452] !text-white":"")} onClick={()=>setInkMode(true)}>Escrever com caneta</button></div>
{!inkMode&&<div className="sticky top-3 z-10 mb-3 flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-[#f8f8f6] p-2">
{([{cmd:"bold",label:"Negrito",Icon:Bold},{cmd:"italic",label:"Itálico",Icon:Italic},{cmd:"underline",label:"Sublinhar",Icon:Underline},{cmd:"strikeThrough",label:"Tachado",Icon:Strikethrough},{cmd:"insertUnorderedList",label:"Lista",Icon:List},{cmd:"insertOrderedList",label:"Lista numerada",Icon:ListOrdered},{cmd:"justifyLeft",label:"Alinhar",Icon:AlignLeft}] as const).map(x=><button type="button" key={x.cmd} title={x.label} onMouseDown={e=>e.preventDefault()} onClick={()=>apply(x.cmd)} className="rounded-lg border bg-white p-2 hover:bg-amber-50"><x.Icon size={17}/></button>)}
<label className="ml-1 flex items-center gap-1 text-xs"><Highlighter size={17}/>Cor <input aria-label="Cor do texto" type="color" defaultValue="#9b642b" onChange={e=>apply("foreColor",e.target.value)}/></label>
<button type="button" className={btn} onClick={()=>apply("hiliteColor","#fff1a6")}>Destacar texto</button>
<button type="button" className={btn} onClick={()=>{if(!confirm("Limpar somente o texto deste dia?"))return;setPages(p=>({...p,[selected]:""}));if(editor.current)editor.current.innerHTML="";}}>Limpar texto</button>
<button type="button" className={btn} onClick={()=>apply("removeFormat")}>Limpar formato</button>
<button type="button" className={btn} onClick={()=>window.print()}><Printer size={16} className="inline"/> Imprimir página</button>
</div>}
<div className={"relative rounded-xl border border-[#e4dbcc] bg-[#fffefa] p-5 shadow-inner sm:p-8 "+(inkMode?"mt-16":"")} >
<div className="mb-5 border-b-2 border-[#d7b687] pb-2 text-center font-serif text-lg font-bold text-[#243b60]">Meu registro • {date.toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}</div>
<div ref={editor} role="textbox" aria-label="Página de anotações" aria-multiline="true" contentEditable={!inkMode} suppressContentEditableWarning onInput={e=>setPages(p=>({...p,[selected]:safeHtml(e.currentTarget.innerHTML)}))} onPaste={e=>{e.preventDefault();document.execCommand("insertText",false,e.clipboardData.getData("text/plain"));}} className="relative z-10 min-h-[520px] whitespace-pre-wrap break-words font-serif text-[16px] leading-[34px] text-slate-800 outline-none" style={{backgroundImage:"repeating-linear-gradient(transparent, transparent 33px, #e9e1d4 33px, #e9e1d4 34px)"}} data-placeholder="Escreva suas ideias, estudos, reuniões ou registros do dia..."/>
<InkNotebook dateKey={selected} storageKey={key} active={inkMode} embedded/>
</div><p className="mt-3 text-xs text-slate-500">{pageInfo}. Texto e traços da caneta ficam na mesma página. Reconhecimento automático de escrita ainda não está disponível.</p>
</div>:<div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_345px]">
 <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
 <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><button aria-label="Anterior" onClick={()=>move(-1)} className={btn}><ChevronLeft size={17}/></button><button aria-label="Próximo" onClick={()=>move(1)} className={btn}><ChevronRight size={17}/></button><button onClick={()=>setSelected(format(new Date()))} className={btn}>Hoje</button></div><h2 className="text-lg font-bold capitalize text-[#122452]">{view==="mes"?dateTitle(date):date.toLocaleDateString("pt-BR",{day:"2-digit",month:"long",year:"numeric"})}</h2><div className="flex rounded-lg border p-1">{(["mes","semana","dia"] as const).map(v=><button key={v} onClick={()=>setView(v)} className={"rounded-md px-3 py-1.5 text-xs font-bold "+(view===v?"bg-[#122452] text-white":"text-slate-500")}>{v==="mes"?"Mês":v==="semana"?"Semana":"Dia"}</button>)}</div></div>
 {view!=="dia"&&<div className="grid grid-cols-7 gap-1">{["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"].map(n=><div key={n} className="py-2 text-center text-xs font-semibold text-slate-500">{n}</div>)}{shownDays.map(d=>{const keyDate=format(d);const daysEvents=list.filter(x=>x.date===keyDate);return <button key={keyDate} onClick={()=>setSelected(keyDate)} className={"min-h-[86px] rounded-lg border p-1.5 text-left align-top sm:min-h-[100px] "+(keyDate===selected?"border-[#a18357] bg-[#fcf8f0]":d.getMonth()===date.getMonth()?"border-slate-200 hover:bg-slate-50":"border-slate-100 bg-slate-50/60 text-slate-400")}><span className={"inline-flex h-6 w-6 items-center justify-center rounded-full text-xs "+(keyDate===format(new Date())?"bg-[#122452] font-bold text-white":"font-semibold")}>{d.getDate()}</span><div className="mt-1 space-y-1">{daysEvents.slice(0,2).map(x=><div key={x.id} className={"truncate rounded px-1.5 py-1 text-[10px] "+(x.done?"bg-slate-100 text-slate-400 line-through":"bg-[#eee8de] text-[#64513a]")}>{x.time} {x.title}</div>)}{daysEvents.length>2&&<div className="text-[10px] text-slate-500">+{daysEvents.length-2} eventos</div>}</div></button>})}</div>}
 {view==="dia"&&<div className="min-h-[260px] space-y-2">{dayItems.length?dayItems.map(x=><button onClick={()=>loadItem(x)} key={x.id} className="flex w-full items-center gap-3 rounded-lg border p-3 text-left"><Clock size={17} className="text-[#a18357]"/><span className="text-sm font-bold">{x.time}</span><span className={x.done?"line-through text-slate-400":"text-slate-700"}>{x.title}</span></button>):<p className="py-12 text-center text-sm text-slate-500">Sem compromissos neste dia.</p>}</div>}
 </section>
 <aside className="space-y-4"><section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="mb-3 font-bold text-[#122452]">Novo registro — {date.toLocaleDateString("pt-BR")}</h2><form className="space-y-3" onSubmit={save}><label className="block text-xs font-semibold">Compromisso ou tarefa<input className={input+" mt-1"} value={title} onChange={e=>setTitle(e.target.value)} required placeholder="Ex.: Conferir documentação"/></label><div className="grid grid-cols-2 gap-2"><label className="text-xs font-semibold">Data<input type="date" className={input+" mt-1"} value={selected} onChange={e=>setSelected(e.target.value)}/></label><label className="text-xs font-semibold">Horário<input type="time" className={input+" mt-1"} value={time} onChange={e=>setTime(e.target.value)}/></label></div><label className="block text-xs font-semibold">Caderno / categoria<select className={input+" mt-1"} value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label><label className="block text-xs font-semibold">Anotações<textarea className={input+" mt-1 min-h-28"} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Detalhes do compromisso, observações ou registros do dia..."/></label><div className="flex gap-2"><button className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#122452] px-4 py-2.5 text-sm font-bold text-white"><Plus size={17}/>{editing?"Salvar alterações":"Adicionar"}</button>{editing&&<button type="button" className={btn} onClick={()=>{setEditing(null);setTitle("");setNotes("");}}>Cancelar</button>}</div></form>{message&&<p className="mt-3 text-xs text-[#84633b]" role="status">{message}</p>}</section>
 <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="mb-3 flex items-center gap-2 font-bold text-[#122452]"><BookOpen size={17}/> Registros do dia</h2><input className={input+" mb-3"} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar compromissos e anotações"/>{!dayItems.length?<p className="text-sm text-slate-500">Nenhum registro nesta data.</p>:<div className="space-y-2">{dayItems.map(x=><div key={x.id} className="flex items-start gap-2 rounded-lg border p-2"><input type="checkbox" checked={x.done} className="mt-1 size-4 accent-[#a18357]" onChange={e=>setItems(v=>v.map(y=>y.id===x.id?{...y,done:e.target.checked}:y))}/><button onClick={()=>loadItem(x)} className="min-w-0 flex-1 text-left"><span className={"block text-sm font-semibold "+(x.done?"text-slate-400 line-through":"")}>{x.time} · {x.title}</span><span className="text-xs text-[#95734d]">{x.category}</span>{x.notes&&<p className="mt-1 line-clamp-2 text-xs text-slate-500">{x.notes}</p>}</button><button aria-label={"Excluir "+x.title} onClick={()=>{if(confirm("Excluir este registro?"))setItems(v=>v.filter(y=>y.id!==x.id));deleteAgendaSupabase(x.id).catch(()=>{});}} className="p-1 text-red-500"><Trash2 size={16}/></button></div>)}</div>}</section></aside></div>}</div>;
}
