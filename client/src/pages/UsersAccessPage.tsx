import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { api } from '../lib/api';

interface UserRow {
  id: number;
  name: string;
  email: string;
  role: 'ADMIN' | 'DEV' | 'QA';
  isActive: boolean;
  projects: Array<{ id: number; name: string; projectKey: string }>;
}

interface ProjectOption {
  id: number;
  name: string;
  projectKey: string;
}

export default function UsersAccessPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'DEV' | 'QA' | 'ADMIN'>('DEV');

  const load = async () => {
    const [uRes, pRes] = await Promise.all([
      api.get<{ users: UserRow[] }>('/api/users'),
      api.get<{ projects: ProjectOption[] }>('/api/projects'),
    ]);
    setUsers(uRes.data.users);
    setProjects(pRes.data.projects);
  };

  useEffect(() => {
    load();
  }, []);

  const createUser = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/users', { name, email, password, role });
      toast.success('User created');
      setName('');
      setEmail('');
      setPassword('');
      load();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed');
    }
  };

  const toggleActive = async (u: UserRow) => {
    await api.patch(`/api/users/${u.id}`, { isActive: !u.isActive });
    toast.success(`User ${!u.isActive ? 'activated' : 'deactivated'}`);
    load();
  };

  const resetPassword = async (u: UserRow) => {
    const nextPass = window.prompt(`New password for ${u.email} (min 8 chars):`);
    if (!nextPass) return;
    await api.post(`/api/users/${u.id}/reset-password`, { newPassword: nextPass });
    toast.success('Password reset');
  };

  const toggleProjectMembership = async (u: UserRow, projectId: number) => {
    const current = new Set(u.projects.map((p) => p.id));
    if (current.has(projectId)) current.delete(projectId);
    else current.add(projectId);
    await api.put(`/api/users/${u.id}/projects`, { projectIds: Array.from(current) });
    toast.success('Memberships updated');
    load();
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Users & Access</h1>

      <form onSubmit={createUser} className="rounded-xl border border-slate-800 bg-slate-900 p-4 grid gap-3 sm:grid-cols-5">
        <input required placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        <input required type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        <input required type="password" placeholder="Password (8+)" value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
        <select value={role} onChange={(e) => setRole(e.target.value as 'DEV' | 'QA' | 'ADMIN')} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm">
          <option value="DEV">DEV</option>
          <option value="QA">QA</option>
          <option value="ADMIN">ADMIN</option>
        </select>
        <button type="submit" className="rounded-lg bg-emerald-500 px-3 py-2 text-sm font-medium text-slate-950">Add User</button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900">
        <table className="w-full text-sm text-left">
          <thead className="border-b border-slate-800 text-slate-400">
            <tr>
              <th className="p-3">User</th>
              <th className="p-3">Role</th>
              <th className="p-3">Projects</th>
              <th className="p-3">Status</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-slate-800/60">
                <td className="p-3">
                  <div className="font-medium">{u.name}</div>
                  <div className="text-xs text-slate-400">{u.email}</div>
                </td>
                <td className="p-3">{u.role}</td>
                <td className="p-3">
                  <div className="flex flex-wrap gap-1.5">
                    {projects.map((p) => {
                      const assigned = u.projects.some((up) => up.id === p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => toggleProjectMembership(u, p.id)}
                          className={`rounded px-2 py-0.5 text-xs border ${
                            assigned
                              ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                              : 'border-slate-700 text-slate-400'
                          }`}
                        >
                          {p.projectKey}
                        </button>
                      );
                    })}
                  </div>
                </td>
                <td className="p-3">{u.isActive ? 'Active' : 'Inactive'}</td>
                <td className="p-3 space-x-2 whitespace-nowrap">
                  <button onClick={() => toggleActive(u)} className="text-xs text-amber-300 hover:underline">
                    {u.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                  <button onClick={() => resetPassword(u)} className="text-xs text-sky-300 hover:underline">
                    Reset Password
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}