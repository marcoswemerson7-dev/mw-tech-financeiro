import { useState, type FormEvent } from "react";
import { getManagedSystems, saveManagedSystem } from "../services/managedSystems";
import { useAuth } from "../lib/auth";

const modules = ["Licitações", "Contratos e aditivos", "Protocolo digital", "Execução contratual", "Controle de pagamentos", "Portal do fornecedor", "Atos normativos"];
const core = "https://github.com/marcoswemerson7-dev/gestao-licitacoes-mwtech";
export default function ProvisioningDraft({onSaved}: {onSaved: () => Promise<void>}) {
  const {session} = useAuth();
  const [name,setName] = useState("");
  const [slug,setSlug] = useState("");
  const [plan,setPlan] = useState("Essencial");
  const [selected,setSelected] = useState(modules.slice(0,3));
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const domain = slug + ".gestaolicitacoes.com.br";
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!session || session.$id === "demo" || busy) return;
    if (!name.trim() || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug) || !selected.includes(modules[0])) {setError("Informe o órgão, um subdomínio válido e o módulo Licitações."); return;}
    setBusy(true);setError("");
    try {
      const rows = await getManagedSystems(true);
      if (rows.some(r => [r.dominio_url,r.acesso_url].some(u => {try {return new URL(u || "").hostname.toLowerCase() === domain;} catch {return false;}}))) throw new Error("Este domínio já está cadastrado.");
      await saveManagedSystem({orgao:name.trim(),tipo_orgao:"Prefeitura",sistema:"Gestão Licita",status:"implantacao",ambiente:"Homologação",infraestrutura:"Vercel",dominio_url:"https://"+domain,github_url:core,observacao:JSON.stringify({kind:"provisioning-draft-v1",plan,modules:selected, database:"individual",status:"pending",steps:["Validar domínio","Criar projeto Supabase isolado","Aplicar migrações","Configurar hospedagem","Validar isolamento e login","Liberar produção"]})});
      await onSaved();
    } catch(e) {setError(e instanceof Error ? e.message : "Não foi possível registrar a implantação.");} finally {setBusy(false);}
  }
  if (!session || session.$id === "demo") return <p className="mt-4 text-sm text-slate-500">Entre com uma conta real para registrar uma implantação.</p>;
  return <form onSubmit={save} className="mt-5 space-y-4 border-t border-slate-200 pt-5">
    <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Etapa preparatória: registra uma solicitação de implantação. Não cria banco, domínio ou aplicação automaticamente.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-semibold">Prefeitura<input className="input mt-2" required maxLength={160} value={name} onChange={e=>setName(e.target.value)} placeholder="Prefeitura Municipal de..."/></label>
      <label className="text-sm font-semibold">Subdomínio<input className="input mt-2" required maxLength={63} value={slug} onChange={e=>setSlug(e.target.value.toLowerCase())} placeholder="novo-municipio"/><span className="text-xs text-slate-500">{domain}</span></label>
      <label className="text-sm font-semibold">Plano<select className="input mt-2" value={plan} onChange={e=>{setPlan(e.target.value);setSelected(e.target.value==="Completo"?[...modules]:modules.slice(0,3));}}><option>Essencial</option><option>Completo</option><option>Personalizado</option></select></label>
    </div>
    <fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-2 text-sm font-semibold">Módulos solicitados</legend>{modules.map(m=><label key={m} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selected.includes(m)} disabled={m===modules[0]} onChange={e=>{setPlan("Personalizado");setSelected(old=>e.target.checked?[...old,m]:old.filter(x=>x!==m));}}/>{m}</label>)}</fieldset>
    <p className="text-xs text-slate-500">Código único • Supabase individual • Homologação antes da produção. Nenhuma credencial é coletada.</p>
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    <button disabled={busy} className="rounded-xl bg-[#102a43] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy?"Registrando...":"Registrar solicitação de implantação"}</button>
  </form>;
}
