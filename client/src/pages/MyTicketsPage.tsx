import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';

interface AssignedTicket {
  id: number;
  projectId: number;
  projectName: string;
  projectKey: string;
  testCaseKey: string;
  type: string;
  title: string;
  severity: string;
  priority: string;
  reopenCount: number;
  environmentName: string;
  environmentColor: string;
  updatedAt: string;
}

export default function MyTicketsPage() {
  const [tickets, setTickets] = useState<AssignedTicket[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<{ tickets: AssignedTicket[] }>('/api/tickets/assigned-to-me')
      .then((res) => setTickets(res.data.tickets))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="h-40 rounded-xl bg-slate-900 border border-slate-800 animate-pulse" />;
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">My Tickets</h1>
      {tickets.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-400">
          No tickets are currently assigned to you.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900">
          <table className="w-full text-sm text-left">
            <thead className="border-b border-slate-800 text-slate-400 text-xs">
              <tr>
                <th className="p-3">Project</th>
                <th className="p-3">Key</th>
                <th className="p-3">Title</th>
                <th className="p-3">Environment</th>
                <th className="p-3">Severity</th>
                <th className="p-3">Priority</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.id} className="border-b border-slate-800/60">
                  <td className="p-3 text-xs text-slate-400">{t.projectKey}</td>
                  <td className="p-3 font-mono text-xs text-emerald-400">
                    <Link to={`/projects/${t.projectId}`} className="hover:underline">
                      {t.testCaseKey}
                    </Link>
                  </td>
                  <td className="p-3 font-medium">{t.title}</td>
                  <td className="p-3 text-xs">{t.environmentName}</td>
                  <td className="p-3 text-xs">{t.severity}</td>
                  <td className="p-3 text-xs">{t.priority}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}