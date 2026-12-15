import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check, Code2, Copy, ExternalLink, FolderOpen, Github, GitBranch, GitCommitHorizontal, Globe2, LockKeyhole,
  Monitor, RefreshCw, Search, Unlock, X, Building2, LayoutGrid, Globe, Boxes, Settings2,
} from "lucide-react";
import { PageHeader } from "../components/UI";
import { account } from "../lib/appwrite";

const OWNER = "marcoswemerson7-dev";

type CategoryId = "orgaos" | "interno" | "sites" | "outros";
const CATEGORIES: Array<{ id: CategoryId; label: string; hint: string; icon: typeof Code2 }> = [
  { id: "orgaos", label: "Sistemas para órgãos públicos", hint: "Prefeituras e Câmaras atendidas", icon: Building2 },
  { id: "interno", label: "Gestão MW TECH", hint: "Sistemas internos e produtos próprios", icon: LayoutGrid },
  { id: "sites", label: "Sites", hint: "Sites institucionais e de produto", icon: Globe },
  { id: "outros", label: "Outros projetos", hint: "Clientes, estudos e projetos paralelos", icon: Boxes },
];

type CatalogEntry = { name: string; label: string; category: CategoryId; private: boolean; pushedAt: string; production?: string[] };
// Catálogo conferido no GitHub em 15/12/2026. Com o GitHub conectado, os dados ao vivo substituem estes.
const CATALOG: CatalogEntry[] = [
  { name: "gestao-licitacoes-mwtech", label: "Gestão Licita — Prefeituras (RG e BG)", category: "orgaos", private: true, pushedAt: "2026-12-14T14:47:33Z", production: ["www.gestaolicitarg.com.br", "www.gestaolicitabrg.com.br"] },
  { name: "gestao-licita-camara-mwtech", label: "Gestão Licita — Câmara RG", category: "orgaos", private: true, pushedAt: "2026-12-15T12:38:14Z", production: ["camara-rg.gestaolicitacoes.com.br"] },
  { name: "gestao-licita-nova-versao", label: "Gestão Licita — nova versão", category: "orgaos", private: true, pushedAt: "2026-12-09T11:23:03Z" },
  { name: "frotagov-mwtech", label: "Gestão Frota — Câmara RG", category: "orgaos", private: true, pushedAt: "2026-12-06T21:12:36Z", production: ["frota-camara-rg.mwtechsistemas.com.br"] },
  { name: "patrimonio_mwtech", label: "MW TECH Patrimônio — Câmara RG", category: "orgaos", private: true, pushedAt: "2026-11-12T20:53:00Z", production: ["patrimonio-camara-rg.mwtechsistemas.com.br"] },
  { name: "mw-tech-controladoria", label: "Controladoria Digital RG", category: "orgaos", private: true, pushedAt: "2026-11-16T18:05:11Z", production: ["mw-tech-controladoria.vercel.app"] },
  { name: "mw-tech-financeiro", label: "MW TECH Control", category: "interno", private: false, pushedAt: "2026-12-15T13:47:07Z", production: ["mw-tech-financeiro.vercel.app"] },
  { name: "gestao-nexo-mwtech", label: "Gestão Nexo", category: "interno", private: true, pushedAt: "2026-12-06T16:17:10Z", production: ["nexo.mwtechsistemas.com.br"] },
  { name: "mwgestaocomercial", label: "Gestão Comercial", category: "interno", private: false, pushedAt: "2026-12-05T15:15:22Z" },
  { name: "mw-brain", label: "MW Brain", category: "interno", private: true, pushedAt: "2026-12-13T13:02:47Z" },
  { name: "mwtech-studio", label: "MW TECH Studio", category: "interno", private: true, pushedAt: "2026-12-11T21:18:35Z" },
  { name: "mwtechsite", label: "Site MW TECH", category: "sites", private: false, pushedAt: "2026-12-08T20:14:31Z" },
  { name: "site-gestao-licitacoes", label: "Site Gestão Licitações", category: "sites", private: true, pushedAt: "2026-12-05T23:24:39Z" },
  { name: "fazon-app", label: "Fazon App", category: "outros", private: true, pushedAt: "2026-10-14T22:40:08Z" },
  { name: "fc-trader-mwtech", label: "FC Trader", category: "outros", private: true, pushedAt: "2026-10-01T21:16:48Z" },
  { name: "posto-gestao", label: "Posto Gestão", category: "outros", private: false, pushedAt: "2026-08-10T13:58:33Z" },
  { name: "gestao-imobiliaria-pro", label: "Gestão Imobiliária Pro", category: "outros", private: true, pushedAt: "2026-06-22T14:42:12Z" },
  { name: "facet-uni-connect", label: "Facet Uni Connect", category: "outros", private: true, pushedAt: "2026-06-12T21:29:50Z" },
];

type LiveRepo = {
  name: string; fullName: string; description: string | null; private: boolean; url: string; cloneUrl: string;
  homepage: string | null; language: string | null; defaultBranch: string; pushedAt: string; openIssues: number;
  lastCommit: { sha: string; url: string; message: string; author: string; date: string } | null;
};
type LiveResult = { configured: boolean; repos: LiveRepo[]; generatedAt?: string; error?: string };

type Repo = {
  name: string; fullName: string; label: string; category: CategoryId; private: boolean; url: string; cloneUrl: string;
  description: string | null; language: string | null; branch: string; pushedAt: string; production: string[];
  lastCommit: LiveRepo["lastCommit"];
};

const LANG_COLORS: Record<string, string> = { TypeScript: "#3178c6", JavaScript: "#e3b341", HTML: "#e34c26", CSS: "#663399", Python: "#3572A5", PLpgSQL: "#336790", Vue: "#41b883" };
const localPathKey = (name: string) => `mw-tech:projects:${name}:local-path`;
const toVsCodeFileUri = (path: string) => `vscode://file/${path.trim().replace(/\\/g, "/").replace(/^\/+/, "")}`;
const cloneInVsCodeUri = (cloneUrl: string) => `vscode://vscode.git/clone?url=${encodeURIComponent(cloneUrl)}`;
const titleFromName = (name: string) => name.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

function relativeTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return "—";
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  if (days === 1) return "ontem";
  if (days < 30) return `há ${days} dias`;
  const months = Math.round(days / 30);
  return months === 1 ? "há 1 mês" : months < 12 ? `há ${months} meses` : `há ${Math.round(months / 12)} ano(s)`;
}

function mergeRepos(live: LiveRepo[] | null): Repo[] {
  const byName = new Map(CATALOG.map((entry) => [entry.name, entry]));
  const fromCatalog = (entry: CatalogEntry, item?: LiveRepo): Repo => ({
    name: entry.name, fullName: item?.fullName || `${OWNER}/${entry.name}`, label: entry.label, category: entry.category,
    private: item?.private ?? entry.private, url: item?.url || `https://github.com/${OWNER}/${entry.name}`,
    cloneUrl: item?.cloneUrl || `https://github.com/${OWNER}/${entry.name}.git`, description: item?.description || null,
    language: item?.language || null, branch: item?.defaultBranch || "main", pushedAt: item?.pushedAt || entry.pushedAt,
    production: entry.production || (item?.homepage ? [item.homepage.replace(/^https?:\/\//, "")] : []), lastCommit: item?.lastCommit || null,
  });
  if (!live) return CATALOG.map((entry) => fromCatalog(entry));
  return live.map((item) => {
    const entry = byName.get(item.name);
    if (entry) return fromCatalog(entry, item);
    return {
      name: item.name, fullName: item.fullName, label: titleFromName(item.name), category: "outros" as CategoryId, private: item.private,
      url: item.url, cloneUrl: item.cloneUrl, description: item.description, language: item.language, branch: item.defaultBranch,
      pushedAt: item.pushedAt, production: item.homepage ? [item.homepage.replace(/^https?:\/\//, "")] : [], lastCommit: item.lastCommit,
    };
  });
}

type ReleaseStatus = "Pendente" | "Em teste" | "Publicado" | "Não aplicável";
type ReleaseEntry = { id: string; title: string; prefeitura: ReleaseStatus; camara: ReleaseStatus; notes: string };
const RELEASE_KEY = "mw-control:release-checklist:v1";
const releaseStatuses: ReleaseStatus[] = ["Pendente", "Em teste", "Publicado", "Não aplicável"];
function ReleaseCenter() {
  const [entries, setEntries] = useState<ReleaseEntry[]>(() => {
    try { const value = JSON.parse(localStorage.getItem(RELEASE_KEY) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; }
  });
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  function save(next: ReleaseEntry[]) {
    try { localStorage.setItem(RELEASE_KEY, JSON.stringify(next)); setEntries(next); setError(""); }
    catch { setError("Não foi possível salvar neste navegador."); }
  }
  function change(id: string, patch: Partial<ReleaseEntry>) {
    save(entries.map(item => item.id === id ? { ...item, ...patch } : item));
  }
  const pending = entries.filter(item => [item.prefeitura, item.camara].some(status => status === "Pendente" || status === "Em teste")).length;
  return <section id="central-atualizacoes" className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
    <div className="flex flex-wrap justify-between items-start gap-3">
      <div><h2 className="text-xl font-semibold">Central de Atualizações</h2><p className="text-sm text-slate-500">Controle manual das entregas em Prefeitura e Câmara.</p></div>
      <span className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{pending} atualização(ões) em aberto</span>
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
      {[["Prefeituras", "gestao-licitacoes-mwtech"], ["Câmaras", "gestao-licita-camara-mwtech"]].map(([label, name]) => <a key={name} href={"https://github.com/marcoswemerson7-dev/" + name + "/commits/main/"} target="_blank" rel="noreferrer" className="rounded-lg border p-3 text-sm font-semibold flex items-center justify-between">{label} — histórico GitHub <ExternalLink size={16}/></a>)}
    </div>
    <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); if (!title.trim()) return; save([{id: crypto.randomUUID(), title: title.trim(), prefeitura: "Pendente", camara: "Pendente", notes: ""}, ...entries]); setTitle(""); }}>
      <input className="input min-w-0 flex-1" aria-label="Título da atualização" placeholder="Ex.: melhoria no controle de itens" value={title} onChange={e => setTitle(e.target.value)} required />
      <button className="rounded-lg bg-[#082743] text-white px-4 py-2 text-sm font-semibold" type="submit">Registrar atualização</button>
    </form>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead className="bg-slate-50"><tr><th className="p-3">Atualização</th><th className="p-3">Prefeitura</th><th className="p-3">Câmara</th><th className="p-3">Commits / testes / publicação</th></tr></thead><tbody>
    {entries.map(item => <tr key={item.id} className="border-b border-slate-200"><td className="p-3 font-medium">{item.title}</td>{(["prefeitura", "camara"] as const).map(key => <td key={key} className="p-3"><select aria-label={item.title + " — " + key} className="input" value={item[key]} onChange={e => change(item.id, {[key]: e.target.value as ReleaseStatus})}>{releaseStatuses.map(s => <option key={s}>{s}</option>)}</select></td>)}<td className="p-3"><input className="input" aria-label={"Evidências de " + item.title} value={item.notes} onChange={e => change(item.id, {notes: e.target.value})} placeholder="Links e observações" /></td></tr>)}
    </tbody></table></div>
    {!entries.length && <p className="text-sm text-slate-500">Nenhuma atualização registrada neste navegador.</p>}
    <p className="text-xs text-slate-500">Registros locais neste navegador; sem sincronização entre dispositivos. Confirme os testes e a publicação antes de marcar como publicado. Os links abrem o histórico real do GitHub; não há verificação automática de deploy.</p>
  </section>;
}

export default function ProjectsCode() {
  const [live, setLive] = useState<LiveResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryId | "todos">("todos");
  const [sort, setSort] = useState<"recent" | "name">("recent");
  const [editing, setEditing] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [paths, setPaths] = useState<Record<string, string>>(() => Object.fromEntries(CATALOG.map((entry) => [entry.name, localStorage.getItem(localPathKey(entry.name)) || ""])));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { jwt } = await account.createJWT();
      const response = await fetch("/api/github-repos", { headers: { Authorization: `Bearer ${jwt}` }, cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      setLive(response.ok ? body as LiveResult : { configured: Boolean(body?.configured), repos: [], error: body?.error || "Não foi possível consultar o GitHub agora." });
    } catch {
      setLive({ configured: false, repos: [] });
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const isLive = Boolean(live?.configured && !live.error && live.repos.length);
  const repos = useMemo(() => mergeRepos(isLive ? live!.repos : null), [isLive, live]);
  const visible = useMemo(() => {
    const q = query.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    return repos
      .filter((repo) => category === "todos" || repo.category === category)
      .filter((repo) => !q || [repo.name, repo.label, repo.description, repo.language, ...repo.production].join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(q))
      .sort((a, b) => sort === "name" ? a.label.localeCompare(b.label, "pt-BR") : new Date(b.pushedAt).getTime() - new Date(a.pushedAt).getTime());
  }, [repos, query, category, sort]);
  const stats = useMemo(() => ({
    total: repos.length,
    privados: repos.filter((r) => r.private).length,
    semana: repos.filter((r) => Date.now() - new Date(r.pushedAt).getTime() < 7 * 864e5).length,
    producao: repos.filter((r) => r.production.length).length,
  }), [repos]);

  const savePath = (name: string, value: string) => {
    const clean = value.trim();
    if (clean) localStorage.setItem(localPathKey(name), clean); else localStorage.removeItem(localPathKey(name));
    setPaths((current) => ({ ...current, [name]: clean }));
    setEditing(null);
  };
  const copy = async (repo: Repo) => {
    await navigator.clipboard.writeText(repo.cloneUrl);
    setCopied(repo.name);
    window.setTimeout(() => setCopied(null), 1600);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Projetos / Código"
        subtitle="Todos os repositórios da MW TECH no GitHub, organizados por área."
        actions={<div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset ${isLive ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-700 ring-amber-200"}`}>
            <i className={`size-1.5 rounded-full ${isLive ? "bg-emerald-500" : "bg-amber-500"}`} />
            {loading ? "Consultando GitHub…" : isLive ? "GitHub conectado · ao vivo" : "Catálogo · GitHub não conectado"}
          </span>
          <button type="button" onClick={() => void load()} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Atualizar</button>
          <a href={`https://github.com/${OWNER}?tab=repositories`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#10243a] px-3.5 text-sm font-semibold text-white hover:bg-[#173252]"><Github size={16} /> Abrir GitHub</a>
        </div>}
      />

      {!loading && !isLive && <section className="flex flex-wrap items-start gap-3 mw-connect-banner rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-sm">
        <Settings2 size={18} className="mt-0.5 shrink-0 text-sky-700" />
        <div className="min-w-0 flex-1">
          <b className="text-slate-900">{live?.error || "Conecte o GitHub para ver último commit, linguagem e descrição de cada repositório ao vivo."}</b>
          <p className="mt-1 text-[13px] text-slate-600">Crie um token no GitHub (somente leitura) e cadastre na Vercel a variável <code className="rounded bg-white px-1 py-0.5 text-[12px]">GITHUB_TOKEN</code>. Enquanto isso, a lista abaixo usa o catálogo conferido em 15/12/2026.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-3 text-[13px] font-semibold text-sky-800 hover:bg-sky-50">1. Criar token <ExternalLink size={13} /></a>
          <a href="https://vercel.com/marcos-wemerson-s-projects/mw-tech-financeiro/settings/environment-variables" target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-3 text-[13px] font-semibold text-sky-800 hover:bg-sky-50">2. Cadastrar na Vercel <ExternalLink size={13} /></a>
        </div>
      </section>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {([
          ["Repositórios", stats.total, Code2, "bg-slate-100 text-[#224466]"],
          ["Privados", `${stats.privados} de ${stats.total}`, LockKeyhole, "bg-violet-50 text-violet-700"],
          ["Atualizados na semana", stats.semana, GitCommitHorizontal, "bg-emerald-50 text-emerald-700"],
          ["Em produção", stats.producao, Globe2, "bg-sky-50 text-sky-700"],
        ] as const).map(([label, value, Icon, tone]) => (
          <div key={label} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <span className={`grid size-10 place-items-center rounded-lg ${tone}`}><Icon size={18} /></span>
            <div><b className="block text-xl font-bold text-slate-900 tabular-nums">{value}</b><span className="text-[13px] text-slate-500">{label}</span></div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <label className="relative min-w-[240px] flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar repositório, sistema ou domínio" aria-label="Buscar repositório" className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-[13px] outline-none focus:border-[#c2703d]" />
        </label>
        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label="Filtrar por área">
          {([["todos", "Todos"], ...CATEGORIES.map((c) => [c.id, c.label.replace("Sistemas para órgãos públicos", "Órgãos públicos")])] as Array<[CategoryId | "todos", string]>).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(id)} className={`h-8 rounded-md px-3 text-[12px] font-semibold transition ${category === id ? "bg-white text-[#10243a] shadow-sm" : "text-slate-600 hover:text-[#10243a]"}`}>{label}</button>
          ))}
        </div>
        <select value={sort} onChange={(e) => setSort(e.target.value as "recent" | "name")} aria-label="Ordenar" className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-medium outline-none">
          <option value="recent">Atualizados recentemente</option><option value="name">Nome (A–Z)</option>
        </select>
      </div>

      {CATEGORIES.map((cat) => {
        const items = visible.filter((repo) => repo.category === cat.id);
        if (!items.length) return null;
        const Icon = cat.icon;
        return <section key={cat.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <header className="flex items-center gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3 mw-dark-inner">
            <span className="grid size-8 place-items-center rounded-lg bg-white text-[#224466] ring-1 ring-slate-200"><Icon size={16} /></span>
            <div className="min-w-0 flex-1"><h2 className="text-[14px] font-bold text-slate-900">{cat.label}</h2><p className="text-[12px] text-slate-500">{cat.hint}</p></div>
            <span className="rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold text-slate-600 ring-1 ring-slate-200">{items.length}</span>
          </header>
          <ul className="divide-y divide-slate-100">
            {items.map((repo) => {
              const path = paths[repo.name] || "";
              const fresh = Date.now() - new Date(repo.pushedAt).getTime() < 2 * 864e5;
              return <li key={repo.name} className="px-4 py-3.5 hover:bg-slate-50/60">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#10243a] text-white"><Github size={18} /></span>
                  <div className="min-w-[220px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <a href={repo.url} target="_blank" rel="noreferrer" className="text-[14.5px] font-bold text-slate-900 hover:underline">{repo.label}</a>
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${repo.private ? "bg-slate-50 text-slate-600 ring-slate-200" : "bg-sky-50 text-sky-700 ring-sky-200"}`}>{repo.private ? <LockKeyhole size={11} /> : <Unlock size={11} />}{repo.private ? "Privado" : "Público"}</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-slate-500">
                      <code className="text-[12px] text-slate-600">{repo.name}</code>
                      <span className="inline-flex items-center gap-1"><GitBranch size={12} />{repo.branch}</span>
                      {repo.language && <span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-full" style={{ backgroundColor: LANG_COLORS[repo.language] || "#94a3b8" }} />{repo.language}</span>}
                      <span className={`inline-flex items-center gap-1 ${fresh ? "font-semibold text-emerald-700" : ""}`}>{fresh && <i className="size-1.5 rounded-full bg-emerald-500" />}Atualizado {relativeTime(repo.pushedAt)}</span>
                    </div>
                    {repo.lastCommit && <a href={repo.lastCommit.url} target="_blank" rel="noreferrer" className="mt-1.5 flex max-w-full items-center gap-1.5 truncate text-[12.5px] text-slate-600 hover:text-slate-900"><GitCommitHorizontal size={13} className="shrink-0 text-slate-400" /><code className="text-[11.5px] text-slate-400">{repo.lastCommit.sha}</code><span className="truncate">{repo.lastCommit.message}</span></a>}
                    {!repo.lastCommit && repo.description && <p className="mt-1 truncate text-[12.5px] text-slate-500">{repo.description}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {repo.production.map((domain) => <a key={domain} href={`https://${domain}`} target="_blank" rel="noreferrer" title={domain} className="inline-flex h-8 max-w-[220px] items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 text-[12px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-100"><Globe2 size={13} className="shrink-0" /><span className="truncate">{domain.replace(/^www\./, "")}</span></a>)}
                    <a href={path ? toVsCodeFileUri(path) : cloneInVsCodeUri(repo.cloneUrl)} title={path ? `Abrir ${path}` : "Clonar e abrir no VS Code"} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#10243a] px-2.5 text-[12px] font-semibold text-white hover:bg-[#173252]"><Monitor size={13} /> VS Code</a>
                    <button type="button" onClick={() => setEditing(editing === repo.name ? null : repo.name)} title="Pasta local neste computador" aria-label={`Pasta local de ${repo.label}`} className={`grid size-8 place-items-center rounded-lg border ${path ? "border-emerald-200 text-emerald-700" : "border-slate-200 text-slate-500"} hover:bg-slate-50`}><FolderOpen size={14} /></button>
                    <button type="button" onClick={() => void copy(repo)} title="Copiar URL Git" aria-label={`Copiar URL Git de ${repo.label}`} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50">{copied === repo.name ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}</button>
                    <a href={repo.url} target="_blank" rel="noreferrer" title="Abrir no GitHub" aria-label={`Abrir ${repo.label} no GitHub`} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"><ExternalLink size={14} /></a>
                  </div>
                </div>
                {editing === repo.name && <form className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 mw-dark-inner" onSubmit={(e) => { e.preventDefault(); savePath(repo.name, String(new FormData(e.currentTarget).get("path") || "")); }}>
                  <FolderOpen size={15} className="text-slate-500" />
                  <input name="path" defaultValue={path} autoFocus placeholder={`Ex.: C:\\Users\\marco\\Documentos\\GitHub\\${repo.name}`} className="h-9 min-w-[260px] flex-1 rounded-lg border border-slate-300 bg-white px-3 text-[13px] outline-none" aria-label="Pasta local do projeto" />
                  <button type="submit" className="h-9 rounded-lg bg-[#10243a] px-3 text-[13px] font-semibold text-white">Salvar pasta</button>
                  <button type="button" onClick={() => setEditing(null)} aria-label="Fechar" className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-white"><X size={15} /></button>
                  <p className="w-full text-[12px] text-slate-500">Com a pasta salva, o botão VS Code abre o projeto deste computador; sem ela, o VS Code clona o repositório.</p>
                </form>}
              </li>;
            })}
          </ul>
        </section>;
      })}
      {!visible.length && <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Nenhum repositório encontrado para esse filtro.</p>}

      <ReleaseCenter />
    </div>
  );
}
