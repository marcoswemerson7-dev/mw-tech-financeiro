import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  Cloud,
  ExternalLink,
  FileChartColumn,
  Folder,
  Headphones,
  Landmark,
  Link2,
  MoreHorizontal,
  PanelsTopLeft,
  Plus,
  RefreshCw,
  Sun,
  ShieldCheck,
  ReceiptText,
  Calculator,
  ClipboardList,
  UsersRound,
  Zap,
} from "lucide-react";
import { getAccounts, getMovements, type Movement } from "../lib/finance";
import { isAppwriteConfigured as isConfigured } from "../lib/appwrite";
import { useAuth } from "../lib/auth";
import { getDriveStorageUsage, type DriveStorageUsage } from "../services/googleDrive";
import { getManagedSystems, type ManagedSystem } from "../services/managedSystems";
import { getTeamAccess, type TeamAccess } from "../services/teamAccess";

const brl = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value || 0));
const onlyDate = (value: unknown) => String(value || "").slice(0, 10);
const driveAccountUrl = "https://drive.google.com/drive/u/0/my-drive?authuser=arquivoscplrg%40gmail.com";

export default function Dashboard() {
  const { session } = useAuth();
  const [rows, setRows] = useState<Movement[]>([]);
  const [account, setAccount] = useState(0);
  const [financeStatus, setFinanceStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [drive, setDrive] = useState<DriveStorageUsage | null>(null);
  const [driveLoading, setDriveLoading] = useState(true);
  const [driveError, setDriveError] = useState("");
  const [systemsCount, setSystemsCount] = useState(0);
  const [activeSystemsCount, setActiveSystemsCount] = useState(0);
  const [usersCount, setUsersCount] = useState(0);

  useEffect(() => {
    if (!isConfigured) { setFinanceStatus("unavailable"); return; }
    Promise.all([getMovements(500), getAccounts()]).then(([movements, accounts]) => {
      setRows(movements);
      setAccount(accounts.reduce((sum, item) => sum + Number(item.saldo_atual || 0), 0));
      setFinanceStatus("ready");
    }).catch(() => setFinanceStatus("unavailable"));
    getManagedSystems().then((systems) => {
      setSystemsCount(systems.length);
      setActiveSystemsCount(systems.filter((item: ManagedSystem) => item.status === "ativo").length);
    }).catch(() => undefined);
    getTeamAccess().then((users) => {
      setUsersCount(users.filter((item: TeamAccess) => item.status === "ativo").length);
    }).catch(() => undefined);
  }, []);

  const loadDrive = (force = false) => {
    if (!isConfigured) {
      setDriveLoading(false);
      return;
    }
    setDriveLoading(true);
    setDriveError("");
    getDriveStorageUsage(force)
      .then(setDrive)
      .catch((e: Error) => setDriveError(e.message))
      .finally(() => setDriveLoading(false));
  };

  useEffect(() => loadDrive(false), []);

  const now = new Date();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const month = today.slice(0, 7);
  const current = rows.filter((x) => onlyDate(x.data).startsWith(month));
  const receberHoje = current.filter((x) => x.tipo.includes("entrada") && onlyDate(x.data) === today).reduce((sum, x) => sum + Number(x.valor || 0), 0);
  const pagarHoje = current.filter((x) => x.tipo.includes("saida") && onlyDate(x.data) === today).reduce((sum, x) => sum + Number(x.valor || 0), 0);
  const recebimentosHoje = current.filter((x) => x.tipo.includes("entrada") && onlyDate(x.data) === today).length;
  const pagamentosHoje = current.filter((x) => x.tipo.includes("saida") && onlyDate(x.data) === today).length;
  const entradasMes = current.filter(x => x.tipo.includes("entrada")).reduce((sum,x) => sum + Number(x.valor || 0),0);
  const saidasMes = current.filter(x => x.tipo.includes("saida")).reduce((sum,x) => sum + Number(x.valor || 0),0);
  const money = (value: number) => financeStatus === "ready" ? brl(value) : "—";
  const financeHint = financeStatus === "ready" ? "Movimentações carregadas (até 500)" : financeStatus === "loading" ? "Carregando dados" : "Consulta indisponível";
  const chart = useMemo(() => buildChart(rows), [rows]);
  const recent = rows.slice(0, 4);
  const displayName = String(session?.name || session?.email?.split("@")[0] || "Administrador").trim();
  const firstName = displayName.split(/\s+/)[0] || "Administrador";
  const dateLabel = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" }).format(now);

  return (
    <div className="mw-finance-dashboard mx-auto w-full max-w-[1540px] space-y-4 pb-4">
      <section className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white mw-dark-card px-5 py-4 shadow-[0_8px_26px_rgba(15,23,42,.045)] sm:px-7">
        <div className="relative grid gap-4 xl:grid-cols-[1.3fr_.72fr_.65fr] xl:items-center">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[.18em] text-mw-accent-strong">MW TECH Control</p>
            <h1 className="mt-1 text-[28px] font-semibold tracking-[-.025em] text-[#0b2239] sm:text-[32px]">Painel empresarial</h1>
            <p className="mt-1 text-[13px] text-slate-500">MW TECH SISTEMAS LTDA · Gestão financeira, fiscal e operacional.</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 mw-dark-inner/70 px-4 py-3">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white mw-dark-card text-[#a77a28] border border-slate-200"><Sun size={20} /></span>
              <div>
                <p className="text-[14px] font-semibold text-[#0b2239]">Bom dia, {firstName}!</p>
                <p className="mt-1 text-[12px] capitalize leading-5 text-slate-600">Hoje é {dateLabel}.</p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 mw-dark-inner/70 px-4 py-3">
            <div className="flex items-start gap-3">
              <span className="mt-1 size-3 shrink-0 rounded-full bg-slate-400 ring-4 ring-slate-100" />
              <div>
                <p className="text-[12px] font-medium text-slate-600">Status do ambiente</p>
                <p className="mt-0.5 text-[15px] font-semibold text-[#0b2239]">Acompanhar operação</p>
                <p className="mt-1 text-[12px] text-slate-600"><a href="/monitoramento" className="underline">Consultar monitoramento</a></p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        <MetricCard icon={<Landmark size={20}/>} title="Saldo consolidado" value={money(account)} hint={financeStatus === "ready" ? "Contas bancárias" : financeHint} href="/caixa" tone="blue"/>
        <MetricCard icon={<ArrowUpRight size={20}/>} title="Entradas do mês" value={money(entradasMes)} hint={financeHint} href="/movimentacoes" tone="green"/>
        <MetricCard icon={<ArrowDownRight size={20}/>} title="Saídas do mês" value={money(saidasMes)} hint={financeHint} href="/despesas" tone="orange"/>
        <MetricCard icon={<ReceiptText size={20}/>} title="Notas fiscais emitidas" value="—" hint="Consulta oficial não integrada" href="/documentos-financeiros" tone="blue"/>
      </section>
      <section className="grid gap-3 xl:grid-cols-2">
        <Panel title="Regularidade empresarial" icon={<ShieldCheck size={18}/>} actionHref="/certidoes">
          <div className="divide-y divide-slate-200">
            <BusinessRow label="Certidões negativas" detail="Consultar documentos e validades" href="/certidoes" status="Consultar"/>
            <BusinessRow label="Taxas e contribuições" detail="Sem consulta oficial integrada" status="Não verificado"/>
            <BusinessRow label="Obrigações contábeis" detail="Sem calendário fiscal integrado" status="Não integrado"/>
            <BusinessRow label="Certificado digital A1" detail="Validação do emissor ainda necessária" status="Não verificado"/>
          </div>
        </Panel>
        <Panel title="Impostos e obrigações" icon={<Calculator size={18}/>}>
          <div className="divide-y divide-slate-200">
            <BusinessRow label="DAS · Simples Nacional" detail="Valor e vencimento não consultados" status="A consultar"/>
            <BusinessRow label="INSS / IRRF" detail="Quando aplicável" status="A consultar"/>
            <BusinessRow label="Previsão de impostos" detail="Depende de receita fiscal e regime validados" status="Não calculado"/>
          </div>
          <p className="mt-3 text-xs text-slate-500">Ausência de dados não significa ausência de débitos.</p>
        </Panel>
        <Panel title="Notas fiscais recentes" icon={<ReceiptText size={18}/>} actionHref="/documentos-financeiros">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs"><thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2">Nº</th><th>Tomador</th><th>Valor</th><th>Situação</th></tr></thead><tbody><tr><td colSpan={4} className="py-6 text-center text-slate-500">Consulta estruturada de notas ainda não integrada. Os documentos existentes continuam disponíveis no módulo fiscal.</td></tr></tbody></table>
          </div>
          <a href="/documentos-financeiros" className="inline-flex items-center gap-2 rounded-md bg-[#142b40] px-3 py-2 text-xs font-semibold text-white"><Plus size={15}/> Preparar NFS-e</a>
          <p className="mt-2 text-xs text-slate-500">Rascunho para conferência, sem transmissão oficial.</p>
        </Panel>
        <Panel title="Solicitações e pendências" icon={<ClipboardList size={18}/>}>
          <div className="divide-y divide-slate-200">
            <BusinessRow label="Contas a pagar" detail={financeStatus === "ready" ? pagamentosHoje + " movimentações de saída hoje · " + money(pagarHoje) : financeHint} href="/despesas" status="Abrir"/>
            <BusinessRow label="Contas a receber" detail={financeStatus === "ready" ? recebimentosHoje + " movimentações de entrada hoje · " + money(receberHoje) : financeHint} href="/contas-receber" status="Abrir"/>
            <BusinessRow label="Agenda e compromissos" detail="Consultar tarefas cadastradas" href="/agenda" status="Abrir"/>
            <BusinessRow label="Solicitações de suporte" detail="Acompanhar chamados" href="/suporte" status="Abrir"/>
          </div>
        </Panel>
      </section>

      <section className="grid gap-3 xl:grid-cols-[2.1fr_.82fr]">
        <DriveCard data={drive} loading={driveLoading} error={driveError} refresh={() => loadDrive(true)} />
        <Panel title="Sistemas e órgãos" icon={<Building2 size={18} />} actionHref="/sistemas">
          <div className="space-y-2.5">
            <InfoRow icon={<Building2 size={16} />} label="Órgãos gerenciados" subtitle="Prefeituras e entidades" value={String(systemsCount)} />
            <InfoRow icon={<PanelsTopLeft size={16} />} label="Sistemas ativos" subtitle="Em funcionamento" value={String(activeSystemsCount)} />
            <InfoRow icon={<Link2 size={16} />} label="Usuários ativos" subtitle="Acessos cadastrados" value={String(usersCount)} />
          </div>
        </Panel>
      </section>

      <section className="grid gap-3 xl:grid-cols-[1.18fr_.94fr_.88fr]">
        <Panel title="Fluxo financeiro" icon={<BarChart3 size={18} />} subtitle="Entradas e saídas dos últimos 6 meses" rightLabel="Últimos 6 meses">
          <ResponsiveContainer width="100%" height={210}>
            <BarChart data={chart} barGap={5}>
              <CartesianGrid stroke="#e9eef5" vertical />
              <XAxis dataKey="mes" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "#64748b" }} />
              <YAxis axisLine={false} tickLine={false} width={55} tick={{ fontSize: 9, fill: "#94a3b8" }} tickFormatter={(v) => `R$ ${Math.round(v / 1000)} mil`} />
              <Tooltip formatter={(v) => brl(Number(v))} />
              <Bar dataKey="entradas" name="Entradas" fill="#39ad86" radius={[4, 4, 0, 0]} maxBarSize={22} />
              <Bar dataKey="saidas" name="Saídas" fill="#dca93b" radius={[4, 4, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
          <div className="mt-1 flex justify-center gap-5 text-[10px] text-slate-500">
            <span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-emerald-500" />Entradas</span>
            <span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-amber-400" />Saídas</span>
          </div>
        </Panel>

        <Panel title="Últimos lançamentos" icon={<FileChartColumn size={18} />} actionHref="/movimentacoes">
          <div className="divide-y divide-slate-100">
            {recent.length ? recent.map((x) => {
              const entry = x.tipo.includes("entrada");
              return (
                <div key={x.id} className="flex items-center gap-3 py-2.5">
                  <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${entry ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"}`}>{entry ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-medium text-[#17324d]">{x.descricao || (entry ? "Recebimento" : "Pagamento")}</p>
                    <span className="text-[10px] text-slate-400">{new Date(x.data).toLocaleDateString("pt-BR")}</span>
                  </div>
                  <span className={`text-[11px] font-semibold ${entry ? "text-emerald-600" : "text-rose-600"}`}>{brl(Number(x.valor))}</span>
                  <MoreHorizontal size={14} className="text-slate-400" />
                </div>
              );
            }) : <div className="py-12 text-center text-xs text-slate-400">Nenhum lançamento recente.</div>}
          </div>
        </Panel>

        <Panel title="Acesso rápido" icon={<Zap size={18} />}>
          <div className="grid grid-cols-3 gap-2.5">
            <Quick href="/movimentacoes" icon={<Plus size={19} />} label="Novo lançamento" />
            <Quick href="/despesas" icon={<FileChartColumn size={19} />} label="Contas a pagar" />
            <Quick href="/relatorios" icon={<BarChart3 size={19} />} label="Relatórios" />
            <Quick href="/usuarios" icon={<UsersRound size={19} />} label="Gerenciar usuários" />
            <Quick href={driveAccountUrl} icon={<Cloud size={19} />} label="Abrir Drive" external />
            <Quick href="/suporte" icon={<Headphones size={19} />} label="Suporte" />
          </div>
        </Panel>
      </section>

      <footer className="flex flex-col gap-2 px-2 pt-1 text-[10px] text-slate-400 sm:flex-row sm:items-center sm:justify-between">
        <span>MW TECH Control &nbsp;•&nbsp; Sistemas e Soluções Digitais &nbsp;•&nbsp; Gestão mais simples. Resultados maiores.</span>
        <span className="flex items-center gap-3"><span>Privacidade</span><span>Termos de uso</span><span>Suporte</span><span className="flex items-center gap-1.5 text-emerald-600"><i className="size-2 rounded-full bg-emerald-500" /><a href="/monitoramento">Consultar operação</a></span></span>
      </footer>
    </div>
  );
}

function BusinessRow({ label, detail, status, href }: { label: string; detail: string; status: string; href?: string }) {
  const content = <><div className="min-w-0 flex-1"><p className="text-sm font-medium">{label}</p><p className="mt-0.5 text-xs text-slate-500">{detail}</p></div><span className="shrink-0 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600">{status}</span></>;
  return href ? <a href={href} className="flex items-center gap-3 border-l-2 border-l-[#bd975a] px-3 py-3 hover:bg-slate-50">{content}</a> : <div className="flex items-center gap-3 px-3 py-3">{content}</div>;
}

function MetricCard({ icon, title, value, hint, href, tone }: { icon: ReactNode; title: string; value: string; hint: string; href: string; tone: "green" | "orange" | "blue" | "purple" }) {
  const style = {
    green: "bg-emerald-50 text-emerald-700",
    orange: "bg-amber-50 text-amber-700",
    blue: "bg-slate-100 text-[#274c6b]",
    purple: "bg-slate-100 text-[#274c6b]",
  }[tone];
  return (
    <a href={href} className="group relative rounded-xl border border-slate-200 bg-white mw-dark-card px-4 py-3.5 shadow-sm transition-colors hover:border-slate-300">
      <div className="flex items-start gap-3">
        <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${style}`}>{icon}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-medium text-[#334155]">{title}</p>
          <p className="mt-1 truncate text-[22px] font-semibold tracking-[-.025em] text-[#0b2239]">{value}</p>
          <p className="mt-1 text-[12px] text-slate-500">{hint}</p>
          <p className="mt-2 text-right text-[11px] font-medium text-[#245477]">Ver detalhes →</p>
        </div>
      </div>
    </a>
  );
}

function Panel({ title, icon, subtitle, actionHref, rightLabel, children }: { title: string; icon: ReactNode; subtitle?: string; actionHref?: string; rightLabel?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white mw-dark-card p-4 shadow-sm">
      <div className="mb-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-lg bg-slate-50 mw-dark-inner text-[#1f4f7b]">{icon}</span>
          <div>
            <h2 className="text-[14px] font-semibold text-[#0b2239]">{title}</h2>
            {subtitle && <p className="text-[10px] text-slate-400">{subtitle}</p>}
          </div>
        </div>
        {actionHref ? <a href={actionHref} className="text-[10px] font-medium text-blue-600">Ver todos →</a> : rightLabel ? <span className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] text-slate-500">{rightLabel}</span> : null}
      </div>
      {children}
    </section>
  );
}

function DriveCard({ data, loading, error, refresh }: { data: DriveStorageUsage | null; loading: boolean; error: string; refresh: () => void }) {
  const pct = Math.max(0, Math.min(100, data?.percent || 0));
  const folders = data?.folders || [];
  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white mw-dark-card p-4 shadow-sm">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="relative grid size-10 place-items-center overflow-hidden rounded-lg bg-white mw-dark-card shadow-sm">
            <span className="absolute left-[8px] top-[4px] size-0 border-x-[9px] border-b-[17px] border-x-transparent border-b-[#1fa463]" />
            <span className="absolute bottom-[5px] left-[4px] h-[11px] w-[20px] skew-x-[-28deg] bg-[#1a73e8]" />
            <span className="absolute bottom-[5px] right-[4px] h-[11px] w-[20px] skew-x-[28deg] bg-[#fbbc04]" />
          </span>
          <div><h2 className="text-[15px] font-semibold text-[#0b2239]">Google Drive</h2><p className="text-[10px] text-slate-400">Armazenamento corporativo da MW TECH</p></div>
        </div>
        <div className="flex items-center gap-2">
          <a href={driveAccountUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-medium text-slate-600">Abrir no Drive <ExternalLink size={12} /></a>
          <button onClick={refresh} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-500"><RefreshCw size={13} className={loading ? "animate-spin" : ""} /></button>
          <button type="button" className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-400"><MoreHorizontal size={14} /></button>
        </div>
      </div>

      {error && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-[10px] text-amber-700">{error}</p>}

      <div className="grid gap-4 lg:grid-cols-[.92fr_1.4fr]">
        <div className="rounded-xl bg-[#102a43] p-4 text-white">
          <p className="text-[10px] font-medium text-slate-300">Uso do armazenamento</p>
          <div className="mt-1.5 flex items-end justify-between gap-3">
            <p className="text-[30px] font-semibold tracking-[-.03em]">{pct.toFixed(1)}%</p>
            <p className="pb-1 text-[10px] text-slate-300">{Number(data?.usedGb || 0).toFixed(2)} GB de {Number(data?.totalGb || 0).toFixed(0)} GB</p>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-mw-accent" style={{ width: `${pct}%` }} /></div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-white/[.07] px-3 py-2.5"><p className="text-[10px] text-slate-300">Disponível</p><p className="mt-1 text-[13px] font-semibold">{Number(data?.availableGb || 0).toFixed(2)} GB</p></div>
            <div className="rounded-lg bg-white/[.07] px-3 py-2.5"><p className="text-[10px] text-slate-300">Plano</p><p className="mt-1 text-[13px] font-semibold">{Number(data?.totalGb || 0).toFixed(0)} GB</p></div>
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between"><p className="text-[11px] font-medium text-[#18324d]">Pastas monitoradas</p><span className="text-[10px] text-slate-400">{folders.length} pasta{folders.length === 1 ? "" : "s"}</span></div>
          <div className="space-y-2">
            {folders.length ? folders.slice(0, 3).map((folder) => (
              <div key={folder.id} className="mw-drive-folder-row flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600"><Folder size={16} /></span>
                <div className="min-w-0 flex-1"><p className="mw-drive-folder-name truncate text-[11px] font-medium text-[#17324d]">{folder.name}</p><p className="mw-drive-folder-meta mt-0.5 text-[10px] text-slate-400">{folder.files} arquivos • {folder.folders} pastas</p></div>
                <span className="mw-drive-folder-size text-[11px] font-semibold text-[#17324d]">{folder.usedGb.toFixed(2)} GB</span>
                <MoreHorizontal size={14} className="text-slate-400" />
              </div>
            )) : <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-[11px] text-slate-400">Nenhuma pasta monitorada.</div>}
          </div>
          <a href="/armazenamento" className="mt-2.5 flex min-h-[34px] items-center justify-center gap-2 rounded-lg border border-dashed border-slate-200 text-[10px] font-medium text-blue-600 hover:bg-blue-50/40"><Plus size={14} />Ver armazenamento completo</a>
        </div>
      </div>
    </section>
  );
}

function InfoRow({ icon, label, subtitle, value, success = false }: { icon: ReactNode; label: string; subtitle: string; value: string; success?: boolean }) {
  return <div className="flex items-center gap-3 rounded-xl bg-slate-50 mw-dark-inner px-3 py-3"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white mw-dark-card text-blue-600 shadow-sm">{icon}</span><div className="min-w-0 flex-1"><p className="text-[11px] font-medium text-[#17324d]">{label}</p><p className="text-[10px] text-slate-400">{subtitle}</p></div><span className={`text-[12px] font-semibold ${success ? "text-emerald-600" : "text-[#17324d]"}`}>{value}</span></div>;
}

function Quick({ href, icon, label, external = false }: { href: string; icon: ReactNode; label: string; external?: boolean }) {
  return <a href={href} target={external ? "_blank" : undefined} rel={external ? "noreferrer" : undefined} className="flex min-h-[76px] flex-col items-center justify-center gap-2 rounded-xl bg-slate-50 mw-dark-inner px-2 text-center text-[10px] font-medium text-[#17324d] transition  hover:bg-blue-50 hover:text-blue-700">{icon}<span>{label}</span></a>;
}

function buildChart(rows: Movement[]) {
  const now = new Date();
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const list = rows.filter((x) => onlyDate(x.data).startsWith(key));
    return {
      mes: d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""),
      entradas: list.filter((x) => x.tipo.includes("entrada")).reduce((sum, x) => sum + Number(x.valor || 0), 0),
      saidas: list.filter((x) => x.tipo.includes("saida")).reduce((sum, x) => sum + Number(x.valor || 0), 0),
    };
  });
}
