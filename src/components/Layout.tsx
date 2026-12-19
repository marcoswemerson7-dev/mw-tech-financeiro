import { Outlet, NavLink, useLocation, useNavigate } from "react-router-dom";
import { APP_NAME, APP_VERSION, RELEASE_DATE, formatReleaseDate } from "../lib/release";
import {
  House,
  Wallet,
  Landmark,
  FileChartColumn,
  Files,
  Settings,
  LogOut,
  Menu,
  X,
  Bell,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  CircleDollarSign,
  PanelsTopLeft,
  LayoutGrid,
  UsersRound,
  Search,
  Cloud,
  Headphones,
  Network,
  Camera,
  UserRound,
  Phone,
  KeyRound,
  Monitor,
  Activity,
  Siren,
  Code2,
  Moon,
  ClipboardCheck,
  CalendarDays,
  Sun,
  BadgeCheck,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../lib/auth";
import { supportService, type SupportTicket } from "../services/support";
import { changeUserPassword, updateUserProfile } from "../services/userProfile";
import { useCertidoesNotifications } from "./certidoes/useCertidoesNotifications";

type SidebarItem = readonly [string, string, typeof House];
type SidebarSection = { id: string; title: string; icon: typeof House; items: readonly SidebarItem[]; hidden?: readonly SidebarItem[] };

const sidebarSections: SidebarSection[] = [
  { id: "financeiro", title: "Financeiro", icon: Wallet, items: [
    ["/caixa", "Caixa", Wallet], ["/movimentacoes", "Entradas e saídas", CircleDollarSign],
    ["/despesas", "Contas a pagar", Wallet], ["/contas-receber", "Contas a receber", CircleDollarSign],
    ["/contas", "Contas bancárias", Landmark], ["/relatorios", "Relatórios financeiros", FileChartColumn],
  ], hidden: [
    ["/receitas", "Receitas", Wallet], ["/retiradas", "Retiradas", Wallet],
  ] },
  { id: "fiscal", title: "Fiscal", icon: Files, items: [
    ["/documentos-financeiros", "Notas fiscais", Files], ["/certidoes", "Central de Certidões", BadgeCheck],
  ] },
  { id: "comercial", title: "Comercial", icon: UsersRound, items: [
    ["/clientes", "Clientes", UsersRound], ["/central-municipal", "Central Municipal", Network],
  ] },
  { id: "rotina", title: "Operacional", icon: CalendarDays, items: [
    ["/agenda", "Minha Agenda", CalendarDays], ["/despachante", "MW Despachante", ClipboardCheck],
    ["/escritorio-virtual", "Escritório Virtual IA", UsersRound],
  ] },
  { id: "sistemas", title: "Tecnologia", icon: LayoutGrid, items: [
    ["/sistemas", "Sistemas e órgãos", PanelsTopLeft], ["/central-sistemas", "Central de Sistemas", LayoutGrid],
    ["/monitoramento", "Monitoramento", Activity], ["/projetos-codigo", "Projetos / Código", Code2],
    ["/acesso-remoto", "Acesso remoto", Monitor], ["/suporte", "Central de Suporte", Headphones],
  ], hidden: [
    ["/monitoramento/tecnico", "Monitoramento técnico", Monitor], ["/monitoramento/incidentes", "Central de Incidentes", Siren],
    ["/monitoramento/usuarios", "Usuários monitorados", UserRound], ["/monitoramento/auditoria", "Auditoria de acessos", ShieldCheck],
  ] },
  { id: "administracao", title: "Administração", icon: Settings, items: [
    ["/usuarios", "Usuários e acessos", UsersRound], ["/armazenamento", "Documentos / Google Drive", Cloud],
    ["/configuracoes", "Configurações", Settings],
  ], hidden: [
    ["/novidades", "Novidades do sistema", Sparkles],
  ] },
];

const activeSidebarPath = (pathname: string, path: string) =>
  pathname === path || (path !== "/" && pathname.startsWith(path + "/"));

const supportStamp = (ticket: SupportTicket) => new Date(ticket.last_message_at || ticket.updated_at || ticket.created_at).getTime();

function ProfileAvatar({ src, initials, name, size = "small" }: { src: string; initials: string; name: string; size?: "small" | "medium" | "large" }) {
  const [failed, setFailed] = useState(false);
  const boxSize = size === "large" ? "size-20 rounded-2xl text-xl" : size === "medium" ? "size-11 rounded-full text-sm" : "size-9 rounded-full text-xs";
  return (
    <span className={`mw-profile-avatar relative grid shrink-0 place-items-center overflow-hidden bg-[#07182d] font-semibold text-mw-accent ${boxSize}`} aria-label={name}>
      {initials}
      {src && !failed && <img src={src} alt="" onError={() => setFailed(true)} className="absolute inset-0 size-full rounded-[inherit] object-cover" />}
    </span>
  );
}

function playNotificationTone() {
  try {
    const AudioContextCtor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;
    const ctx = new AudioContextCtor();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
    window.setTimeout(() => void ctx.close(), 450);
  } catch {
    // Browsers podem bloquear áudio até a primeira interação do usuário.
  }
}

export default function Layout() {
  const [darkMode, setDarkMode] = useState(() => {
    try { return localStorage.getItem("mw-control-theme") === "dark"; } catch { return false; }
  });
  useEffect(() => {
    document.documentElement.classList.toggle("mw-dark", darkMode);
    document.documentElement.style.colorScheme = darkMode ? "dark" : "light";
    try { localStorage.setItem("mw-control-theme", darkMode ? "dark" : "light"); } catch { /* storage indisponível */ }
    return () => { document.documentElement.classList.remove("mw-dark"); document.documentElement.style.colorScheme = ""; };
  }, [darkMode]);
  const [open, setOpen] = useState(false);
  const [contextCollapsed, setContextCollapsed] = useState(() => {
    try { return localStorage.getItem("mw-control:context-collapsed") === "1"; } catch { return false; }
  });
  useEffect(() => { try { localStorage.setItem("mw-control:context-collapsed", contextCollapsed ? "1" : "0"); } catch { /* opcional */ } }, [contextCollapsed]);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const mobileSearchRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => { if (mobileSearchOpen) mobileSearchRef.current?.focus(); }, [mobileSearchOpen]);
  const [searchIndex, setSearchIndex] = useState(0);
  const searchRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const searchResults = useMemo(() => {
    const normalize = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const q = normalize(query.trim());
    const all = [{ to: "/", label: "Visão geral", section: "Início", icon: House }, ...sidebarSections.flatMap((section) => [...section.items, ...(section.hidden ?? [])].map(([to, label, icon]) => ({ to, label, section: section.title, icon })))];
    return (q ? all.filter((item) => normalize(`${item.label} ${item.section}`).includes(q)) : all).slice(0, 8);
  }, [query]);
  const [menuOpen, setMenuOpen] = useState<string | null>(null);
  const menuRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(null);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(null); };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [menuOpen]);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileModal, setProfileModal] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [avatarPreview, setAvatarPreview] = useState("");
  const [avatarName, setAvatarName] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");
  const lastSupportStamp = useRef(0);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const loc = useLocation();
  useEffect(() => {
    if (window.matchMedia("(max-width: 1023px), (max-width: 1366px) and (pointer: coarse)").matches) {
      window.scrollTo(0, 0);
    }
  }, [loc.pathname]);
  const goTo = (to: string) => { setQuery(""); setSearchOpen(false); setMobileSearchOpen(false); searchRef.current?.blur(); navigate(to); };
  const navigate = useNavigate();
  const { session, logout, refresh } = useAuth();
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem("mw-control:sidebar-sections") || "{}"); }
    catch { return {}; }
  });
  const activeSection = sidebarSections.find((section) =>
    [...section.items, ...(section.hidden ?? [])].some(([path]) => activeSidebarPath(loc.pathname, path))
  )?.id;
  const contextSection = sidebarSections.find((section) => section.id === activeSection);
  const navSection: { title: string; icon: typeof House; items: readonly SidebarItem[] } = contextSection ?? {
    title: "Navegação", icon: Menu,
    items: [["/", "Visão geral", House] as const, ...sidebarSections.map((section) => section.items[0])],
  };
  useEffect(() => {
    if (!activeSection) return;
    setExpandedSections((current) => current[activeSection] ? current : { ...current, [activeSection]: true });
  }, [activeSection]);
  const toggleSection = (id: string) => {
    setExpandedSections((current) => {
      const next = { ...current, [id]: !(current[id] ?? id === activeSection) };
      try { localStorage.setItem("mw-control:sidebar-sections", JSON.stringify(next)); } catch { /* opcional */ }
      return next;
    });
  };


  const prefs = ((session as { prefs?: Record<string, unknown> } | null)?.prefs || {}) as Record<string, unknown>;
  const userName = String(session?.name || session?.email?.split("@")[0] || "Usuário");
  const userRole = String(prefs.cargo || (session?.$id === "demo" ? "Demonstração" : "Administrador"));
  const userPhone = String(prefs.telefone || "");
  const avatarUrl = String(prefs.avatar_url || "");
  const initials = userName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "MW";

  const certBell = useCertidoesNotifications(Boolean(session && session.$id !== "demo"));
  const unreadTickets = useMemo(() => {
    const seenAt = Number(localStorage.getItem("mw-support-seen-at") || 0);
    return tickets
      .filter((ticket) => !["resolvido", "fechado"].includes(ticket.status) && supportStamp(ticket) > seenAt)
      .sort((a, b) => supportStamp(b) - supportStamp(a));
  }, [tickets]);

  useEffect(() => {
    let disposed = false;
    const poll = async () => {
      try {
        const data = await supportService.list("todos");
        if (disposed) return;
        const active = data.tickets.filter((ticket) => !["resolvido", "fechado"].includes(ticket.status));
        const newest = active.reduce((max, ticket) => Math.max(max, supportStamp(ticket)), 0);
        if (lastSupportStamp.current > 0 && newest > lastSupportStamp.current) playNotificationTone();
        lastSupportStamp.current = Math.max(lastSupportStamp.current, newest);
        setTickets(data.tickets);
      } catch {
        // Notificações de suporte não podem bloquear o restante do sistema.
      }
    };
    void poll();
    const id = window.setInterval(() => void poll(), 15000);
    return () => { disposed = true; window.clearInterval(id); };
  }, []);

  useEffect(() => () => {
    if (avatarPreview.startsWith("blob:")) URL.revokeObjectURL(avatarPreview);
  }, [avatarPreview]);

  const openSupportTicket = (ticket?: SupportTicket) => {
    localStorage.setItem("mw-support-seen-at", String(Date.now()));
    setNotificationOpen(false);
    setTickets((current) => [...current]);
    navigate(ticket ? `/suporte?ticket=${encodeURIComponent(ticket.id)}` : "/suporte");
  };

  const openProfileModal = () => {
    setProfileError("");
    setPasswordError("");
    setPasswordSuccess("");
    setAvatarPreview(avatarUrl);
    setAvatarName("");
    setProfileModal(true);
    setProfileOpen(false);
  };

  const chooseAvatar = () => avatarInputRef.current?.click();

  const onAvatarChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setProfileError("");
    if (!file.type.startsWith("image/")) {
      setProfileError("Selecione uma imagem válida para o perfil.");
      event.target.value = "";
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setProfileError("A foto de perfil deve ter no máximo 4 MB.");
      event.target.value = "";
      return;
    }
    if (avatarPreview.startsWith("blob:")) URL.revokeObjectURL(avatarPreview);
    setAvatarPreview(URL.createObjectURL(file));
    setAvatarName(file.name);
  };

  const saveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (session?.$id === "demo") { setProfileError("O perfil de demonstração não pode ser alterado."); return; }
    setProfileBusy(true);
    setProfileError("");
    try {
      const form = event.currentTarget;
      const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
      const avatarFile = avatarInputRef.current?.files?.[0] || null;
      await updateUserProfile({
        name: values.name || "",
        cargo: values.cargo || "",
        telefone: values.telefone || "",
        avatarFile,
      });
      await refresh();
      setProfileModal(false);
      setProfileOpen(false);
      setAvatarName("");
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Não foi possível salvar o perfil.");
    } finally {
      setProfileBusy(false);
    }
  };

  const changePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (session?.$id === "demo") { setPasswordError("A senha da demonstração não pode ser alterada."); return; }
    setPasswordBusy(true);
    setPasswordError("");
    setPasswordSuccess("");
    try {
      const form = event.currentTarget;
      const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
      await changeUserPassword(values.current_password || "", values.new_password || "", values.confirm_password || "");
      form.reset();
      setPasswordSuccess("Senha alterada com sucesso.");
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : "Não foi possível alterar a senha.");
    } finally {
      setPasswordBusy(false);
    }
  };

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-[44px] items-center gap-3 rounded-lg px-3 text-[13px] font-semibold transition-colors ${
      isActive
        ? "bg-mw-accent/15 text-mw-accent"
        : "text-slate-200 hover:bg-white/[.07] hover:text-white"
    }`;

  const closeMenus = () => { setMenuOpen(null); setOpen(false); setMobileSearchOpen(false); setNotificationOpen(false); setProfileOpen(false); };

  return (
    <div className="mw-app min-h-screen bg-[var(--mw-bg)] text-[var(--mw-text)]">
      {/* Menu do celular (gaveta). No computador o menu fica no topo. */}
      <aside id="app-sidebar" aria-label="Menu principal" data-open={open} className={`fixed inset-y-0 left-0 z-50 flex w-[290px] flex-col overflow-y-auto text-white transition-transform mw-mobile-only ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="mw-brand relative">
          <img src="/mw-tech-symbol.png" className="mw-brand-symbol" alt="" />
          <span className="mw-brand-text min-w-0"><span className="mw-brand-name">MW TECH</span><span className="mw-brand-tagline">Control</span></span>
          <button className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-300 hover:bg-white/10" onClick={() => setOpen(false)} aria-label="Fechar menu"><X size={22} /></button>
        </div>
        <nav aria-label="Navegação por áreas" className="flex-1 space-y-1 overflow-y-auto">
          <NavLink to="/" end onClick={closeMenus} className={navClass}>
            <House size={18} strokeWidth={2} /><span>Visão geral</span>
          </NavLink>
          {sidebarSections.map((section) => {
            const active = section.id === activeSection;
            const expanded = expandedSections[section.id] ?? active;
            const Icon = section.icon;
            const panelId = `sidebar-section-${section.id}`;
            return <div key={section.id} className="space-y-1">
              <button type="button" onClick={() => toggleSection(section.id)} aria-expanded={expanded} aria-controls={panelId}
                className={`flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-[13px] font-semibold transition-colors ${active ? "bg-white/[.06] text-white" : "text-slate-100 hover:bg-white/[.07]"}`}>
                <Icon size={18} strokeWidth={2} />
                <span className="min-w-0 flex-1">{section.title}</span>
                <ChevronDown size={16} className={`shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`} />
              </button>
              {expanded && <div id={panelId} className="ml-5 space-y-0.5 border-l border-white/15 py-1 pl-3">
                {[...section.items, ...(section.hidden ?? [])].map(([to, label, I]) =>
                  <NavLink key={to} to={to} onClick={closeMenus} className={navClass}>
                    <I size={16} className="shrink-0" strokeWidth={1.9} />
                    <span className="min-w-0 leading-5">{label}</span>
                  </NavLink>
                )}
              </div>}
            </div>;
          })}
        </nav>
        <button onClick={logout} className="mx-4 mb-4 flex min-h-[42px] items-center gap-3 rounded-lg px-4 text-sm font-semibold text-slate-400 transition hover:bg-white/[.05] hover:text-white"><LogOut size={18} /><span className="mw-logout-label">Sair</span></button>
      </aside>

      {open && <button onClick={() => setOpen(false)} className="fixed inset-0 z-40 bg-black/50 mw-mobile-only" aria-label="Fechar menu" />}

      <div className="app-content-shell">
        <header className="mw-topbar sticky top-0 z-30">
          <div className="mw-topbar-main">
            <div className="mw-container flex h-full items-center gap-3 lg:gap-6">
              <NavLink to="/" onClick={closeMenus} className="mw-topbar-brand" aria-label="MW TECH Control — Visão geral">
                <img src="/mw-tech-symbol.png" alt="" />
                <span className="mw-mobile-brand-name hidden sm:block"><span className="mw-brand-name">MW TECH</span><span className="mw-brand-tagline">Control</span></span>
              </NavLink>
              <div className="relative hidden w-full max-w-[440px] md:block mw-desktop-only">
                <div className="mw-topbar-search flex">
                  <Search size={17} />
                  <input ref={searchRef} aria-label="Buscar no sistema" placeholder="Buscar telas e módulos..." value={query}
                    onChange={(e) => { setQuery(e.target.value); setSearchIndex(0); }}
                    onFocus={() => setSearchOpen(true)}
                    onBlur={() => window.setTimeout(() => setSearchOpen(false), 120)}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown") { e.preventDefault(); setSearchIndex((i) => Math.min(i + 1, searchResults.length - 1)); }
                      else if (e.key === "ArrowUp") { e.preventDefault(); setSearchIndex((i) => Math.max(i - 1, 0)); }
                      else if (e.key === "Enter" && searchResults[searchIndex]) { goTo(searchResults[searchIndex].to); }
                      else if (e.key === "Escape") { setQuery(""); searchRef.current?.blur(); }
                    }} />
                  <kbd>Ctrl K</kbd>
                </div>
                {searchOpen && <div className="absolute left-0 right-0 top-12 z-50 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-lg" role="listbox">
                  {searchResults.length ? searchResults.map((item, i) => {
                    const I = item.icon;
                    return <button key={item.to} type="button" role="option" aria-selected={i === searchIndex} onMouseDown={(e) => { e.preventDefault(); goTo(item.to); }} onMouseEnter={() => setSearchIndex(i)}
                      className={`flex w-full items-center gap-3 px-3 py-2.5 text-left text-[13px] ${i === searchIndex ? "bg-slate-100" : ""}`}>
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-[#224466]"><I size={16} /></span>
                      <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{item.label}</b><small className="text-[11px] text-slate-500">{item.section}</small></span>
                      {i === searchIndex && <kbd className="rounded border border-slate-200 px-1.5 text-[10px] text-slate-500">Enter</kbd>}
                    </button>;
                  }) : <p className="px-4 py-6 text-center text-[13px] text-slate-500">Nenhuma tela encontrada para “{query}”.</p>}
                </div>}
              </div>
              <div className="flex-1" />
          <div className="relative flex items-center gap-2 sm:gap-3 mw-header-actions">
            <button type="button" className="mw-mobile-search-trigger mw-mobile-only" aria-label="Buscar módulos" aria-expanded={mobileSearchOpen} onClick={() => { setQuery(""); setMobileSearchOpen(v => !v); setNotificationOpen(false); setProfileOpen(false); }}><Search size={21} /></button>
            <button type="button" onClick={() => setDarkMode((value) => !value)} aria-label={darkMode ? "Ativar modo claro" : "Ativar modo escuro"} aria-pressed={darkMode} title={darkMode ? "Ativar modo claro" : "Ativar modo escuro"} className="mw-theme-trigger inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/15 px-3 text-sm font-semibold text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mw-accent">
              {darkMode ? <Sun size={19} /> : <Moon size={19} />}
              <span className="hidden md:inline">{darkMode ? "Claro" : "Escuro"}</span>
            </button>
            <div className="relative">
              <button onClick={() => { setNotificationOpen((value) => !value); setProfileOpen(false); setMobileSearchOpen(false); }} className="relative grid size-10 place-items-center rounded-xl text-white transition hover:bg-white/10" aria-label="Notificações">
                <Bell size={20} />
                {unreadTickets.length + certBell.items.length > 0 && <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-mw-accent px-1.5 text-[10px] font-semibold text-[#061426]">{unreadTickets.length + certBell.items.length > 9 ? "9+" : unreadTickets.length + certBell.items.length}</span>}
              </button>
              {notificationOpen && <div className="absolute right-0 top-12 z-50 w-[350px] mw-notifications-panel overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-lg">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><div><b className="text-sm">Notificações</b><p className="text-[11px] text-slate-500">Chamados, suporte e certidões</p></div><Headphones size={18} className="text-mw-accent-strong" /></div>
                <div className="max-h-[360px] overflow-y-auto p-2">
                  {certBell.items.slice(0, 6).map((item) => <div key={item.key} className="mb-1 flex items-start gap-3 rounded-xl p-3 transition hover:bg-slate-50"><span className={`mt-1 size-2 shrink-0 rounded-full ${item.nivel === "critico" ? "bg-rose-500" : item.nivel === "atencao" ? "bg-amber-500" : "bg-sky-500"}`} /><button type="button" onClick={() => { setNotificationOpen(false); navigate("/certidoes"); }} className="min-w-0 flex-1 text-left"><b className="block truncate text-[13px]">{item.titulo}</b><p className="mt-1 truncate text-[11px] text-slate-500">{item.mensagem}</p><span className="mt-1 block text-[10px] font-semibold text-mw-accent-strong">Central de Certidões</span></button>{item.id && <button type="button" onClick={() => void certBell.dismiss(item)} aria-label="Marcar como lida" title="Marcar como lida" className="shrink-0 rounded-md px-1.5 text-xs text-slate-400 hover:bg-slate-100">✕</button>}</div>)}
                  {unreadTickets.length ? unreadTickets.slice(0, 6).map((ticket) => <button key={ticket.id} onClick={() => openSupportTicket(ticket)} className="mb-1 w-full rounded-xl p-3 text-left transition hover:bg-slate-50"><div className="flex items-start gap-3"><span className="mt-1 size-2 shrink-0 rounded-full bg-rose-500" /><div className="min-w-0"><b className="block truncate text-[13px]">Chamado #{ticket.ticket_number} · {ticket.subject}</b><p className="mt-1 truncate text-[11px] text-slate-500">{ticket.requester_name || ticket.tenant_key || "Solicitante"}</p><span className="mt-1 block text-[10px] font-semibold text-mw-accent-strong">Abrir conversa</span></div></div></button>) : !certBell.items.length && <div className="px-4 py-8 text-center text-sm text-slate-500">Nenhuma nova notificação.</div>}
                </div>
                <button onClick={() => openSupportTicket()} className="w-full border-t border-slate-100 px-4 py-3 text-sm font-bold text-blue-700 hover:bg-slate-50">Abrir Central de Suporte</button>
              </div>}
            </div>
            <div className="h-7 w-px bg-white/15" />
            <div className="relative">
              <button onClick={() => { setProfileOpen((value) => !value); setNotificationOpen(false); setMobileSearchOpen(false); }} aria-label="Meu perfil" className="mw-profile-trigger flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[.025] px-2 py-1.5 transition hover:bg-white/[.06]">
                <ProfileAvatar key={avatarUrl} src={avatarUrl} initials={initials} name={userName} />
                <span className="hidden max-w-[150px] text-left leading-tight sm:block"><b className="block truncate text-[13px]">{userName}</b><small className="block truncate text-[11px] text-blue-100">{userRole}</small></span>
                <ChevronDown size={15} />
              </button>
              {profileOpen && <div className="absolute right-0 top-12 z-50 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-lg">
                <div className="flex items-center gap-3 border-b border-slate-100 p-4"><ProfileAvatar key={avatarUrl} src={avatarUrl} initials={initials} name={userName} size="medium" /><div className="min-w-0"><b className="block truncate text-sm">{userName}</b><p className="truncate text-xs text-slate-500">{userRole}</p></div></div>
                <div className="p-2"><button onClick={openProfileModal} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold hover:bg-slate-50"><UserRound size={17} /> Meu perfil</button><button onClick={logout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-rose-600 hover:bg-rose-50"><LogOut size={17} /> Sair</button></div>
              </div>}
            </div>
          </div>
            </div>
          </div>

          {mobileSearchOpen && <div className="mw-mobile-search-panel mw-mobile-only" role="search">
            <div className="mw-mobile-search-input"><Search size={20}/><input ref={mobileSearchRef} value={query} aria-label="Pesquisar módulos" placeholder="O que você procura?" onChange={e => { setQuery(e.target.value); setSearchIndex(0); }} onKeyDown={e => { if (e.key === "Enter" && searchResults[0]) goTo(searchResults[0].to); if (e.key === "Escape") setMobileSearchOpen(false); }} /><button type="button" aria-label="Fechar busca" onClick={() => setMobileSearchOpen(false)}><X size={20}/></button></div>
            <div className="mw-mobile-search-results">
              {searchResults.map(({to, label, section, icon: Icon}) => <button key={to} type="button" onClick={() => goTo(to)}><Icon size={20}/><span><b>{label}</b><small>{section}</small></span><ChevronsRight size={16}/></button>)}
              {!searchResults.length && <p>Nenhum módulo encontrado.</p>}
            </div>
          </div>}
          <nav ref={menuRef} aria-label="Menu principal" className="mw-mainnav mw-desktop-only hidden lg:block">
            <div className="mw-container flex h-full items-stretch gap-1">
              <NavLink to="/" end onClick={closeMenus} className={({ isActive }) => `mw-mainnav-item ${isActive ? "is-active" : ""}`}>
                <House size={16} strokeWidth={2} /><span>Visão geral</span>
              </NavLink>
              {sidebarSections.map((section) => {
                const Icon = section.icon;
                const isOpen = menuOpen === section.id;
                const wide = section.items.length > 5;
                return <div key={section.id} className="relative flex" onMouseEnter={() => { if (menuOpen && menuOpen !== section.id) setMenuOpen(section.id); }}>
                  <button type="button" onClick={() => setMenuOpen(isOpen ? null : section.id)} aria-expanded={isOpen} aria-haspopup="true"
                    className={`mw-mainnav-item ${section.id === activeSection ? "is-active" : ""} ${isOpen ? "is-open" : ""}`}>
                    <Icon size={16} strokeWidth={2} /><span>{section.title}</span>
                    <ChevronDown size={14} className={`transition-transform ${isOpen ? "rotate-180" : ""}`} />
                  </button>
                  {isOpen && <div className={`mw-mainnav-panel ${wide ? "is-wide" : ""}`} role="menu">
                    <p className="mw-mainnav-panel-title">{section.title}</p>
                    <div className={`grid gap-1 ${wide ? "grid-cols-2" : ""}`}>
                      {section.items.map(([to, label, I]) =>
                        <NavLink key={to} to={to} role="menuitem" onClick={closeMenus} className={({ isActive }) => `mw-mainnav-link ${isActive ? "is-active" : ""}`}>
                          <span className="mw-mainnav-link-icon"><I size={16} strokeWidth={1.9} /></span>
                          <span className="min-w-0 truncate">{label}</span>
                        </NavLink>
                      )}
                    </div>
                  </div>}
                </div>;
              })}
            </div>
          </nav>
        </header>

        <main className="mw-main w-full">
          <div className="mw-container">
            <div className="flex items-start gap-4">
              <nav aria-label={`Navegação de ${navSection.title}`} className={`mw-desktop-only no-print hidden shrink-0 self-start sticky top-32 rounded-xl border border-slate-200 bg-white p-2 text-slate-700 shadow-sm lg:block mw-dark-card ${contextCollapsed ? "w-14" : "w-56"}`}>
                <div className="flex items-center gap-2 px-2 pb-2 pt-1">
                  {!contextCollapsed && <><navSection.icon size={16} className="shrink-0 text-mw-accent-strong" /><span className="min-w-0 flex-1 truncate text-[11px] font-bold uppercase tracking-[.12em] text-slate-500">{navSection.title}</span></>}
                  <button type="button" onClick={() => setContextCollapsed(v => !v)} aria-expanded={!contextCollapsed} aria-label={contextCollapsed ? "Expandir menu do departamento" : "Recolher menu do departamento"} title={contextCollapsed ? "Expandir" : "Recolher"} className="grid size-7 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-slate-100">{contextCollapsed ? <ChevronsRight size={16}/> : <ChevronsLeft size={16}/>}</button>
                </div>
                <div className="space-y-0.5 border-t border-slate-100 pt-2">
                {navSection.items.map(([to,label,I]) =>
                  <NavLink key={to} to={to} end={to === "/"} title={label} className={({isActive}) => `relative flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] ${isActive ? "bg-mw-accent-soft font-semibold text-[#7c4527] before:absolute before:inset-y-2 before:-left-2 before:w-[3px] before:rounded-r before:bg-mw-accent" : "font-medium hover:bg-slate-100"}`}><I size={16} className="shrink-0"/>{!contextCollapsed && <span className="truncate">{label}</span>}</NavLink>
                )}
                </div>
              </nav>
              <div className="min-w-0 flex-1"><Outlet /></div>
            </div>
            <footer className="no-print mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-slate-200 py-3 text-center text-xs text-slate-500"><span>MW TECH SISTEMAS LTDA · Gestão empresarial integrada</span><span className="text-slate-300">|</span><NavLink to="/novidades" className="font-semibold text-slate-600 hover:text-slate-900">{APP_NAME} v{APP_VERSION} · atualizado em {formatReleaseDate(RELEASE_DATE).slice(0, 5)}</NavLink><NavLink to="/novidades" className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2 py-0.5 font-semibold text-mw-accent-strong hover:bg-slate-50"><Sparkles size={12}/>Novidades</NavLink></footer>
          </div>
        </main>
      </div>

      <nav className="mw-mobile-tabbar mw-mobile-only no-print" aria-label="Atalhos do aplicativo">
        {([["/caixa", "Caixa", Wallet], ["/sistemas", "Sistemas", LayoutGrid], ["/", "Início", House], ["/suporte", "Suporte", Headphones]] as const).map(([to, label, Icon]) =>
          <NavLink key={to} to={to} end={to === "/"} onClick={() => { closeMenus(); if (loc.pathname === to) window.scrollTo(0, 0); }} className={({isActive}) => `mw-tab${to === "/" ? " mw-tab-home" : ""}${isActive ? " is-active" : ""}`}><span className="mw-tab-icon"><Icon size={to === "/" ? 29 : 22} strokeWidth={1.9}/></span><span>{label}</span></NavLink>
        )}
        <button type="button" className={`mw-tab ${open ? "is-active" : ""}`} aria-label="Todos os módulos" aria-controls="app-sidebar" aria-expanded={open} onClick={() => { setOpen(true); setMobileSearchOpen(false); setNotificationOpen(false); setProfileOpen(false); }}><span className="mw-tab-icon"><Menu size={23}/></span><span>Mais</span></button>
      </nav>

      {profileModal && <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/65 p-4">
        <div className="max-h-[94vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white shadow-[0_30px_100px_rgba(0,0,0,.35)]">
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-6 py-5"><div><h3 className="text-xl font-semibold text-[#07182d]">Meu perfil</h3><p className="text-xs text-slate-500">Atualize seus dados, foto e segurança.</p></div><button onClick={() => setProfileModal(false)} className="grid size-9 place-items-center rounded-xl hover:bg-slate-100"><X size={20} /></button></div>

          <div className="p-6">
            <form onSubmit={saveProfile} className="space-y-5">
              <div className="flex items-center gap-4">
                <div className="relative">
                  <ProfileAvatar key={avatarPreview} src={avatarPreview} initials={initials} name={userName} size="large" />
                  <button type="button" onClick={chooseAvatar} className="absolute -bottom-2 -right-2 grid size-8 place-items-center rounded-full border-2 border-white bg-mw-accent-strong text-[#07182d] shadow-sm" aria-label="Escolher foto"><Camera size={15} /></button>
                </div>
                <div><b className="block text-sm text-[#07182d]">Foto do perfil</b><p className="mt-1 text-xs text-slate-500">PNG, JPG ou WEBP, até 4 MB.</p></div>
              </div>

              <input ref={avatarInputRef} type="file" name="avatar" accept="image/png,image/jpeg,image/webp" onChange={onAvatarChange} className="hidden" />
              <button type="button" onClick={chooseAvatar} className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 transition hover:border-mw-accent-strong hover:bg-amber-50/40"><Camera size={17} />{avatarName ? "Trocar foto selecionada" : "Escolher foto do perfil"}</button>
              {avatarName && <p className="-mt-3 truncate text-center text-xs font-semibold text-emerald-600">Selecionada: {avatarName}</p>}

              <label className="block text-sm font-bold text-slate-600">Nome<input name="name" defaultValue={userName} required className="input mt-2" /></label>
              <label className="block text-sm font-bold text-slate-600">Cargo<input name="cargo" defaultValue={userRole} placeholder="Ex.: Administrador, Financeiro, Suporte" className="input mt-2" /></label>
              <label className="block text-sm font-bold text-slate-600">Telefone<div className="relative mt-2"><Phone size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input name="telefone" defaultValue={userPhone} placeholder="(89) 99999-9999" className="input !mt-0 pl-10" /></div></label>
              <div><span className="text-xs font-semibold text-slate-400">E-mail</span><p className="mt-1 text-sm font-semibold text-slate-600">{session?.email || "—"}</p></div>

              {profileError && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-700">{profileError}</p>}
              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4"><button type="button" onClick={() => setProfileModal(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600">Cancelar</button><button type="submit" disabled={profileBusy} className="rounded-xl bg-[#082743] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{profileBusy ? "Salvando..." : "Salvar perfil"}</button></div>
            </form>

            <div className="my-6 border-t border-slate-100" />

            <form onSubmit={changePassword} className="space-y-4">
              <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-amber-50 text-mw-accent-strong"><KeyRound size={19} /></span><div><h4 className="text-sm font-semibold text-[#07182d]">Alterar senha</h4><p className="text-xs text-slate-500">Use sua senha atual para definir uma nova.</p></div></div>
              <label className="block text-sm font-bold text-slate-600">Senha atual<input name="current_password" type="password" autoComplete="current-password" className="input mt-2" /></label>
              <label className="block text-sm font-bold text-slate-600">Nova senha<input name="new_password" type="password" minLength={8} autoComplete="new-password" className="input mt-2" /></label>
              <label className="block text-sm font-bold text-slate-600">Confirmar nova senha<input name="confirm_password" type="password" minLength={8} autoComplete="new-password" className="input mt-2" /></label>
              {passwordError && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-700">{passwordError}</p>}
              {passwordSuccess && <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{passwordSuccess}</p>}
              <button type="submit" disabled={passwordBusy} className="w-full rounded-xl border border-[#082743] bg-[#082743] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#0b355d] disabled:opacity-60">{passwordBusy ? "Alterando senha..." : "Alterar senha"}</button>
            </form>
          </div>
        </div>
      </div>}
    </div>
  );
}
