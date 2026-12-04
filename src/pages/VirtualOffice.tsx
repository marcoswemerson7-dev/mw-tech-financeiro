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
const pos=[[1,1],[4,1],[7,1],[10,1],[1,5],[4,5],[7,5]];
const p=(x:number,y:number,z=0)=>[350+(x-y)*34,100+(x+y)*17-z];
const points=(v:number[][])=>v.map(a=>p(a[0],a[1],a[2]||0).join(",")).join(" ");
function block(x:number,y:number,w:number,d:number,h:number,top:string,left:string,right:string,z=0){return <g stroke="#172b3b" strokeWidth=".7"><polygon points={points([[x,y,z+h],[x+w,y,z+h],[x+w,y+d,z+h],[x,y+d,z+h]])} fill={top}/><polygon points={points([[x,y+d,z+h],[x+w,y+d,z+h],[x+w,y+d,z],[x,y+d,z]])} fill={left}/><polygon points={points([[x+w,y,z+h],[x+w,y+d,z+h],[x+w,y+d,z],[x+w,y,z]])} fill={right}/></g>}
function plant(x:number,y:number){const [a,b]=p(x,y);return <g transform={'translate('+a+' '+b+')'}><path d="M-9 -14H9L6 0H-6Z" fill="#b7774e"/><path d="M0 -12V-35M0 -20L-12 -30M0 -23L12 -36" stroke="#245d47" strokeWidth="5"/><rect x="-15" y="-35" width="12" height="10" fill="#45956a"/><rect x="5" y="-40" width="12" height="12" fill="#5ca779"/><rect x="-5" y="-45" width="10" height="13" fill="#357e59"/></g>}
return <svg viewBox="0 0 850 500" className="w-full rounded-xl" role="group" aria-label="Escritório isométrico interativo">
<style>{'.mw-walk{animation:mw-walk 8s ease-in-out infinite}.mw-type{animation:mw-type .7s steps(2,end) infinite}@keyframes mw-walk{0%,45%,100%{transform:translate(0,0)}65%,80%{transform:translate(-28px,14px)}}@keyframes mw-type{50%{transform:translateY(-2px)}}@media(prefers-reduced-motion:reduce){.mw-walk,.mw-type{animation:none}}'}</style>
<rect width="850" height="500" fill="#10263a"/><text x="24" y="28" fill="#f5c75b" fontSize="13" fontWeight="bold">MW TECH HQ / ESTÚDIO DE DESENVOLVIMENTO</text>
{block(0,0,13,9,12,"#d9c6aa","#85735e","#a18a70",-12)}
{Array.from({length:117},(_,i)=>{const x=i%13,y=Math.floor(i/13);return <polygon key={i} points={points([[x,y],[x+1,y],[x+1,y+1],[x,y+1]])} fill={y===4?"#8ca3ae":(x+y)%2?"#e0cfb4":"#d7c4a8"} stroke="#b5a48d" strokeWidth=".6"/>})}
{block(0,0,13,.18,65,"#8196a6","#506b80","#344d62")}
{block(0,0,.18,9,65,"#8196a6","#506b80","#344d62")}
{[1,4,7,10].map(x=><g key={x}><polygon points={points([[x,.2,18],[x+2,.2,18],[x+2,.2,53],[x,.2,53]])} fill="#a8d9e8" stroke="#304b61" strokeWidth="3"/><polygon points={points([[x+1,.21,18],[x+1.06,.21,18],[x+1.06,.21,53],[x+1,.21,53]])} fill="#54778c"/></g>)}
{plant(.6,3.5)}{plant(.6,7.7)}{block(.25,2,.45,1.1,40,"#b78e65","#78583d","#92704f")}{block(.3,2.15,.35,.8,3,"#e6d9b6","#a68b65","#b8a17c",26)}
{pos.map(([x,y],i)=>{const a=agents[i];const active=tasks.some(t=>t.agent===i&&t.status==="andamento");const queued=tasks.some(t=>t.agent===i&&t.status==="fila");const [cx,cy]=p(x+.65,y+1.55);return <g key={a.name} role="button" tabIndex={0} aria-label={a.name} aria-pressed={selected===i} onClick={()=>select(i)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select(i)}}} style={{cursor:"pointer"}}>
<polygon points={points([[x-.15,y-.15],[x+2.3,y-.15],[x+2.3,y+2.5],[x-.15,y+2.5]])} fill={selected===i?"#e9c977":"#a8b7bd"} stroke={selected===i?"#f5c75b":"#879ba5"} strokeWidth={selected===i?2:1}/>
{block(x,y,2,.7,22,"#c89c6b","#8d6447","#a87a52")}
{block(x+.9,y+.12,.8,.18,25,"#344b60","#142d40","#203b51",22)}
<polygon points={points([[x+.96,y+.32,27],[x+1.64,y+.32,27],[x+1.64,y+.32,43],[x+.96,y+.32,43]])} fill="#6db6d5"/>
{block(x+.15,y+.15,.25,.25,7,"#e5e7eb","#a6b4c0","#c4ced6",22)}{block(x+1.75,y+.15,.18,.25,5,"#f5c75b","#9b742d","#bc943d",22)}{block(x+.8,y+.4,.7,.2,2,"#e3e9ec","#8799a6","#aab9c3",22)}
{block(x+.3,y+1.1,.7,.7,12,"#3d596d","#203a4c","#2b465a")}
<g transform={'translate('+cx+' '+cy+')'}><g className={animate?(active?"mw-type":"mw-walk"):""} style={{animationDelay:(i*.45)+"s"}}><ellipse cy="2" rx="12" ry="5" fill="#26394b" opacity=".3"/><path d="M-8 -15H8V-1H2V-9H-2V-1H-8Z" fill="#233448"/><path d="M-12 -30H12V-13H8V-9H-8V-13H-12Z" fill={a.color}/><rect x="-12" y="-45" width="24" height="19" rx="3" fill={["#e4ae85","#c88f68","#f1c7a3","#a97050"][i%4]}/><path d="M-3 -26L0 -21L3 -26" fill="#f1f5f9"/><path d="M-10 -22L-15 -13M10 -22L15 -13" stroke={a.color} strokeWidth="6"/><path d="M-8 -1H-1M2 -1H9" stroke="#111827" strokeWidth="4"/><path d="M-13 -46H12V-39H-8V-34H-13Z" fill={i%2?"#674634":"#28323c"}/><rect x="-6" y="-36" width="3" height="3" fill="#263448"/><rect x="5" y="-36" width="3" height="3" fill="#263448"/><path d="M-3 -30H4" stroke="#a66b55"/></g></g>
<g transform={'translate('+cx+' '+(cy-60)+')'}><rect x="-51" y="-17" width="102" height="31" rx="5" fill="#132d42" stroke={selected===i?"#f5c75b":"#57758a"}/><text textAnchor="middle" y="-5" fontSize="11" fontWeight="bold" fill="#fff">{a.name}</text><text textAnchor="middle" y="8" fontSize="9" fill={active?"#f5c75b":"#b6c8d6"}>{active?"Em atividade manual":queued?"Na fila local":"Aguardando conexão"}</text></g>
</g>})}
{block(10,5,2.5,2.5,1,"#a8c2b4","#708d80","#819c8e")}
{block(10,5,2.4,.55,19,"#577e86","#365c67","#456d76")}
{block(10,5,.55,2,19,"#577e86","#365c67","#456d76")}
{block(11,6,1.1,.8,15,"#c89c6b","#8d6447","#a87a52")}
{plant(12.5,7.5)}{block(11.3,6.1,.25,.25,3,"#f1f5f9","#aab8c4","#cbd5e1",15)}{block(11.7,6.2,.25,.2,2,"#f5c75b","#9b742d","#bc943d",15)}
<text x="24" y="480" fill="#a8c3d5" fontSize="12">Movimentos ilustrativos • Nenhum agente conectado ao Codex</text>
</svg>}
function Workspace({storageKey}:{storageKey:string}){
const [expanded,setExpanded]=useState(false),[commands,setCommands]=useState(true);
useEffect(()=>{if(!expanded)return;const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setExpanded(false)};window.addEventListener("keydown",close);return ()=>window.removeEventListener("keydown",close)},[expanded]);
const [selected,setSelected]=useState(0),[project,setProject]=useState(projects[0]),[description,setDescription]=useState(""),[animate,setAnimate]=useState(true),[notice,setNotice]=useState("");
const [tasks,setTasks]=useState<Task[]>(()=>{try{const data=JSON.parse(localStorage.getItem(storageKey)||"[]");return Array.isArray(data)?data.filter((t:Task)=>t&&typeof t.id==="string"&&Number.isInteger(t.agent)&&t.agent>=0&&t.agent<agents.length&&typeof t.description==="string"&&projects.includes(t.project)&&Object.prototype.hasOwnProperty.call(labels,t.status)):[];}catch{return [];}});
useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify(tasks));}catch{setNotice("Não foi possível salvar neste navegador.");}},[tasks,storageKey]);
return <section className="space-y-5"><header className="rounded-2xl bg-[#102a43] p-5 text-white"><p className="text-xs font-bold tracking-widest text-amber-300">MW TECH / OPERAÇÕES</p><h1 className="text-2xl font-bold">Escritório Virtual IA</h1><p className="mt-1 text-sm text-slate-200">Ambiente demonstrativo • 0 agentes conectados • tarefas gerenciadas manualmente</p></header>
<div className="grid grid-cols-3 gap-2">{(["fila","andamento","concluida"] as const).map(s=><div key={s} className="rounded-xl border bg-white p-3"><p className="text-xs text-slate-500">{labels[s]}</p><b className="text-2xl">{tasks.filter(t=>t.status===s).length}</b></div>)}</div>
<div className={commands?"grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]":"grid gap-4"}><div className={expanded?"fixed inset-0 z-[100] overflow-auto bg-[#102a43] p-4 text-white":"rounded-2xl bg-[#102a43] p-3 text-white"}><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><b>MW TECH HQ</b><div className="flex flex-wrap gap-2"><button type="button" className="rounded-lg border border-white/30 px-3 py-2 text-xs" onClick={()=>setExpanded(v=>!v)}>{expanded?"Sair da tela cheia":"Tela cheia"}</button><button type="button" className="rounded-lg border border-white/30 px-3 py-2 text-xs" onClick={()=>{setCommands(v=>!v);setExpanded(false)}}>{commands?"Recolher comandos":"Abrir comandos"}</button><button type="button" className="rounded-lg border border-white/30 px-3 py-2 text-xs" onClick={()=>setAnimate(v=>!v)}>{animate?"Pausar animação":"Animar escritório"}</button></div></div><Office selected={selected} select={setSelected} tasks={tasks} animate={animate}/><div className="mt-3 flex flex-wrap gap-2">{agents.map((a,i)=><button type="button" key={a.name} onClick={()=>{setSelected(i);setCommands(true)}} aria-pressed={selected===i} className={"rounded-lg border px-2 py-1 text-xs "+(selected===i?"border-amber-300 text-amber-300":"border-white/20")}>{a.name}</button>)}</div></div>
<form hidden={!commands} className="space-y-3 rounded-2xl border bg-white p-4" onSubmit={e=>{e.preventDefault();if(!description.trim())return;setTasks(old=>[{id:crypto.randomUUID(),agent:selected,project,description:description.trim(),status:"fila",created:new Date().toISOString()},...old]);setDescription("");}}>
<h2 className="font-bold">Central de comandos</h2><div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Codex desconectado. Comandos ficam na fila local até a integração do executor.</div><label className="block text-sm">Funcionário<select className="mt-1 w-full rounded-lg border p-2" value={selected} onChange={e=>setSelected(Number(e.target.value))}>{agents.map((a,i)=><option key={a.name} value={i}>{a.name}</option>)}</select></label><label className="block text-sm">Sistema<select className="mt-1 w-full rounded-lg border p-2" value={project} onChange={e=>setProject(e.target.value)}>{projects.map(p=><option key={p}>{p}</option>)}</select></label><label className="block text-sm">Descrição<textarea required maxLength={2000} rows={4} className="mt-1 w-full rounded-lg border p-2" value={description} onChange={e=>setDescription(e.target.value)}/></label><button type="submit" className="w-full rounded-lg bg-[#102a43] p-3 font-bold text-white">Cadastrar tarefa</button><p className="text-xs text-slate-500">Salvo neste navegador. Não executa código nem envia ordens a agentes reais.</p></form></div>
<div className="rounded-2xl border bg-white p-4"><h2 className="font-bold">Central de atividades</h2>{notice&&<p role="alert">{notice}</p>}{!tasks.length&&<p className="mt-2 text-sm text-slate-500">Nenhuma tarefa cadastrada.</p>}{tasks.map(t=><article key={t.id} className="mt-3 rounded-xl border p-3"><b>{t.project} · {agents[t.agent].name}</b><p className="whitespace-pre-wrap break-words text-sm">{t.description}</p><div className="mt-2 flex flex-wrap items-center gap-3"><select aria-label="Status manual" className="rounded border p-2 text-sm" value={t.status} onChange={e=>{const status=e.target.value as Task["status"];setTasks(old=>old.map(item=>item.id===t.id?{...item,status}:item));}}>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select><button type="button" className="text-sm text-red-600" onClick={()=>setTasks(old=>old.filter(item=>item.id!==t.id))}>Remover</button></div></article>)}</div></section>;
}
export default function VirtualOffice(){
 const {session}=useAuth();
 const [legacy,setLegacy]=useState(false);
 const [expanded,setExpanded]=useState(false);
 const [reload,setReload]=useState(0);
 const url="https://79.176.23.157/";
 useEffect(()=>{if(!expanded)return;const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setExpanded(false)};window.addEventListener("keydown",close);return ()=>window.removeEventListener("keydown",close)},[expanded]);
 if(!session || session.$id==="demo")return <p className="p-4">Entre com sua conta para acessar o escritório.</p>;
 return <section className="space-y-3">
 <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#102a43] p-4 text-white"><div><p className="text-xs font-bold tracking-widest text-amber-300">MW TECH SISTEMAS</p><h1 className="text-xl font-bold">Escritório Virtual IA</h1><p className="text-sm text-slate-200">Habblaud • VPS dedicada • login próprio</p></div><button className="rounded-lg border border-white/30 px-3 py-2 text-sm" onClick={()=>setLegacy(v=>!v)}>{legacy?"Voltar ao escritório real":"Consultar tarefas locais antigas"}</button></header>
 {legacy?<Workspace key={"mw-office-v2:"+session.$id} storageKey={"mw-office-v2:"+session.$id}/>:<div className={expanded?"fixed inset-0 z-[100] flex flex-col bg-[#102a43] p-2 text-white":"overflow-hidden rounded-xl border bg-[#102a43] text-white"}>
 <div className="flex flex-wrap items-center gap-2 p-2"><button className="rounded-lg border border-white/30 px-3 py-2 text-xs" onClick={()=>setReload(v=>v+1)}>Recarregar</button><button className="rounded-lg border border-white/30 px-3 py-2 text-xs" onClick={()=>setExpanded(v=>!v)}>{expanded?"Sair da tela cheia":"Tela cheia"}</button><a className="rounded-lg border border-white/30 px-3 py-2 text-xs" href={url}>Abrir nesta mesma aba</a></div>
 <iframe key={reload} src={url} title="Habblaud — Escritório MW TECH" referrerPolicy="no-referrer" className={expanded?"min-h-0 w-full flex-1 border-0":"h-[75dvh] min-h-[420px] w-full border-0"}/>
 <p className="p-2 text-xs text-slate-200">Se o navegador bloquear a incorporação ou o login, use Abrir nesta mesma aba. O acesso continua protegido pela autenticação do Habblaud.</p>
 </div>}</section>;
}
