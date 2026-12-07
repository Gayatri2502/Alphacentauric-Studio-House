import React from "react";
import {
  LayoutDashboard, FileText, Receipt, Users, FolderKanban, Clock, CreditCard,
  BarChart3, Calendar, Settings, Files, UserRoundPlus, Route
} from "lucide-react";
import { AgentAvatar } from "./Agents.jsx";

const NAV = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "journey", label: "Client journey", icon: Route },
  { id: "leads", label: "Leads", icon: UserRoundPlus },
  { id: "invoices", label: "Invoices", icon: FileText },
  { id: "clients", label: "Clients", icon: Users },
  { id: "time", label: "Time tracking", icon: Clock },
  { id: "payments", label: "Payments", icon: CreditCard },
  { id: "reports", label: "Reports", icon: BarChart3 },
  { id: "calendar", label: "Calendar", icon: Calendar },
  { id: "documents", label: "Documents", icon: Files },
  { id: "settings", label: "Settings", icon: Settings },
];

export default function Sidebar({ tab, setTab, businessName }) {
  return (
    <div className="sidebar" style={{ width: 216, flexShrink: 0, background: "var(--sidebar)", borderRight: "1px solid var(--border)", padding: "18px 12px", display: "flex", flexDirection: "column" }}>
      <div className="sidebar-brand"><img className="sidebar-logo" src={`${import.meta.env.BASE_URL}images/alphacentauric-logo.jpg`} alt="Alphacentauric logo"/><div><strong>Alphacentauric</strong><small>Studio workspace</small></div></div>
      <div className="sidebar-caption">WORKSPACE</div>
      <button onClick={() => setTab("hq")} className={`sidebar-link sidebar-hq ${tab === "hq" ? "active" : ""}`}>
        <span className="sidebar-hq-faces" aria-hidden="true"><AgentAvatar agent="growth" size={18} /><AgentAvatar agent="mimi" size={18} /><AgentAvatar agent="ops" size={18} /></span> Agent HQ
      </button>
      {NAV.map((n) => {
        const Icon = n.icon;
        return (
          <button key={n.id} onClick={() => setTab(n.id)} className={`sidebar-link ${tab === n.id ? "active" : ""}`}>
            <Icon size={16} /> {n.label}
          </button>
        );
      })}
      <div style={{ flex: 1 }} /><div className="sidebar-footer"><span className="sidebar-footer-dot"/> Private workspace</div>
    </div>
  );
}
