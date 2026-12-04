import { useState } from "react";
const agents = [
  {name:"Diretoria", role:"Coordenação", color:"#eab308"},
  {name:"Front-end", role:"Interfaces", color:"#38bdf8"},
  {name:"Back-end", role:"Integrações", color:"#818cf8"},
  {name:"Qualidade", role:"Testes", color:"#34d399"},
  {name:"Suporte", role:"Manutenção", color:"#fb923c"},
  {name:"DevOps", role:"Implantação", color:"#c084fc"},
  {name:"Segurança", role:"Auditoria", color:"#f87171"},
];
const projects = ["Gestão Licitações RG/BGR","Gestão Licita Câmara","Frota","Patrimônio","Gestão Comercial","Controladoria","MW TECH CONTROL"];
type Task = {id:string; agent:number; project:string; description:string};
export default function VirtualOffice(){
 const [selected,setSelected]=useState(0);
 const [project,setProject]=useState(projects[0]);
 const [description,setDescription]=useState("");
 const [tasks,setTasks]=useState<Task[]>([]);
 return <section className="space-y-5">
 <header><p className="text-xs font-bold uppercase tracking-widest text-amber-600">MW TECH CONTROL / Laboratório</p><h1 className="text-2xl font-black">Escritório Virtual IA</h1><p className="text-sm text-slate-500">Protótipo interativo • agentes ainda não conectados • tarefas locais nesta sessão.</p></header>
 <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
 <div className="rounded-2xl bg-[#102a43] p-4 text-white">
 <div className="mb-4 flex items-center justify-between"><b>MW TECH HQ</b><span className="text-xs text-amber-300">Modo demonstração</span></div>
 <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
 {agents.map((agent,i)=><button key={agent.name} type="button" aria-pressed={selected===i} onClick={()=>setSelected(i)} className={"rounded-lg border p-2 text-left "+(selected===i?"border-amber-400 bg-white/10":"border-white/15")}>
 <svg viewBox="0 0 120 90" className="w-full" shapeRendering="crispEdges" aria-hidden="true">
 <rect width="120" height="90" fill="#233e55"/>
 {Array.from({length:6},(_,j)=><path key={j} d={"M"+j*20+" 0 V90 M0 "+j*18+" H120"} stroke="#304c63"/>)}
 <rect x="8" y="9" width="10" height="16" fill="#57734b"/><rect x="10" y="25" width="6" height="7" fill="#b77948"/>
 <rect x="23" y="47" width="75" height="18" fill="#b58a62"/><rect x="27" y="65" width="5" height="14" fill="#72553d"/><rect x="89" y="65" width="5" height="14" fill="#72553d"/>
 <rect x="65" y="29" width="25" height="18" fill="#0b1726"/><rect x="68" y="32" width="19" height="12" fill="#60a5fa"/><rect x="75" y="47" width="5" height="5" fill="#94a3b8"/>
 <rect x="39" y="21" width="16" height="15" fill="#e5b18b"/><rect x="39" y="19" width="16" height="5" fill="#392b27"/><rect x="42" y="28" width="2" height="2" fill="#172033"/><rect x="50" y="28" width="2" height="2" fill="#172033"/><rect x="37" y="36" width="20" height="15" fill={agent.color}/><rect x="40" y="51" width="6" height="9" fill="#172033"/><rect x="49" y="51" width="6" height="9" fill="#172033"/>
 <rect x="105" y="8" width="6" height="6" fill="#94a3b8"/>
 </svg><b className="block text-sm">{agent.name}</b><span className="text-xs text-slate-300">{agent.role} · Desconectado</span></button>)}
 </div></div>
 <form className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" onSubmit={e=>{e.preventDefault();if(!description.trim())return;setTasks(old=>[{id:crypto.randomUUID(),agent:selected,project,description:description.trim()},...old]);setDescription("");}}>
 <h2 className="font-bold">Nova tarefa para {agents[selected].name}</h2>
 <label className="block text-sm">Projeto<select className="mt-1 w-full rounded-lg border p-2" value={project} onChange={e=>setProject(e.target.value)}>{projects.map(p=><option key={p}>{p}</option>)}</select></label>
 <label className="block text-sm">Descrição<textarea required maxLength={2000} rows={5} className="mt-1 w-full rounded-lg border p-2" value={description} onChange={e=>setDescription(e.target.value)}/></label>
 <button className="w-full rounded-lg bg-[#102a43] p-3 font-bold text-white" type="submit">Adicionar à fila local</button>
 <p className="text-xs text-slate-500">Nenhum código será executado ou publicado por esta tela.</p>
 </form></div>
 <div className="rounded-2xl border border-slate-200 bg-white p-4"><h2 className="font-bold">Fila de tarefas ({tasks.length})</h2>{tasks.length===0?<p className="mt-2 text-sm text-slate-500">Nenhuma tarefa cadastrada.</p>:tasks.map(t=><article key={t.id} className="mt-3 rounded-lg border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><b>{t.project} · {agents[t.agent].name}</b><span className="text-xs text-amber-700">Aguardando integração</span></div><p className="mt-2 whitespace-pre-wrap break-words text-sm">{t.description}</p><button type="button" className="mt-2 text-xs text-red-600" onClick={()=>setTasks(old=>old.filter(item=>item.id!==t.id))}>Remover tarefa</button></article>)}</div>
 </section>;
}
