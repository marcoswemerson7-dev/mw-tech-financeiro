import { Bug, Sparkles, Wrench } from "lucide-react";
import { PageHeader } from "../components/UI";
import { APP_NAME, APP_VERSION, RELEASES, formatReleaseDate } from "../lib/release";

const TYPE_META = {
  novo: { label: "Novo", icon: Sparkles, cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  melhoria: { label: "Melhoria", icon: Wrench, cls: "bg-sky-50 text-sky-700 border-sky-200" },
  correcao: { label: "Correção", icon: Bug, cls: "bg-amber-50 text-amber-800 border-amber-200" },
} as const;

export default function Releases() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader eyebrow="Sistema" title="Novidades" subtitle={`O que mudou no ${APP_NAME}. Versão atual: v${APP_VERSION}.`} />
      <ol className="relative space-y-5 border-l border-slate-200 pl-6">
        {RELEASES.map((release, index) => (
          <li key={release.version} className="relative">
            <span className={`absolute -left-[31px] top-5 size-3.5 rounded-full border-2 border-white ${index === 0 ? "bg-mw-accent" : "bg-slate-300"}`} />
            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <header className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white">v{release.version}</span>
                  {index === 0 ? <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">Atual</span> : null}
                  <h3 className="text-[16px] font-semibold text-slate-900">{release.title}</h3>
                </div>
                <time className="text-xs text-slate-500" dateTime={release.date}>{formatReleaseDate(release.date)}</time>
              </header>
              <ul className="mt-4 space-y-2.5">
                {release.items.map((item) => {
                  const meta = TYPE_META[item.type];
                  const Icon = meta.icon;
                  return (
                    <li key={item.text} className="flex items-start gap-3 text-[14px] leading-6 text-slate-700">
                      <span className={`mt-0.5 inline-flex w-[86px] shrink-0 items-center justify-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${meta.cls}`}>
                        <Icon size={12} /> {meta.label}
                      </span>
                      <span>{item.text}</span>
                    </li>
                  );
                })}
              </ul>
            </article>
          </li>
        ))}
      </ol>
    </div>
  );
}
