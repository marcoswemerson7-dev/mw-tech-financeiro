import { useEffect, useMemo, useState } from "react";
import { Building2, ExternalLink, Globe2, ImagePlus, Pencil, Plus, Server, Trash2, X, Landmark, Truck, FolderKanban, FileCheck2, ShieldCheck, Search, LayoutGrid, List, Github, Database, Triangle, FolderOpen, CheckCircle2, Clock3, PauseCircle, CircleDashed, Layers, ChevronDown, RefreshCw } from "lucide-react";
import { ActionButton, Empty, PageHeader, Toast } from "../components/UI";
import { account } from "../lib/appwrite";
import { deleteManagedSystem, getManagedSystems, getManagedSystemsCached, saveManagedSystem, type ManagedSystem, uploadSystemLogo } from "../services/managedSystems";

// Catálogo visual de implantação: não cria registros no Appwrite nem inventa URLs.
// Registros efetivamente cadastrados substituem estes rascunhos por chave estável.
const CATALOG: Array<Partial<ManagedSystem> & { catalogKey: string }> = [
  {catalogKey:"nexo",orgao:"MW TECH SISTEMAS LTDA",tipo_orgao:"Empresa",sistema:"Gestão Nexo",monitoring_key:"nexo",ambiente:"Produção",status:"implantacao",infraestrutura:"Vercel + Supabase"},
  {catalogKey:"rg",orgao:"Prefeitura Municipal de Ribeiro Gonçalves - PI",tipo_orgao:"Prefeitura",sistema:"Gestão Licita RG",monitoring_key:"rg",ambiente:"Produção",status:"implantacao",infraestrutura:"Vercel + Supabase"},
  {catalogKey:"bg",orgao:"Prefeitura Municipal de Baixa Grande do Ribeiro - PI",tipo_orgao:"Prefeitura",sistema:"Gestão Licita BG",monitoring_key:"bg",ambiente:"Produção",status:"implantacao",infraestrutura:"Vercel + Supabase"},
  {catalogKey:"camara_licita",github_url:"https://github.com/marcoswemerson7-dev/gestao-licita-camara-mwtech",orgao:"Câmara Municipal de Ribeiro Gonçalves - PI",tipo_orgao:"Câmara",sistema:"Gestão Licita Câmara RG",monitoring_key:"camara_licita",ambiente:"Produção",status:"implantacao",infraestrutura:"Vercel + Supabase + Cloudflare R2",supabase_url:"https://supabase.com/dashboard/project/qnitcxoekxkwyqoirdka"},
  {catalogKey:"camara_frota",github_url:"https://github.com/marcoswemerson7-dev/frotagov-mwtech",orgao:"Câmara Municipal de Ribeiro Gonçalves - PI",tipo_orgao:"Câmara",sistema:"Gestão Frota Câmara RG",monitoring_key:"camara_frota",ambiente:"Produção",status:"implantacao",infraestrutura:"Vercel + Supabase",supabase_url:"https://uydappvzmdpkkyxslrye.supabase.co"},
  {catalogKey:"camara_patrimonio",github_url:"https://github.com/marcoswemerson7-dev/patrimonio_mwtech",orgao:"Câmara Municipal de Ribeiro Gonçalves - PI",tipo_orgao:"Câmara",sistema:"MW TECH Patrimônio — Câmara RG",monitoring_key:"camara_patrimonio",ambiente:"Produção",status:"implantacao",infraestrutura:"Vercel + Supabase + Google Drive",supabase_url:"https://supabase.com/dashboard/project/ybljkroautoqzmifrkbi"},
  {catalogKey:"rg_controladoria",github_url:"https://github.com/marcoswemerson7-dev/mw-tech-controladoria",orgao:"Prefeitura Municipal de Ribeiro Gonçalves - PI",tipo_orgao:"Prefeitura",sistema:"Controladoria Digital RG",monitoring_key:"rg_controladoria",ambiente:"Produção",status:"implantacao",infraestrutura:"Vercel + Supabase"},
];
const normalized = (value?: string) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
function systemKey(item: Partial<ManagedSystem>) {
  const key = normalized(item.monitoring_key);
  if (key) return key;
  const title = normalized(item.sistema);
  const org = normalized(item.orgao);
  if (title.includes("nexo")) return "nexo";
  if (title.includes("patrimonio")) return "camara_patrimonio";
  if (title.includes("frota")) return "camara_frota";
  if (title.includes("controladoria")) return "rg_controladoria";
  if (title.includes("licita") && (org.includes("camara") || title.includes("camara"))) return "camara_licita";
  if (title.includes("licita") && (org.includes("baixa grande") || title.includes("bg"))) return "bg";
  if (title.includes("licita") && (org.includes("ribeiro") || title.includes("rg"))) return "rg";
  return normalized(item.orgao) + ":" + title;
}
function systemIcon(item: Partial<ManagedSystem>) {
  const title = normalized(item.sistema);
  if (title.includes("frota")) return Truck;
  if (title.includes("patrimonio")) return Landmark;
  if (title.includes("controladoria")) return ShieldCheck;
  if (title.includes("licita")) return FileCheck2;
  return FolderKanban;
}

type OrgTone = { dot: string; soft: string; text: string; ring: string };
function orgTone(item: Partial<ManagedSystem>): OrgTone {
  const org = normalized(`${item.orgao || ""} ${item.tipo_orgao || ""}`);
  if (org.includes("baixa grande")) return { dot: "bg-emerald-500", soft: "bg-emerald-50", text: "text-emerald-700", ring: "ring-emerald-100" };
  if (org.includes("camara")) return { dot: "bg-violet-500", soft: "bg-violet-50", text: "text-violet-700", ring: "ring-violet-100" };
  if (org.includes("ribeiro goncalves")) return { dot: "bg-sky-500", soft: "bg-sky-50", text: "text-sky-700", ring: "ring-sky-100" };
  return { dot: "bg-amber-500", soft: "bg-amber-50", text: "text-amber-700", ring: "ring-amber-100" };
}

const COMPLETENESS_FIELDS: Array<keyof ManagedSystem> = ["dominio_url", "acesso_url", "logo_url", "infraestrutura", "github_url", "supabase_url", "supabase_project", "supabase_email", "vercel_url", "monitoring_key", "vercel_email", "drive_url", "drive_email"];
function completeness(item: Partial<ManagedSystem>) {
  const filled = COMPLETENESS_FIELDS.filter((key) => String(item[key] || "").trim()).length;
  return Math.round((filled / COMPLETENESS_FIELDS.length) * 100);
}

type InfraInventory = {
  accounts: {email:string;platform:string;login_method:string|null}[];
  organizations: {org_key:string;name:string;plan:string|null}[];
  projects: {project_key:string;provider_ref:string|null;org_key:string;name:string;region:string;status:string;system_name:string|null;organ_name:string|null;dashboard_url:string|null}[];
  links: {email:string;project_key:string;relationship_status:string;notes:string|null}[];
};
// Produção READY e domínios verificados na Vercel em 15/12/2026. Não equivale a teste funcional.
const VERIFIED_DEPLOYMENTS: Record<string,string[]> = {"rg":["www.gestaolicitarg.com.br","gestao-licitacoes-pmrg","gestao-licitacoes-mwtech","ativo"],"bg":["www.gestaolicitabrg.com.br","gestao-licitacoes-pmbgr","gestao-licitacoes-mwtech","ativo"],"camara_licita":["camara-rg.gestaolicitacoes.com.br","gestao-licita-camara-mwtech","gestao-licita-camara-mwtech","ativo"],"camara_frota":["frota-camara-rg.mwtechsistemas.com.br","frotagov-mwtech","frotagov-mwtech","ativo"],"camara_patrimonio":["patrimonio-camara-rg.mwtechsistemas.com.br","patrimonio_mwtech","patrimonio_mwtech","ativo"],"rg_controladoria":["mw-tech-controladoria.vercel.app","mw-tech-controladoria","mw-tech-controladoria","suspenso"],"nexo":["nexo.mwtechsistemas.com.br","gestao-nexo-mwtech","gestao-nexo-mwtech","implantacao"]};
function mergeDeployment(item:ManagedSystem):ManagedSystem {
 const v=VERIFIED_DEPLOYMENTS[systemKey(item)]; if(!v)return item;
 const [domain,project,repo,status]=v;
 const infra=item.infraestrutura||"Vercel";
 return {...item,dominio_url:item.dominio_url||"https://"+domain,acesso_url:item.acesso_url||"https://"+domain,github_url:item.github_url||"https://github.com/marcoswemerson7-dev/"+repo,vercel_url:item.vercel_url||"https://vercel.com/marcos-wemerson-s-projects/"+project,infraestrutura:infra.includes("Supabase")?infra:infra+" + Supabase",status:item.status==="inativo"||item.status==="suspenso"?item.status:status};
}
const INFRA_SYSTEM_KEYS: Record<string,string> = {rg:"licita-rg",bg:"licita-bg",camara_licita:"camara-licita",camara_frota:"frota-camara",camara_patrimonio:"camara-patrimonio",nexo:"nexo"};
function mergeInfra(item:ManagedSystem, inventory:InfraInventory|null):ManagedSystem {
  if(!inventory)return item;
  const ref = item.supabase_url?.match(/(?:project\/|https?:\/\/)([a-z0-9]{20})(?:[./]|$)/i)?.[1];
  const p=inventory.projects.find(p=>p.provider_ref && p.provider_ref===ref) || inventory.projects.find(p=>p.project_key===INFRA_SYSTEM_KEYS[systemKey(item)]);
  if(!p)return item;
  const emails=inventory.links.filter(l=>l.project_key===p.project_key&&l.relationship_status==="informado").map(l=>l.email);
  return {...item,supabase_project:item.supabase_project||p.name,supabase_url:item.supabase_url||p.dashboard_url||"",supabase_email:item.supabase_email||emails[0]||""};
}
function InfraStatus({status}:{status:string}){
 const map:Record<string,[string,string]>={ativo:["Ativo","bg-emerald-50 text-emerald-700 ring-emerald-200"],pausado:["Pausado","bg-slate-100 text-slate-600 ring-slate-200"]};
 const [label,cls]=map[status]||["A confirmar","bg-amber-50 text-amber-700 ring-amber-200"];
 return <span className={`sys-status inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-semibold ring-1 ring-inset ${cls}`}><i className={`size-1.5 rounded-full ${status==="ativo"?"bg-emerald-500":status==="pausado"?"bg-slate-400":"bg-amber-500"}`}/>{label}</span>;
}
function InfraPanel({inventory,error,loading,refresh}:{inventory:InfraInventory|null;error:string;loading:boolean;refresh:()=>void}){
 const [search,setSearch]=useState("");
 const [filter,setFilter]=useState("");
 const [open,setOpen]=useState(()=>localStorage.getItem("mw-control:infra-open")==="1");
 const toggle=()=>setOpen(v=>{localStorage.setItem("mw-control:infra-open",v?"0":"1");return !v;});
 const total=inventory?.projects.length||0;
 const ativos=inventory?.projects.filter(p=>p.status==="ativo").length||0;
 const pausados=inventory?.projects.filter(p=>p.status==="pausado").length||0;
 return <section className="overflow-hidden rounded-xl border border-slate-200 bg-white mw-dark-card shadow-sm">
  <div className="flex flex-wrap items-center gap-3 px-4 py-3.5">
   <button type="button" onClick={toggle} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-3 text-left">
    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100"><Database size={18}/></span>
    <span className="min-w-0">
     <span className="block text-[15px] font-bold text-slate-900">Contas e projetos Supabase</span>
     <span className="block text-[12.5px] text-slate-500">{loading?"Carregando inventário…":error?"Inventário indisponível":inventory?`${inventory.accounts.length} contas · ${total} projetos · ${ativos} ativos · ${pausados} pausados`:"Inventário administrativo"}</span>
    </span>
    <ChevronDown size={18} className={`ml-auto shrink-0 text-slate-400 transition-transform ${open?"rotate-180":""}`}/>
   </button>
   {open&&<button type="button" onClick={refresh} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw size={14}/> Atualizar</button>}
  </div>
  {open&&<div className="space-y-4 border-t border-slate-200 p-4">
  {loading?<p className="text-sm text-slate-500">Carregando inventário…</p>:error?<p role="alert" className="text-sm text-amber-700">{error}</p>:inventory&&<>
  <div className="flex flex-wrap gap-2">
   <label className="relative min-w-[240px] flex-1"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input type="search" aria-label="Pesquisar inventário" className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-[13px] outline-none focus:border-[#c2703d]" placeholder="Pesquisar projeto, organização ou e-mail" value={search} onChange={e=>setSearch(e.target.value)}/></label>
   <select aria-label="Filtrar situação" className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-medium outline-none" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Todas as situações</option><option value="ativo">Ativos</option><option value="pausado">Pausados</option><option value="sem_indicacao_de_pausa">A confirmar</option></select>
  </div>
  <div className="overflow-x-auto rounded-lg border border-slate-200">
  <table className="w-full min-w-[820px] table-fixed text-left text-[13px]">
   <colgroup><col className="w-[38%]"/><col className="w-[20%]"/><col className="w-[12%]"/><col className="w-[13%]"/><col className="w-[17%]"/></colgroup>
   <thead className="sys-thead bg-slate-50 text-[11.5px] font-semibold uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2.5">Projeto / sistema</th><th className="px-4 py-2.5">Organização</th><th className="px-4 py-2.5">Região</th><th className="px-4 py-2.5">Situação</th><th className="px-4 py-2.5 text-right">Acesso</th></tr></thead>
   {inventory.accounts.map(a=>{
   const links=inventory.links.filter(l=>l.email===a.email);
   const projects=inventory.projects.filter(p=>links.some(l=>l.project_key===p.project_key)&&(!filter||p.status===filter)&&normalized([p.name,p.system_name,p.organ_name,a.email,inventory.organizations.find(o=>o.org_key===p.org_key)?.name].join(" ")).includes(normalized(search)));
   if(!projects.length)return null;
   return <tbody key={a.email} className="divide-y divide-slate-100 border-t border-slate-200">
    <tr className="bg-slate-50/60 mw-dark-inner"><td colSpan={5} className="px-4 py-2"><span className="flex items-center gap-2"><span className="grid size-6 place-items-center rounded-full bg-[#10243a] text-[11px] font-bold uppercase text-white">{a.email.charAt(0)}</span><b className="truncate text-[13px] text-slate-900">{a.email}</b><span className="text-[12px] text-slate-500">· {projects.length} projeto{projects.length===1?"":"s"}</span></span></td></tr>
    {projects.map(p=>{const org=inventory.organizations.find(o=>o.org_key===p.org_key);const l=links.find(l=>l.project_key===p.project_key);return <tr key={p.project_key} className="align-middle hover:bg-slate-50/70">
     <td className="px-4 py-3"><div className="flex items-center gap-2"><b className="truncate text-slate-900">{p.name}</b>{l?.relationship_status==="a_confirmar"&&<span title="Vínculo entre a conta e o projeto ainda não confirmado" className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-200">vínculo a confirmar</span>}</div><div className="truncate text-[12.5px] text-slate-500">{[p.system_name,p.organ_name].filter(Boolean).join(" · ")||"—"}</div></td>
     <td className="px-4 py-3"><div className="truncate">{org?.name||"—"}</div><div className="text-[12px] text-slate-500">Plano {org?.plan||"a confirmar"}</div></td>
     <td className="px-4 py-3"><code className="rounded bg-slate-100 px-1.5 py-0.5 text-[12px] text-slate-600">{p.region}</code></td>
     <td className="px-4 py-3"><InfraStatus status={p.status}/></td>
     <td className="px-4 py-3 text-right">{p.dashboard_url?<a className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[12.5px] font-semibold text-slate-800 hover:border-slate-300 hover:bg-slate-50" href={p.dashboard_url} target="_blank" rel="noreferrer">Abrir painel <ExternalLink size={13}/></a>:<span className="text-[12.5px] text-slate-400">Ref. pendente</span>}</td>
    </tr>})}
   </tbody>
  })}
  </table></div>
  </>}
  </div>}
 </section>
}

export default function Systems() {
  const [inventory,setInventory]=useState<InfraInventory|null>(null);
  const [infraError,setInfraError]=useState("");
  const [infraLoading,setInfraLoading]=useState(true);
  const [infraVersion,setInfraVersion]=useState(0);
  useEffect(()=>{
   let active=true;
   setInfraLoading(true);setInfraError("");
   (async()=>{
    const base=String(import.meta.env.VITE_MW_SUPABASE_URL||"").replace(/\/$/,"");
    if(!base)throw new Error("Supabase do Control não configurado.");
    const {jwt}=await account.createJWT();
    const r=await fetch(base+"/functions/v1/mw-infra-inventory",{method:"POST",headers:{"Content-Type":"application/json","X-Appwrite-JWT":jwt},body:"{}",cache:"no-store"});
    const data=await r.json();
    if(!r.ok)throw new Error(data.error||"Falha no inventário.");
    if(active)setInventory(data as InfraInventory);
   })().catch(e=>{if(active){setInventory(null);setInfraError(String(e.message||"Inventário indisponível."));}}).finally(()=>{if(active)setInfraLoading(false);});
   return()=>{active=false;};
  },[infraVersion]);
  const cachedRows = getManagedSystemsCached();
  const [rows, setRows] = useState<ManagedSystem[]>(cachedRows || []);
  const [loading, setLoading] = useState(!cachedRows);
  const [edit, setEdit] = useState<Partial<ManagedSystem> | null>(null);
  const [query, setQuery] = useState("");
  const [environment, setEnvironment] = useState("");
  const [status, setStatus] = useState("");
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyRow, setBusyRow] = useState("");
  const [view, setView] = useState<"cards" | "list">(() => (localStorage.getItem("mw-control:systems-view") === "list" ? "list" : "cards"));
  useEffect(() => { try { localStorage.setItem("mw-control:systems-view", view); } catch { /* opcional */ } }, [view]);

  useEffect(() => {
    let active = true;
    getManagedSystems()
      .then((data) => { if (active) setRows(data); })
      .catch((e) => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const catalogRows = useMemo(() => {
    const existing = new Set(rows.map(systemKey));
    const missing = CATALOG.filter(item => !existing.has(item.catalogKey)).map(item => ({
      ...item, id: "catalog:" + item.catalogKey, created_at: "", updated_at: "",
    } as ManagedSystem));
    return [...rows, ...missing].map(item=>mergeDeployment(mergeInfra(item,inventory))).sort((a,b) => a.tipo_orgao.localeCompare(b.tipo_orgao,"pt-BR") || a.orgao.localeCompare(b.orgao,"pt-BR") || a.sistema.localeCompare(b.sistema,"pt-BR"));
  }, [rows, inventory]);
  const visible = useMemo(() => catalogRows.filter((item) =>
    (!environment || item.ambiente === environment) &&
    (!status || item.status === status) &&
    normalized(Object.values(item).join(" ")).includes(normalized(query)),
  ), [catalogRows, environment, query, status]);
  const stats = useMemo(() => ({
    total: catalogRows.length,
    ativos: catalogRows.filter((x) => x.status === "ativo").length,
    implantacao: catalogRows.filter((x) => x.status === "implantacao").length,
    orgaos: new Set(catalogRows.map((x) => x.orgao)).size,
  }), [catalogRows]);
  const groups = useMemo(() => {
    const result = new Map<string,ManagedSystem[]>();
    for (const item of visible) {
      const name = item.orgao || "Órgão não informado";
      result.set(name,[...(result.get(name) || []),item]);
    }
    return [...result.entries()];
  },[visible]);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      const form = e.currentTarget;
      const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
      const file = (form.elements.namedItem("logo") as HTMLInputElement).files?.[0];
      if (file) {
        values.logo_url = await uploadSystemLogo(file);
      }
      // Nunca substituir brasão ou logomarca oficial por favicon de outro domínio.
      const saved = await saveManagedSystem({ ...edit, id: edit?.id?.startsWith("catalog:") ? undefined : edit?.id, ...values });
      setRows((current) => edit?.id && !edit.id.startsWith("catalog:") ? current.map((x) => x.id === edit.id ? saved : x) : [...current, saved]);
      setEdit(null); setToast("Sistema salvo com sucesso."); setTimeout(() => setToast(""), 2500);
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!confirm("Excluir este sistema da central?")) return;
    setError(""); setBusyRow(id);
    try {
      await deleteManagedSystem(id);
      setRows((x) => x.filter((row) => row.id !== id));
      setToast("Sistema excluído com sucesso."); setTimeout(() => setToast(""), 2500);
    } catch (e: any) {
      setError(e.message || "Não foi possível excluir o sistema.");
    } finally {
      setBusyRow("");
    }
  }

  const openNew = () => setEdit({ tipo_orgao: "Prefeitura", sistema: "Gestão Licita", ambiente: "Produção", status: "ativo" });
  const statusFilters: Array<[string, string]> = [["", "Todos"], ["ativo", "Ativos"], ["implantacao", "Em implantação"], ["suspenso", "Suspensos"], ["inativo", "Inativos"]];

  return <div className="space-y-6">
    <Toast message={toast} />
    <PageHeader title="Sistemas e órgãos" subtitle="Central de domínios, projetos, ambientes e acessos dos clientes da MW TECH."
      actions={<ActionButton onClick={openNew}><Plus size={18}/>Adicionar sistema</ActionButton>} />

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Stat icon={<Layers size={18}/>} label="Sistemas cadastrados" value={stats.total} tone="bg-slate-100 text-[#224466]" />
      <Stat icon={<CheckCircle2 size={18}/>} label="Em produção (ativos)" value={stats.ativos} tone="bg-emerald-50 text-emerald-700" />
      <Stat icon={<Clock3 size={18}/>} label="Em implantação" value={stats.implantacao} tone="bg-amber-50 text-amber-700" />
      <Stat icon={<Building2 size={18}/>} label="Órgãos atendidos" value={stats.orgaos} tone="bg-sky-50 text-sky-700" />
    </div>

    <div className="sys-toolbar flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <label className="relative min-w-[240px] flex-1">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar órgão, sistema, domínio ou e-mail" aria-label="Buscar" className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-[13px] outline-none focus:border-mw-accent" />
      </label>
      <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label="Filtrar por status">
        {statusFilters.map(([value, label]) => <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}
          className={`h-8 rounded-md px-3 text-[12px] font-semibold transition ${status === value ? "bg-white text-[#10243a] shadow-sm" : "text-slate-600 hover:text-[#10243a]"}`}>{label}</button>)}
      </div>
      <select value={environment} onChange={(e) => setEnvironment(e.target.value)} aria-label="Ambiente" className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-medium outline-none focus:border-mw-accent">
        <option value="">Todos os ambientes</option><option>Produção</option><option>Homologação</option><option>Teste</option>
      </select>
      <div className="flex rounded-lg border border-slate-300 p-0.5" role="group" aria-label="Modo de visualização">
        <button type="button" aria-pressed={view === "cards"} onClick={() => setView("cards")} title="Cartões" className={`grid size-8 place-items-center rounded-md ${view === "cards" ? "bg-[#10243a] text-white" : "text-slate-500 hover:bg-slate-100"}`}><LayoutGrid size={16}/></button>
        <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")} title="Lista" className={`grid size-8 place-items-center rounded-md ${view === "list" ? "bg-[#10243a] text-white" : "text-slate-500 hover:bg-slate-100"}`}><List size={16}/></button>
      </div>
    </div>

    {error && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{error === "Função administrativa não configurada." ? "Cadastro de sistemas em modo leitura: a função administrativa do Appwrite ainda não foi configurada." : error}</p>}
    {loading ? <SystemsSkeleton /> : !visible.length ? <Empty/> : view === "list" ? <SystemsTable rows={visible} onEdit={setEdit} onRemove={remove} busyRow={busyRow} /> : <div className="space-y-8">{groups.map(([orgao, systems]) => {
      const tone = orgTone(systems[0]);
      return <section key={orgao} className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className={`grid size-9 place-items-center rounded-lg ring-1 ${tone.soft} ${tone.text} ${tone.ring}`}><Building2 size={18}/></span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[15px] font-bold text-[#0f1c2c]">{orgao}</h2>
            <p className="text-[12px] text-slate-500">{systems[0]?.tipo_orgao || "Órgão"} · {systems.length} sistema{systems.length === 1 ? "" : "s"}</p>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">{systems.map((item) => <SystemCard key={item.id} item={item} onEdit={() => setEdit(item)} onRemove={() => remove(item.id)} busy={busyRow === item.id} />)}</div>
      </section>;
    })}</div>}

    <InfraPanel inventory={inventory} error={infraError} loading={infraLoading} refresh={()=>setInfraVersion(v=>v+1)}/>
    {edit && <Modal title={edit.id && !edit.id.startsWith("catalog:") ? "Editar sistema" : "Completar cadastro do sistema"} close={() => setEdit(null)}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <Field label="Órgão" wide><input name="orgao" required defaultValue={edit.orgao || ""} className="input"/></Field>
        <Field label="Tipo de órgão"><select name="tipo_orgao" defaultValue={edit.tipo_orgao || "Prefeitura"} className="input"><option>Prefeitura</option><option>Câmara</option><option>Empresa</option><option>Outro órgão</option></select></Field>
        <Field label="Sistema"><input name="sistema" required defaultValue={edit.sistema || "Gestão Licita"} className="input"/></Field>
        <Field label="Domínio"><input name="dominio_url" placeholder="https://..." defaultValue={edit.dominio_url || ""} className="input"/></Field>
        <Field label="Infraestrutura"><select name="infraestrutura" defaultValue={edit.infraestrutura || (edit.vercel_url ? "Vercel" : "VPS")} className="input"><option>Vercel + Supabase</option><option>Vercel + Supabase + Google Drive</option><option>Vercel + Supabase + Cloudflare R2</option><option>Vercel</option><option>VPS</option><option>Servidor dedicado</option><option>Local</option><option>Outro</option></select></Field>
        <Field label="Provedor / datacenter"><input name="provedor" placeholder="Ex.: Hostinger, Contabo, Oracle Cloud..." defaultValue={edit.provedor || ""} className="input"/></Field>
        <Field label="Servidor / IP"><input name="servidor_endereco" placeholder="Ex.: 192.0.2.10 ou vps.exemplo.com" defaultValue={edit.servidor_endereco || ""} className="input"/></Field>
        <Field label="Sistema operacional"><input name="servidor_os" placeholder="Ex.: Ubuntu 24.04 LTS" defaultValue={edit.servidor_os || ""} className="input"/></Field>
        <Field label="URL da Vercel"><input name="vercel_url" placeholder="https://vercel.com/..." defaultValue={edit.vercel_url || ""} className="input"/></Field>
        <fieldset className="grid gap-4 rounded-xl border border-slate-200 p-4 sm:col-span-2 sm:grid-cols-2">
          <legend className="px-2 text-sm font-semibold text-slate-700">Projetos e contas</legend>
          <Field label="Projeto Supabase"><input name="supabase_project" defaultValue={edit.supabase_project || ""} placeholder="Nome ou referência do projeto" className="input"/></Field>
          <Field label="URL Supabase"><input name="supabase_url" placeholder="https://supabase.com/dashboard/project/..." defaultValue={edit.supabase_url || ""} className="input"/></Field>
          <Field label="E-mail da conta Supabase"><input name="supabase_email" type="email" defaultValue={edit.supabase_email || ""} className="input"/></Field>
          <Field label="E-mail da conta Vercel"><input name="vercel_email" type="email" defaultValue={edit.vercel_email || ""} className="input"/></Field>
          <Field label="Repositório GitHub"><input name="github_url" type="url" defaultValue={edit.github_url || ""} placeholder="https://github.com/..." className="input"/></Field>
          <Field label="Pasta Google Drive"><input name="drive_url" type="url" defaultValue={edit.drive_url || ""} placeholder="https://drive.google.com/..." className="input"/></Field>
          <Field label="E-mail da conta Google Drive"><input name="drive_email" type="email" defaultValue={edit.drive_email || ""} className="input"/></Field>
        </fieldset>
        <Field label="Chave de monitoramento"><input name="monitoring_key" placeholder="Ex.: rg, bg, alagoinha" defaultValue={edit.monitoring_key || ""} className="input"/><span className="mt-1 block text-[11px] font-medium text-slate-400">Identificador único usado por métricas, usuários e auditoria. Não coloque senha ou chave secreta aqui.</span></Field>
        <Field label="Link para entrar" wide><input name="acesso_url" placeholder="https://..." defaultValue={edit.acesso_url || ""} className="input"/></Field>
        <Field label="Ambiente"><select name="ambiente" defaultValue={edit.ambiente || "Produção"} className="input"><option>Produção</option><option>Homologação</option><option>Teste</option></select></Field>
        <Field label="Status"><select name="status" defaultValue={edit.status || "ativo"} className="input"><option value="ativo">Ativo</option><option value="implantacao">Em implantação</option><option value="suspenso">Suspenso</option><option value="inativo">Inativo</option></select></Field>
        <input type="hidden" name="logo_url" defaultValue={edit.logo_url || ""}/>
        <Field label="Logomarca" wide><label className="input flex cursor-pointer items-center gap-2"><ImagePlus size={17}/> Upload manual da logo<input name="logo" type="file" accept="image/png,image/jpeg" className="hidden"/></label></Field>
        <Field label="Observações" wide><textarea name="observacao" defaultValue={edit.observacao || ""} className="input"/></Field>
        {error && <p role="alert" className="text-sm text-rose-700 sm:col-span-2">{error}</p>}
        <div className="flex justify-end gap-3 sm:col-span-2"><ActionButton tone="outline" onClick={() => setEdit(null)} disabled={busy}>Cancelar</ActionButton><ActionButton type="submit" disabled={busy}>{busy ? "Salvando..." : "Salvar sistema"}</ActionButton></div>
      </form>
    </Modal>}
  </div>;
}
function supabaseDashboardUrl(url?: string) {
  const projectRef = url?.match(/^https?:\/\/([a-z0-9]+)\.supabase\.co\/?$/i)?.[1];
  return projectRef ? `https://supabase.com/dashboard/project/${projectRef}` : url;
}

function TechnicalDetail({ label, value, link }: { label: string; value?: string; link?: boolean }) {
  return <div className="grid min-w-0 grid-cols-[130px_1fr] gap-2">
    <dt className="text-[12px] text-slate-500">{label}</dt>
    <dd className="min-w-0 break-all text-[12px] font-medium text-slate-800">
      {link && value ? <a href={safeUrl(value)} target="_blank" rel="noreferrer" className="text-[#10243a] underline decoration-slate-300 underline-offset-2 hover:decoration-[#10243a]">{value}</a> : value || <span className="font-normal text-slate-400">Não informado</span>}
    </dd>
  </div>;
}

const safeUrl=(url:string)=>/^https?:\/\//i.test(url)?url:`https://${url}`;
function SystemsSkeleton(){return <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">{[0,1,2].map((item)=><div key={item} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"><div className="h-20 animate-pulse bg-slate-100"/><div className="space-y-3 p-5"><div className="h-5 w-1/3 animate-pulse rounded bg-slate-200"/><div className="h-14 animate-pulse rounded-xl bg-slate-100"/><div className="h-14 animate-pulse rounded-xl bg-slate-100"/><div className="h-12 animate-pulse rounded-xl bg-slate-200"/></div></div>)}</div>}
const STATUS_STYLE: Record<string, { label: string; cls: string; dot: string; icon: typeof CheckCircle2 }> = {
  ativo: { label: "Ativo", cls: "bg-emerald-50 text-emerald-700 ring-emerald-600/15", dot: "bg-emerald-500", icon: CheckCircle2 },
  implantacao: { label: "Em implantação", cls: "bg-amber-50 text-amber-800 ring-amber-600/20", dot: "bg-amber-500", icon: Clock3 },
  suspenso: { label: "Suspenso", cls: "bg-rose-50 text-rose-700 ring-rose-600/15", dot: "bg-rose-500", icon: PauseCircle },
  inativo: { label: "Inativo", cls: "bg-slate-100 text-slate-600 ring-slate-500/15", dot: "bg-slate-400", icon: PauseCircle },
  rascunho: { label: "Cadastro pendente", cls: "bg-slate-50 text-slate-600 ring-slate-400/30", dot: "bg-slate-300", icon: CircleDashed },
};
function StatusPill({ item }: { item: ManagedSystem }) {
  const st = STATUS_STYLE[item.status] || STATUS_STYLE.ativo;
  return <span className={`sys-status sys-status--${item.status} inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${st.cls}`}><i className={`size-1.5 rounded-full ${st.dot}`}/>{st.label}</span>;
}
function Stat({ icon, label, value, tone }: { icon: any; label: string; value: number; tone: string }) {
  return <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm mw-dark-card"><span className={`grid size-10 shrink-0 place-items-center rounded-lg ${tone}`}>{icon}</span><div><p className="text-[22px] font-bold leading-none tracking-tight text-[#0f1c2c] tabular-nums">{value}</p><p className="mt-1 text-[12px] font-medium text-slate-500">{label}</p></div></div>;
}
function SystemLogo({ item, size = "size-12" }: { item: ManagedSystem; size?: string }) {
  const Icon = systemIcon(item); const tone = orgTone(item);
  return <span className={`grid ${size} shrink-0 place-items-center overflow-hidden rounded-xl ring-1 ${item.logo_url ? "bg-white ring-slate-200" : `${tone.soft} ${tone.text} ${tone.ring}`}`}>
    {item.logo_url ? <img src={item.logo_url} alt={`Logomarca de ${item.sistema}`} className="size-full object-contain p-1.5"/> : <Icon size={22} />}
  </span>;
}
function infraChips(value?: string) {
  return String(value || "").split(/\s*\+\s*|\s*,\s*/).map((x) => x.trim()).filter(Boolean);
}
function QuickLink({ href, title, icon }: { href?: string; title: string; icon: any }) {
  if (!href) return null;
  return <a href={safeUrl(href)} target="_blank" rel="noreferrer" title={title} aria-label={title} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-[#10243a]">{icon}</a>;
}
function SystemCard({ item, onEdit, onRemove, busy }: { item: ManagedSystem; onEdit: () => void; onRemove: () => void; busy: boolean }) {
  const draft = item.id.startsWith("catalog:");
  const tone = orgTone(item);
  const pct = completeness(item);
  const chips = infraChips(item.infraestrutura || (item.vercel_url ? "Vercel" : ""));
  const hasLinks = item.github_url || item.supabase_url || item.vercel_url || item.drive_url;
  return <article className="sys-card group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition hover:border-slate-300 hover:shadow-md mw-dark-card">
    <div className={`h-1 ${tone.dot}`} />
    <div className="flex items-start gap-3 p-5 pb-4">
      <SystemLogo item={item} />
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-[15px] font-bold leading-snug text-[#0f1c2c]" title={item.sistema}>{item.sistema}</h3>
        <p className="mt-0.5 truncate text-[12px] text-slate-500">{item.tipo_orgao} · {item.ambiente}</p>
      </div>
      <StatusPill item={item} />
    </div>
    {VERIFIED_DEPLOYMENTS[systemKey(item)] && <p className="mx-5 mb-3 text-[11px] text-slate-500">Publicação Vercel verificada em 15/12/2026 · funcionamento interno não testado.</p>}
    <dl className="mx-5 divide-y divide-slate-100 rounded-lg border border-slate-100 text-[13px]">
      <div className="flex items-center gap-3 px-3 py-2.5"><dt className="flex w-28 shrink-0 items-center gap-2 text-slate-500"><Globe2 size={14}/>Domínio</dt><dd className="min-w-0 flex-1 truncate font-medium">{item.dominio_url ? <a href={safeUrl(item.dominio_url)} target="_blank" rel="noreferrer" className="text-[#10243a] hover:underline">{item.dominio_url.replace(/^https?:\/\//, "")}</a> : <span className="text-slate-400">Não informado</span>}</dd></div>
      <div className="flex items-center gap-3 px-3 py-2.5"><dt className="flex w-28 shrink-0 items-center gap-2 text-slate-500"><Server size={14}/>Infraestrutura</dt><dd className="flex min-w-0 flex-1 flex-wrap gap-1">{chips.length ? chips.map((c) => <span key={c} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">{c}</span>) : <span className="text-slate-400">Não informado</span>}</dd></div>
      {(item.provedor || item.servidor_endereco) && <div className="flex items-center gap-3 px-3 py-2.5"><dt className="flex w-28 shrink-0 items-center gap-2 text-slate-500"><Server size={14}/>Servidor</dt><dd className="min-w-0 flex-1 truncate font-medium">{[item.provedor, item.servidor_endereco, item.servidor_os].filter(Boolean).join(" · ")}</dd></div>}
    </dl>
    <div className="mx-5 mt-3 flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex justify-between text-[11px] font-medium text-slate-500"><span>Cadastro</span><span className="tabular-nums">{pct}%</span></div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><i className={`block h-full rounded-full ${pct >= 75 ? "bg-emerald-500" : pct >= 40 ? "bg-amber-500" : "bg-slate-400"}`} style={{ width: `${Math.max(4, pct)}%` }}/></div>
      </div>
      {hasLinks && <div className="flex gap-1.5">
        <QuickLink href={item.github_url} title="Repositório GitHub" icon={<Github size={15}/>} />
        <QuickLink href={supabaseDashboardUrl(item.supabase_url)} title="Painel Supabase" icon={<Database size={15}/>} />
        <QuickLink href={item.vercel_url} title="Projeto Vercel" icon={<Triangle size={14}/>} />
        <QuickLink href={item.drive_url} title="Pasta Google Drive" icon={<FolderOpen size={15}/>} />
      </div>}
    </div>
    <details open className="mx-5 mt-3 rounded-lg border border-slate-100 text-[13px]">
      <summary className="cursor-pointer select-none px-3 py-2 font-semibold text-slate-600 hover:text-[#10243a]">Contas e projetos vinculados</summary>
      <dl className="grid gap-2 px-3 pb-3 pt-1">
        <TechnicalDetail label="Projeto Supabase" value={item.supabase_project} />
        <TechnicalDetail label="Painel Supabase" value={supabaseDashboardUrl(item.supabase_url)} link />
        <TechnicalDetail label="E-mail Supabase" value={item.supabase_email} />
        <TechnicalDetail label="Repositório GitHub" value={item.github_url} link />
        <TechnicalDetail label="Painel Vercel" value={item.vercel_url} link />
        <TechnicalDetail label="E-mail Vercel" value={item.vercel_email} />
        <TechnicalDetail label="Pasta Google Drive" value={item.drive_url} link />
        <TechnicalDetail label="E-mail Google Drive" value={item.drive_email} />
      </dl>
    </details>
    <div className="flex-1 min-h-4" />
    <div className="flex items-center gap-2 border-t border-slate-100 p-4 pt-3">
      {item.acesso_url
        ? <a href={safeUrl(item.acesso_url)} target="_blank" rel="noreferrer" className="flex h-9 flex-1 items-center justify-center gap-2 rounded-lg bg-[#10243a] px-3 text-[13px] font-semibold text-white transition hover:bg-[#17324f]">Acessar sistema <ExternalLink size={14}/></a>
        : <button type="button" onClick={onEdit} className="flex h-9 flex-1 items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 text-[13px] font-semibold text-slate-600 transition hover:border-slate-400 hover:text-[#10243a]">{draft ? "Completar cadastro" : "Informar link de acesso"}</button>}
      <button onClick={onEdit} aria-label="Editar cadastro" title="Editar cadastro" className="grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-600 transition hover:border-slate-300 hover:bg-slate-50"><Pencil size={15}/></button>
      {!draft && <button onClick={onRemove} disabled={busy} aria-label="Excluir sistema" title="Excluir sistema" className="grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"><Trash2 size={15}/></button>}
    </div>
  </article>;
}
function SystemsTable({ rows, onEdit, onRemove, busyRow }: { rows: ManagedSystem[]; onEdit: (item: ManagedSystem) => void; onRemove: (id: string) => void; busyRow: string }) {
  return <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm mw-dark-card">
    <table className="w-full min-w-[900px] text-left text-[13px]">
      <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500"><tr><th className="px-4 py-3">Sistema</th><th className="px-4 py-3">Órgão</th><th className="px-4 py-3">Domínio</th><th className="px-4 py-3">Infraestrutura</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Ações</th></tr></thead>
      <tbody className="divide-y divide-slate-100">{rows.map((item) => {
        const draft = item.id.startsWith("catalog:");
        return <tr key={item.id} className="hover:bg-slate-50">
          <td className="px-4 py-3"><div className="flex items-center gap-3"><SystemLogo item={item} size="size-9" /><div className="min-w-0"><b className="block truncate font-semibold text-[#0f1c2c]">{item.sistema}</b><span className="text-[12px] text-slate-500">{item.ambiente}</span></div></div></td>
          <td className="px-4 py-3"><span className="flex items-center gap-2"><i className={`size-2 shrink-0 rounded-full ${orgTone(item).dot}`}/><span className="truncate">{item.orgao}</span></span></td>
          <td className="max-w-[220px] truncate px-4 py-3">{item.dominio_url ? <a href={safeUrl(item.dominio_url)} target="_blank" rel="noreferrer" className="hover:underline">{item.dominio_url.replace(/^https?:\/\//, "")}</a> : <span className="text-slate-400">—</span>}</td>
          <td className="px-4 py-3"><div className="flex flex-wrap gap-1">{infraChips(item.infraestrutura).map((c) => <span key={c} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">{c}</span>)}</div></td>
          <td className="px-4 py-3"><StatusPill item={item} /></td>
          <td className="px-4 py-3"><div className="flex justify-end gap-1.5">
            {item.acesso_url && <a href={safeUrl(item.acesso_url)} target="_blank" rel="noreferrer" title="Acessar sistema" aria-label="Acessar sistema" className="grid size-8 place-items-center rounded-lg bg-[#10243a] text-white hover:bg-[#17324f]"><ExternalLink size={14}/></a>}
            <button onClick={() => onEdit(item)} title={draft ? "Completar cadastro" : "Editar"} aria-label="Editar" className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Pencil size={14}/></button>
            {!draft && <button onClick={() => onRemove(item.id)} disabled={busyRow === item.id} title="Excluir" aria-label="Excluir" className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"><Trash2 size={14}/></button>}
          </div></td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}
function Modal({title,close,children}:{title:string;close:()=>void;children:any}){return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label={title}><div className="max-h-[92vh] w-full max-w-3xl overflow-auto rounded-2xl bg-white shadow-2xl mw-dark-card"><div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4 mw-dark-card"><div><h3 className="text-lg font-bold text-[#0f1c2c]">{title}</h3><p className="text-[12px] text-slate-500">Dados de acesso, infraestrutura e contas vinculadas ao sistema.</p></div><button onClick={close} aria-label="Fechar" className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><X size={19}/></button></div><div className="p-6">{children}</div></div></div>}
function Field({label,children,wide}:{label:string;children:any;wide?:boolean}){return <label className={`text-sm font-bold text-slate-600 ${wide?"sm:col-span-2":""}`}>{label}{children}</label>}
