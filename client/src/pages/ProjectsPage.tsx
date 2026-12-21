import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface Project {
  id: number;
  name: string;
  projectKey: string;
  description: string;
}

export default function ProjectsPage() {
  const { user } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [projectKey, setProjectKey] = useState('');
  const [description, setDescription] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get<{ projects: Project[] }>('/api/projects');
      setProjects(res.data.projects);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/projects', { name, projectKey: projectKey.toUpperCase(), description });
      toast.success('Project created with default environments');
      setName('');
      setProjectKey('');
      setDescription('');
      setShowCreate(false);
      load();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/api/projects/${deleteTarget.id}`);
      toast.success('Project deleted');
      setDeleteTarget(null);
      load();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Delete failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Projects</h1>
        {user?.role === 'ADMIN' && (
          <button
            onClick={() => setShowCreate((s) => !s)}
            className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950"
          >
            + Create Project
          </button>
        )}
      </div>

      {showCreate && user?.role === 'ADMIN' && (
        <form onSubmit={handleCreate} className="rounded-xl border border-slate-800 bg-slate-900 p-4 grid gap-3 sm:grid-cols-3">
          <input
            required
            placeholder="Project Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="KEY (e.g. ECW)"
            maxLength={8}
            value={projectKey}
            onChange={(e) => setProjectKey(e.target.value.toUpperCase())}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm uppercase"
          />
          <input
            placeholder="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          />
          <button type="submit" className="rounded-lg bg-emerald-500 px-3 py-2 text-sm font-medium text-slate-950 w-fit">
            Save Project
          </button>
        </form>
      )}

      {loading ? (
        <p className="text-slate-400 text-sm">Loading projects...</p>
      ) : projects.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-slate-400 text-sm">
          No projects assigned yet.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <div key={p.id} className="rounded-xl border border-slate-800 bg-slate-900 p-4 flex flex-col justify-between gap-4">
              <div>
                <span className="text-xs font-mono text-emerald-400">{p.projectKey}</span>
                <h2 className="text-lg font-medium mt-1">{p.name}</h2>
                <p className="text-sm text-slate-400 mt-1">{p.description || 'No description'}</p>
              </div>
              <div className="flex items-center justify-between">
                <Link to={`/projects/${p.id}`} className="text-sm text-emerald-300 hover:underline">
                  Open Workspace →
                </Link>
                {user?.role === 'ADMIN' && (
                  <button
                    onClick={() => setDeleteTarget(p)}
                    className="text-xs text-rose-400 hover:underline"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-6 space-y-4">
            <h3 className="text-lg font-semibold">Delete {deleteTarget.name}?</h3>
            <p className="text-sm text-slate-400">
              This permanently deletes the project, environments, and tickets.
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm">
                Cancel
              </button>
              <button onClick={handleDelete} className="rounded-lg bg-rose-500 px-3 py-1.5 text-sm font-medium text-white">
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}