import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { EnvItem, MemberItem, TestStep, TicketPriority, TicketRow, TicketSeverity } from '../types/workspace';

interface CommentItem {
  id: number;
  body: string;
  createdAt: string;
  author: { id: number; name: string; role: string; isActive: boolean };
}

interface ActivityItem {
  id: number;
  action: string;
  fieldName: string | null;
  oldValue: string | null;
  newValue: string | null;
  createdAt: string;
  actor: { id: number; name: string; role: string; isActive: boolean };
}

interface Props {
  projectId: number;
  ticket: TicketRow;
  environments: EnvItem[];
  members: MemberItem[];
  onClose: () => void;
  onChanged: () => void;
}

export default function TicketDetailModal({
  projectId,
  ticket,
  environments,
  members,
  onClose,
  onChanged,
}: Props) {
  const { user } = useAuth();
  const assignees = members.filter((m) => m.isActive && (m.role === 'DEV' || m.role === 'QA'));

  const [title, setTitle] = useState(ticket.title);
  const [description, setDescription] = useState(ticket.description);
  const [preconditions, setPreconditions] = useState(ticket.preconditions);
  const [testSteps, setTestSteps] = useState<TestStep[]>(ticket.testSteps ?? []);
  const [testData, setTestData] = useState(ticket.testData);
  const [expectedResult, setExpectedResult] = useState(ticket.expectedResult);
  const [actualResult, setActualResult] = useState(ticket.actualResult);
  const [environmentId, setEnvironmentId] = useState(ticket.environmentId);
  const [severity, setSeverity] = useState<TicketSeverity>(ticket.severity);
  const [priority, setPriority] = useState<TicketPriority>(ticket.priority);
  const [assigneeId, setAssigneeId] = useState<string>(ticket.assigneeId ? String(ticket.assigneeId) : '');
  const [reopenCount, setReopenCount] = useState(ticket.reopenCount);

  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentBody, setCommentBody] = useState('');
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [showActivity, setShowActivity] = useState(true);

  const loadMeta = useCallback(async () => {
    const [cRes, aRes] = await Promise.all([
      api.get<{ comments: CommentItem[] }>(`/api/projects/${projectId}/tickets/${ticket.id}/comments`),
      api.get<{ activity: ActivityItem[] }>(`/api/projects/${projectId}/tickets/${ticket.id}/activity`),
    ]);
    setComments(cRes.data.comments);
    setActivity(aRes.data.activity);
  }, [projectId, ticket.id]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  const findEnvBySlug = (slug: string) => environments.find((e) => e.slug === slug);

  const saveFields = async () => {
    try {
      const res = await api.patch<{ ticket: TicketRow }>(`/api/projects/${projectId}/tickets/${ticket.id}`, {
        title,
        description,
        preconditions,
        testSteps: testSteps.map((s, i) => ({ ...s, order: i + 1 })),
        testData,
        expectedResult,
        actualResult,
        environmentId,
        severity,
        priority,
        assigneeId: assigneeId ? Number(assigneeId) : null,
      });
      setReopenCount(res.data.ticket.reopenCount);
      toast.success('Ticket saved');
      await loadMeta();
      onChanged();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Save failed');
    }
  };

  const triggerWorkflowMove = async (slug: string, label: string, requireComment = false) => {
    const target = findEnvBySlug(slug);
    if (!target) {
      toast.error(`Environment "${slug}" not found in this project`);
      return;
    }
    let failureComment: string | undefined;
    if (requireComment) {
      failureComment = window.prompt(`Optional failure note for ${label}:`) ?? undefined;
    }
    try {
      const res = await api.patch<{ ticket: TicketRow }>(
        `/api/projects/${projectId}/tickets/${ticket.id}/move`,
        { environmentId: target.id, comment: failureComment }
      );
      setEnvironmentId(res.data.ticket.environmentId);
      setReopenCount(res.data.ticket.reopenCount);
      toast.success(`Moved to ${target.name}`);
      await loadMeta();
      onChanged();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Workflow move failed');
    }
  };

  const addComment = async () => {
    if (!commentBody.trim()) return;
    await api.post(`/api/projects/${projectId}/tickets/${ticket.id}/comments`, { body: commentBody.trim() });
    setCommentBody('');
    toast.success('Comment posted');
    await loadMeta();
    onChanged();
  };

  const deleteTicket = async () => {
    try {
      await api.delete(`/api/projects/${projectId}/tickets/${ticket.id}`);
      toast.success('Ticket deleted');
      onChanged();
      onClose();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Delete failed');
    }
  };

  const canDelete = user?.role === 'ADMIN' || user?.id === ticket.reporterId;

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="space-y-1 flex-1">
            <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
              <span>{ticket.testCaseKey}</span>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-200">{ticket.type}</span>
            </div>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-lg font-semibold"
            />
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-slate-800 text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div>
              <label className="text-xs text-slate-400">Description</label>
              <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full mt-1 rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm" />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">Preconditions</label>
                <textarea rows={2} value={preconditions} onChange={(e) => setPreconditions(e.target.value)} className="w-full mt-1 rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Test Data</label>
                <textarea rows={2} value={testData} onChange={(e) => setTestData(e.target.value)} className="w-full mt-1 rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm" />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs text-slate-400">Test Steps</label>
                <button
                  type="button"
                  onClick={() => setTestSteps((prev) => [...prev, { order: prev.length + 1, action: '', expected: '' }])}
                  className="inline-flex items-center gap-1 text-xs text-emerald-300"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Step
                </button>
              </div>
              {testSteps.map((s, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    value={s.action}
                    placeholder="Action"
                    onChange={(e) => setTestSteps((prev) => prev.map((item, i) => (i === idx ? { ...item, action: e.target.value } : item)))}
                    className="flex-1 rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm"
                  />
                  <input
                    value={s.expected}
                    placeholder="Expected"
                    onChange={(e) => setTestSteps((prev) => prev.map((item, i) => (i === idx ? { ...item, expected: e.target.value } : item)))}
                    className="flex-1 rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setTestSteps((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-rose-400 hover:bg-slate-800 rounded"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">Expected Result</label>
                <textarea rows={2} value={expectedResult} onChange={(e) => setExpectedResult(e.target.value)} className="w-full mt-1 rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Actual Result</label>
                <textarea rows={2} value={actualResult} onChange={(e) => setActualResult(e.target.value)} className="w-full mt-1 rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm" />
              </div>
            </div>

            <button onClick={saveFields} className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950">
              Save Ticket Details
            </button>

            <div className="space-y-2 pt-2 border-t border-slate-800">
              <h3 className="text-sm font-medium">Comments ({comments.length})</h3>
              <div className="space-y-2">
                {comments.map((c) => (
                  <div key={c.id} className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-sm">
                    <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                      <span className="font-medium text-slate-200">{c.author.name}</span>
                      <span>{new Date(c.createdAt).toLocaleString()}</span>
                    </div>
                    <p>{c.body}</p>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Write a comment..."
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
                <button onClick={addComment} className="rounded-lg bg-slate-800 px-3 py-2 text-sm hover:bg-slate-700">Post</button>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowActivity((v) => !v)}
                className="flex items-center gap-1 text-sm font-medium text-slate-300"
              >
                {showActivity ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                Activity History ({activity.length})
              </button>
              {showActivity && (
                <div className="space-y-1.5 text-xs text-slate-400">
                  {activity.map((a) => (
                    <div key={a.id} className="rounded border border-slate-800/80 bg-slate-950/60 px-3 py-2 flex justify-between gap-2">
                      <span>
                        <strong className="text-slate-200">{a.actor.name}</strong> {a.action}{' '}
                        {a.fieldName ? `${a.fieldName}: ${a.oldValue ?? '—'} → ${a.newValue ?? '—'}` : ''}
                      </span>
                      <span className="shrink-0">{new Date(a.createdAt).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4 h-fit">
            <div className="text-xs font-medium text-slate-400 uppercase tracking-wider">Workflow Actions</div>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => triggerWorkflowMove('in-development', 'Start Dev')} className="rounded bg-blue-500/20 text-blue-200 border border-blue-500/40 px-2.5 py-1.5 text-xs">
                Start Dev
              </button>
              <button onClick={() => triggerWorkflowMove('qa', 'Push to QA')} className="rounded bg-violet-500/20 text-violet-200 border border-violet-500/40 px-2.5 py-1.5 text-xs">
                Push to QA
              </button>
              <button onClick={() => triggerWorkflowMove('staging', 'Pass → Staging')} className="rounded bg-amber-500/20 text-amber-200 border border-amber-500/40 px-2.5 py-1.5 text-xs">
                Pass → Staging
              </button>
              <button onClick={() => triggerWorkflowMove('reopen', 'Fail → Reopen', true)} className="rounded bg-rose-500/20 text-rose-200 border border-rose-500/40 px-2.5 py-1.5 text-xs">
                Fail → Reopen
              </button>
            </div>

            <div className="space-y-2 pt-2 text-xs">
              <label className="block text-slate-400">Environment</label>
              <select value={environmentId} onChange={(e) => setEnvironmentId(Number(e.target.value))} className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm">
                {environments.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>

              <label className="block text-slate-400">Severity</label>
              <select value={severity} onChange={(e) => setSeverity(e.target.value as TicketSeverity)} className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm">
                <option value="Critical">Critical</option>
                <option value="Major">Major</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>

              <label className="block text-slate-400">Priority</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value as TicketPriority)} className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm">
                <option value="Urgent (P0)">Urgent (P0)</option>
                <option value="High (P1)">High (P1)</option>
                <option value="Medium (P2)">Medium (P2)</option>
                <option value="Low (P3)">Low (P3)</option>
              </select>

              <label className="block text-slate-400">Assignee</label>
              <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm">
                <option value="">Unassigned</option>
                {assignees.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.role})</option>)}
              </select>

              <div className="pt-2 border-t border-slate-800 space-y-1 text-slate-400">
                <div>Reopen Count: <strong className="text-slate-200">{reopenCount}</strong></div>
                <div>Created: {new Date(ticket.createdAt).toLocaleString()}</div>
                <div>Updated: {new Date(ticket.updatedAt).toLocaleString()}</div>
              </div>

              {canDelete && (
                <button onClick={deleteTicket} className="mt-3 w-full rounded-lg border border-rose-500/40 bg-rose-950/40 py-2 text-xs text-rose-300 hover:bg-rose-950">
                  Delete Ticket
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}