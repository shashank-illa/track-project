import { useEffect, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';

interface EnvItem {
  id: number;
  name: string;
  slug: string;
  color: string;
  position: number;
  isReopenStatus: boolean;
  isClosedStatus: boolean;
}

interface MemberItem {
  id: number;
  name: string;
  email: string;
  role: 'ADMIN' | 'DEV' | 'QA';
  isActive: boolean;
}

interface UserOption {
  id: number;
  name: string;
  email: string;
  role: 'ADMIN' | 'DEV' | 'QA';
  isActive: boolean;
  projects: Array<{ id: number }>;
}

interface Props {
  projectId: number;
  projectName: string;
  projectDescription: string;
  members: MemberItem[];
  onClose: () => void;
  onUpdated: () => void;
}

export default function ProjectSettingsModal({
  projectId,
  projectName,
  projectDescription,
  members,
  onClose,
  onUpdated,
}: Props) {
  const [tab, setTab] = useState<'general' | 'environments' | 'members'>('environments');
  const [name, setName] = useState(projectName);
  const [description, setDescription] = useState(projectDescription);

  const [envs, setEnvs] = useState<EnvItem[]>([]);
  const [newEnvName, setNewEnvName] = useState('');
  const [newEnvColor, setNewEnvColor] = useState('#64748b');
  const [reassignTargetByEnv, setReassignTargetByEnv] = useState<Record<number, number>>({});

  const [allUsers, setAllUsers] = useState<UserOption[]>([]);

  const loadEnvs = async () => {
    const res = await api.get<{ environments: EnvItem[] }>(`/api/projects/${projectId}/environments`);
    setEnvs(res.data.environments);
  };

  const loadUsers = async () => {
    const res = await api.get<{ users: UserOption[] }>('/api/users');
    setAllUsers(res.data.users);
  };

  useEffect(() => {
    loadEnvs();
    loadUsers();
  }, [projectId]);

  const saveGeneral = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.patch(`/api/projects/${projectId}`, { name, description });
      toast.success('Project updated');
      onUpdated();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed');
    }
  };

  const addEnv = async (e: FormEvent) => {
    e.preventDefault();
    if (!newEnvName.trim()) return;
    try {
      await api.post(`/api/projects/${projectId}/environments`, {
        name: newEnvName.trim(),
        color: newEnvColor,
      });
      setNewEnvName('');
      toast.success('Environment added');
      await loadEnvs();
      onUpdated();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed');
    }
  };

  const renameOrColor = async (env: EnvItem, patch: Partial<Pick<EnvItem, 'name' | 'color'>>) => {
    try {
      await api.patch(`/api/projects/${projectId}/environments/${env.id}`, patch);
      toast.success('Environment updated');
      await loadEnvs();
      onUpdated();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed');
    }
  };

  const moveEnv = async (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= envs.length) return;
    const copy = [...envs];
    const [picked] = copy.splice(index, 1);
    copy.splice(nextIndex, 0, picked);
    try {
      const res = await api.patch<{ environments: EnvItem[] }>(
        `/api/projects/${projectId}/environments/reorder`,
        { orderedIds: copy.map((c) => c.id) }
      );
      setEnvs(res.data.environments);
      onUpdated();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Reorder failed');
    }
  };

  const deleteEnv = async (env: EnvItem) => {
    const reassignToEnvironmentId = reassignTargetByEnv[env.id];
    try {
      await api.delete(`/api/projects/${projectId}/environments/${env.id}`, {
        data: reassignToEnvironmentId ? { reassignToEnvironmentId } : undefined,
      });
      toast.success('Environment deleted');
      await loadEnvs();
      onUpdated();
    } catch (err: unknown) {
      toast.error(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          'Cannot delete environment with tickets'
      );
    }
  };

  const toggleMember = async (u: UserOption) => {
    const ids = new Set(u.projects.map((p) => p.id));
    if (ids.has(projectId)) ids.delete(projectId);
    else ids.add(projectId);
    try {
      await api.put(`/api/users/${u.id}/projects`, { projectIds: Array.from(ids) });
      toast.success('Membership updated');
      await loadUsers();
      onUpdated();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed');
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Project Settings</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-slate-800 text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-slate-800 pb-3">
          {(['general', 'environments', 'members'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1.5 text-sm capitalize ${
                tab === t ? 'bg-emerald-500/15 text-emerald-300 font-medium' : 'text-slate-400 hover:bg-slate-800'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {tab === 'general' && (
          <form onSubmit={saveGeneral} className="space-y-3">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            />
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            />
            <button type="submit" className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950">
              Save Changes
            </button>
          </form>
        )}

        {tab === 'environments' && (
          <div className="space-y-4">
            <form onSubmit={addEnv} className="flex gap-2">
              <input
                required
                placeholder="New environment name"
                value={newEnvName}
                onChange={(e) => setNewEnvName(e.target.value)}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
              <input
                type="color"
                value={newEnvColor}
                onChange={(e) => setNewEnvColor(e.target.value)}
                className="h-10 w-12 rounded border border-slate-700 bg-slate-950"
              />
              <button type="submit" className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950">
                Add
              </button>
            </form>

            <div className="space-y-2">
              {envs.map((env, idx) => (
                <div
                  key={env.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 p-2.5"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={env.color}
                      onChange={(e) => renameOrColor(env, { color: e.target.value })}
                      className="h-7 w-8 rounded border border-slate-700 bg-transparent"
                    />
                    <input
                      defaultValue={env.name}
                      onBlur={(e) => {
                        const val = e.target.value.trim();
                        if (val && val !== env.name) renameOrColor(env, { name: val });
                      }}
                      className="rounded border border-slate-800 bg-slate-900 px-2 py-1 text-sm"
                    />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button onClick={() => moveEnv(idx, -1)} disabled={idx === 0} className="p-1 rounded hover:bg-slate-800 disabled:opacity-30">
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button onClick={() => moveEnv(idx, 1)} disabled={idx === envs.length - 1} className="p-1 rounded hover:bg-slate-800 disabled:opacity-30">
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <select
                      value={reassignTargetByEnv[env.id] ?? ''}
                      onChange={(e) =>
                        setReassignTargetByEnv((prev) => ({
                          ...prev,
                          [env.id]: Number(e.target.value),
                        }))
                      }
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs"
                    >
                      <option value="">Reassign to...</option>
                      {envs
                        .filter((other) => other.id !== env.id)
                        .map((other) => (
                          <option key={other.id} value={other.id}>
                            {other.name}
                          </option>
                        ))}
                    </select>
                    <button onClick={() => deleteEnv(env)} className="p-1 rounded text-rose-400 hover:bg-slate-800">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'members' && (
          <div className="space-y-2">
            {allUsers.map((u) => {
              const isMember =
                u.projects.some((p) => p.id === projectId) || members.some((m) => m.id === u.id);
              return (
                <div key={u.id} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 p-3 text-sm">
                  <div>
                    <div className="font-medium">{u.name} <span className="text-xs text-slate-400">({u.role})</span></div>
                    <div className="text-xs text-slate-400">{u.email}</div>
                  </div>
                  <button
                    onClick={() => toggleMember(u)}
                    className={`rounded px-3 py-1 text-xs border ${
                      isMember
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-700 text-slate-300'
                    }`}
                  >
                    {isMember ? 'Assigned' : 'Assign'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}