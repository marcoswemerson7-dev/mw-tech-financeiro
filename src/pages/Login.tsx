import { useState } from "react";
import { Navigate } from "react-router-dom";
import { Activity, BarChart3, Building2, Eye, EyeOff, Fingerprint, LockKeyhole, MonitorPlay, ShieldCheck } from "lucide-react";
import { APP_VERSION } from "../lib/release";
import { isAppwriteConfigured } from "../lib/appwrite";
import { useAuth } from "../lib/auth";
import { authService } from "../services/auth";

function formatIdentifier(value: string) {
  if (value.includes("@") || /[a-zA-Z]/.test(value)) return value;
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (!digits) return "";
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

export default function Login() {
  const { session, enterDemo, refresh } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (session) return <Navigate to="/" />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await authService.login(identifier, password);
      await refresh();
    } catch (e: any) {
      setError(e.message || "Não foi possível entrar.");
    } finally {
      setBusy(false);
    }
  }

  const highlights = [
    { icon: BarChart3, title: "Financeiro em tempo real", text: "Caixa, contas a pagar e a receber, relatórios e fluxo do mês." },
    { icon: Building2, title: "Sistemas e órgãos", text: "Prefeituras, câmaras e sistemas MW TECH em um só painel." },
    { icon: Activity, title: "Monitoramento contínuo", text: "Disponibilidade, latência, incidentes e auditoria de acessos." },
  ];

  return (
    <main className="mw-login grid min-h-screen bg-[#f4f7fb] lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside className="relative hidden overflow-hidden bg-[#0f1c2c] px-12 py-12 text-white lg:flex lg:flex-col xl:px-16">
        <div aria-hidden className="pointer-events-none absolute -right-40 -top-40 size-[520px] rounded-full bg-[radial-gradient(circle,rgba(208,138,99,.22),transparent_65%)]" />
        <div aria-hidden className="pointer-events-none absolute -bottom-48 -left-32 size-[560px] rounded-full bg-[radial-gradient(circle,rgba(56,189,248,.10),transparent_65%)]" />
        <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[.06] [background-image:linear-gradient(rgba(255,255,255,.6)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.6)_1px,transparent_1px)] [background-size:48px_48px]" />
        <div className="relative flex items-center gap-3">
          <img src="/mw-tech-symbol.png" alt="" className="size-10 object-contain" />
          <div className="leading-tight">
            <p className="text-[17px] font-bold tracking-wide">MW TECH</p>
            <p className="text-[10px] font-semibold uppercase tracking-[.24em] text-[#d08a63]">Control</p>
          </div>
        </div>
        <div className="relative my-auto max-w-lg py-12">
          <p className="text-[11px] font-semibold uppercase tracking-[.22em] text-[#d08a63]">Gestão empresarial integrada</p>
          <h2 className="mt-4 text-[40px] font-semibold leading-[1.1] tracking-[-.03em]">Toda a operação da MW TECH em um só lugar.</h2>
          <p className="mt-4 text-[15px] leading-7 text-slate-300">Financeiro, sistemas, órgãos públicos, documentos e monitoramento com a mesma segurança e o mesmo padrão.</p>
          <ul className="mt-10 space-y-5">
            {highlights.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-start gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/5 text-[#e7a27c]"><Icon size={19} /></span>
                <span>
                  <b className="block text-[14px] font-semibold">{title}</b>
                  <span className="text-[13px] leading-6 text-slate-400">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-[11px] text-slate-500">© {new Date().getFullYear()} MW TECH Sistemas e Soluções Digitais · v{APP_VERSION}</p>
      </aside>

      <section className="grid place-items-center p-4 sm:p-8">
        <div className="w-full max-w-[420px]">
        <div className="mb-6 flex justify-center lg:hidden">
          <img src="/mw-tech-logo-horizontal-transparent.png" alt="MW TECH Sistemas e Soluções Digitais" className="mw-logo-horizontal h-12 w-auto" />
        </div>

        <form
          onSubmit={submit}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_5px_24px_rgba(15,23,42,.06)] sm:p-8 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none"
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[.22em] text-mw-accent-strong">MW TECH Control</p>
            <h1 className="mt-2 text-[30px] font-semibold tracking-[-.03em] text-slate-900">Acesse sua conta</h1>
            <p className="mt-1.5 text-[14px] leading-6 text-slate-500">
              Entre com seu CPF ou e-mail cadastrado.
            </p>
          </div>

          {!isAppwriteConfigured && (
            <div className="mt-6 rounded-2xl border border-blue-100 bg-blue-50 p-4">
              <p className="text-xs leading-5 text-blue-900">O Appwrite ainda não está configurado neste ambiente.</p>
              <button
                type="button"
                onClick={enterDemo}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-bold text-white"
              >
                <MonitorPlay size={17} /> Entrar no modo demonstração
              </button>
            </div>
          )}

          <div className="mt-7 space-y-4">
            <label className="block">
              <span className="mb-2 block text-[12px] font-semibold text-slate-700">CPF ou e-mail</span>
              <div className="relative">
                <Fingerprint className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(formatIdentifier(e.target.value))}
                  disabled={!isAppwriteConfigured}
                  placeholder="000.000.000-00 ou e-mail"
                  className="h-[52px] w-full rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-[14px] font-semibold text-[#07182d] outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-[#d08a63] focus:bg-white focus:ring-4 focus:ring-[#d08a63]/15 disabled:bg-slate-100"
                />
              </div>
            </label>

            <label className="block">
              <span className="mb-2 block text-[12px] font-semibold text-slate-700">Senha</span>
              <div className="relative">
                <LockKeyhole className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input
                  required
                  autoComplete="current-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={!isAppwriteConfigured}
                  placeholder="Digite sua senha"
                  className="h-[52px] w-full rounded-xl border border-slate-200 bg-white pl-11 pr-12 text-[14px] font-semibold text-[#07182d] outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-[#d08a63] focus:bg-white focus:ring-4 focus:ring-[#d08a63]/15 disabled:bg-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-2.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                  aria-label="Mostrar ou ocultar senha"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>
          </div>

          {error && (
            <p className="mt-4 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-[12px] font-semibold leading-5 text-rose-700">
              {error}
            </p>
          )}

          <button
            disabled={busy || !isAppwriteConfigured}
            className="mt-6 flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#0f1c2c] text-[14px] font-semibold text-white shadow-sm transition hover:bg-[#0b355d] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? "Entrando..." : "Entrar"}
          </button>

          <div className="mt-6 flex items-center gap-2 text-[12px] text-slate-500">
            <ShieldCheck size={15} className="text-emerald-600" />
            Conexão protegida. O acesso é registrado na auditoria.
          </div>
        </form>

        <p className="mt-8 text-center text-[11px] text-slate-400 lg:hidden">
          © {new Date().getFullYear()} MW TECH · Control v{APP_VERSION}
        </p>
        </div>
      </section>
    </main>
  );
}
