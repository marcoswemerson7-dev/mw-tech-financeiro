import { useEffect, useState } from "react";
import { AlertTriangle, Cloud, ExternalLink, FolderOpen, RefreshCw } from "lucide-react";
import { getCachedDriveStorageUsage, getDriveStorageUsage, type DriveStorageUsage } from "../services/googleDrive";

const fmt = (v:number, digits=2) => v.toLocaleString("pt-BR", {minimumFractionDigits:digits, maximumFractionDigits:digits});
export default function Storage() {
  const [data, setData] = useState<DriveStorageUsage | null>(() => getCachedDriveStorageUsage());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = (force = false) => {
    if (force || !data) setLoading(true);
    setError("");
    getDriveStorageUsage(force)
      .then(setData)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(false); }, []);

  const percent = Math.max(0, Math.min(100, data?.percent || 0));
  const patrimonio = data?.externalFolders?.find(item => item.id === "1h_JXX8d9jyOMRHfYgyifEB6w8611Bj-r");
  const formatFolderSize = (bytes: number) => bytes >= 1024 ** 3
    ? `${(bytes / 1024 ** 3).toFixed(2)} GB`
    : bytes >= 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(2)} MB`
    : `${(bytes / 1024).toFixed(1)} KB`;

  return (
    <div className="mw-storage-page min-w-0 space-y-5 pb-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="grid size-12 place-items-center rounded-xl bg-blue-50 text-blue-600"><Cloud size={25} /></span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[.22em] text-[#d49d24]">MW TECH CONTROL</p>
              <h1 className="mt-1 text-[30px] font-semibold text-[#071d35]">Armazenamento Google Drive</h1>
              <p className="mt-1 text-sm text-slate-500">Acompanhe o uso total e o consumo das pastas de cada prefeitura ou órgão.</p>
            </div>
          </div>
          <button onClick={() => load(true)} disabled={loading} className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-[#071d35] transition hover:bg-slate-50 disabled:opacity-60">
            <RefreshCw size={17} className={loading ? "animate-spin" : ""} /> Atualizar
          </button>
        </div>
      </section>

      {loading && !data ? (
        <section className="grid min-h-[240px] place-items-center rounded-2xl border border-slate-200 bg-white">
          <div className="text-center text-slate-500"><RefreshCw className="mx-auto animate-spin text-blue-600" size={30}/><p className="mt-3 font-semibold">Consultando o Google Drive...</p></div>
        </section>
      ) : error && !data ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-900">
          <div className="flex gap-3"><AlertTriangle size={22} className="mt-0.5 shrink-0"/><div><b>{error.toLowerCase().includes("tempo limite") ? "Google Drive demorou para responder" : "Google Drive indisponível no momento"}</b><p className="mt-1 text-sm">{error}</p></div></div>
        </section>
      ) : data ? (
        <>
          {error && <section className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900">Não foi possível atualizar agora. Exibindo os últimos dados carregados.</section>}
          <section className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)]">
            <div className="mw-storage-usage min-w-0 rounded-2xl bg-[#071d35] p-6 text-white shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[.18em] text-blue-200">Uso total</p>
              <strong className="mt-4 block text-[42px] font-semibold">{fmt(percent, 1)}%</strong>
              <div className="mw-storage-progress mt-4 h-3 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-blue-500" style={{width:`${percent}%`}}/></div>
              <div className="mt-5 grid grid-cols-3 gap-3 text-center">
                <Metric label="Usado" value={`${fmt(data.usedGb, 2)} GB`} />
                <Metric label="Disponível" value={`${fmt(data.availableGb, 2)} GB`} />
                <Metric label="Plano" value={`${fmt(data.totalGb, 0)} GB`} />
              </div>
              <p className="mt-5 text-xs text-blue-200">Atualizado em {new Date(data.updatedAt).toLocaleString("pt-BR")}</p>
            </div>

            <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold text-[#071d35]">Pastas por órgão</h2><span className="text-xs font-semibold text-slate-500">{data.folders.length} na conta principal + 1 Patrimônio</span></div>
              {data.folders.length ? <div className="grid gap-3 sm:grid-cols-2">{data.folders.map(folder => (
                <article key={folder.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white text-[#d49d24]"><FolderOpen size={20}/></span><div className="min-w-0"><b className="block break-words text-sm text-[#071d35]">{folder.name}</b><span className="text-xs text-slate-500">{folder.files.toLocaleString("pt-BR")} arquivos • {folder.folders.toLocaleString("pt-BR")} pastas</span></div></div><div className="shrink-0 text-right"><strong className="block whitespace-nowrap text-sm font-semibold text-[#071d35]">{fmt(folder.usedGb, 2)} GB</strong><span className="text-[10px] text-slate-500">{formatFolderSize(folder.bytes)}</span></div></div>
                  <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-blue-600" style={{width:`${Math.min(100,folder.percentOfTotal)}%`}}/></div>
                  <p className="mt-2 text-right text-[11px] font-bold text-slate-500">{fmt(folder.percentOfTotal, 1)}% do armazenamento total</p>
                  <a href={`https://drive.google.com/drive/folders/${encodeURIComponent(folder.id)}`} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"><ExternalLink size={13}/> Abrir pasta no Google Drive</a>
                </article>
              ))}
              <article className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white text-[#d49d24]"><FolderOpen size={20}/></span>
                    <div className="min-w-0">
                      <b className="block text-sm text-[#071d35]">MW TECH Patrimônio — Câmara RG</b>
                      <span className="mt-1 block text-xs text-slate-500">{patrimonio ? `${patrimonio.files.toLocaleString("pt-BR")} arquivo(s) • ${patrimonio.folders.toLocaleString("pt-BR")} subpasta(s)` : "Fotografias dos bens · Google Drive"}</span>
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-semibold ${patrimonio ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{patrimonio ? formatFolderSize(patrimonio.bytes) : "Aferição pendente"}</span>
                </div>
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-200" aria-label="Uso do Patrimônio ainda não medido"/>
                <p className="mt-2 text-right text-[11px] font-semibold text-slate-500">{patrimonio ? `Uso medido: ${formatFolderSize(patrimonio.bytes)} · ${new Date(patrimonio.updatedAt).toLocaleTimeString("pt-BR")}` : "Medição ainda indisponível"} · conta separada dos 100 GB acima</p>
                <a href="https://drive.google.com/drive/folders/1h_JXX8d9jyOMRHfYgyifEB6w8611Bj-r" target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"><ExternalLink size={13}/> Abrir pasta no Google Drive</a>
              </article></div> : <div className="grid min-h-[180px] place-items-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center text-sm text-slate-500"><div><FolderOpen className="mx-auto mb-2 text-slate-400"/><b>Nenhuma pasta configurada</b></div></div>}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}

function Metric({label,value}:{label:string;value:string}) {
  return <div className="mw-storage-metric rounded-xl bg-white/[.07] px-2 py-3"><span className="block text-[11px] font-bold text-blue-200">{label}</span><b className="mt-1 block text-sm">{value}</b></div>;
}
