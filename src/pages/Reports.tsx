import { useEffect, useMemo, useState } from "react";
import { CalendarDays, FileSpreadsheet, Filter, Printer, ReceiptText, Search, ArrowDownUp } from "lucide-react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getReportData } from "../services/reports";
import "./reports.css";
import { money, Badge, dateOnly, formatDate, PageHeader, FinancialAmount, SkeletonRows } from "../components/UI";
type Mov = {
  id: string;
  data: string;
  descricao: string;
  valor: number;
  tipo: "Receita" | "Despesa" | "Retirada";
  status: string;
  conta?: string;
  conta_resumo?: string;
  cliente?: string;
  categoria?: string;
};
type Company = {
  nome_empresa?: string;
  nome_fantasia?: string;
  razao_social?: string;
  cnpj?: string;
  endereco?: string;
  cidade?: string;
  estado?: string;
  cep?: string;
  telefone?: string;
  email?: string;
  logo_url?: string;
};
const today = new Date().toISOString().slice(0, 10);
export default function Reports() {
  const [from, setFrom] = useState(today.slice(0, 8) + "01"),
    [to, setTo] = useState(today),
    [mov, setMov] = useState<Mov[]>([]),
    [loading, setLoading] = useState(true),
    [loadError, setLoadError] = useState(""),
    [issuedAt, setIssuedAt] = useState(() => new Date().toLocaleString("pt-BR")),
    [company, setCompany] = useState<Company>({}),
    [receipt, setReceipt] = useState<Mov | null>(null),
    [typeFilter, setTypeFilter] = useState(""),
    [statusFilter, setStatusFilter] = useState(""),
    [search, setSearch] = useState(""),
    [sortDesc, setSortDesc] = useState(true);
  useEffect(() => {
    getReportData().then(({ movements, accounts, company }) => {
      const names = new Map(accounts.map((x) => [x.id, `${x.nome} · ${x.banco || "Conta"} · Ag. ${x.agencia || "—"} · Conta ${x.conta || "—"}`]));
      const shortNames = new Map(accounts.map((x) => [x.id, `${x.banco || x.nome || "Conta"} · Ag. ${x.agencia || "—"} · Conta ${x.conta || "—"}`]));
      setMov(movements.filter((x) => x.tipo !== "transferencia").map((x: any) => ({ id: x.id, data: x.data, descricao: x.descricao,
        valor: Number(x.valor), tipo: x.tipo === "entrada" ? "Receita" : x.tipo === "retirada" ? "Retirada" : "Despesa",
        status: "pago", conta_resumo: shortNames.get(x.conta_id || ""), conta: names.get(x.conta_id) || "Conta não informada", categoria: x.categorias_financeiras?.nome })) as Mov[]);
      setCompany(company);

    }).catch(() => { setLoadError("Não foi possível carregar os dados do relatório. Atualize a página para tentar novamente."); }).finally(() => setLoading(false));
  }, []);
  const filtered = useMemo(
    () =>
      mov
        .filter(
          (x) =>
            dateOnly(x.data) >= from &&
            dateOnly(x.data) <= to &&
            (!typeFilter || x.tipo === typeFilter) &&
            (!statusFilter || x.status === statusFilter) &&
            (!search.trim() || normalize(`${x.descricao} ${x.categoria || ""} ${x.conta || ""}`).includes(normalize(search.trim()))),
        )
        .sort((a, b) => (sortDesc ? -1 : 1) * dateOnly(a.data).localeCompare(dateOnly(b.data))),
    [mov, from, to, typeFilter, statusFilter, search, sortDesc],
  );
  const sums = {
    r: filtered
      .filter((x) => x.tipo === "Receita" && x.status === "pago")
      .reduce((a, x) => a + x.valor, 0),
    d: filtered
      .filter((x) => x.tipo === "Despesa" && x.status === "pago")
      .reduce((a, x) => a + x.valor, 0),
    t: filtered
      .filter((x) => x.tipo === "Retirada")
      .reduce((a, x) => a + x.valor, 0),
  };
  const resultado = sums.r - sums.d - sums.t;
  const margem = sums.r > 0 ? (resultado / sums.r) * 100 : null;
  const evolution = useMemo(() => buildEvolution(filtered, from, to), [filtered, from, to]);
  const byCategory = useMemo(() => {
    const groups = new Map<string, number>();
    filtered.filter((x) => x.tipo !== "Receita").forEach((x) => groups.set(x.categoria || "Sem categoria", (groups.get(x.categoria || "Sem categoria") || 0) + x.valor));
    const total = Array.from(groups.values()).reduce((a, v) => a + v, 0);
    return Array.from(groups, ([categoria, valor]) => ({ categoria, valor, pct: total ? (valor / total) * 100 : 0 })).sort((a, b) => b.valor - a.valor);
  }, [filtered]);
  const hasChartData = filtered.length > 0;
  const presets: Array<[string, () => [string, string]]> = [
    ["Este mês", () => [today.slice(0, 8) + "01", today]],
    ["Mês anterior", () => { const d = new Date(`${today.slice(0, 8)}01T12:00:00`); d.setMonth(d.getMonth() - 1); const start = d.toISOString().slice(0, 10); const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12).toISOString().slice(0, 10); return [start, end]; }],
    ["Últimos 90 dias", () => { const d = new Date(`${today}T12:00:00`); d.setDate(d.getDate() - 89); return [d.toISOString().slice(0, 10), today]; }],
    ["Este ano", () => [today.slice(0, 4) + "-01-01", today]],
  ];
  const activePreset = presets.find(([, fn]) => { const [a, b] = fn(); return a === from && b === to; })?.[0];
  const invalidPeriod = !from || !to || from > to;
  const canExport = !loading && !loadError && !invalidPeriod;
  const byAccount = Array.from(filtered.reduce((groups, x) => {
    const key = x.conta || "Conta não informada";
    const item = groups.get(key) || { conta: key, count: 0, entradas: 0, saidas: 0, retiradas: 0 };
    item.count += 1;
    if (x.tipo === "Receita") item.entradas += x.valor;
    else if (x.tipo === "Retirada") item.retiradas += x.valor;
    else item.saidas += x.valor;
    groups.set(key, item);
    return groups;
  }, new Map<string, { conta: string; count: number; entradas: number; saidas: number; retiradas: number }>()).values());
  async function print(r?: Mov) {
    if (!canExport) return;
    setReceipt(r || null);
    setIssuedAt(new Date().toLocaleString("pt-BR"));
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await document.fonts.ready;
    await Promise.all(Array.from(document.querySelectorAll<HTMLImageElement>(".report-screen-logo")).map((img) => img.decode().catch(() => undefined)));
    window.print();
  }
  function exportExcel() {
    if (!canExport) return;
    const lines = [
      ["Data", "Descrição", "Categoria", "Conta", "Tipo", "Valor", "Status"],
      ...filtered.map((x) => [
        formatDate(x.data),
        x.descricao,
        x.categoria || "",
        x.conta || "",
        x.tipo,
        x.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 }),
        x.status,
      ]),
    ];
    const blob = new Blob(
      [
        "\ufeff" +
          lines
            .map((r) =>
              r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(";"),
            )
            .join("\n"),
      ],
      { type: "text/csv;charset=utf-8" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `mw-tech-relatorio-${from}-${to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  return (
    <div className="space-y-6">
      <div className="no-print">
        <PageHeader
          title="Relatórios e recibos"
          subtitle="Consulte as movimentações realizadas e emita o demonstrativo financeiro do período."
        />
      </div>
      <div className="report-toolbar no-print">
        <div className="report-presets" role="group" aria-label="Períodos rápidos">
          {presets.map(([label, fn]) => <button key={label} type="button" aria-pressed={activePreset === label} className={activePreset === label ? "is-active" : ""} onClick={() => { const [a, b] = fn(); setFrom(a); setTo(b); }}>{label}</button>)}
        </div>
        <div className="report-filters">
          <label className="report-field"><span><CalendarDays size={14} /> Data inicial</span><input aria-label="Data inicial" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="report-field"><span><CalendarDays size={14} /> Data final</span><input aria-label="Data final" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <label className="report-field"><span><Filter size={14} /> Tipo</span>
            <select aria-label="Tipo de movimentação" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="">Todos os tipos</option><option value="Receita">Entradas</option><option value="Despesa">Saídas</option><option value="Retirada">Retiradas</option>
            </select></label>
          <label className="report-field"><span>Situação</span>
            <select aria-label="Situação da movimentação" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">Movimentações realizadas</option><option value="pago">Liquidado</option>
            </select></label>
          <label className="report-field report-field--search"><span><Search size={14} /> Buscar</span><input type="search" placeholder="Descrição, categoria ou conta" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
          <div className="report-actions">
            <button type="button" disabled={!canExport} onClick={() => print()} className="report-btn report-btn--primary"><Printer size={16} /> Imprimir / PDF</button>
            <button type="button" disabled={!canExport} onClick={exportExcel} className="report-btn"><FileSpreadsheet size={16} /> Excel</button>
          </div>
        </div>
      </div>
      {loading && <div className="no-print overflow-hidden rounded-2xl border border-slate-200 bg-white"><SkeletonRows rows={4} label="Carregando dados do relatório"/></div>}
      {loadError && <p role="alert" className="no-print text-red-700">{loadError}</p>}
      {invalidPeriod && <p role="alert" className="no-print text-red-700">Informe um período válido: a data inicial deve ser anterior ou igual à data final.</p>}
      {canExport && <section
        className={`report-sheet mx-auto max-w-[1400px] rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 ${receipt ? "print:hidden" : ""}`}
      >
        <PrintHeader company={company} issuedAt={issuedAt} title="Relatório financeiro" subtitle={`${format(from)} a ${format(to)}`} />
        <div className="report-scope"><span><b>Tipo:</b> {typeFilter || "Todas as movimentações"}</span><span><b>Situação:</b> {statusFilter ? "Liquidado" : "Movimentações realizadas"}</span><span><b>Registros:</b> {filtered.length}</span><span><b>Moeda:</b> Real (BRL)</span></div>
        <h3 className="report-section-title">01. Resumo financeiro</h3>
        <div className="report-summary grid overflow-hidden rounded-xl border border-slate-200 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ["Receitas recebidas", sums.r, "positive", "receita"],
            ["Despesas pagas", sums.d, "expense", "despesa"],
            ["Resultado antes das retiradas", sums.r - sums.d, "result", "resultado"],
            ["Retiradas", sums.t, "expense", "retirada"],
            ["Resultado líquido do período", sums.r - sums.d - sums.t, "result", "saldo"],
            ["Total de saídas", sums.d + sums.t, "expense", "despesa"],
          ].map(([n, v, tone, kind]) => (
            <div
              key={String(n)}
              className={`report-summary-card report-summary-card--${tone} border-b border-r border-slate-200 bg-slate-50/60 px-4 py-3`}
            >
              <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                {n}
              </span>
              <strong className="mt-1 block text-lg font-semibold tracking-tight">
                <FinancialAmount value={v} kind={String(kind)} />
              </strong>
              {n === "Resultado líquido do período" && margem !== null && <small className="report-summary-note">Margem líquida: {margem.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</small>}
            </div>
          ))}
        </div>
        {hasChartData && <div className="report-charts no-print no-break mt-4 grid gap-3 lg:grid-cols-[1.5fr_1fr]">
          <div className="report-chart-card">
            <h4>Evolução no período</h4>
            <p>Entradas, saídas (inclui retiradas) e resultado {evolution.byMonth ? "por mês" : "por dia"}</p>
            <ResponsiveContainer width="100%" height={220}>
              <ComposedChart data={evolution.data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#edf0f4" vertical={false} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#64748b" }} minTickGap={12} />
                <YAxis axisLine={false} tickLine={false} width={64} tick={{ fontSize: 11, fill: "#94a3b8" }} tickFormatter={compactMoney} />
                <Tooltip formatter={(v, name) => [money(v), String(name)]} contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }} />
                <Bar dataKey="entradas" name="Entradas" fill="#2f9e77" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                <Bar dataKey="saidas" name="Saídas" fill="#d08a63" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                <Line className="mw-result-line" dataKey="resultado" name="Resultado" type="monotone" stroke="#10243a" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
            <div className="report-legend"><span><i style={{ background: "#2f9e77" }} />Entradas</span><span><i style={{ background: "#d08a63" }} />Saídas</span><span><i className="mw-result-legend is-line" style={{ background: "#10243a" }} />Resultado</span></div>
          </div>
          <div className="report-chart-card">
            <h4>Saídas por categoria</h4>
            <p>Despesas e retiradas do período</p>
            {byCategory.length ? <ul className="report-category-bars">
              {byCategory.slice(0, 7).map((c) => <li key={c.categoria}>
                <div><span title={c.categoria}>{c.categoria}</span><b>{money(c.valor)}</b></div>
                <div className="report-bar-track"><i style={{ width: `${Math.max(2, c.pct)}%` }} /></div>
                <small>{c.pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</small>
              </li>)}
            </ul> : <p className="report-chart-empty">Nenhuma saída no período.</p>}
          </div>
        </div>}
        <h3 className="report-section-title">02. Movimentações detalhadas</h3>
        <div className="report-table-wrapper mt-4 overflow-x-auto rounded-lg border border-slate-200">
          {filtered.length ? (
            <table className="report-table w-full border-collapse text-left text-xs">
              <thead className="bg-[#061426] text-[10px] uppercase tracking-[0.12em] text-white">
                <tr>
                  {[
                    "Data",
                    "Descrição / Categoria",
                    "Conta bancária",
                    "Tipo",
                    "Valor",
                    "Status",
                    "Recibo",
                  ].map((x) => (
                    <th key={x} className={`px-3 py-2.5 ${x === "Recibo" ? "no-print" : ""} ${x === "Valor" ? "text-right" : ""}`}>
                      {x === "Data" ? <button type="button" className="report-sort" onClick={() => setSortDesc((v) => !v)} title={sortDesc ? "Mais recentes primeiro" : "Mais antigas primeiro"}>Data <ArrowDownUp size={12} className="no-print" /></button> : x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((x) => (
                  <tr key={x.tipo + x.id} className="border-b">
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{formatDate(x.data)}</td>
                    <td className="max-w-[260px] whitespace-normal break-words px-3 py-2.5 font-semibold text-slate-800">{x.descricao}<span className="report-category">{x.categoria || "Sem categoria informada"}</span></td>
                    <td className="max-w-[250px] whitespace-normal break-words px-3 py-2.5 text-slate-500">{x.conta_resumo || x.conta}</td>
                    <td className="whitespace-nowrap px-3 py-2.5"><span className={`report-type report-type--${x.tipo.toLowerCase()}`}>{x.tipo}</span></td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">
                      <FinancialAmount value={x.valor} kind={x.tipo} />
                    </td>
                    <td className="px-3">
                      <Badge status={x.status} />
                    </td>
                    <td className="no-print px-3 py-2.5">
                      <button className="report-icon-btn" disabled={!canExport} onClick={() => print(x)} title="Imprimir recibo" aria-label={`Imprimir recibo de ${x.descricao}`}>
                        <ReceiptText size={17} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={4}>Resultado líquido dos {filtered.length} registros</td><td className="report-number"><FinancialAmount value={resultado} kind="saldo" /></td><td></td><td className="no-print"></td></tr></tfoot>
            </table>
          ) : <div className="report-empty-state rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center">
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[#0b2b66]">Sem movimentações no período</p>
            <p className="mt-2 text-sm text-slate-500">Não foram encontrados lançamentos entre {format(from)} e {format(to)} para os filtros selecionados.</p>
          </div>}
        </div>
        {byAccount.length > 0 && <>
          <h3 className="report-section-title">03. Consolidação por conta bancária</h3>
          <div className="report-account-wrapper"><table className="report-account-table">
            <thead><tr><th>Conta bancária</th><th>Registros</th><th>Receitas</th><th>Despesas</th><th>Retiradas</th><th>Resultado</th></tr></thead>
            <tbody>{byAccount.map((x) => <tr key={x.conta}><td>{x.conta}</td><td>{x.count}</td><td>{money(x.entradas)}</td><td>{money(x.saidas)}</td><td>{money(x.retiradas)}</td><td>{money(x.entradas - x.saidas - x.retiradas)}</td></tr>)}</tbody>
          </table></div>
        </>}
        {byCategory.length > 0 && <>
          <h3 className="report-section-title">{byAccount.length > 0 ? "04" : "03"}. Saídas por categoria</h3>
          <div className="report-account-wrapper"><table className="report-account-table report-category-table">
            <thead><tr><th>Categoria</th><th>Valor</th><th>Participação</th></tr></thead>
            <tbody>{byCategory.map((c) => <tr key={c.categoria}><td>{c.categoria}</td><td>{money(c.valor)}</td><td>{c.pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</td></tr>)}</tbody>
            <tfoot><tr><td>Total de saídas</td><td>{money(sums.d + sums.t)}</td><td>100%</td></tr></tfoot>
          </table></div>
        </>}
        <div className="report-notes"><b>Critérios do demonstrativo</b><p>Valores apurados pelas movimentações realizadas nas datas e nos filtros indicados. Resultado líquido = receitas - despesas - retiradas. Transferências entre contas não compõem receitas ou despesas. O resultado do período não representa o saldo bancário acumulado. Obrigações pendentes não integram este demonstrativo.</p></div>
        <ReportFooter company={company} issuedAt={issuedAt} />
      </section>}
      {receipt && (
        <section className="receipt-sheet hidden bg-white p-10 print:block">
          <PrintHeader
            company={company}
            issuedAt={issuedAt}
            title="RECIBO"
            subtitle={`Nº ${receipt.id.slice(0, 8).toUpperCase()}`}
          />
          <div className="my-10 rounded-xl border-2 border-[#0b2b66] p-6 text-center">
            <p className="text-sm uppercase tracking-widest text-slate-500">
              Valor recebido
            </p>
            <strong className="text-3xl text-[#0b2b66]">
              {money(receipt.valor)}
            </strong>
          </div>
          <p className="leading-8">
            Recebemos de{" "}
            <b>{receipt.cliente || "________________________________"}</b> o
            valor acima referente a <b>{receipt.descricao}</b>, em{" "}
            <b>{formatDate(receipt.data)}</b>, pela conta <b>{receipt.conta}</b>.
          </p>
          <div className="mt-20 grid grid-cols-2 gap-12 text-center text-xs">
            <div className="border-t pt-2">Assinatura do responsável</div>
            <div className="border-t pt-2">
              {company.cidade || "Cidade"}, {format(today)}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
function PrintHeader({
  company,
  title,
  subtitle,
  issuedAt,
}: {
  issuedAt: string;
  company: Company;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="report-header mb-4 flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
      <div className="report-company-block flex min-w-0 items-start gap-4">
        <img
          src="/mw-tech-logo-horizontal.png"
          alt="MW TECH — Sistemas e Soluções Digitais"
          className="report-screen-logo"
        />
        <div className="report-company-details min-w-0 pt-0.5">
          <p className="report-company-name mt-1 max-w-[500px] text-[11px] font-semibold leading-snug text-slate-700">{company.razao_social || "MW TECH SISTEMAS LTDA"}</p>
          <p className="mt-1 text-[10px] font-semibold text-slate-500">CNPJ: {company.cnpj || "62.308.511/0001-12"}</p>
          <p className="mt-0.5 max-w-[520px] text-[10px] leading-snug text-slate-500">Endereço: {[company.endereco || "R. Antônio Pinto de Mesquita, 345", company.cidade ? `${company.cidade}${company.estado ? `/${company.estado}` : ""}` : "Bela Vista/PI", company.cep].filter(Boolean).join(" · ")}</p>
          <p className="mt-0.5 text-[10px] leading-snug text-slate-500">{[company.telefone, company.email || "marcoswemerson7@gmail.com"].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      <div className="report-meta rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-right">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#b7791f]">MW TECH Control</p>
        <h2 className="mt-1 text-xl font-semibold text-[#0b1d3a]">{title}</h2>
        <p className="mt-1 text-xs font-semibold text-slate-600">{subtitle}</p>
        <p className="mt-0.5 text-[11px] text-slate-500">Emitido em {issuedAt}</p>
      </div>
    </div>
  );
}
function ReportFooter({ company, issuedAt }: { company: Company; issuedAt: string }) {
  return <footer className="report-footer mt-7 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-slate-200 pt-3 text-[10px] text-slate-500">
    <span>Documento gerado pelo sistema <strong className="text-[#0b2b66]">MW TECH Control</strong></span>
    <span>{company.razao_social || "MW TECH SISTEMAS LTDA"} · CNPJ: {company.cnpj || "62.308.511/0001-12"}</span>
    <span>Emissão: {issuedAt}</span>
    <span className="report-page-number" aria-label="Número da página">Página </span>
  </footer>;
}
const format = formatDate;
const normalize = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const compactMoney = (v: number) => v === 0 ? "R$ 0" : `R$ ${new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(v)}`;
function buildEvolution(rows: Mov[], from: string, to: string) {
  const days = (new Date(`${to}T12:00:00`).getTime() - new Date(`${from}T12:00:00`).getTime()) / 86400000;
  const byMonth = days > 45;
  const keys: string[] = [];
  const cursor = new Date(`${from}T12:00:00`);
  const end = new Date(`${to}T12:00:00`);
  if (byMonth) cursor.setDate(1);
  while (cursor <= end && keys.length < 400) {
    keys.push(cursor.toISOString().slice(0, byMonth ? 7 : 10));
    if (byMonth) cursor.setMonth(cursor.getMonth() + 1); else cursor.setDate(cursor.getDate() + 1);
  }
  const map = new Map(keys.map((k) => [k, { entradas: 0, saidas: 0 }]));
  rows.forEach((x) => {
    const item = map.get(dateOnly(x.data).slice(0, byMonth ? 7 : 10));
    if (!item) return;
    if (x.tipo === "Receita") item.entradas += x.valor; else item.saidas += x.valor;
  });
  const data = keys.map((k) => {
    const item = map.get(k)!;
    const label = byMonth
      ? new Date(`${k}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }).replace(". de ", "/").replace(".", "")
      : `${k.slice(8, 10)}/${k.slice(5, 7)}`;
    return { label, ...item, resultado: item.entradas - item.saidas };
  });
  return { byMonth, data };
}
