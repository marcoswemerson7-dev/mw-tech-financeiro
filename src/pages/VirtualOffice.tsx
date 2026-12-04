import { useEffect, useState } from "react";
import { useAuth } from "../lib/auth";
const agents = [
 {name:"Diretoria",color:"#eab308",x:100,y:100},
 {name:"Front-end",color:"#38bdf8",x:280,y:100},
 {name:"Back-end",color:"#818cf8",x:460,y:100},
 {name:"Qualidade",color:"#34d399",x:640,y:100},
 {name:"Suporte",color:"#fb923c",x:100,y:300},
 {name:"DevOps",color:"#c084fc",x:280,y:300},
 {name:"Segurança",color:"#f87171",x:460,y:300},
];
const projects=["Gestão Licitações RG/BGR","Gestão Licita Câmara","Frota","Patrimônio","Gestão Comercial","Controladoria","MW TECH CONTROL"];
type Task={id:string;agent:number;project:string;description:string;status:"fila"|"andamento"|"concluida";created:string};
const labels={fila:"Na fila",andamento:"Em andamento manual",concluida:"Concluída manualmente"};
function Office({selected,select,tasks,animate}:{selected:number;select:(i:number)=>void;tasks:Task[];animate:boolean}){
return <svg viewBox="0 0 800 490" className="w-full rounded-xl" role="group" aria-label="Planta do escritório virtual">
<defs><pattern id="mw-office-floor" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="#d4c4ac"/><path d="M0 0H24V24" fill="none" stroke="#bba98f"/></pattern></defs>
<style>{'.mw-avatar-demo{animation:mw-office-bob 1.4s steps(2,end) infinite}.mw-screen-demo{animation:mw-office-screen 2s steps(2,end) infinite}@keyframes mw-office-bob{50%{transform:translateY(-3px)}}@keyframes mw-office-screen{50%{opacity:.55}}@media(prefers-reduced-motion:reduce){.mw-avatar-demo,.mw-screen-demo{animation:none}}'}</style>
<rect width="800" height="490" fill="#0d263b"/><rect x="20" y="40" width="760" height="430" fill="url(#mw-office-floor)"/>
<rect x="20" y="40" width="760" height="25" fill="#45637b"/><text x="400" y="25" fill="#f5c75b" textAnchor="middle" fontSize="15" fontWeight="bold">MW TECH • ESCRITÓRIO CENTRAL</text>
{[40,220,400,580].map(x=><g key={x}><rect x={x} y="48" width="120" height="12" fill="#a9d9e8"/><rect x={x+58} y="48" width="4" height="12" fill="#45637b"/></g>)}
<rect x="20" y="222" width="760" height="42" fill="#a7b9bf"/><path d="M30 243H770" stroke="#e2e8e8" strokeDasharray="10 12"/>
{[200,380,560].map(x=><g key={x}><rect x={x} y="65" width="8" height="143" fill="#71899a"/><rect x={x} y="270" width="8" height="140" fill="#71899a"/></g>)}
{agents.map((a,i)=>{const active=tasks.some(t=>t.agent===i&&t.status==="andamento");return <g key={a.name} transform={'translate('+a.x+' '+a.y+')'} role="button" tabIndex={0} aria-label={a.name} aria-pressed={selected===i} onClick={()=>select(i)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select(i);}}} style={{cursor:"pointer"}}>
<rect x="-67" y="-25" width="150" height="126" rx="5" fill={selected===i?"#f8e7ad":"#e6d9c4"} stroke={selected===i?"#c58b13":"#b7a58c"} strokeWidth="2"/>
<text x="8" y="-9" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#23394a">{a.name}</text>
<rect x="-45" y="36" width="105" height="39" rx="2" fill="#926747"/><rect x="-45" y="32" width="105" height="34" rx="2" fill="#bc9167"/>
<rect x="18" y="10" width="32" height="25" fill="#172b3b"/><rect x="21" y="13" width="26" height="18" fill="#68b6d8" className={animate?"mw-screen-demo":""}/><path d="M24 18H40M24 23H35" stroke="#d4f8ff" strokeWidth="2"/><rect x="31" y="35" width="6" height="7" fill="#354b58"/><rect x="15" y="46" width="37" height="7" fill="#e4e7e9"/>
<g className={animate?"mw-avatar-demo":""} shapeRendering="crispEdges"><rect x="-27" y="17" width="24" height="23" fill="#314657"/><rect x="-24" y="5" width="18" height="18" fill="#e4ad83"/><rect x="-24" y="3" width="18" height="6" fill="#46352e"/><rect x="-21" y="13" width="3" height="3" fill="#24313b"/><rect x="-12" y="13" width="3" height="3" fill="#24313b"/><rect x="-26" y="23" width="22" height="19" fill={a.color}/><rect x="-22" y="42" width="7" height="10" fill="#26384a"/><rect x="-11" y="42" width="7" height="10" fill="#26384a"/></g>
<circle cx="-53" cy="88" r="4" fill={active?"#d97706":"#64748b"}/><text x="-44" y="92" fontSize="10" fill="#334155">{active?"Tarefa manual":"Sem conexão IA"}</text>
</g>})}
<g transform="translate(600 280)"><rect width="155" height="125" rx="4" fill="#b8c8bc"/><text x="77" y="17" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#254336">Reuniões / Café</text><rect x="34" y="42" width="85" height="43" rx="12" fill="#926747"/>{[45,95].map(x=><g key={x}><rect x={x} y="29" width="20" height="10" fill="#425b65"/><rect x={x} y="88" width="20" height="10" fill="#425b65"/></g>)}<rect x="67" y="54" width="19" height="12" fill="#e8edf0"/></g>
<rect x="20" y="428" width="760" height="42" fill="#304e63"/><text x="400" y="453" textAnchor="middle" fill="#e2e8f0" fontSize="12">{animate?"Animação ilustrativa • não representa execução de IA":"Animação pausada • agentes desconectados"}</text>
</svg>}
function Workspace({storageKey}:{storageKey:string}){
const [selected,setSelected]=useState(0),[project,setProject]=useState(projects[0]),[description,setDescription]=useState(""),[animate,setAnimate]=useState(true),[notice,setNotice]=useState("");
const [tasks,setTasks]=useState<Task[]>(()=>{try{const data=JSON.parse(localStorage.getItem(storageKey)||"[]");return Array.isArray(data)?data.filter((t:Task)=>t&&typeof t.id==="string"&&Number.isInteger(t.agent)&&t.agent>=0&&t.agent<agents.length&&typeof t.description==="string"&&projects.includes(t.project)&&Object.hasOwn(labels,t.status)):[];}catch{return [];}});
useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify(tasks));}catch{setNotice("Não foi possível salvar neste navegador.");}},[tasks,storageKey]);
return <section className="space-y-5"><header className="rounded-2xl bg-[#102a43] p-5 text-white"><p className="text-xs font-bold tracking-widest text-amber-300">MW TECH / OPERAÇÕES</p><h1 className="text-2xl font-bold">Escritório Virtual IA</h1><p className="mt-1 text-sm text-slate-200">Ambiente demonstrativo • 0 agentes conectados • tarefas gerenciadas manualmente</p></header>
<div className="grid grid-cols-3 gap-2">{(["fila","andamento","concluida"] as const).map(s=><div key={s} className="rounded-xl border bg-white p-3"><p className="text-xs text-slate-500">{labels[s]}</p><b className="text-2xl">{tasks.filter(t=>t.status===s).length}</b></div>)}</div>
<div className="grid gap-4 xl:grid-cols-[2fr_1fr]"><div className="rounded-2xl bg-[#102a43] p-3 text-white"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><b>Planta do escritório</b><button type="button" className="rounded-lg border border-white/30 px-3 py-2 text-xs" onClick={()=>setAnimate(v=>!v)}>{animate?"Pausar animação":"Animar escritório"}</button></div><Office selected={selected} select={setSelected} tasks={tasks} animate={animate}/></div>
<form className="space-y-3 rounded-2xl border bg-white p-4" onSubmit={e=>{e.preventDefault();if(!description.trim())return;setTasks(old=>[{id:crypto.randomUUID(),agent:selected,project,description:description.trim(),status:"fila",created:new Date().toISOString()},...old]);setDescription("");}}>
<h2 className="font-bold">Distribuir tarefa</h2><label className="block text-sm">Funcionário<select className="mt-1 w-full rounded-lg border p-2" value={selected} onChange={e=>setSelected(Number(e.target.value))}>{agents.map((a,i)=><option key={a.name} value={i}>{a.name}</option>)}</select></label><label className="block text-sm">Sistema<select className="mt-1 w-full rounded-lg border p-2" value={project} onChange={e=>setProject(e.target.value)}>{projects.map(p=><option key={p}>{p}</option>)}</select></label><label className="block text-sm">Descrição<textarea required maxLength={2000} rows={4} className="mt-1 w-full rounded-lg border p-2" value={description} onChange={e=>setDescription(e.target.value)}/></label><button type="submit" className="w-full rounded-lg bg-[#102a43] p-3 font-bold text-white">Cadastrar tarefa</button><p className="text-xs text-slate-500">Salvo neste navegador. Não executa código nem envia ordens a agentes reais.</p></form></div>
<div className="rounded-2xl border bg-white p-4"><h2 className="font-bold">Central de atividades</h2>{notice&&<p role="alert">{notice}</p>}{!tasks.length&&<p className="mt-2 text-sm text-slate-500">Nenhuma tarefa cadastrada.</p>}{tasks.map(t=><article key={t.id} className="mt-3 rounded-xl border p-3"><b>{t.project} · {agents[t.agent].name}</b><p className="whitespace-pre-wrap break-words text-sm">{t.description}</p><div className="mt-2 flex flex-wrap items-center gap-3"><select aria-label="Status manual" className="rounded border p-2 text-sm" value={t.status} onChange={e=>{const status=e.target.value as Task["status"];setTasks(old=>old.map(item=>item.id===t.id?{...item,status}:item));}}>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select><button type="button" className="text-sm text-red-600" onClick={()=>setTasks(old=>old.filter(item=>item.id!==t.id))}>Remover</button></div></article>)}</div></section>;
}
export default function VirtualOffice(){const {session}=useAuth();const key="mw-office-v2:"+ (session?.$id||"demo");return <Workspace key={key} storageKey={key}/>;}
