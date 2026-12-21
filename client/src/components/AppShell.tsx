import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderKanban,
  CheckSquare,
  Users,
  KeyRound,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);

  if (!user) return <>{children}</>;

  const dashPath = user.role === 'ADMIN' ? '/admin/dashboard' : '/dashboard';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
      isActive ? 'bg-emerald-500/15 text-emerald-300 font-medium' : 'text-slate-300 hover:bg-slate-800'
    }`;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex">
      <aside
        className={`${
          collapsed ? 'w-16' : 'w-60'
        } shrink-0 border-r border-slate-800 bg-slate-900 flex flex-col justify-between transition-all`}
      >
        <div className="p-3 space-y-4">
          <div className="flex items-center justify-between px-1">
            {!collapsed && <span className="font-semibold text-sm tracking-wide">QA Tracker</span>}
            <button
              onClick={() => setCollapsed((c) => !c)}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800"
              aria-label="Toggle sidebar"
            >
              {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          </div>

          <nav className="space-y-1">
            <NavLink to={dashPath} className={navClass}>
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              {!collapsed && <span>Dashboard</span>}
            </NavLink>
            <NavLink to="/projects" className={navClass}>
              <FolderKanban className="w-4 h-4 shrink-0" />
              {!collapsed && <span>Projects</span>}
            </NavLink>
            <NavLink to="/my-tickets" className={navClass}>
              <CheckSquare className="w-4 h-4 shrink-0" />
              {!collapsed && <span>My Tickets</span>}
            </NavLink>
            {user.role === 'ADMIN' && (
              <NavLink to="/admin/users" className={navClass}>
                <Users className="w-4 h-4 shrink-0" />
                {!collapsed && <span>Users & Access</span>}
              </NavLink>
            )}
          </nav>
        </div>

        <div className="p-3 border-t border-slate-800 space-y-2">
          {!collapsed && (
            <div className="px-2 py-1">
              <div className="text-sm font-medium truncate">{user.name}</div>
              <span className="inline-block mt-0.5 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-emerald-300">
                {user.role}
              </span>
            </div>
          )}
          <NavLink to="/profile" className={navClass}>
            <KeyRound className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Profile & Password</span>}
          </NavLink>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-rose-300 hover:bg-slate-800"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-6">{children}</main>
    </div>
  );
}