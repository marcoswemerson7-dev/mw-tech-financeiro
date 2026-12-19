import { Link } from "react-router-dom";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  ArrowDownRight,
  Wallet, CalendarDays, BadgeCheck, Activity, Network, ClipboardCheck,
  ArrowUpRight,
  BarChart3,
  Building2,
  Cloud,
  ExternalLink,
  FileChartColumn,
  Folder,
  Headphones,
  Landmark,
  ChevronRight,
  Plug,
  Scale,
  PanelsTopLeft,
  Plus,
  RefreshCw,
  ReceiptText,
  ClipboardList,
  UsersRound,
  Zap,
} from "lucide-react";
import { getAccounts, getMovements, type Movement } from "../lib/finance";
import { isAppwriteConfigured as isConfigured } from "../lib/appwrite";
import { useAuth } from "../lib/auth";
import { getDriveStorageUsage, type DriveStorageUsage } from "../services/googleDrive";
import { getManagedSystems, type ManagedSystem } from "../services/managedSystems";
import { getExpenses } from "../services/expenses";
import { summarizePayables, type PayableExpense } from "../lib/payables";
import { getTeamAccess, type TeamAccess } from "../services/teamAccess";

const brl = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value || 0));
const fmt = (value: number, digits = 2) => Number(value).toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const onlyDate = (value: unknown) => String(value || "").slice(0, 10);
const driveAccountUrl = "https://drive.google.com/drive/u/0/my-drive?authuser=arquivoscplrg%40gmail.com";

export default function Dashboard() {
  const { session } = useAuth();
  const [refreshVersion, setRefreshVersion] = useState(0);
  const driveRequest = useRef(0);
  const touchStart = useRef<{x: number; y: number} | null>(null);
  const [compactChart, setCompactChart] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 559px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 559px)");
    const update = () => setCompactChart(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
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
    let disposed = false;
    setFinanceStatus("loading");
    Promise.all([getMovements(500, refreshVersion > 0), getAccounts(refreshVersion > 0)]).then(([movements, accounts]) => {
      if (disposed) return;
      setRows(movements);
      setAccount(accounts.reduce((sum, item) => sum + Number(item.saldo_atual || 0), 0));
      setFinanceStatus("ready");
    }).catch(() => { if (!disposed) setFinanceStatus("unavailable"); });
    getManagedSystems(refreshVersion > 0).then((systems) => {
      if (disposed) return;
      setSystemsCount(systems.length);
      setActiveSystemsCount(systems.filter((item: ManagedSystem) => item.status === "ativo").length);
    }).catch(() => undefined);
    getTeamAccess().then((users) => {
      if (disposed) return;
      setUsersCount(users.filter((item: TeamAccess) => item.status === "ativo").length);
    }).catch(() => undefined);
    return () => { disposed = true; };
  }, [refreshVersion]);

  const loadDrive = (force = false) => {
    if (!isConfigured) {
      setDriveLoading(false);
      return;
    }
    const request = ++driveRequest.current;
    setDriveLoading(true);
    setDriveError("");
    getDriveStorageUsage(force)
      .then(result => { if (driveRequest.current === request) setDrive(result); })
      .catch((e: Error) => { if (driveRequest.current === request) setDriveError(e.message); })
      .finally(() => { if (driveRequest.current === request) setDriveLoading(false); });
  };

  useEffect(() => loadDrive(refreshVersion > 0), [refreshVersion]);
  const [expenses, setExpenses] = useState<PayableExpense[]>([]);
  const [expensesStatus, setExpensesStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  useEffect(() => {
    if (!isConfigured) { setExpensesStatus("unavailable"); return; }
    let disposed = false;
    let inFlight = false;
    const refreshExpenses = async () => {
      if (disposed || inFlight) return;
      inFlight = true;
      setExpensesStatus("loading");
      try {
        const list = await getExpenses(true);
        if (!disposed) { setExpenses(list); setExpensesStatus("ready"); }
      } catch {
        if (!disposed) setExpensesStatus("unavailable");
      } finally { inFlight = false; }
    };
    void refreshExpenses();
    const resume = () => { if (document.visibilityState === "visible") void refreshExpenses(); };
    document.addEventListener("visibilitychange", resume);
    return () => { disposed = true; document.removeEventListener("visibilitychange", resume); };
  }, [refreshVersion]);

  const now = new Date();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const month = today.slice(0, 7);
  const prevDate = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1);
  const prevMonth = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, "0")}`;
  const isIn = (x: Movement) => x.tipo.includes("entrada");
  const isOut = (x: Movement) => x.tipo.includes("saida");
  const sum = (list: Movement[]) => list.reduce((total, x) => total + Number(x.valor || 0), 0);
  const current = rows.filter((x) => onlyDate(x.data).startsWith(month));
  const previous = rows.filter((x) => onlyDate(x.data).startsWith(prevMonth));
  const todayRows = current.filter((x) => onlyDate(x.data) === today);
  const receberHoje = sum(todayRows.filter(isIn));
  const recebimentosHoje = todayRows.filter(isIn).length;
  const entradasMes = sum(current.filter(isIn));
  const saidasMes = sum(current.filter(isOut));
  const entradasAnt = sum(previous.filter(isIn));
  const saidasAnt = sum(previous.filter(isOut));
  const resultadoMes = entradasMes - saidasMes;
  const ready = financeStatus === "ready";
  const money = (value: number) => ready ? brl(value) : "—";
  const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(new Date(`${month}-15T12:00:00`));
  const fallbackHint = financeStatus === "loading" ? "Carregando dados…" : "Dados financeiros indisponíveis";
  const chart = useMemo(() => buildChart(rows), [rows]);
  const recent = rows.slice(0, 5);
  const payables = useMemo(() => summarizePayables(expenses, today), [expenses, today]);
  const expensesReady = expensesStatus === "ready";
  const expensesHint = expensesStatus === "loading" ? "Consultando despesas…" : "Despesas indisponíveis";
  const pagarMoney = expensesReady ? brl(payables.todayTotal) : "—";
  const shortDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const pagarDetail = !expensesReady ? expensesHint
    : payables.overdueCount ? `${plural(payables.overdueCount, "conta")} em atraso · ${brl(payables.overdueTotal)}`
    : payables.todayCount ? `${plural(payables.todayCount, "conta")} com vencimento hoje`
    : payables.next ? `Próximo: ${brl(payables.next.amount)} em ${shortDate(payables.next.date)}`
    : "Nenhuma pendência";
  const receberDetail = !ready ? fallbackHint : recebimentosHoje ? plural(recebimentosHoje, "lançamento") : "Nenhum recebimento hoje";
  const displayName = String(session?.name || session?.email?.split("@")[0] || "Administrador").trim();
  const firstName = displayName.split(/\s+/)[0] || "Administrador";
  const hour = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", hour: "2-digit", hour12: false }).format(now));
  const greeting = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const dateLabel = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
  const refreshing = financeStatus === "loading" || expensesStatus === "loading" || driveLoading;
  const refreshDashboard = () => { if (!refreshing) setRefreshVersion(v => v + 1); };

  return (
    <div className="mw-finance-dashboard mx-auto w-full min-w-0 max-w-[1540px] space-y-4 pb-4"
      onTouchStart={e => { const t = e.touches[0]; touchStart.current = e.touches.length === 1 && window.scrollY <= 0 && !refreshing && !((e.target as HTMLElement).closest("input, textarea, select, button, a")) ? {x: t.clientX, y: t.clientY} : null; }}
      onTouchCancel={() => { touchStart.current = null; }}
      onTouchEnd={e => { const start = touchStart.current; touchStart.current = null; const end = e.changedTouches[0]; if (start && end && end.clientY - start.y > 85 && Math.abs(end.clientX - start.x) < 48 && window.scrollY <= 2) refreshDashboard(); }}>
      <section className="mw-app-welcome rounded-2xl border border-slate-200/90 px-5 py-5 shadow-sm sm:px-7">
        <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr] xl:items-center">
          <div className="min-w-0 relative">
            <button type="button" className="mw-mobile-only mw-dashboard-refresh" onClick={refreshDashboard} disabled={refreshing} aria-label="Atualizar painel" title="Atualizar painel"><RefreshCw size={17} className={refreshing ? "animate-spin" : ""}/></button>
            <p className="mw-desktop-only mw-welcome-greeting text-[11px] font-semibold uppercase tracking-[.16em] text-mw-accent-strong">{greeting}, {firstName}</p>
            <h1 className="mw-welcome-title mt-1 text-[26px] font-bold tracking-[-.02em] sm:text-[30px]"><span className="mw-desktop-only">Painel empresarial</span><span className="mw-mobile-only">{greeting}, {firstName}</span></h1>
            <p className="mw-welcome-date mt-1 text-[13px] font-medium"><span className="mw-desktop-only">Hoje é </span>{dateLabel}.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <TodayTile label="Recebido hoje" value={money(receberHoje)} detail={receberDetail} tone="in" href="/receitas" />
            <TodayTile label="A pagar hoje" value={pagarMoney} detail={pagarDetail} tone="out" href="/despesas?pendentes=1" alert={expensesReady && payables.overdueCount > 0} />
          </div>
        </div>
      </section>

      <section className="mw-mobile-only mw-quick-actions" aria-labelledby="quick-actions-heading">
        <div className="mw-launcher-heading"><h2 id="quick-actions-heading">Ações rápidas</h2></div>
        <div className="mw-quick-grid">
          {([["/receitas?novo=1", "Nova receita", ArrowDownRight], ["/despesas?novo=1", "Nova despesa", ArrowUpRight], ["/documentos-financeiros", "Preparar NFS-e", FileChartColumn], ["/certidoes", "Consultar certidões", BadgeCheck]] as const).map(([to,label,Icon]) => <Link key={to} to={to} className="mw-quick-action"><span><Icon size={19} strokeWidth={1.8}/></span>{label}</Link>)}
        </div>
      </section>
      <section className="mw-mobile-launcher mw-mobile-only" aria-labelledby="mobile-modules-heading">
        <div className="mw-launcher-heading"><h2 id="mobile-modules-heading">Meus módulos</h2></div>
        <div className="mw-launcher-grid">
          {([
            ["/caixa", "Caixa", Wallet], ["/movimentacoes", "Movimentações", ArrowUpRight],
            ["/despesas", "Contas a pagar", ReceiptText], ["/contas-receber", "Contas a receber", ArrowDownRight],
            ["/documentos-financeiros", "Notas fiscais", FileChartColumn], ["/certidoes", "Certidões", BadgeCheck],
            ["/clientes", "Clientes", UsersRound], ["/agenda", "Agenda", CalendarDays],
            ["/sistemas", "Sistemas e órgãos", PanelsTopLeft], ["/central-municipal", "Central Municipal", Network],
            ["/monitoramento", "Monitoramento", Activity], ["/despachante", "Despachante", ClipboardCheck],
            ["/relatorios", "Relatórios", BarChart3], ["/armazenamento", "Documentos", Folder],
            ["/suporte", "Suporte", Headphones],
          ] as const).map(([to, label, Icon]) => <Link key={to} to={to} className="mw-launcher-tile" data-area={["/caixa","/movimentacoes","/despesas","/contas-receber","/relatorios"].includes(to) ? "finance" : ["/documentos-financeiros","/certidoes","/armazenamento","/despachante"].includes(to) ? "fiscal" : "operations"}><span className="mw-launcher-icon"><Icon size={25} strokeWidth={1.8}/></span><span>{label}</span></Link>)}
        </div>
        <h2 className="mw-app-summary-heading">Resumo financeiro</h2>
      </section>

      <section className="mw-metric-grid grid gap-3 sm:grid-cols-2 2xl:grid-cols-4 [&>*]:min-w-0">
        <MetricCard icon={<Landmark size={20}/>} title="Saldo consolidado" value={money(account)} hint={ready ? "Todas as contas bancárias" : fallbackHint} href="/caixa" tone="blue"/>
        <MetricCard icon={<ArrowUpRight size={20}/>} title="Entradas do mês" value={money(entradasMes)} hint={ready ? <Delta current={entradasMes} previous={entradasAnt} label={monthLabel} /> : fallbackHint} href="/movimentacoes" tone="green"/>
        <MetricCard icon={<ArrowDownRight size={20}/>} title="Saídas do mês" value={money(saidasMes)} hint={ready ? <Delta current={saidasMes} previous={saidasAnt} label={monthLabel} inverse /> : fallbackHint} href="/despesas" tone="orange"/>
        <MetricCard icon={<Scale size={20}/>} title="Resultado do mês" value={money(resultadoMes)} hint={ready ? <span className="capitalize-first">Entradas − saídas · {monthLabel}</span> : fallbackHint} href="/relatorios" tone={resultadoMes < 0 ? "orange" : "green"} valueTone={ready ? (resultadoMes < 0 ? "neg" : "pos") : undefined}/>
      </section>

      <section className="grid gap-3 xl:grid-cols-[1.45fr_1fr] [&>*]:min-w-0">
        <Panel title="Fluxo de caixa" icon={<BarChart3 size={18} />} subtitle={compactChart ? "Últimos 6 meses · valores em R$" : "Entradas, saídas e resultado dos últimos 6 meses"} actionHref="/relatorios" actionLabel="Relatórios">
          <ResponsiveContainer width="100%" height={compactChart ? 205 : 240}>
            <ComposedChart data={chart} barGap={4} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#e9eef5" vertical={false} />
              <XAxis dataKey="mes" axisLine={false} tickLine={false} interval={0} tick={(props: { x?: number; y?: number; payload?: { value: string; index: number } }) => { const item = chart[props.payload?.index ?? 0]; return <g transform={`translate(${props.x ?? 0},${props.y ?? 0})`}><text dy={14} textAnchor="middle" fontSize={12} fill={item?.vazio ? "#cbd5e1" : "#64748b"}>{props.payload?.value}</text>{item?.vazio && <text dy={28} textAnchor="middle" fontSize={10} fill="#cbd5e1">{compactChart ? "sem mov." : "sem movimento"}</text>}</g>; }} height={40} />
              <YAxis axisLine={false} tickLine={false} width={compactChart ? 47 : 64} tick={{ fontSize: 11, fill: "var(--mw-muted)" }} tickFormatter={compactChart ? compactNumber : compact} />
              <Tooltip formatter={(v, name) => [v === null || v === undefined ? "—" : brl(Number(v)), String(name)]} contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }} />
              <Bar dataKey="entradas" name="Entradas" fill="#2f9e77" radius={[4, 4, 0, 0]} maxBarSize={26} />
              <Bar dataKey="saidas" name="Saídas" fill="#d08a63" radius={[4, 4, 0, 0]} maxBarSize={26} />
              <Line className="mw-result-line" dataKey="resultado" name="Resultado" type="monotone" stroke="#10243a" strokeWidth={2} dot={{ r: 3.5, strokeWidth: 2, fill: "#fff" }} connectNulls={false} />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="mw-chart-legend mt-2 flex flex-wrap justify-center gap-5 text-[12px] font-medium text-slate-500">
            <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-[#2f9e77]" />Entradas</span>
            <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-sm bg-[#d08a63]" />Saídas</span>
            <span className="flex items-center gap-1.5"><i className="mw-result-legend h-0.5 w-4 rounded bg-[#10243a]" />Resultado</span>
          </div>
        </Panel>

        <Panel title="Últimos lançamentos" icon={<FileChartColumn size={18} />} actionHref="/movimentacoes">
          <div className="divide-y divide-slate-100">
            {recent.length ? recent.map((x) => {
              const entry = isIn(x);
              return (
                <div key={x.id} className="mw-recent-row flex items-center gap-3 py-2.5">
                  <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${entry ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"}`}>{entry ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />}</span>
                  <div className="min-w-0 flex-1">
                    {(() => { const info = describeMovement(x, entry); return <>
                      <p className="truncate text-[13.5px] font-semibold text-[#17324d]">{info.title}</p>
                      <span className="mw-recent-detail block truncate text-[12px] text-slate-500">{[info.party, x.categorias_financeiras?.nome, x.contas_bancarias?.nome, new Date(`${onlyDate(x.data)}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "")].filter(Boolean).join(" · ")}</span>
                    </>; })()}
                  </div>
                  <span className={`whitespace-nowrap text-[13px] font-semibold tabular-nums ${entry ? "text-emerald-700" : "text-rose-700"}`}>{entry ? "+" : "−"} {brl(Number(x.valor))}</span>
                </div>
              );
            }) : <div className="py-12 text-center text-[13px] text-slate-500">{ready ? "Nenhum lançamento registrado ainda." : fallbackHint}</div>}
          </div>
        </Panel>
      </section>

      <section className="grid gap-3 xl:grid-cols-[1fr_1fr_.9fr] [&>*]:min-w-0">
        <Panel title="Pendências do dia" icon={<ClipboardList size={18}/>}>
          <div className="divide-y divide-slate-100">
            <BusinessRow label="Contas a pagar" detail={expensesReady ? `${plural(payables.todayCount, "conta")} hoje · ${pagarMoney}${payables.overdueCount ? ` · ${plural(payables.overdueCount, "conta")} em atraso` : ""}` : expensesHint} href="/despesas?pendentes=1" status={!expensesReady ? "info" : payables.overdueCount ? "danger" : payables.todayCount ? "warning" : "ok"} statusLabel={!expensesReady ? "Consultar" : payables.overdueCount ? "Em atraso" : payables.todayCount ? "Hoje" : "Em dia"}/>
            <BusinessRow label="Recebimentos de hoje" detail={ready ? `${plural(recebimentosHoje, "entrada")} hoje · ${money(receberHoje)}` : fallbackHint} href="/receitas" status={recebimentosHoje ? "info" : "ok"} statusLabel={recebimentosHoje ? "Hoje" : "Em dia"}/>
            <BusinessRow label="Certidões negativas" detail="Documentos e validades da empresa" href="/certidoes" status="info" statusLabel="Abrir"/>
            <BusinessRow label="Chamados de suporte" detail="Atendimentos em andamento" href="/suporte" status="info" statusLabel="Abrir"/>
          </div>
        </Panel>

        <Panel title="Sistemas e órgãos" icon={<Building2 size={18} />} actionHref="/sistemas">
          <div className="space-y-2">
            <InfoRow icon={<Building2 size={16} />} label="Órgãos gerenciados" subtitle="Prefeituras e entidades" value={String(systemsCount)} />
            <InfoRow icon={<PanelsTopLeft size={16} />} label="Sistemas ativos" subtitle="Em funcionamento" value={String(activeSystemsCount)} />
            <InfoRow icon={<UsersRound size={16} />} label="Usuários ativos" subtitle="Acessos habilitados" value={String(usersCount)} />
          </div>
        </Panel>

        <Panel title="Acesso rápido" icon={<Zap size={18} />}>
          <div className="grid grid-cols-3 gap-2">
            <Quick href="/movimentacoes" icon={<Plus size={18} />} label="Novo lançamento" />
            <Quick href="/despesas" icon={<ReceiptText size={18} />} label="Contas a pagar" />
            <Quick href="/relatorios" icon={<BarChart3 size={18} />} label="Relatórios" />
            <Quick href="/documentos-financeiros" icon={<FileChartColumn size={18} />} label="Notas fiscais" />
            <Quick href={driveAccountUrl} icon={<Cloud size={18} />} label="Abrir Drive" external />
            <Quick href="/suporte" icon={<Headphones size={18} />} label="Suporte" />
          </div>
        </Panel>
      </section>

      <DriveCard data={drive} loading={driveLoading} error={driveError} refresh={() => loadDrive(true)} />

      <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white/60 mw-dark-card px-5 py-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-100 mw-dark-inner text-slate-600"><Plug size={18} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-[#0b2239]">Integrações fiscais pendentes</p>
          <p className="mt-0.5 text-[12px] text-slate-500">Emissão de NFS-e, DAS/Simples Nacional, INSS/IRRF e calendário contábil serão exibidos aqui após a integração oficial.</p>
        </div>
        <Link to="/configuracoes" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white mw-dark-card px-3 py-2 text-[12px] font-semibold text-[#10243a] hover:border-slate-300">Configurar <ChevronRight size={14} /></Link>
      </section>
    </div>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const compactNumber = (v: number) => new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(v);
const compact = (v: number) => `R$ ${compactNumber(v)}`;

function Delta({ current, previous, label, inverse = false }: { current: number; previous: number; label: string; inverse?: boolean }) {
  if (!previous) return <span className="capitalize-first">{label}</span>;
  const pct = ((current - previous) / previous) * 100;
  const up = pct >= 0;
  const good = inverse ? !up : up;
  return <span><span className={`font-semibold ${good ? "text-emerald-700" : "text-rose-700"}`}>{up ? "▲" : "▼"} {Math.abs(pct).toFixed(0)}%</span> <span>vs. mês anterior</span></span>;
}

function TodayTile({ label, value, detail, tone, href, alert = false }: { label: string; value: string; detail: string; tone: "in" | "out"; href: string; alert?: boolean }) {
  return (
    <Link to={href} className="mw-today-tile rounded-xl border border-slate-200 bg-slate-50 mw-dark-inner px-4 py-3 transition-colors hover:border-slate-300">
      <p className="flex items-center gap-1.5 text-[12px] font-medium text-slate-600">
        <i className={`size-2 rounded-full ${tone === "in" ? "bg-emerald-500" : "bg-[#d08a63]"}`} />{label}
      </p>
      <p className="mt-1 text-[20px] font-bold tracking-[-.02em] text-[#0b2239] tabular-nums"><Amount value={value} /></p>
      <p className={`truncate text-[12px] ${alert ? "font-semibold text-rose-700" : "text-slate-500"}`}>{detail}</p>
    </Link>
  );
}

function Amount({ value }: { value: string }) {
  const match = /^(-?)\s*R\$\s*(.*)$/.exec(value.replace(/ /g, " "));
  if (!match) return <>{value}</>;
  return <><span className="mr-1 align-[.18em] text-[.58em] font-semibold text-slate-400">{match[1]}R$</span>{match[2]}</>;
}

const statusStyles = {
  ok: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
  warning: "bg-amber-50 text-amber-800 ring-amber-600/20",
  danger: "bg-rose-50 text-rose-700 ring-rose-600/15",
  info: "bg-slate-100 text-slate-700 ring-slate-500/15",
};
const dotStyles = { ok: "bg-emerald-500", warning: "bg-amber-500", danger: "bg-rose-500", info: "bg-slate-400" };

function BusinessRow({ label, detail, status, statusLabel, href }: { label: string; detail: string; status: keyof typeof statusStyles; statusLabel: string; href: string }) {
  return (
    <Link to={href} className="mw-row-link -mx-2 flex items-center gap-3 rounded-lg px-2 py-3 transition-colors">
      <div className="min-w-0 flex-1"><p className="text-[13px] font-semibold text-[#17324d]">{label}</p><p className="mt-0.5 truncate text-[12px] text-slate-500">{detail}</p></div>
      <span className={`mw-status-pill mw-status-${status} inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${statusStyles[status]}`}><i className={`size-1.5 rounded-full ${dotStyles[status]}`} />{statusLabel}</span>
      <ChevronRight size={15} className="shrink-0 text-slate-400" />
    </Link>
  );
}

function MetricCard({ icon, title, value, hint, href, tone, valueTone }: { icon: ReactNode; title: string; value: string; hint: ReactNode; href: string; tone: "green" | "orange" | "blue"; valueTone?: "pos" | "neg" }) {
  const style = {
    green: "bg-emerald-50 text-emerald-700",
    orange: "bg-[#f8ece4] text-[#a2603b]",
    blue: "bg-slate-100 text-[#224466]",
  }[tone];
  return (
    <Link to={href} className="mw-metric-card group rounded-xl border border-slate-200 bg-white mw-dark-card px-5 py-4 shadow-sm transition hover:border-slate-300 hover:shadow-md">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] font-semibold text-[#334155]">{title}</p>
        <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${style}`}>{icon}</span>
      </div>
      <p className={`mt-2 truncate text-[26px] font-bold tracking-[-.025em] tabular-nums ${valueTone === "neg" ? "text-rose-700" : "text-[#0b2239]"}`}><Amount value={value} /></p>
      <p className="mt-1 flex items-center justify-between gap-2 text-[12px] text-slate-500"><span className="min-w-0 truncate">{hint}</span><ChevronRight size={15} className="shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500" /></p>
    </Link>
  );
}

function Panel({ title, icon, subtitle, actionHref, actionLabel = "Ver todos", children }: { title: string; icon: ReactNode; subtitle?: string; actionHref?: string; actionLabel?: string; children: ReactNode }) {
  return (
    <section className="mw-dashboard-panel rounded-2xl border border-slate-200/90 bg-white mw-dark-card p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-100 mw-dark-inner text-[#224466]">{icon}</span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[#0b2239]">{title}</h2>
            {subtitle && <p className="text-[12px] text-slate-500">{subtitle}</p>}
          </div>
        </div>
        {actionHref && <Link to={actionHref} className="inline-flex shrink-0 items-center gap-0.5 text-[12px] font-semibold text-mw-accent-strong hover:underline">{actionLabel}<ChevronRight size={14} /></Link>}
      </div>
      {children}
    </section>
  );
}

function DriveCard({ data, loading, error, refresh }: { data: DriveStorageUsage | null; loading: boolean; error: string; refresh: () => void }) {
  const pct = Math.max(0, Math.min(100, data?.percent || 0));
  const folders = data?.folders || [];
  return (
    <section className="mw-drive-card min-w-0 rounded-2xl border border-slate-200/90 bg-white mw-dark-card p-4 shadow-sm">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-white mw-dark-card shadow-sm">
            <span className="absolute left-[8px] top-[4px] size-0 border-x-[9px] border-b-[17px] border-x-transparent border-b-[#1fa463]" />
            <span className="absolute bottom-[5px] left-[4px] h-[11px] w-[20px] skew-x-[-28deg] bg-[#1a73e8]" />
            <span className="absolute bottom-[5px] right-[4px] h-[11px] w-[20px] skew-x-[28deg] bg-[#fbbc04]" />
          </span>
          <div className="min-w-0"><h2 className="text-[15px] font-semibold text-[#0b2239]">Google Drive</h2><p className="text-[12px] text-slate-400">Armazenamento corporativo da MW TECH</p></div>
        </div>
        <div className="flex items-center gap-2">
          <a href={driveAccountUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-[12px] font-medium text-slate-600">Abrir no Drive <ExternalLink size={12} /></a>
          <button type="button" aria-label="Atualizar armazenamento" disabled={loading} onClick={refresh} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-500"><RefreshCw size={13} className={loading ? "animate-spin" : ""} /></button>
          <Link to="/armazenamento" aria-label="Detalhes do armazenamento" className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-500"><ChevronRight size={16}/></Link>
        </div>
      </div>

      {error && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-700">{error}</p>}

      <div className="mw-drive-grid grid min-w-0 gap-4 lg:grid-cols-[minmax(0,.92fr)_minmax(0,1.4fr)]">
        <div className="mw-drive-usage min-w-0 rounded-xl bg-[#102a43] p-4 text-white">
          <p className="text-[12px] font-medium text-slate-300">Uso do armazenamento</p>
          <div className="mw-drive-usage-top mt-1.5 flex flex-wrap items-end justify-between gap-2">
            <p className="text-[30px] font-semibold tracking-[-.03em]">{data ? fmt(pct, 1) + "%" : "—"}</p>
            <p className="pb-1 text-[12px] text-slate-300">{data ? `${fmt(data.usedGb)} GB de ${fmt(data.totalGb, 0)} GB` : loading ? "Consultando…" : "Dados indisponíveis"}</p>
          </div>
          <div className="mw-drive-progress mt-3 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-mw-accent" style={{ width: `${pct}%` }} /></div>
          <div className="mw-drive-stats mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-white/[.07] px-3 py-2.5"><p className="text-[12px] text-slate-300">Disponível</p><p className="mt-1 text-[13px] font-semibold">{data ? fmt(data.availableGb) + " GB" : "—"}</p></div>
            <div className="rounded-lg bg-white/[.07] px-3 py-2.5"><p className="text-[12px] text-slate-300">Plano</p><p className="mt-1 text-[13px] font-semibold">{data ? fmt(data.totalGb, 0) + " GB" : "—"}</p></div>
          </div>
        </div>

        <div className="min-w-0">
          <div className="mb-2 flex items-center justify-between"><p className="text-[11px] font-medium text-[#18324d]">Pastas monitoradas</p><span className="text-[12px] text-slate-400">{folders.length} pasta{folders.length === 1 ? "" : "s"}</span></div>
          <div className="space-y-2">
            {folders.length ? folders.slice(0, 3).map((folder) => (
              <div key={folder.id} className="mw-drive-folder-row min-w-0 flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5">
                <span className="mw-drive-folder-icon grid size-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600"><Folder size={16} /></span>
                <div className="min-w-0 flex-1"><p className="mw-drive-folder-name break-words text-[13px] font-medium text-[#17324d]">{folder.name}</p><p className="mw-drive-folder-meta mt-0.5 text-[12px] text-slate-400">{fmt(folder.files, 0)} arquivos • {fmt(folder.folders, 0)} pastas</p></div>
                <span className="mw-drive-folder-size shrink-0 whitespace-nowrap text-[11px] font-semibold text-[#17324d]">{fmt(folder.usedGb)} GB</span>
              </div>
            )) : <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-[11px] text-slate-400">{loading ? "Consultando pastas…" : data ? "Nenhuma pasta monitorada." : "Dados das pastas indisponíveis."}</div>}
          </div>
          <Link to="/armazenamento" className="mt-2.5 flex min-h-[34px] items-center justify-center gap-2 rounded-lg border border-dashed border-slate-200 text-[12px] font-semibold text-mw-accent-strong hover:bg-slate-50"><Plus size={14} />Ver armazenamento completo</Link>
        </div>
      </div>
    </section>
  );
}

function InfoRow({ icon, label, subtitle, value, success = false }: { icon: ReactNode; label: string; subtitle: string; value: string; success?: boolean }) {
  return <div className="flex items-center gap-3 rounded-xl bg-slate-50 mw-dark-inner px-3 py-3"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white mw-dark-card text-[#224466] shadow-sm">{icon}</span><div className="min-w-0 flex-1"><p className="text-[13px] font-medium text-[#17324d]">{label}</p><p className="text-[12px] text-slate-400">{subtitle}</p></div><span className={`text-[15px] font-bold tabular-nums ${success ? "text-emerald-600" : "text-[#17324d]"}`}>{value}</span></div>;
}

function Quick({ href, icon, label, external = false }: { href: string; icon: ReactNode; label: string; external?: boolean }) {
  const className = "flex min-h-[72px] flex-col items-center justify-center gap-2 rounded-xl bg-slate-50 mw-dark-inner px-2 text-center text-[12px] font-medium text-[#17324d] transition hover:bg-slate-100 hover:text-[#10243a]";
  return external ? <a href={href} target="_blank" rel="noreferrer" className={className}>{icon}<span>{label}</span></a> : <Link to={href} className={className}>{icon}<span>{label}</span></Link>;
}

const LOWER_WORDS = new Set(["da", "das", "de", "do", "dos", "e"]);
function niceCase(text: string) {
  const letters = text.replace(/[^A-Za-zÀ-ÿ]/g, "");
  if (!letters || letters !== letters.toUpperCase() || /^\S{1,4}$/.test(text.trim())) return text;
  return text.toLowerCase().split(/\s+/).map((w, i) => i > 0 && LOWER_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}
function describeMovement(x: Movement, entry: boolean) {
  const raw = String(x.descricao || "").trim();
  const [head, ...rest] = raw.split(/\s+[—–-]\s+/);
  const tail = rest.join(" — ").trim();
  const partyMatch = /^(pago para|recebido de|pagamento para|recebimento de)\s+(.+)$/i.exec(head || "");
  if (partyMatch) {
    const party = niceCase(partyMatch[2]);
    const title = tail ? niceCase(tail.charAt(0).toUpperCase() + tail.slice(1)) : party;
    return { title, party: tail && title.toLowerCase() !== party.toLowerCase() ? `${entry ? "De" : "Para"} ${party}` : "" };
  }
  return { title: niceCase(raw) || (entry ? "Recebimento" : "Pagamento"), party: "" };
}

function buildChart(rows: Movement[]) {
  const now = new Date();
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const list = rows.filter((x) => onlyDate(x.data).startsWith(key));
    return {
      mes: d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""),
      vazio: list.length === 0,
      entradas: list.length ? list.filter((x) => x.tipo.includes("entrada")).reduce((sum, x) => sum + Number(x.valor || 0), 0) : null,
      saidas: list.length ? list.filter((x) => x.tipo.includes("saida")).reduce((sum, x) => sum + Number(x.valor || 0), 0) : null,
    };
  }).map((item) => ({ ...item, resultado: item.vazio ? null : (item.entradas ?? 0) - (item.saidas ?? 0) }));
}
