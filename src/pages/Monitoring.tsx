import { Fragment, useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { createPortal } from "react-dom";
import {
  Activity,
  AlertTriangle,
  Filter,
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock3,
  CreditCard,
  Database,
  ExternalLink,
  FileStack,
  FileText,
  FolderOpen,
  Gauge,
  HardDrive,
  Info,
  Receipt,
  RefreshCw,
  Server,
  ShieldCheck,
  UsersRound,
  Wrench,
  Zap,
} from "lucide-react";
import {
  CartesianGrid,
  Area,
  AreaChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ActionButton, PageHeader } from "../components/UI";
import VpsServerPanel from "../components/VpsServerPanel";
import "./monitoring-panel.css";
import {
  getSystemHealth,
  type HealthState,
  type MonitoringMetrics,
  type SystemHealthSnapshot,
} from "../services/systemMonitoring";
import { getCachedDriveStorageUsage, getDriveStorageUsage, type DriveStorageUsage } from "../services/googleDrive";
import { MonitoringTabs } from "../components/MonitoringTabs";

const msNum = (value: number | null | undefined) => (typeof value === "number" && Number.isFinite(value) ? String(Math.round(value)) : "—");
const fixed = (value: unknown, digits: number) => (Number.isFinite(Number(value)) ? Number(value) : 0).toFixed(digits);

const refreshEveryMs = 60000;
const historyKey = "mw-control:monitoring-history:v5";
const chartColors = ["#2563eb", "#7c3aed", "#059669", "#d97706", "#dc2626", "#0891b2", "#4f46e5"];

type HistoryPoint = {
  time: string;
  timestamp: number;
  [key: string]: string | number | null;
};

function stateLabel(state: HealthState) {
  if (state === "online") return "Operacional";
  if (state === "attention") return "Atenção";
  if (state === "offline") return "Indisponível";
  if (state === "checking") return "Verificando";
  return "Não configurado";
}

function lastChecked(items: SystemHealthSnapshot[]) {
  const stamps = items
    .flatMap((item) => [item.app.checkedAt, item.database.checkedAt, item.metrics?.checkedAt || ""])
    .map((value) => new Date(value).getTime())
    .filter(Number.isFinite);
  if (!stamps.length) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(Math.max(...stamps)));
}

function formatBytes(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";

  const units = ["B", "KB", "MB", "GB", "TB"];
  let amount = Math.max(0, Number(value));
  let unitIndex = 0;

  // Unidades decimais deixam a leitura administrativa mais intuitiva:
  // 1.000 KB = 1 MB e 1.000 MB = 1 GB.
  while (amount >= 1000 && unitIndex < units.length - 1) {
    amount /= 1000;
    unitIndex += 1;
  }

  const maximumFractionDigits = unitIndex === 0 ? 0 : amount >= 100 ? 1 : amount >= 10 ? 1 : 2;
  return `${amount.toLocaleString("pt-BR", { maximumFractionDigits })} ${units[unitIndex]}`;
}

function GoogleDriveLogo({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 87.3 78" className={className} role="img" aria-label="Google Drive">
      <path d="M6.6 65.8 27.8 29h21.3L27.9 65.8H6.6Z" fill="#0F9D58" />
      <path d="M59.4 65.8H27.9L49.1 29h31.6L59.4 65.8Z" fill="#4285F4" />
      <path d="M38.5 0 59.7 36.8 49.1 55.2 17.3 0h21.2Z" fill="#F4B400" />
    </svg>
  );
}

function SummaryCard({
  label,
  value,
  hint,
  icon,
  tone,
}: {
  label: string;
  value: string;
  hint: string;
  icon: ReactNode;
  tone: "blue" | "emerald" | "violet" | "amber" | "slate";
}) {
  const styles = {
    blue: "bg-blue-50 text-blue-700",
    emerald: "bg-emerald-50 text-emerald-700",
    violet: "bg-violet-50 text-violet-700",
    amber: "bg-amber-50 text-amber-700",
    slate: "bg-slate-100 text-slate-700",
  }[tone];

  return (
    <div className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition  hover:shadow-sm">
      <div className="flex items-center gap-3">
        <span className={`grid size-11 shrink-0 place-items-center rounded-2xl ${styles}`}>{icon}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[10px] font-semibold uppercase tracking-[.08em] text-slate-400">{label}</p>
          <b className="mt-0.5 block text-[25px] font-semibold leading-none text-[#07182d]">{value}</b>
          <p className="mt-1.5 truncate text-[10px] text-slate-500">{hint}</p>
        </div>
      </div>
    </div>
  );
}

function SmallRow({
  icon,
  label,
  value,
  good = false,
}: {
  icon: ReactNode;
  label: string;
  value: string | number;
  good?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 py-2.5 last:border-b-0">
      <span className="flex min-w-0 items-center gap-2.5 text-[11px] font-semibold text-slate-500">
        <span className="text-slate-400">{icon}</span>
        <span className="truncate">{label}</span>
      </span>
      <b className={`shrink-0 text-[11px] ${good ? "text-emerald-700" : "text-[#07182d]"}`}>{value}</b>
    </div>
  );
}

function MetricBox({
  label,
  value,
  icon,
  hint,
}: {
  label: string;
  value: string | number;
  icon: ReactNode;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex items-center gap-2 text-[9px] font-semibold uppercase tracking-wide text-slate-400">
        <span className="text-slate-500">{icon}</span>{label}
      </div>
      <b className="mt-1.5 block text-lg font-semibold text-[#07182d]">{value}</b>
      {hint && <p className="mt-1 text-[8px] leading-3 text-slate-400">{hint}</p>}
    </div>
  );
}

function systemFilterLabel(item: SystemHealthSnapshot) {
  if (item.tenantKey === "rg") return "Gestão Licita RG — Ribeiro Gonçalves";
  if (item.tenantKey === "bg") return "Gestão Licita BG — Baixa Grande do Ribeiro";
  return item.shortName || item.name || "Órgão monitorado";
}

function systemChartLabel(item: SystemHealthSnapshot) {
  if (item.tenantKey === "rg") return "Gestão Licita RG";
  if (item.tenantKey === "bg") return "Gestão Licita BG";
  return item.shortName || item.name || "Sistema";
}

function getSystemTheme(item: SystemHealthSnapshot) {
  const haystack = `${item.name} ${item.shortName}`.toLowerCase();
  if (item.tenantKey?.startsWith("camara_")) {
    return {
      header: "bg-[#183747]",
      accent: item.tenantKey === "camara_frota" ? "bg-teal-400" : item.tenantKey === "camara_patrimonio" ? "bg-violet-400" : "bg-sky-400",
      soft: "bg-teal-50 text-teal-800 border-teal-200",
      button: "bg-teal-700 hover:bg-teal-800",
      fallback: "bg-teal-700",
    };
  }
  if (item.tenantKey === "bg" || haystack.includes("baixa grande")) {
    return {
      header: "bg-[#163f35]",
      accent: "bg-emerald-500",
      soft: "bg-emerald-50 text-emerald-700 border-emerald-200",
      button: "bg-emerald-600 hover:bg-emerald-700",
      fallback: "bg-emerald-700",
    };
  }
  if (item.tenantKey === "rg" || haystack.includes("ribeiro gonçalves") || haystack.includes("ribeiro goncalves")) {
    return {
      header: "bg-[#173b61]",
      accent: "bg-amber-400",
      soft: "bg-blue-50 text-blue-700 border-blue-200",
      button: "bg-blue-600 hover:bg-blue-700",
      fallback: "bg-blue-700",
    };
  }
  return {
    header: "bg-[#25384c]",
    accent: "bg-slate-400",
    soft: "bg-slate-50 text-slate-700 border-slate-200",
    button: "bg-slate-700 hover:bg-slate-800",
    fallback: "bg-slate-700",
  };
}

function SystemCard({
  item,
  displayState,
  displayLatency,
}: {
  item: SystemHealthSnapshot;
  displayState: HealthState;
  displayLatency: number | null;
}) {
  const m = item.metrics;
  const isVpsTest = String(item.ambiente || "").toLowerCase() === "teste" && String(item.infraestrutura || "").toLowerCase().includes("vps");
  const metricsAvailable = Boolean(m?.configured);
  const isChamberSystem = Boolean(item.tenantKey?.startsWith("camara_"));
  const theme = getSystemTheme(item);
  const badge = item.tenantKey?.toUpperCase() || item.shortName.slice(0, 2).toUpperCase() || "SI";
  const displayName = systemChartLabel(item);

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition  hover:shadow-sm">
      <div className={`h-1.5 w-full ${theme.accent}`} />
      <div className={`relative overflow-hidden p-4 text-white ${theme.header}`}>
        <div className="pointer-events-none absolute -right-10 -top-14 size-36 rounded-full bg-white/[.07] blur-2xl" />
        <div className="relative flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/25 bg-white p-2 shadow-sm">
              {item.logoUrl ? (
                <img src={item.logoUrl} alt={`Logomarca ${item.name}`} className="size-full object-contain" />
              ) : (
                <span className={`grid size-full place-items-center rounded-xl text-xs font-semibold text-white ${theme.fallback}`}>{badge}</span>
              )}
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold">{displayName}</h3>
              <p className="mt-0.5 line-clamp-2 text-[10px] font-medium text-white/75">{item.name}</p>
              <p className="mt-1 truncate text-[9px] text-white/60">{item.accessUrl.replace(/^https?:\/\//, "") || "Domínio não informado"}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span className="rounded-full border border-white/15 bg-white/[.08] px-2 py-0.5 text-[8px] font-semibold uppercase tracking-wide text-white/80">{item.ambiente || "Produção"}</span>
                <span className="rounded-full border border-white/15 bg-white/[.08] px-2 py-0.5 text-[8px] font-semibold uppercase tracking-wide text-white/80">{item.infraestrutura || "Infraestrutura não informada"}</span>
              </div>
            </div>
          </div>
          <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[9px] font-semibold text-white`}>
            <span className={`size-1.5 rounded-full ${displayState === "online" ? "bg-emerald-300" : displayState === "offline" ? "bg-rose-300" : "bg-amber-300"}`} />
            {stateLabel(displayState)}
          </span>
        </div>
      </div>

      <div className="p-4">
        <div className="grid gap-x-4 sm:grid-cols-2">
          <SmallRow icon={<Server size={14} />} label="Infraestrutura" value={item.infraestrutura || "Não informado"} />
          <SmallRow icon={<Info size={14} />} label="Ambiente" value={item.ambiente || "—"} />
          {item.provedor && <SmallRow icon={<Server size={14} />} label="Provedor / datacenter" value={item.provedor} />}
          {item.servidorEndereco && <SmallRow icon={<Server size={14} />} label="Servidor / IP" value={item.servidorEndereco} />}
          {item.servidorOs && <SmallRow icon={<HardDrive size={14} />} label="Sistema operacional" value={item.servidorOs} />}
          <SmallRow icon={<Gauge size={14} />} label={isVpsTest ? "Latência estável da aplicação" : "Latência estável"} value={displayLatency !== null ? `${displayLatency} ms` : "—"} />
          {item.app.latencyMs !== null && displayLatency !== item.app.latencyMs && (
            <SmallRow icon={<Activity size={14} />} label="Última amostra bruta" value={`${item.app.latencyMs} ms`} />
          )}
          <SmallRow icon={<Server size={14} />} label="Aplicação / domínio" value={stateLabel(item.app.state)} good={item.app.state === "online"} />
          {!isVpsTest && <SmallRow icon={<Database size={14} />} label="Banco Supabase" value={stateLabel(item.database.state)} good={item.database.state === "online"} />}
          {!isVpsTest && <SmallRow icon={<ShieldCheck size={14} />} label="Backend interno" value={stateLabel(item.backend.state)} good={item.backend.state === "online"} />}
          {!isVpsTest && <SmallRow icon={<UsersRound size={14} />} label="Usuários cadastrados" value={m?.users ?? "—"} />}
          {!isVpsTest && <SmallRow icon={<Activity size={14} />} label="Ativos 24h" value={m?.active24h ?? "—"} />}
          {!isVpsTest && <SmallRow icon={<Activity size={14} />} label="Ações 24h" value={m?.audit24h ?? "—"} />}
          {!isVpsTest && <SmallRow icon={<Clock3 size={14} />} label="Ativos 7 dias" value={m?.active7d ?? "—"} />}
        </div>

        {!isVpsTest && <div className="mt-4">
          <div className="mb-2 flex items-center justify-between gap-3">
            <div>
              <h4 className="text-[11px] font-semibold text-[#07182d]">Dados do sistema</h4>
              <p className="text-[9px] text-slate-400">Cadastros no banco e uso físico do Supabase. O Google Drive é medido separadamente abaixo.</p>
            </div>
            {!metricsAvailable && <span className="rounded-full bg-amber-50 px-2 py-1 text-[8px] font-semibold text-amber-700">Integração de métricas pendente</span>}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <MetricBox label={item.tenantKey === "camara_frota" ? "Solicitações" : item.tenantKey === "camara_patrimonio" ? "Inventários" : "Processos"} value={m?.processes ?? "—"} icon={<FileStack size={12} />} />
            <MetricBox label={item.tenantKey === "camara_patrimonio" ? "Termos patrimoniais" : "Contratos"} value={m?.contracts ?? "—"} icon={<FileText size={12} />} />
            {item.tenantKey !== "camara_patrimonio" && <MetricBox label="Notas fiscais" value={m?.invoices ?? "—"} icon={<Receipt size={12} />} />}
            {item.tenantKey === "camara_frota" && <MetricBox label="Abastecimentos" value={m?.payments ?? "—"} icon={<CreditCard size={12} />} />}
            {!isChamberSystem && <MetricBox label="Pagamentos" value={m?.payments ?? "—"} icon={<CreditCard size={12} />} />}
            <MetricBox
              label={item.tenantKey === "camara_frota" ? "Anexos de solicitações" : item.tenantKey === "camara_patrimonio" ? "Arquivos vinculados no Drive" : "Arquivos de processos"}
              value={m?.files ?? "—"}
              icon={<HardDrive size={12} />}
              hint="Registros da tabela de arquivos de processos"
            />
            {m?.fileBytes !== null && m?.fileBytes !== undefined && <MetricBox
              label={item.tenantKey === "camara_patrimonio" ? "Tamanho registrado no Drive" : "Volume dos arquivos registrados"}
              value={formatBytes(m.fileBytes)}
              icon={<HardDrive size={12} />}
              hint="Soma dos tamanhos cadastrados; não é necessariamente o uso físico da conta"
            />}
            {m?.extra && Object.entries(m.extra).map(([key, count]) => {
              const labels: Record<string, string> = {
                aditivos: "Aditivos", itens: "Itens de processos", numeracoes: "Numerações",
                vehicles: "Veículos", drivers: "Motoristas", suppliers: "Fornecedores",
                fuelOrders: "Autorizações", fuelEvents: "Abastecimentos", fuelRequests: "Solicitações",
                assets: "Bens patrimoniais", decommissioned: "Baixas",
                movements: "Movimentações", maintenance: "Manutenções",
                inventories: "Inventários", driveFiles: "Documentos no Drive",
              };
              return <MetricBox key={key} label={labels[key] || key} value={count ?? "—"} icon={<Database size={12} />} />;
            })}
            <MetricBox
              label="Objetos físicos no Supabase"
              value={m?.supabaseStorageFiles ?? "—"}
              icon={<HardDrive size={12} />}
              hint="Inclui avatares e qualquer objeto restante no Storage"
            />
            <MetricBox
              label="Uso físico do Supabase"
              value={formatBytes(m?.supabaseStorageBytes)}
              icon={<HardDrive size={12} />}
              hint="Espaço realmente ocupado no Supabase Storage"
            />
            <MetricBox
              label="Banco de dados Supabase"
              value={formatBytes(m?.databaseBytes)}
              icon={<Database size={12} />}
              hint="Tamanho do banco PostgreSQL; não inclui arquivos do Drive"
            />
          </div>
        </div>}

        {isChamberSystem && <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/60 p-3">
          <h4 className="text-[11px] font-semibold text-blue-900">Monitoramento da Câmara Municipal</h4>
          <p className="mt-1 text-[10px] leading-5 text-blue-800">
            {metricsAvailable ? "Dados agregados obtidos do banco Supabase do órgão. Somente totais e volumes são exibidos; os arquivos do Google Drive são monitorados em separado." : "As métricas agregadas ainda não estão disponíveis. Verifique a integração de telemetria do órgão."}
          </p>
          {!item.accessUrl && <p className="mt-2 text-[10px] font-semibold text-amber-800">Endereço público do sistema ainda não cadastrado. Configure-o em Sistemas para habilitar o teste de disponibilidade e latência da aplicação.</p>}
        </div>}

        {isVpsTest && <VpsServerPanel />}

        <div className="mt-4 flex flex-wrap gap-2">
          {item.accessUrl && <a href={item.accessUrl} target="_blank" rel="noreferrer" className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-[10px] font-semibold text-white transition ${theme.button}`}>Abrir sistema <ExternalLink size={12} /></a>}
          {item.tenantKey && !isVpsTest && <Link to={`/monitoramento/usuarios?tenant=${encodeURIComponent(item.tenantKey)}`} className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-[10px] font-semibold transition ${theme.soft}`}><UsersRound size={12} /> Usuários</Link>}
          {item.tenantKey && !isVpsTest && <Link to={`/monitoramento/auditoria?system=${encodeURIComponent(item.tenantKey)}&name=${encodeURIComponent(item.name)}`} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[10px] font-semibold text-slate-700 transition hover:border-violet-200 hover:bg-violet-50 hover:text-violet-700"><ShieldCheck size={12} /> Auditoria</Link>}
        </div>
      </div>
    </article>
  );
}

function sumMetric(items: SystemHealthSnapshot[], key: keyof MonitoringMetrics) {
  return items.reduce((sum, item) => sum + Number(item.metrics?.[key] || 0), 0);
}

const LATENCY_ATTENTION_MS = 800;

function medianNumber(values: number[]) {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2
    ? ordered[middle]
    : Math.round((ordered[middle - 1] + ordered[middle]) / 2);
}

function recentLatencyValues(history: HistoryPoint[], key: string, limit = 3) {
  return history
    .slice(-limit)
    .map((point) => point[key])
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
}

function stableLatency(history: HistoryPoint[], item: SystemHealthSnapshot) {
  const recent = recentLatencyValues(history, item.key, 3);
  if (recent.length >= 2) return medianNumber(recent);
  return item.app.latencyMs;
}

function hasSustainedLatency(history: HistoryPoint[], item: SystemHealthSnapshot) {
  const recent = recentLatencyValues(history, item.key, 3);
  return recent.length >= 2 && recent.filter((value) => value > LATENCY_ATTENTION_MS).length >= 2;
}

function hasIsolatedSpike(history: HistoryPoint[], item: SystemHealthSnapshot) {
  const recent = recentLatencyValues(history, item.key, 3);
  if (recent.length < 2) return false;
  const latest = recent[recent.length - 1];
  const baseline = medianNumber(recent.slice(0, -1));
  if (baseline === null || baseline <= 0) return false;
  return latest > LATENCY_ATTENTION_MS && latest >= Math.max(baseline * 2.5, baseline + 500);
}

function effectiveState(history: HistoryPoint[], item: SystemHealthSnapshot): HealthState {
  if (item.database.state === "offline" || item.backend.state === "offline" || item.app.state === "offline") return "offline";
  if (item.database.state === "attention" || item.backend.state === "attention") return "attention";
  if (item.app.state === "attention" && hasSustainedLatency(history, item)) return "attention";
  if (item.overall === "unconfigured") return "unconfigured";
  return "online";
}

function latencyQuality(value: number | null) {
  if (value === null) return { label: "Sem dados", tone: "slate" };
  if (value < 100) return { label: "Excelente", tone: "emerald" };
  if (value < 300) return { label: "Normal", tone: "blue" };
  if (value < 800) return { label: "Atenção", tone: "amber" };
  return { label: "Elevada", tone: "rose" };
}

export default function Monitoring() {
  const [items, setItems] = useState<SystemHealthSnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [nextRefresh, setNextRefresh] = useState(refreshEveryMs / 1000);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [history, setHistory] = useState<HistoryPoint[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(historyKey) || "[]") as HistoryPoint[];
      return Array.isArray(saved) ? saved.slice(-1440) : [];
    } catch {
      return [];
    }
  });
  const [activeTab, setActiveTab] = useState<"overview" | "latency" | "storage" | "systems">("overview");
  const [chartRange, setChartRange] = useState(5);
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [orgFilter, setOrgFilter] = useState("todos");
  const [statusFilter, setStatusFilter] = useState<"todos" | HealthState>("todos");
  const [focusedLatencySystem, setFocusedLatencySystem] = useState<string | null>(null);
  const [isolatedLatencySystem, setIsolatedLatencySystem] = useState<string | null>(null);
  const [detailLatencySystem, setDetailLatencySystem] = useState<string | null>(null);
  const [driveData, setDriveData] = useState<DriveStorageUsage | null>(() => getCachedDriveStorageUsage());
  const [driveError, setDriveError] = useState("");
  const patrimonioDrive = driveData?.externalFolders?.find(folder => folder.id === "1h_JXX8d9jyOMRHfYgyifEB6w8611Bj-r");

  const visibleItems = useMemo(() => items.filter((item) => {
    const matchesOrg = orgFilter === "todos" || item.key === orgFilter;
    const matchesStatus = statusFilter === "todos" || effectiveState(history, item) === statusFilter;
    return matchesOrg && matchesStatus;
  }), [items, orgFilter, statusFilter, history]);

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    setError("");
    try {
      const data = await getSystemHealth();
      setItems(data);
      setDriveError("");
      void getDriveStorageUsage(manual)
        .then(setDriveData)
        .catch((driveErr: Error) => setDriveError(driveErr.message));
      setNextRefresh(refreshEveryMs / 1000);

      const now = new Date();
      const point: HistoryPoint = {
        time: now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
        timestamp: now.getTime(),
      };
      data.forEach((item) => {
        point[item.key] = item.app.latencyMs;
      });
      setHistory((current) => {
        const next = [...current, point].slice(-1440);
        try { localStorage.setItem(historyKey, JSON.stringify(next)); } catch { /* Armazenamento indisponível no atalho instalado */ }
        return next;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível atualizar o monitoramento.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const refreshId = window.setInterval(() => void load(), refreshEveryMs);
    const timerId = window.setInterval(() => { setNowMs(Date.now()); setNextRefresh((current) => current <= 1 ? refreshEveryMs / 1000 : current - 1); }, 1000);
    return () => {
      window.clearInterval(refreshId);
      window.clearInterval(timerId);
    };
  }, [load]);

  useEffect(() => {
    if (!selectedKey && visibleItems.length) setSelectedKey(visibleItems[0].key);
    if (selectedKey && !visibleItems.some((item) => item.key === selectedKey)) setSelectedKey(visibleItems[0]?.key || "");
  }, [visibleItems, selectedKey]);

  const selectedItem = useMemo(() => visibleItems.find((item) => item.key === selectedKey) || visibleItems[0] || null, [visibleItems, selectedKey]);

  const summary = useMemo(() => {
    const online = visibleItems.filter((item) => effectiveState(history, item) === "online").length;
    const attention = visibleItems.filter((item) => effectiveState(history, item) === "attention").length;
    const offline = visibleItems.filter((item) => effectiveState(history, item) === "offline").length;
    const latencies = visibleItems
      .map((item) => stableLatency(history, item))
      .filter((value): value is number => value !== null);
    const average = latencies.length ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) : null;
    return {
      online,
      attention,
      offline,
      average,
      users: sumMetric(visibleItems, "users"),
      activeUsers: sumMetric(visibleItems, "activeUsers"),
      processes: sumMetric(visibleItems, "processes"),
      contracts: sumMetric(visibleItems, "contracts"),
      invoices: sumMetric(visibleItems, "invoices"),
      payments: sumMetric(visibleItems, "payments"),
      files: sumMetric(visibleItems, "files"),
    };
  }, [visibleItems, history]);

  const alerts = useMemo(() => {
    const rows: Array<{ title: string; detail: string; level: "Alta" | "Média" | "Info"; tone: string }> = [];
    visibleItems.forEach((item) => {
      const state = effectiveState(history, item);
      const stable = stableLatency(history, item);
      if (state === "offline") rows.push({ title: "Sistema indisponível", detail: item.name, level: "Alta", tone: "rose" });
      else if (state === "attention") rows.push({ title: "Sistema requer atenção", detail: item.name, level: "Média", tone: "amber" });
      if (hasSustainedLatency(history, item) && stable !== null) {
        rows.push({ title: "Latência elevada persistente", detail: `${item.name} · ~${stable} ms nas últimas leituras`, level: "Média", tone: "amber" });
      } else if (hasIsolatedSpike(history, item) && item.app.latencyMs !== null) {
        rows.push({ title: "Pico isolado de latência", detail: `${item.name} · ${item.app.latencyMs} ms · aguardando confirmação`, level: "Info", tone: "blue" });
      }
      const isVpsTest = String(item.ambiente || "").toLowerCase() === "teste" && String(item.infraestrutura || "").toLowerCase().includes("vps");
      if (!isVpsTest && !item.metrics?.configured) rows.push({ title: "Métricas detalhadas pendentes", detail: item.name, level: "Info", tone: "blue" });
    });
    if (!rows.length) rows.push({ title: "Nenhuma pendência crítica", detail: "Todos os sistemas monitorados estão estáveis.", level: "Info", tone: "blue" });
    return rows.slice(0, 6);
  }, [visibleItems, history]);

  const distribution = [
    { name: "Operacionais", value: summary.online },
    { name: "Em atenção", value: summary.attention },
    { name: "Indisponíveis", value: summary.offline },
  ];

  const totalSystems = visibleItems.length;
  const operationalSystems = summary.online + summary.attention;
  const operationalPercent = totalSystems ? Math.round((operationalSystems / totalSystems) * 100) : 0;

  const latencyStats = useMemo(() => {
    const keys = new Set(visibleItems.map((item) => item.key));
    const values = history.flatMap((point) =>
      Object.entries(point)
        .filter(([key]) => key !== "time" && key !== "timestamp" && keys.has(key))
        .map(([, value]) => typeof value === "number" ? value : null)
        .filter((value): value is number => value !== null),
    );
    return {
      min: values.length ? Math.min(...values) : null,
      max: values.length ? Math.max(...values) : null,
      average: values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : summary.average,
    };
  }, [history, visibleItems, summary.average]);


  const chartHistory = useMemo(() => {
    const cutoff = Date.now() - chartRange * 60_000;
    const inRange = history.filter((point) => point.timestamp >= cutoff);
    // Historical samples only: when a freshly opened PWA has fewer than two
    // points in the window, keep a short existing tail visible while new
    // real readings arrive. No synthetic latency samples are generated.
    return inRange.length >= 2 ? inRange : history.slice(-Math.min(history.length, 30));
  }, [history, chartRange]);
  const lastPointIndex = useMemo(() => {
    const result: Record<string, number> = {};
    chartHistory.forEach((point, index) => {
      Object.entries(point).forEach(([key, value]) => { if (typeof value === "number" && key !== "timestamp") result[key] = index; });
    });
    return result;
  }, [chartHistory]);
  const rangeMs = chartRange * 60_000;
  const timeDomain = useMemo<[number, number]>(() => [Math.min(nowMs - rangeMs, chartHistory[0]?.timestamp ?? nowMs - rangeMs), nowMs], [nowMs, rangeMs, chartHistory]);
  const timeTicks = useMemo(() => {
    const step = (chartRange <= 5 ? 1 : chartRange <= 30 ? 5 : chartRange <= 60 ? 10 : chartRange <= 360 ? 60 : 240) * 60_000;
    const ticks: number[] = [];
    for (let t = Math.ceil(timeDomain[0] / step) * step; t <= nowMs; t += step) ticks.push(t);
    return ticks;
  }, [nowMs, timeDomain, chartRange]);
  const currentLatencyQuality = latencyQuality(summary.average);
  const summaryLatency = latencyStats.average;
  const chartStats = useMemo(() => visibleItems.map((item, index) => {
    const samples = chartHistory.map((point) => point[item.key]).filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    return {
      item,
      color: chartColors[index % chartColors.length],
      current: stableLatency(history, item),
      min: samples.length ? Math.min(...samples) : null,
      max: samples.length ? Math.max(...samples) : null,
      avg: samples.length ? Math.round(samples.reduce((a, b) => a + b, 0) / samples.length) : null,
    };
  }), [visibleItems, history, chartHistory]);

  const liveTails = useMemo(() => chartStats.flatMap(({ item, color }) => {
    const index = lastPointIndex[item.key];
    if (index === undefined) return [];
    const point = chartHistory[index];
    const value = point?.[item.key];
    return typeof value === "number" ? [{ key: item.key, color, from: point.timestamp, value }] : [];
  }), [chartStats, chartHistory, lastPointIndex]);
  const detailItem = visibleItems.find(item => item.key === detailLatencySystem) ?? null;
  const detailStats = detailItem ? chartStats.find(stat => stat.item.key === detailItem.key) : null;
  const formatMs = (value: number | null) => value === null ? "—" : `${value} ms`;
  return (
    <div className="mw-monitor-mobile mx-auto w-full min-w-0 max-w-[1480px] space-y-5">
      <MonitoringTabs />
      <PageHeader
        title="Monitoramento dos sistemas"
        subtitle="Visão consolidada dos sistemas dos órgãos atendidos pela MW TECH."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/sistemas" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#082743] shadow-sm transition hover:border-blue-200 hover:bg-blue-50">
              <FileStack size={17} /> Sistemas e órgãos
            </Link>
            <ActionButton onClick={() => void load(true)} disabled={refreshing}>
              <RefreshCw size={17} className={refreshing ? "animate-spin" : ""} />
              {refreshing ? "Atualizando..." : "Atualizar agora"}
            </ActionButton>
          </div>
        }
      />

      <section className="mp-toolbar">
        <div className="mp-segment" role="tablist" aria-label="Seções do monitoramento">
          {([
            {key:"overview",label:"Visão geral",icon:Activity},
            {key:"latency",label:"Latência",icon:Gauge},
            {key:"storage",label:"Armazenamento",icon:HardDrive},
            {key:"systems",label:"Sistemas e alertas",icon:Server},
          ] as const).map(({key,label,icon:Icon}) => (
            <button key={key} type="button" role="tab" aria-selected={activeTab === key} onClick={() => setActiveTab(key)} className={activeTab === key ? "is-active" : ""}>
              <Icon size={15} className="shrink-0" /><span>{label}</span>
            </button>
          ))}
        </div>
        <div className="mp-toolbar-filters">
          <Filter size={15} className="text-slate-400" aria-hidden />
          <select aria-label="Órgão" value={orgFilter} onChange={(event) => setOrgFilter(event.target.value)}>
            <option value="todos">Todos os órgãos</option>
            {items.map((item) => <option key={item.key} value={item.key}>{systemFilterLabel(item)}</option>)}
          </select>
          <select aria-label="Status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as "todos" | HealthState)}>
            <option value="todos">Todos os status</option><option value="online">Operacionais</option><option value="attention">Em atenção</option><option value="offline">Indisponíveis</option>
          </select>
          {(orgFilter !== "todos" || statusFilter !== "todos") && <button type="button" onClick={() => { setOrgFilter("todos"); setStatusFilter("todos"); }} className="mp-clear">Limpar</button>}
          <span className="mp-live" title="Atualização automática a cada 60 segundos"><span className="mp-live-dot" /> Ao vivo</span>
        </div>
      </section>

      {activeTab === "overview" && (
        <div className="space-y-4">
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-label="Panorama operacional">
            <div className="flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:justify-between lg:p-6">
              <div className="flex min-w-0 items-start gap-4">
                <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-blue-50 text-blue-700"><Activity size={24} /></div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-blue-600">Central de operações · MW TECH</p>
                  <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900">Panorama dos sistemas</h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">Indicadores consolidados dos órgãos e sistemas selecionados nos filtros.</p>
                  <p className="mt-2 flex items-center gap-2 text-[11px] text-slate-500"><Clock3 size={13} /> Última verificação: {lastChecked(visibleItems)} · atualização automática a cada 60 segundos</p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:min-w-[340px]">
                <div className="rounded-xl bg-emerald-50 p-3"><p className="text-[10px] font-semibold text-emerald-700">Operacionais</p><p className="mt-1 text-2xl font-bold tabular-nums text-emerald-800">{loading ? "—" : summary.online}</p></div>
                <div className="rounded-xl bg-amber-50 p-3"><p className="text-[10px] font-semibold text-amber-700">Em atenção</p><p className="mt-1 text-2xl font-bold tabular-nums text-amber-800">{loading ? "—" : summary.attention}</p></div>
                <div className="rounded-xl bg-rose-50 p-3"><p className="text-[10px] font-semibold text-rose-700">Indisponíveis</p><p className="mt-1 text-2xl font-bold tabular-nums text-rose-800">{loading ? "—" : summary.offline}</p></div>
              </div>
            </div>
            <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs"><span className="font-semibold text-slate-700">Disponibilidade atual dos sistemas configurados</span><span className="font-bold tabular-nums text-slate-900">{loading ? "—" : `${operationalPercent}%`}</span></div>
              <div className="flex h-2 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={operationalPercent} aria-valuemin={0} aria-valuemax={100} aria-label="Percentual dos sistemas em operação"><span className="bg-emerald-500 transition-all" style={{ width: `${totalSystems ? summary.online / totalSystems * 100 : 0}%` }} /><span className="bg-amber-400 transition-all" style={{ width: `${totalSystems ? summary.attention / totalSystems * 100 : 0}%` }} /></div>
              <p className="mt-2 text-[10px] text-slate-500">Em atenção conta como acessível, mas exige acompanhamento. Sistemas sem configuração não são tratados como operacionais.</p>
            </div>
          </section>

          <div className="flex flex-wrap items-end justify-between gap-2 pt-1">
            <div><h3 className="text-base font-bold text-slate-900">Indicadores de utilização</h3><p className="text-xs text-slate-500">Totais retornados pelas integrações dos sistemas selecionados</p></div>
            <span className="rounded-full border border-slate-200 px-3 py-1 text-[11px] font-semibold text-slate-500">{visibleItems.length} sistemas no filtro</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard label="Sistemas em operação" value={loading ? "—" : `${summary.online + summary.attention}/${visibleItems.length}`} hint={summary.offline ? `${summary.offline} indisponível(is)` : summary.attention ? `${summary.attention} requer(em) atenção` : "Consulte os estados individuais"} icon={<ShieldCheck size={20} />} tone="blue" />
            <SummaryCard label="Usuários cadastrados" value={loading ? "—" : String(summary.users)} hint={`${summary.activeUsers} habilitados`} icon={<UsersRound size={20} />} tone="emerald" />
            <SummaryCard label="Processos" value={loading ? "—" : String(summary.processes)} hint="Total cadastrado" icon={<FileStack size={20} />} tone="violet" />
            <SummaryCard label="Contratos" value={loading ? "—" : String(summary.contracts)} hint="Total cadastrado" icon={<FileText size={20} />} tone="slate" />
            <SummaryCard label="Notas fiscais" value={loading ? "—" : String(summary.invoices)} hint="Total cadastrado" icon={<Receipt size={20} />} tone="amber" />
            <SummaryCard label="Pagamentos" value={loading ? "—" : String(summary.payments)} hint="Registros financeiros" icon={<CreditCard size={20} />} tone="emerald" />
            <SummaryCard label="Arquivos" value={loading ? "—" : String(summary.files)} hint="Arquivos registrados" icon={<HardDrive size={20} />} tone="violet" />
            <SummaryCard label="Latência atual média" value={loading || summary.average === null ? "—" : `${summary.average} ms`} hint={`${currentLatencyQuality.label} · média das leituras estáveis`} icon={<Gauge size={20} />} tone="amber" />
          </div>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(280px,1fr)]">
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-label="Situação por sistema">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <div><h3 className="text-sm font-bold text-slate-900">Situação por sistema</h3><p className="mt-0.5 text-[11px] text-slate-500">Estado e tempo de resposta por aplicação</p></div>
                <button type="button" onClick={() => setActiveTab("systems")} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline">Ver detalhes <ArrowRight size={14} /></button>
              </div>
              <div className="divide-y divide-slate-100">
                {visibleItems.length === 0 && <p className="px-5 py-8 text-center text-xs text-slate-500">Nenhum sistema corresponde aos filtros selecionados.</p>}
                {visibleItems.map((item) => {
                  const state = effectiveState(history,item);
                  const ms = stableLatency(history,item);
                  return <div key={item.key} className="flex flex-wrap items-center gap-3 px-5 py-3.5 sm:flex-nowrap">
                    <span className={`size-2.5 shrink-0 rounded-full ${state === "online" ? "bg-emerald-500" : state === "attention" ? "bg-amber-500" : state === "offline" ? "bg-rose-500" : "bg-slate-300"}`} />
                    <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-slate-800">{item.name}</p><p className="mt-0.5 text-[10px] text-slate-500">{stateLabel(state)}</p></div>
                    <span className="shrink-0 text-right text-xs font-bold tabular-nums text-slate-700">{formatMs(ms)}</span>
                  </div>;
                })}
              </div>
            </section>
            <div className="space-y-4">
              <button type="button" onClick={() => setActiveTab("latency")} className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-blue-300 hover:shadow-md">
                <div><span className="flex items-center gap-2 text-xs font-semibold text-slate-500"><Gauge size={16} className="text-blue-600"/> Latência consolidada</span><b className="mt-2 block text-2xl font-bold text-slate-900">{formatMs(summary.average)}</b><p className="mt-1 text-[11px] text-slate-500">Ver histórico, picos e tempo de resposta</p></div><ArrowRight size={17} className="text-slate-400"/>
              </button>
              <button type="button" onClick={() => setActiveTab("storage")} className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-blue-300 hover:shadow-md">
                <div><span className="flex items-center gap-2 text-xs font-semibold text-slate-500"><HardDrive size={16} className="text-violet-600"/> Armazenamento Google Drive</span><b className="mt-2 block text-2xl font-bold text-slate-900">{driveData ? `${fixed(driveData.usedGb, 2)} GB` : "—"}</b><p className="mt-1 text-[11px] text-slate-500">{driveError ? "Integração indisponível; exibindo dados em cache quando disponíveis" : "Ver uso e distribuição dos arquivos"}</p></div><ArrowRight size={17} className="text-slate-400"/>
              </button>
              <button type="button" onClick={() => setActiveTab("systems")} className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-blue-300 hover:shadow-md">
                <div><span className="flex items-center gap-2 text-xs font-semibold text-slate-500"><AlertTriangle size={16} className="text-amber-600"/> Alertas e verificações</span><b className="mt-2 block text-2xl font-bold text-slate-900">{summary.attention + summary.offline} <span className="text-xs font-medium text-slate-500">sistemas exigem atenção</span></b><p className="mt-1 text-[11px] text-slate-500">Abrir diagnóstico detalhado</p></div><ArrowRight size={17} className="text-slate-400"/>
              </button>
            </div>
          </div>
        </div>
      )}
      {activeTab === "latency" && (<>
      <section className="mw-monitor-panel overflow-hidden rounded-3xl shadow-sm">
        <div className="mp-latency-header flex flex-wrap items-center justify-between gap-4 border-b mp-divider px-5 py-5">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-2xl mp-card text-amber-500"><Gauge size={22} /></span>
            <div>
              <h2 className="mp-title text-lg font-semibold">Latência dos sistemas</h2>
              <p className="mp-muted text-xs">Medições reais a cada 60 segundos · {chartHistory.length} leituras na janela selecionada</p>
              <div className="mp-next-read mt-2 flex items-center gap-2 text-[11px]" aria-live="off">
                <span className="mp-live-dot-sm" />
                <span className="mp-muted tabular-nums">Próxima leitura em {nextRefresh}s</span>
                <span className="mp-next-track"><span className="mp-next-fill" style={{ width: `${Math.max(0, Math.min(100, (1 - nextRefresh / (refreshEveryMs / 1000)) * 100))}%` }} /></span>
              </div>
            </div>
          </div>
          <div className="mp-latency-controls flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => {setIsolatedLatencySystem(null); setFocusedLatencySystem(null);}} className="mp-range mp-show-all rounded-lg px-3 py-2 text-xs font-semibold"><Activity size={14} className="mr-1 inline-block"/> Mostrar todos</button>
          <div className="mp-period-controls flex flex-wrap gap-1" aria-label="Período do gráfico">
            {[5, 30, 60, 360, 1440].map((range) => (
              <button key={range} type="button" aria-pressed={chartRange === range} onClick={() => setChartRange(range)}
                className="mp-range rounded-lg px-3 py-2 text-xs font-medium transition-colors">
                {range === 5 ? "5 min" : range === 30 ? "30 min" : range === 60 ? "1 hora" : range === 360 ? "6 horas" : "24 horas"}
              </button>
            ))}
          </div>
          </div>
        </div>
        <div className="grid gap-3 p-4 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
          <div className="mp-card min-w-0 rounded-2xl p-3">
            <div className="mp-market-chart relative h-[340px] w-full overflow-hidden">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartHistory} margin={{ top: 12, right: 12, left: 0, bottom: 5 }}>
                  <defs>
                    {chartStats.map(({ item, color }) => (
                      <linearGradient key={item.key} id={`mw-latency-fill-${item.key.replace(/[^a-zA-Z0-9_-]/g, "-")}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={color} stopOpacity={isolatedLatencySystem ? 0.14 : 0} />
                        <stop offset="95%" stopColor={color} stopOpacity={0} />
                      </linearGradient>
                    ))}
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="0" stroke="var(--mp-border)" strokeOpacity={0.6} />
                  <XAxis dataKey="timestamp" type="number" scale="time" domain={timeDomain} ticks={timeTicks} allowDataOverflow
                    tickFormatter={(value) => new Date(value).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                    tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11 }} width={58} axisLine={false} tickLine={false} unit=" ms" domain={[0, (max: number) => Math.max(50, Math.ceil(max * 1.15 / 25) * 25)]} allowDecimals={false} tickCount={5} />
                  <Tooltip wrapperClassName="mp-chart-tooltip" cursor={{ stroke: "var(--mp-muted)", strokeWidth: 1, strokeOpacity: 0.5 }} contentStyle={{ borderRadius: 14, fontSize: 12, padding: "12px 14px", backgroundColor: "var(--mp-tooltip)", color: "var(--mp-text)", border: "1px solid var(--mp-border)", boxShadow: "0 16px 35px rgba(0,0,0,.22)" }} labelStyle={{ color: "var(--mp-muted)", marginBottom: 6 }} labelFormatter={(value) => new Date(Number(value)).toLocaleTimeString("pt-BR")} formatter={(value) => formatMs(typeof value === "number" ? value : Number(value))} />
                  {chartStats.filter(({item}) => !isolatedLatencySystem || item.key === isolatedLatencySystem).map(({ item, color }) => (
                    <Fragment key={item.key}>
                      <Area type="monotone" dataKey={item.key} name={systemChartLabel(item)}
                        stroke={color} fill={`url(#mw-latency-fill-${item.key.replace(/[^a-zA-Z0-9_-]/g, "-")})`}
                        strokeWidth={focusedLatencySystem === item.key || isolatedLatencySystem === item.key ? 2.75 : 1.75} strokeOpacity={focusedLatencySystem && focusedLatencySystem !== item.key ? 0.15 : 1} dot={(props: { cx?: number; cy?: number; index?: number; value?: unknown }) => {
                          const last = lastPointIndex[item.key];
                          if (props.index !== last || typeof props.cx !== "number" || typeof props.cy !== "number") return <g key={`d-${item.key}-${props.index}`} />;
                          return <g key={`d-${item.key}-${props.index}`} className="mp-live-point" style={{ color }}>
                            <circle cx={props.cx} cy={props.cy} r={4} fill={color} className="mp-live-point-ring" />
                            <circle cx={props.cx} cy={props.cy} r={3.5} fill={color} stroke="var(--mp-card)" strokeWidth={1.5} />
                          </g>;
                        }} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--mp-card)" }}
                        connectNulls={false} isAnimationActive animationDuration={1000} animationEasing="linear" />
                    </Fragment>
                  ))}
                  {liveTails.filter(({ key }) => !isolatedLatencySystem || key === isolatedLatencySystem).map(({ key, color, from, value }) => (
                    <ReferenceLine key={`tail-${key}`} segment={[{ x: from, y: value }, { x: nowMs, y: value }]} stroke={color} strokeWidth={1.25} strokeDasharray="3 4" strokeOpacity={focusedLatencySystem && focusedLatencySystem !== key ? 0.12 : 0.55} ifOverflow="hidden" />
                  ))}
                  <ReferenceLine x={nowMs} stroke="var(--mp-muted)" strokeOpacity={0.35} strokeDasharray="2 4" label={{ value: "agora", position: "insideTopRight", fontSize: 10, fill: "var(--mp-muted)" }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <p className="mp-muted mt-2 px-1 text-[11px]" title="Duas requisições HTTP sequenciais medidas pela Vercel. A segunda pode aproveitar uma conexão existente, mas a reutilização não é garantida. Não mede ping ICMP nem carregamento da tela.">Tempo de resposta HTTP medido pela Vercel · passe o mouse no gráfico para ver cada leitura.</p>
            <div className="mp-mobile-legend mt-3 flex flex-wrap gap-x-2 gap-y-1.5 border-t mp-divider px-1 pt-3">
              {chartStats.map(({ item, color }) => (
                <button type="button" key={item.key} aria-pressed={isolatedLatencySystem === item.key} onClick={() => setIsolatedLatencySystem(prev => prev === item.key ? null : item.key)} onMouseEnter={() => setFocusedLatencySystem(item.key)} onMouseLeave={() => setFocusedLatencySystem(null)} className={`mp-legend-option mp-muted flex items-center gap-2 rounded-lg px-2 py-1 text-xs ${isolatedLatencySystem === item.key ? "mp-legend-active" : ""}`}><i className="mp-latency-dot relative size-3 rounded-full" style={{ backgroundColor: color,color }} />{systemChartLabel(item)}</button>
              ))}
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <div className="mp-card mp-mobile-metrics overflow-x-auto rounded-2xl p-3">
              <table className="w-full text-left text-[12px]"><caption className="mp-muted caption-bottom pt-2 text-right text-[10px]">valores em milissegundos (ms)</caption>
                <thead><tr className="mp-muted border-b mp-divider"><th className="pb-2.5 font-semibold">Sistema</th><th className="pb-2.5 pl-2 text-right font-semibold">Atual</th><th className="pb-2.5 pl-2 text-right font-semibold">Mín</th><th className="pb-2.5 pl-2 text-right font-semibold">Máx</th><th className="pb-2.5 pl-2 text-right font-semibold">Média</th></tr></thead>
                <tbody>{chartStats.map(({ item, color, current, min, max, avg }) => (
                  <tr key={item.key} className="border-b mp-divider last:border-b-0">
                    <td className="py-3 pr-2"><span className="flex items-center gap-2"><i className="mp-latency-dot relative size-3 shrink-0 rounded-full" style={{ backgroundColor: color }} /><span className="mp-title font-medium">{systemChartLabel(item)}</span></span></td>
                    <td className="mp-title whitespace-nowrap py-3 pl-2 text-right font-semibold tabular-nums">{msNum(current)}</td>
                    <td className="mp-muted whitespace-nowrap py-3 pl-2 text-right tabular-nums">{msNum(min)}</td><td className="mp-muted whitespace-nowrap py-3 pl-2 text-right tabular-nums">{msNum(max)}</td><td className="mp-muted whitespace-nowrap py-3 pl-2 text-right tabular-nums">{msNum(avg)}</td>
                  </tr>
                ))}</tbody>
              </table>
              {!chartStats.length && <p className="mp-muted py-3 text-sm">Nenhum sistema corresponde aos filtros.</p>}
            </div>
            <div className="mp-card flex-1 rounded-2xl p-4">
              <div className="flex items-start gap-3"><CheckCircle2 className={summary.offline ? "text-rose-500" : summary.attention ? "text-amber-500" : "text-emerald-500"} size={24} />
                <div><h3 className="mp-title text-sm font-semibold">{summary.offline ? "Há sistema indisponível" : summary.attention ? "Sistema requer atenção" : "Sistemas estáveis"}</h3>
                <p className="mp-muted mt-1 text-xs">Atualização automática a cada 60 segundos.</p></div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="mp-card rounded-xl p-3"><p className="mp-muted text-[10px] uppercase">Latência consolidada</p><b className="mp-title mt-1 block text-lg">{formatMs(summaryLatency)}</b><span className="mp-muted text-xs">{currentLatencyQuality.label}</span></div>
                <div className="mp-card rounded-xl p-3"><p className="mp-muted text-[10px] uppercase">Operacionais</p><b className="mt-1 block text-lg text-emerald-500">{operationalPercent}%</b><span className="mp-muted text-xs">{operationalSystems} de {totalSystems} sistemas</span></div>
              </div>
              <p className="mp-muted mt-4 text-xs">Última verificação: {lastChecked(items)}</p>
            </div>
          </div>
          <div className="xl:col-span-2">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div><h3 className="mp-title text-sm font-bold">Desempenho por sistema</h3><p className="mp-muted text-xs">Toque ou clique em um cartão para analisar</p></div>
              <button type="button" onClick={() => {setIsolatedLatencySystem(null);setDetailLatencySystem(null);}} className="mp-range rounded-lg px-3 py-2 text-[11px]">Mostrar todos</button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {chartStats.map(({ item, color, current, min, max, avg }) => {
                const readings = chartHistory.filter(point => typeof point[item.key] === "number" && Number.isFinite(point[item.key] as number)).slice(-24).map(point => point[item.key] as number);
                const lower = readings.length ? Math.min(...readings) : 0;
                const span = Math.max(1, (readings.length ? Math.max(...readings) : 0) - lower);
                const sparkline = readings.map((value,index) => `${10 + 280 * index / Math.max(1,readings.length-1)},${64 - (value-lower)/span*45}`).join(" ");
                const dial = current === null ? 0 : Math.max(0,Math.min(1000,current));
                return <button type="button" key={item.key}
                  onMouseEnter={() => setFocusedLatencySystem(item.key)} onMouseLeave={() => setFocusedLatencySystem(null)}
                  onFocus={() => setFocusedLatencySystem(item.key)} onBlur={() => setFocusedLatencySystem(null)}
                  onClick={() => { setDetailLatencySystem(item.key); setSelectedKey(item.key); setIsolatedLatencySystem(item.key); }}
                  className={`mp-card mp-system-performance min-w-0 rounded-2xl p-4 text-left ${focusedLatencySystem === item.key ? "mp-performance-selected" : ""}`}
                  style={{ "--mp-accent":color } as CSSProperties}
                  aria-label={`${systemChartLabel(item)}: atual ${formatMs(current)}, mínimo ${formatMs(min)}, média ${formatMs(avg)}, máximo ${formatMs(max)}. Destacar curva no gráfico.`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><p className="mp-title flex items-center gap-2 text-xs font-semibold"><i className="mp-latency-dot relative size-2.5 shrink-0 rounded-full" style={{ backgroundColor:color,color }} />{systemChartLabel(item)}</p><p className="mp-muted mt-1 pl-4 text-[10px]">{stateLabel(effectiveState(history,item))}</p></div>
                    <span className="mp-live-pill shrink-0 rounded-full px-2 py-1 text-[9px] font-bold">60 s</span>
                  </div>
                  <div className="mt-2 grid grid-cols-[minmax(100px,1fr)_minmax(0,1fr)] items-center gap-2">
                    <div className="mp-gauge" role="img" aria-label={`Latência de ${systemChartLabel(item)}: ${formatMs(current)}`}><div className="mp-gauge-ring" style={{ "--gauge-color":color, "--gauge-angle":`${dial*180/1000}deg` } as CSSProperties}/><div className="mp-gauge-value">{formatMs(current)}</div></div>
                    <div className="min-w-0"><p className="mp-muted text-[10px]">Últimas leituras</p><svg className="mp-sparkline h-[72px] w-full" viewBox="0 0 300 80" preserveAspectRatio="none" role="img" aria-label={`Tendência com ${readings.length} medições reais`}>
                      <path d="M 0 65 H 300" stroke="var(--mp-border)" strokeDasharray="3 5" fill="none"/>
                      {readings.length > 1 && <>
                        <polyline points={sparkline} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
                      </>}
                      {readings.length > 0 && <circle cx={readings.length===1 ? 10:290} cy={64-(readings[readings.length-1]-lower)/span*45} r="3.5" fill={color} className="mp-sparkline-dot"/>}
                      {readings.length===0 && <text x="150" y="42" fontSize="18" textAnchor="middle" fill="var(--mp-muted)">Sem histórico</text>}
                    </svg></div>
                  </div>
                  <div className="mp-performance-stats mt-2 grid grid-cols-3 gap-2 rounded-xl p-2.5">
                    <div><p className="mp-muted text-[9px] uppercase">Mínimo</p><b className="mp-title text-xs tabular-nums">{formatMs(min)}</b></div>
                    <div><p className="mp-muted text-[9px] uppercase">Média</p><b className="mp-title text-xs tabular-nums">{formatMs(avg)}</b></div>
                    <div><p className="mp-muted text-[9px] uppercase">Máximo</p><b className="mp-title text-xs tabular-nums">{formatMs(max)}</b></div>
                  </div>
                  <p className="mp-muted mt-2 flex flex-wrap justify-between gap-2 text-[10px]"><span>HTTP {item.metrics?.appStatusCode ?? "—"} · 2ª requisição</span><span>{readings.length} leituras</span></p>
                  {typeof item.metrics?.appColdLatencyMs === "number" && <p className="mp-muted mt-1 text-[10px]">1ª requisição: {formatMs(item.metrics.appColdLatencyMs)}</p>}
                  {item.metrics?.appCacheStatus && <p className="mp-muted mt-1 text-[10px]">Cache CDN: {item.metrics.appCacheStatus}{typeof item.metrics.appCacheAgeSeconds === "number" && Number.isFinite(item.metrics.appCacheAgeSeconds) ? ` · idade ${item.metrics.appCacheAgeSeconds}s` : ""}</p>}
                  <span className="mp-performance-open mt-3 flex items-center justify-between border-t pt-2 text-[11px] font-semibold">Abrir diagnóstico <ArrowRight size={14}/></span>
                </button>;
              })}
            </div>
            {detailItem && createPortal(
              <div className="mw-monitor-panel mp-diagnostic-overlay fixed inset-0 z-[100] flex items-center justify-center px-3 py-5 sm:px-6">
                <button type="button" className="mp-diagnostic-backdrop absolute inset-0" aria-label="Fechar diagnóstico" onClick={() => setDetailLatencySystem(null)} />
                <section role="dialog" aria-modal="true" aria-label={"Diagnóstico de " + systemChartLabel(detailItem)} className="mp-card mp-diagnostic relative z-10 max-h-[90vh] w-full max-w-[850px] overflow-y-auto rounded-2xl p-4 shadow-2xl sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="mp-muted text-[10px] font-semibold uppercase">Diagnóstico individual</p><h3 className="mp-title mt-1 text-lg font-bold">{systemChartLabel(detailItem)}</h3><p className="mp-muted text-xs">{detailItem.ambiente || "Ambiente não informado"} · {detailItem.infraestrutura || "Infraestrutura não informada"}</p></div><button type="button" className="mp-range rounded-lg px-3 py-2 text-xs" onClick={() => {setDetailLatencySystem(null);setIsolatedLatencySystem(null);}}>Fechar</button></div>
              <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">{([["Atual",detailStats?.current],["Mínima",detailStats?.min],["Média",detailStats?.avg],["Máxima",detailStats?.max]] as const).map(([label,value]) => <div key={label} className="mp-performance-stats rounded-xl p-3"><p className="mp-muted text-[10px]">{label}</p><b className="mp-title mt-1 block text-lg">{formatMs(value ?? null)}</b></div>)}</div>
              <div className="mt-3 grid gap-3 md:grid-cols-2"><div className="mp-performance-stats rounded-xl p-3"><h4 className="mp-title mb-2 text-xs font-bold">Estado dos serviços</h4>{([["Aplicação",detailItem.app.state],["Backend",detailItem.backend.state],["Banco de dados",detailItem.database.state]] as const).map(([label,state]) => <div key={label} className="mb-2 flex justify-between gap-2 text-xs"><span className="mp-muted">{label}</span><b className="mp-title">{stateLabel(state)}</b></div>)}</div>
              <div className="mp-performance-stats rounded-xl p-3"><h4 className="mp-title mb-2 text-xs font-bold">Infraestrutura e HTTP</h4><p className="mp-muted text-xs">Provedor: {detailItem.provedor || "Não informado"}</p><p className="mp-muted mt-2 text-xs">HTTP: {detailItem.metrics?.appStatusCode ?? "Indisponível"}</p><p className="mp-muted mt-2 text-xs">Primeira requisição: {formatMs(detailItem.metrics?.appColdLatencyMs ?? null)}</p><p className="mp-muted mt-2 text-xs">Verificado em: {detailItem.app.checkedAt ? new Date(detailItem.app.checkedAt).toLocaleString("pt-BR") : "—"}</p></div></div>
              <div className="mp-performance-stats mt-3 rounded-xl p-3"><p className="mp-title text-xs font-semibold">Histórico da janela selecionada</p><p className="mp-muted mt-1 text-xs">{chartHistory.filter(p => typeof p[detailItem.key] === "number").length} leituras · {chartHistory.filter(p => typeof p[detailItem.key] === "number" && (p[detailItem.key] as number) > 800).length} acima de 800 ms</p><p className="mp-muted mt-2 text-[11px]">Disponibilidade histórica e taxa de erros exigem monitoramento persistente; o histórico exibido é local deste navegador.</p></div>
              <button type="button" className="mp-range mt-3 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs" onClick={() => setActiveTab("systems")}>Ver dados completos <ArrowRight size={14}/></button>
                </section>
              </div>,
              document.body
            )}
          </div>
        </div>
      </section>

      </>)}
      {activeTab === "storage" && (<>
      <section className="rounded-3xl border border-blue-100 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-slate-200 bg-white shadow-sm">
              <GoogleDriveLogo className="size-8" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-[#07182d]">Google Drive · armazenamento físico real</h2>
              <p className="text-[10px] text-slate-500">Medição direta da conta do Drive e de todo o conteúdo dentro das pastas de cada órgão.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[10px] font-semibold ${driveError ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}><span className={`size-2 rounded-full ${driveError ? "bg-amber-500" : "bg-emerald-500"}`} />{driveError ? "Dados em cache" : "Conectado"}</span>
            <Link to="/armazenamento" className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3 py-2 text-[10px] font-semibold text-blue-700 hover:bg-blue-50">Ver detalhes <ArrowRight size={12}/></Link>
          </div>
        </div>
        <div className="mb-4 grid gap-2 md:grid-cols-3">
          <div className="rounded-xl border border-blue-100 bg-blue-50/70 px-3 py-2.5">
            <b className="block text-[9px] uppercase text-blue-700">Drive por órgão</b>
            <span className="mt-0.5 block text-[9px] leading-4 text-slate-600">É o tamanho físico real de tudo que existe dentro da pasta monitorada do órgão.</span>
          </div>
          <div className="rounded-xl border border-violet-100 bg-violet-50/70 px-3 py-2.5">
            <b className="block text-[9px] uppercase text-violet-700">Arquivos de processos</b>
            <span className="mt-0.5 block text-[9px] leading-4 text-slate-600">É apenas a soma dos registros da tabela de anexos de processos. Não precisa ser igual ao Drive.</span>
          </div>
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 px-3 py-2.5">
            <b className="block text-[9px] uppercase text-emerald-700">Supabase Storage</b>
            <span className="mt-0.5 block text-[9px] leading-4 text-slate-600">Mostra somente o que ainda está fisicamente no Storage do Supabase, como avatares.</span>
          </div>
        </div>
        {driveData ? (
          <div className="grid gap-3 xl:grid-cols-[1.1fr_.7fr_.7fr_1.6fr]">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between"><span className="text-[10px] font-semibold uppercase text-slate-400">Uso real da conta Drive</span><b className="text-sm text-blue-700">{fixed(driveData.percent, 1)}%</b></div>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600" style={{ width: `${Math.min(100, Number(driveData.percent) || 0)}%` }} /></div>
              <div className="mt-3 flex items-end justify-between"><div><b className="text-xl font-semibold text-[#07182d]">{fixed(driveData.usedGb, 2)} GB</b><p className="text-[9px] text-slate-500">de {fixed(driveData.totalGb, 0)} GB</p></div><span className="text-[9px] text-slate-400">Atualizado {new Date(driveData.updatedAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}</span></div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4"><span className="grid size-9 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><HardDrive size={17}/></span><p className="mt-3 text-[9px] font-semibold uppercase text-slate-400">Disponível</p><b className="mt-1 block text-lg font-semibold text-[#07182d]">{fixed(driveData.availableGb, 2)} GB</b></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4"><span className="grid size-9 place-items-center rounded-xl bg-violet-50 text-violet-700"><Database size={17}/></span><p className="mt-3 text-[9px] font-semibold uppercase text-slate-400">Plano</p><b className="mt-1 block text-lg font-semibold text-[#07182d]">{fixed(driveData.totalGb, 0)} GB</b><p className="text-[9px] text-slate-500">{driveData.folders?.length ?? 0} pasta(s) raiz</p></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="mb-2 flex items-center justify-between"><b className="text-[11px] text-[#07182d]">Uso físico por órgão no Drive</b><span className="text-[9px] font-semibold text-slate-400">{driveData.folders?.length ?? 0} pasta(s) raiz</span></div>
              <div className="space-y-3">
                {(driveData.folders ?? []).slice(0,4).map((folder) => (
                  <div key={folder.id}>
                    <div className="mb-1 flex items-center justify-between gap-3"><span className="flex min-w-0 items-center gap-2 text-[10px] font-semibold text-slate-600"><FolderOpen size={13} className="shrink-0 text-amber-500"/><span className="truncate">{folder.name}</span></span><b className="shrink-0 text-[10px] text-[#07182d]">{fixed(folder.usedGb, 2)} GB</b></div>
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-[8px] text-slate-400">
                      <span>{folder.files.toLocaleString("pt-BR")} arquivo(s)</span>
                      <span>{folder.folders.toLocaleString("pt-BR")} subpasta(s)</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-500" style={{width:`${Math.min(100, folder.percentOfTotal)}%`}}/></div>
                  </div>
                ))}
                <div className="border-t border-slate-100 pt-3">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 text-[10px] font-semibold text-slate-600"><FolderOpen size={13} className="shrink-0 text-amber-500"/><span className="truncate">MW TECH Patrimônio — Câmara RG</span></span>
                    <span className={patrimonioDrive ? "shrink-0 text-[10px] font-semibold text-emerald-700" : "shrink-0 text-[9px] font-semibold text-amber-700"}>{patrimonioDrive ? formatBytes(patrimonioDrive.bytes) : "Medição pendente"}</span>
                  </div>
                  <p className="text-[9px] text-slate-400">{patrimonioDrive ? `${patrimonioDrive.files} arquivo(s) · ${patrimonioDrive.folders} subpasta(s)` : "Medição ainda indisponível"} · conta Google separada</p>
                  <a href="https://drive.google.com/drive/folders/1h_JXX8d9jyOMRHfYgyifEB6w8611Bj-r" target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700">Abrir pasta <ExternalLink size={11}/></a>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center text-xs text-slate-500">{driveError || "Carregando dados do Google Drive..."}</div>
        )}
      </section>

      <section className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="pointer-events-none absolute -right-20 -top-20 size-56 rounded-full bg-blue-200/20 blur-3xl" />
        <div className="relative mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#264e70] text-white shadow-lg shadow-blue-200">
              <HardDrive size={21} />
            </span>
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-[#07182d]">Onde os dados estão armazenados</h2>
              <p className="mt-1 text-[11px] text-slate-500">Banco e Storage do Supabase são separados do Google Drive. Os números representam camadas diferentes e não devem ser comparados como se fossem o mesmo conjunto.</p>
            </div>
          </div>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-blue-200 bg-white/80 px-3 py-1.5 text-[10px] font-semibold text-blue-700 shadow-sm">
            <ShieldCheck size={13} /> {visibleItems.length} órgão(s) monitorado(s)
          </span>
        </div>
        <div className="relative grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-violet-200 bg-white/95 p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
            <div className="flex items-center justify-between">
              <span className="grid size-9 place-items-center rounded-xl bg-violet-50 text-violet-700"><Database size={18} /></span>
              <span className="text-[9px] font-semibold uppercase tracking-wider text-violet-500">Dados</span>
            </div>
            <p className="mt-4 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Banco de dados</p>
            <b className="mt-1 block text-2xl font-semibold tracking-tight text-[#07182d]">{formatBytes(visibleItems.reduce((sum, item) => sum + Number(item.metrics?.databaseBytes || 0), 0))}</b>
            <p className="mt-1 text-[10px] text-slate-500">Supabase Database</p>
          </div>
          <div className="rounded-2xl border border-blue-200 bg-white/95 p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
            <div className="flex items-center justify-between">
              <span className="grid size-9 place-items-center rounded-xl bg-blue-50 text-blue-700"><HardDrive size={18} /></span>
              <span className="text-[9px] font-semibold uppercase tracking-wider text-blue-500">Arquivos</span>
            </div>
            <p className="mt-4 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Supabase Storage físico</p>
            <b className="mt-1 block text-xl font-semibold text-[#07182d]">{formatBytes(visibleItems.reduce((sum, item) => sum + Number(item.metrics?.supabaseStorageBytes || 0), 0))}</b>
            <p className="mt-1 text-[10px] text-slate-500">Somente objetos realmente hospedados no Supabase</p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-white/95 p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
            <div className="flex items-center justify-between">
              <span className="grid size-9 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><FileStack size={18} /></span>
              <span className="text-[9px] font-semibold uppercase tracking-wider text-emerald-600">Quantidade</span>
            </div>
            <p className="mt-4 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Objetos físicos no Supabase</p>
            <b className="mt-1 block text-xl font-semibold text-[#07182d]">{String(visibleItems.reduce((sum, item) => sum + Number(item.metrics?.supabaseStorageFiles || 0), 0))}</b>
            <p className="mt-1 text-[10px] text-slate-500">Quantidade real no Storage, inclusive avatares</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-white/95 p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
            <div className="flex items-center justify-between">
              <span className="grid size-9 place-items-center rounded-xl bg-amber-50 text-amber-700"><FolderOpen size={18} /></span>
              <span className="text-[9px] font-semibold uppercase tracking-wider text-amber-600">Drive</span>
            </div>
            <p className="mt-4 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Google Drive · uso físico</p>
            <b className="mt-1 block text-xl font-semibold text-[#07182d]">{driveData ? `${fixed(driveData.usedGb, 2)} GB` : "—"}</b>
            <p className="mt-1 text-[10px] text-slate-500">Uso real da conta Google Drive monitorada</p>
          </div>
        </div>
      </section>

      </>)}
      {activeTab === "systems" && (<>
      <div className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px]">
          <span className="flex items-center gap-2 font-semibold text-emerald-800"><span className="size-2 rounded-full bg-emerald-500" /> Monitoramento automático ativo</span>
          <span className="text-emerald-700">Última atualização: <b>{lastChecked(items)}</b></span>
          <span className="flex items-center gap-1.5 text-emerald-700"><Clock3 size={13} /> Próxima atualização em <b>{nextRefresh}s</b></span>
        </div>
        <span className="flex items-center gap-2 text-[11px] font-semibold text-emerald-800"><CheckCircle2 size={15} /> {items.length} sistema(s) monitorado(s)</span>
      </div>

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-700">{error}</div>}

      <div className="grid gap-4 2xl:grid-cols-[minmax(0,1fr)_390px]">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[#07182d]"><Activity size={18} className="text-blue-700" /> Saúde e dados dos sistemas</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">Somente os órgãos cadastrados em “Sistemas e órgãos”. Novos clientes entram automaticamente neste painel.</p>
            </div>
            <Link to="/sistemas" className="text-[10px] font-semibold text-blue-700">Gerenciar sistemas</Link>
          </div>

          {loading ? (
            <div className="grid gap-4 xl:grid-cols-3">
              {[0, 1].map((item) => <div key={item} className="h-[470px] animate-pulse rounded-2xl bg-slate-100" />)}
            </div>
          ) : items.length ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {visibleItems.map((item) => {
                  const selected = item.key === selectedItem?.key;
                  return (
                    <button key={item.key} type="button" onClick={() => setSelectedKey(item.key)} className={selected ? "text-left rounded-2xl border border-blue-500 bg-blue-50 p-3 shadow-md ring-2 ring-blue-100 transition" : "text-left rounded-2xl border border-slate-200 bg-white p-3 transition hover:border-blue-300 hover:bg-blue-50/40"}>
                      <div className="flex items-center gap-3">
                        <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1">
                          {item.logoUrl ? <img src={item.logoUrl} alt="" className="size-full object-contain" /> : <span className="text-[10px] font-semibold text-blue-700">{item.tenantKey?.toUpperCase() || "ORG"}</span>}
                        </span>
                        <span className="min-w-0">
                          <b className="block truncate text-xs text-[#07182d]">{item.name}</b>
                          <span className="mt-0.5 block truncate text-[9px] text-slate-500">Sistema monitorado</span>
                        </span>
                      </div>
                      <div className="mt-3 flex items-center justify-between text-[9px] font-bold">
                        <span className={item.overall === "online" ? "text-emerald-700" : item.overall === "offline" ? "text-rose-700" : "text-amber-700"}>{stateLabel(item.overall)}</span>
                        <span className="text-blue-700">{selected ? "Detalhes abertos" : "Clique para abrir →"}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
              {selectedItem && (
                <div className="mx-auto mt-4 w-full max-w-3xl">
                  <SystemCard
                    item={selectedItem}
                    displayState={effectiveState(history, selectedItem)}
                    displayLatency={stableLatency(history, selectedItem)}
                  />
                </div>
              )}
            </>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
              <b className="text-sm text-[#07182d]">Nenhum sistema cadastrado para monitoramento.</b>
              <p className="mt-1 text-xs text-slate-500">Adicione o órgão em “Sistemas e órgãos”.</p>
            </div>
          )}
        </section>

        <section className="self-start rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[#07182d]"><Bell size={17} className="text-rose-500" /> Alertas e pendências</h2>
              <p className="mt-0.5 text-[10px] text-slate-500">Eventos que precisam de atenção.</p>
            </div>
            <span className="text-[10px] font-semibold text-blue-700">Atual</span>
          </div>
          <div className="divide-y divide-slate-100">
            {alerts.map((alert, index) => {
              const palette = alert.tone === "rose" ? "bg-rose-50 text-rose-700" : alert.tone === "amber" ? "bg-amber-50 text-amber-700" : "bg-blue-50 text-blue-700";
              return (
                <div key={index} className="flex items-center gap-3 py-3.5">
                  <span className={`grid size-8 shrink-0 place-items-center rounded-full ${palette}`}>
                    {alert.tone === "blue" ? <Info size={15} /> : <AlertTriangle size={15} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-[11px] text-[#07182d]">{alert.title}</b>
                    <p className="mt-0.5 truncate text-[10px] text-slate-500">{alert.detail}</p>
                  </div>
                  <span className={`rounded-full px-2 py-1 text-[9px] font-semibold ${palette}`}>{alert.level}</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <section className="self-start rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-semibold text-[#07182d]">Distribuição operacional</h3>
          <p className="mt-0.5 text-[10px] text-slate-500">Situação de todos os sistemas cadastrados.</p>
          <div className="mt-2 grid grid-cols-[170px_1fr] items-center gap-3">
            <div className="relative h-[180px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={distribution} dataKey="value" nameKey="name" innerRadius={52} outerRadius={72} startAngle={90} endAngle={-270}>
                    <Cell fill="#10b981" />
                    <Cell fill="#f59e0b" />
                    <Cell fill="#ef4444" />
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <div><b className="block text-xl font-semibold text-[#07182d]">{operationalPercent}%</b><span className="text-[9px] text-slate-500">Operacionais</span></div>
              </div>
            </div>
            <div className="space-y-3 text-[10px]">
              <div className="flex items-center justify-between gap-3"><span className="flex items-center gap-2 text-slate-600"><span className="size-2 rounded-full bg-emerald-500" /> Operacionais</span><b>{summary.online}</b></div>
              <div className="flex items-center justify-between gap-3"><span className="flex items-center gap-2 text-slate-600"><span className="size-2 rounded-full bg-amber-500" /> Em atenção</span><b>{summary.attention}</b></div>
              <div className="flex items-center justify-between gap-3"><span className="flex items-center gap-2 text-slate-600"><span className="size-2 rounded-full bg-rose-500" /> Indisponíveis</span><b>{summary.offline}</b></div>
            </div>
          </div>
        </section>

        <section className="self-start rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[#07182d]"><Zap size={17} className="text-amber-500" /> Acesso rápido</h3>
            <p className="mt-0.5 text-[10px] text-slate-500">Atalhos administrativos.</p>
          </div>
          <div className="mt-4 space-y-2.5">
            <Link to="/sistemas" className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 transition hover:border-blue-200 hover:bg-blue-50/50">
              <span className="grid size-9 place-items-center rounded-lg bg-blue-50 text-blue-700"><FileStack size={17} /></span>
              <div className="min-w-0 flex-1"><b className="block text-[11px] text-[#07182d]">Sistemas e órgãos</b><p className="truncate text-[9px] text-slate-500">Adicionar ou editar clientes</p></div>
              <ArrowRight size={14} className="text-slate-400" />
            </Link>
            <Link to="/monitoramento/usuarios" className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 transition hover:border-blue-200 hover:bg-blue-50/50">
              <span className="grid size-9 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><UsersRound size={17} /></span>
              <div className="min-w-0 flex-1"><b className="block text-[11px] text-[#07182d]">Ver usuários</b><p className="truncate text-[9px] text-slate-500">Usuários dos sistemas integrados</p></div>
              <ArrowRight size={14} className="text-slate-400" />
            </Link>
            <Link to="/monitoramento/tecnico" className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 transition hover:border-amber-200 hover:bg-amber-50/50">
              <span className="grid size-9 place-items-center rounded-lg bg-amber-50 text-amber-700"><Wrench size={17} /></span>
              <div className="min-w-0 flex-1"><b className="block text-[11px] text-[#07182d]">Observabilidade técnica</b><p className="truncate text-[9px] text-slate-500">Sentry, deploys e integrações</p></div>
              <ExternalLink size={14} className="text-slate-400" />
            </Link>
          </div>
        </section>
      </div>

      <section className="flex flex-col gap-3 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 sm:flex-row sm:items-center">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-blue-700 shadow-sm"><Info size={18} /></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[12px] font-semibold text-[#07182d]">Como funciona este painel</h3>
          <p className="mt-1 text-[10px] leading-5 text-slate-600">
            O painel lê automaticamente os órgãos cadastrados em “Sistemas e órgãos”. Para RG e BG, as métricas detalhadas de processos, contratos, notas, pagamentos, arquivos e usuários já são consultadas. Novos órgãos entram automaticamente no monitoramento de domínio e banco; as métricas detalhadas passam a aparecer assim que a integração de dados do novo cliente for configurada.
          </p>
        </div>
      </section>
      </>)}
    </div>
  );
}
