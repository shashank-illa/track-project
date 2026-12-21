import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Download, Kanban, List, Plus, Search, Settings } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import ProjectSettingsModal from '../components/ProjectSettingsModal';
import CreateTicketModal from '../components/CreateTicketModal';
import TicketListView from '../components/TicketListView';
import TicketKanbanBoard from '../components/TicketKanbanBoard';
import TicketDetailModal from '../components/TicketDetailModal';
import type { EnvItem, MemberItem, TicketFilters, TicketRow } from '../types/workspace';

interface ProjectDetail {
  id: number;
  name: string;
  projectKey: string;
  description: string;
}

const DEFAULT_FILTERS: TicketFilters = {
  q: '',
  environmentId: '',
  severity: '',
  priority: '',
  type: '',
  assigneeId: '',
  assignedToMe: false,
  sortBy: 'createdAt',
  sortDir: 'desc',
  page: 1,
  pageSize: 25,
};

export default function ProjectWorkspacePage() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const numericId = Number(projectId);

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [envs, setEnvs] = useState<EnvItem[]>([]);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [totalTickets, setTotalTickets] = useState(0);
  const [viewMode, setViewMode] = useState<'list' | 'board'>('list');
  const [filters, setFilters] = useState<TicketFilters>(DEFAULT_FILTERS);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState<TicketRow | null>(null);

  const loadProjectMeta = useCallback(async () => {
    if (!Number.isInteger(numericId) || numericId <= 0) return;
    try {
      const [pRes, eRes] = await Promise.all([
        api.get<{ project: ProjectDetail; members: MemberItem[] }>(`/api/projects/${numericId}`),
        api.get<{ environments: EnvItem[] }>(`/api/projects/${numericId}/environments`),
      ]);
      setProject(pRes.data.project);
      setMembers(pRes.data.members);
      setEnvs(eRes.data.environments);
      setError(null);
    } catch (err: unknown) {
      setError((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed to load project');
    }
  }, [numericId]);

  const buildFilterParams = useCallback(() => {
    const params = new URLSearchParams();
    if (filters.q.trim()) params.set('q', filters.q.trim());
    if (filters.environmentId) params.set('environmentId', filters.environmentId);
    if (filters.severity) params.set('severity', filters.severity);
    if (filters.priority) params.set('priority', filters.priority);
    if (filters.type) params.set('type', filters.type);
    if (filters.assignedToMe) {
      params.set('assignedToMe', 'true');
    } else if (filters.assigneeId) {
      params.set('assigneeId', filters.assigneeId);
    }
    return params;
  }, [filters]);

  const loadTickets = useCallback(async () => {
    if (!Number.isInteger(numericId) || numericId <= 0) return;
    const params: Record<string, string | number | boolean> = {
      page: viewMode === 'board' ? 1 : filters.page,
      pageSize: viewMode === 'board' ? 200 : filters.pageSize,
      sortBy: filters.sortBy,
      sortDir: filters.sortDir,
    };
    if (filters.q.trim()) params.q = filters.q.trim();
    if (filters.environmentId) params.environmentId = filters.environmentId;
    if (filters.severity) params.severity = filters.severity;
    if (filters.priority) params.priority = filters.priority;
    if (filters.type) params.type = filters.type;
    if (filters.assignedToMe) params.assignedToMe = true;
    else if (filters.assigneeId) params.assigneeId = filters.assigneeId;

    const res = await api.get<{ tickets: TicketRow[]; pagination: { total: number } }>(
      `/api/projects/${numericId}/tickets`,
      { params }
    );
    setTickets(res.data.tickets);
    setTotalTickets(res.data.pagination.total);
  }, [numericId, filters, viewMode]);

  useEffect(() => {
    loadProjectMeta();
  }, [loadProjectMeta]);

  useEffect(() => {
    if (project) loadTickets();
  }, [project, loadTickets]);

  const handleExportCsv = async () => {
    if (!project) return;
    setExporting(true);
    try {
      const qs = buildFilterParams().toString();
      const baseUrl = api.defaults.baseURL || 'http://localhost:4000';
      const url = `${baseUrl}/api/projects/${numericId}/tickets/export.csv${qs ? `?${qs}` : ''}`;

      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'CSV export failed');
      }

      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = `${project.projectKey.toLowerCase()}-tickets.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
      toast.success('CSV exported');
    } catch (err: unknown) {
      toast.error((err as Error)?.message || 'CSV export failed');
    } finally {
      setExporting(false);
    }
  };

  const handleMoveTicket = async (ticketId: number, targetEnvId: number) => {
    const snapshot = tickets;
    const targetEnv = envs.find((e) => e.id === targetEnvId);
    if (!targetEnv) return;

    setTickets((prev) =>
      prev.map((t) =>
        t.id === ticketId
          ? {
              ...t,
              environmentId: targetEnv.id,
              environmentName: targetEnv.name,
              environmentColor: targetEnv.color,
              reopenCount: targetEnv.isReopenStatus ? t.reopenCount + 1 : t.reopenCount,
            }
          : t
      )
    );

    try {
      await api.patch(`/api/projects/${numericId}/tickets/${ticketId}/move`, { environmentId: targetEnvId });
      await loadTickets();
    } catch (err: unknown) {
      setTickets(snapshot);
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Move failed');
    }
  };

  const handleAssignTicket = async (ticketId: number, assigneeId: number | null) => {
    try {
      await api.patch(`/api/projects/${numericId}/tickets/${ticketId}`, { assigneeId });
      await loadTickets();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Assign failed');
    }
  };

  if (error) {
    return <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-rose-300 text-sm">{error}</div>;
  }
  if (!project) {
    return <div className="text-slate-400 text-sm">Loading project...</div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-mono text-emerald-400">{project.projectKey}</span>
          <h1 className="text-2xl font-semibold">{project.name}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex -space-x-2 mr-1">
            {members.map((m) => (
              <div
                key={m.id}
                title={`${m.name} (${m.role})`}
                className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-xs"
              >
                {m.name.slice(0, 2).toUpperCase()}
              </div>
            ))}
          </div>

          <button
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-medium text-slate-950"
          >
            <Plus className="w-4 h-4" /> Create Ticket / Test Case
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm hover:bg-slate-800 disabled:opacity-50"
          >
            <Download className="w-4 h-4" /> {exporting ? 'Exporting...' : 'CSV'}
          </button>

          <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5">
            <button
              onClick={() => setViewMode('board')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs ${
                viewMode === 'board' ? 'bg-slate-800 text-emerald-300' : 'text-slate-400'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" /> Board
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs ${
                viewMode === 'list' ? 'bg-slate-800 text-emerald-300' : 'text-slate-400'
              }`}
            >
              <List className="w-3.5 h-3.5" /> List
            </button>
          </div>

          {user?.role === 'ADMIN' && (
            <button
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm hover:bg-slate-800"
            >
              <Settings className="w-4 h-4" /> Project Settings
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3">
        <div className="relative flex-1 min-w-48">
          <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
          <input
            placeholder="Search key or title..."
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value, page: 1 }))}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-8 pr-3 py-1.5 text-sm"
          />
        </div>

        <select value={filters.environmentId} onChange={(e) => setFilters((f) => ({ ...f, environmentId: e.target.value, page: 1 }))} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs">
          <option value="">All Environments</option>
          {envs.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>

        <select value={filters.type} onChange={(e) => setFilters((f) => ({ ...f, type: e.target.value, page: 1 }))} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs">
          <option value="">All Types</option>
          <option value="Bug">Bug</option>
          <option value="Test Case">Test Case</option>
        </select>

        <select value={filters.severity} onChange={(e) => setFilters((f) => ({ ...f, severity: e.target.value, page: 1 }))} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs">
          <option value="">All Severities</option>
          <option value="Critical">Critical</option>
          <option value="Major">Major</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>

        <select value={filters.priority} onChange={(e) => setFilters((f) => ({ ...f, priority: e.target.value, page: 1 }))} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs">
          <option value="">All Priorities</option>
          <option value="Urgent (P0)">Urgent (P0)</option>
          <option value="High (P1)">High (P1)</option>
          <option value="Medium (P2)">Medium (P2)</option>
          <option value="Low (P3)">Low (P3)</option>
        </select>

        <select value={filters.assigneeId} onChange={(e) => setFilters((f) => ({ ...f, assigneeId: e.target.value, assignedToMe: false, page: 1 }))} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs">
          <option value="">All Assignees</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>

        <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 px-1">
          <input
            type="checkbox"
            checked={filters.assignedToMe}
            onChange={(e) => setFilters((f) => ({ ...f, assignedToMe: e.target.checked, assigneeId: '', page: 1 }))}
          />
          Assigned to Me
        </label>

        <button onClick={() => setFilters(DEFAULT_FILTERS)} className="text-xs text-slate-400 hover:text-slate-200 px-2">
          Clear Filters
        </button>
      </div>

      {viewMode === 'list' ? (
        <TicketListView
          tickets={tickets}
          environments={envs}
          members={members}
          filters={filters}
          total={totalTickets}
          onFilterChange={(patch) => setFilters((f) => ({ ...f, ...patch }))}
          onInlineMove={handleMoveTicket}
          onInlineAssign={handleAssignTicket}
          onOpenTicket={setSelectedTicket}
        />
      ) : (
        <TicketKanbanBoard
          environments={envs}
          tickets={tickets}
          onMoveTicket={handleMoveTicket}
          onOpenTicket={setSelectedTicket}
        />
      )}

      {createOpen && (
        <CreateTicketModal
          projectId={project.id}
          environments={envs}
          members={members}
          onClose={() => setCreateOpen(false)}
          onCreated={loadTickets}
        />
      )}

      {selectedTicket && (
        <TicketDetailModal
          projectId={project.id}
          ticket={selectedTicket}
          environments={envs}
          members={members}
          onClose={() => setSelectedTicket(null)}
          onChanged={loadTickets}
        />
      )}

      {settingsOpen && (
        <ProjectSettingsModal
          projectId={project.id}
          projectName={project.name}
          projectDescription={project.description}
          members={members}
          onClose={() => setSettingsOpen(false)}
          onUpdated={loadProjectMeta}
        />
      )}
    </div>
  );
}