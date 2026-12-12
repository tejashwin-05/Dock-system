import { useEffect, useState } from "react";
import { NavLink, Route, Routes } from "react-router-dom";
import { BoardPage } from "./pages/BoardPage";
import { AppointmentsPage } from "./pages/AppointmentsPage";
import { AssistantPage } from "./pages/AssistantPage";
import { nowClockUTC } from "./utils/dates";

type Theme = "light" | "dark";

function initialTheme(): Theme {
  const saved = localStorage.getItem("dockboard-theme");
  if (saved === "dark" || saved === "light") return saved;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function Header() {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [clock, setClock] = useState(nowClockUTC());
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("dockboard-theme", theme);
  }, [theme]);
  useEffect(() => {
    const t = window.setInterval(() => setClock(nowClockUTC()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const linkCls = ({ isActive }: { isActive: boolean }) => `nav-link${isActive ? " nav-link-active" : ""}`;
  return (
    <header className="app-header">
      <div className="header-inner">
        <span className="brand"><span className="brand-mark" aria-hidden="true">▦</span> Dock Board</span>
        <nav aria-label="Main">
          <NavLink to="/" end className={linkCls}>Board</NavLink>
          <NavLink to="/appointments" className={linkCls}>Appointments</NavLink>
          <NavLink to="/assistant" className={linkCls}>Planning Assistant</NavLink>
        </nav>
        <span className="utc-clock" aria-label={`Current time ${clock}`} title="All times are UTC">{clock}</span>
        <button
          type="button" className="icon-btn theme-btn"
          aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        >{theme === "dark" ? "☀" : "☾"}</button>
      </div>
    </header>
  );
}

export default function App() {
  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<BoardPage />} />
        <Route path="/appointments" element={<AppointmentsPage />} />
        <Route path="/assistant" element={<AssistantPage />} />
        <Route path="*" element={<main className="page"><div className="empty-state"><p><strong>Page not found.</strong></p><p className="muted">Head back to the <NavLink to="/">dock board</NavLink>.</p></div></main>} />
      </Routes>
      <footer className="app-footer">Dock Board · Distribution centre · 06:00–22:00 UTC · All times UTC</footer>
    </>
  );
}
