import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface Summary {
  role: 'ADMIN' | 'DEV' | 'QA';
  projectCount: number;
  userCount: number;
  totalTickets: number;
  openTickets: number;
  criticalTickets: number;
  assignedToMe: number;
  reopenRate: number;
  byStatus: Array<{ name: string; count: number }>;
  byPriority: Array<{ name: string; count: number }>;
  recentActivity: Array<{
    id: number;
    action: string;
    fieldName: string | null;
    oldValue: string | null;
    newValue: string | null;
    createdAt: string;
    testCaseKey: string;
    projectId: number;
    actorName: string;
  }>;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<Summary>('/api/dashboard/summary')
      .then((res) => setSummary(res.data))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-8 w-56 rounded bg-slate-800" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 rounded-xl bg-slate-900 border border-slate-800" />
          ))}
        </div>
      </div>
    );
  }

  if (!summary) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            {user?.role === 'ADMIN' ? 'Admin Dashboard' : 'My Workspace Dashboard'}
          </h1>
          <p className="text-sm text-slate-400">Live metrics across accessible projects</p>
        </div>
        {user?.role === 'ADMIN' && (
          <div className="flex gap-2">
            <Link to="/projects" className="rounded-lg bg-emerald-500 px-3.5 py-2 text-sm font-medium text-slate-950">
              Create Project
            </Link>
            <Link to="/admin/users" className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm">
              Add User
            </Link>
          </div>
        )}
      </div>

      {user?.role !== 'ADMIN' && summary.projectCount === 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-5 text-sm text-amber-200">
          You are not assigned to any projects yet. Ask an Admin to assign you under Users & Access.
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-xs text-slate-400">Projects</div>
          <div className="text-2xl font-semibold mt-1">{summary.projectCount}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-xs text-slate-400">Open Tickets</div>
          <div className="text-2xl font-semibold mt-1">{summary.openTickets}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-xs text-slate-400">Critical</div>
          <div className="text-2xl font-semibold mt-1 text-rose-400">{summary.criticalTickets}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-xs text-slate-400">
            {user?.role === 'ADMIN' ? 'Users' : 'Assigned to Me'}
          </div>
          <div className="text-2xl font-semibold mt-1">
            {user?.role === 'ADMIN' ? summary.userCount : summary.assignedToMe}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-xs text-slate-400">Reopen Rate</div>
          <div className="text-2xl font-semibold mt-1 text-amber-300">{summary.reopenRate}%</div>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
          <h2 className="font-medium text-sm">Tickets by Environment</h2>
          <div className="space-y-2 text-sm">
            {summary.byStatus.map((s) => (
              <div key={s.name} className="flex justify-between border-b border-slate-800/60 pb-1.5">
                <span className="text-slate-300">{s.name}</span>
                <span className="font-mono text-emerald-300">{s.count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
          <h2 className="font-medium text-sm">Recent Activity</h2>
          <div className="space-y-2 text-xs text-slate-300">
            {summary.recentActivity.length === 0 ? (
              <p className="text-slate-400">No recent activity.</p>
            ) : (
              summary.recentActivity.map((a) => (
                <div key={a.id} className="flex justify-between gap-2 border-b border-slate-800/60 pb-1.5">
                  <span>
                    <Link to={`/projects/${a.projectId}`} className="font-mono text-emerald-400 hover:underline mr-1.5">
                      {a.testCaseKey}
                    </Link>
                    <strong>{a.actorName}</strong> {a.action}
                  </span>
                  <span className="text-slate-500 shrink-0">{new Date(a.createdAt).toLocaleDateString()}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}