import { ArrowUpDown } from 'lucide-react';
import type { EnvItem, MemberItem, TicketFilters, TicketRow } from '../types/workspace';

interface Props {
  tickets: TicketRow[];
  environments: EnvItem[];
  members: MemberItem[];
  filters: TicketFilters;
  total: number;
  onFilterChange: (patch: Partial<TicketFilters>) => void;
  onInlineMove: (ticketId: number, environmentId: number) => void;
  onInlineAssign: (ticketId: number, assigneeId: number | null) => void;
  onOpenTicket: (ticket: TicketRow) => void;
}

export default function TicketListView({
  tickets,
  environments,
  members,
  filters,
  total,
  onFilterChange,
  onInlineMove,
  onInlineAssign,
  onOpenTicket,
}: Props) {
  const assignees = members.filter((m) => m.isActive && (m.role === 'DEV' || m.role === 'QA'));
  const totalPages = Math.max(1, Math.ceil(total / filters.pageSize));

  const toggleSort = (col: string) => {
    const nextDir = filters.sortBy === col && filters.sortDir === 'asc' ? 'desc' : 'asc';
    onFilterChange({ sortBy: col, sortDir: nextDir });
  };

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900">
        <table className="w-full text-sm text-left">
          <thead className="border-b border-slate-800 text-slate-400 text-xs">
            <tr>
              <th className="p-3">
                <button onClick={() => toggleSort('testCaseKey')} className="inline-flex items-center gap-1 hover:text-slate-200">
                  Key <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="p-3">Title</th>
              <th className="p-3">Type</th>
              <th className="p-3">Environment</th>
              <th className="p-3">
                <button onClick={() => toggleSort('severity')} className="inline-flex items-center gap-1 hover:text-slate-200">
                  Severity <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="p-3">
                <button onClick={() => toggleSort('priority')} className="inline-flex items-center gap-1 hover:text-slate-200">
                  Priority <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="p-3">Assignee</th>
              <th className="p-3">Reopens</th>
            </tr>
          </thead>
          <tbody>
            {tickets.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-6 text-center text-slate-400">
                  No tickets match the current filters.
                </td>
              </tr>
            ) : (
              tickets.map((t) => (
                <tr key={t.id} className="border-b border-slate-800/60 hover:bg-slate-800/40">
                  <td className="p-3 font-mono text-xs text-emerald-400 whitespace-nowrap">{t.testCaseKey}</td>
                  <td className="p-3">
                    <button onClick={() => onOpenTicket(t)} className="font-medium text-left hover:text-emerald-300">
                      {t.title}
                    </button>
                  </td>
                  <td className="p-3 whitespace-nowrap text-xs">{t.type}</td>
                  <td className="p-3">
                    <select
                      value={t.environmentId}
                      onChange={(e) => onInlineMove(t.id, Number(e.target.value))}
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs"
                    >
                      {environments.map((env) => (
                        <option key={env.id} value={env.id}>{env.name}</option>
                      ))}
                    </select>
                  </td>
                  <td className="p-3 text-xs whitespace-nowrap">{t.severity}</td>
                  <td className="p-3 text-xs whitespace-nowrap">{t.priority}</td>
                  <td className="p-3">
                    <select
                      value={t.assigneeId ?? ''}
                      onChange={(e) => onInlineAssign(t.id, e.target.value ? Number(e.target.value) : null)}
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs"
                    >
                      <option value="">Unassigned</option>
                      {assignees.map((m) => (
                        <option key={m.id} value={m.id}>{m.name}</option>
                      ))}
                    </select>
                  </td>
                  <td className="p-3 text-xs">{t.reopenCount > 0 ? `×${t.reopenCount}` : '0'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Total: {total} tickets</span>
        <div className="flex items-center gap-2">
          <button
            disabled={filters.page <= 1}
            onClick={() => onFilterChange({ page: filters.page - 1 })}
            className="rounded border border-slate-700 px-2.5 py-1 disabled:opacity-40"
          >
            Prev
          </button>
          <span>Page {filters.page} of {totalPages}</span>
          <button
            disabled={filters.page >= totalPages}
            onClick={() => onFilterChange({ page: filters.page + 1 })}
            className="rounded border border-slate-700 px-2.5 py-1 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}