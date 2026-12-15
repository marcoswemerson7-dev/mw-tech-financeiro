import { NavLink } from "react-router-dom";
import { Activity, Monitor, ShieldCheck, Siren, UserRound } from "lucide-react";
import "../pages/monitoring-panel.css";

const tabs = [
  { to: "/monitoramento", label: "Visão geral", icon: Activity },
  { to: "/monitoramento/tecnico", label: "Técnico", icon: Monitor },
  { to: "/monitoramento/incidentes", label: "Incidentes", icon: Siren },
  { to: "/monitoramento/usuarios", label: "Usuários monitorados", icon: UserRound },
  { to: "/monitoramento/auditoria", label: "Auditoria", icon: ShieldCheck },
];

export function MonitoringTabs() {
  return (
    <nav className="mw-monitor-tabs" aria-label="Central de monitoramento">
      <span className="mw-monitor-tabs-title">Central de monitoramento</span>
      <div className="mw-monitor-tabs-list">
        {tabs.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end className={({ isActive }) => `mw-monitor-tab ${isActive ? "is-active" : ""}`}>
            <Icon size={15} />
            <span>{label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
