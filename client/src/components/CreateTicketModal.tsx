import { useState, type FormEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import type { EnvItem, MemberItem, TestStep, TicketPriority, TicketSeverity, TicketType } from '../types/workspace';

interface Props {
  projectId: number;
  environments: EnvItem[];
  members: MemberItem[];
  onClose: () => void;
  onCreated: () => void;
}

export default function CreateTicketModal({
  projectId,
  environments,
  members,
  onClose,
  onCreated,
}: Props) {
  const assignees = members.filter((m) => m.isActive && (m.role === 'DEV' || m.role === 'QA'));

  const [type, setType] = useState<TicketType>('Bug');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [preconditions, setPreconditions] = useState('');
  const [testData, setTestData] = useState('');
  const [expectedResult, setExpectedResult] = useState('');
  const [actualResult, setActualResult] = useState('');
  const [environmentId, setEnvironmentId] = useState<number>(environments[0]?.id ?? 0);
  const [severity, setSeverity] = useState<TicketSeverity>('Medium');
  const [priority, setPriority] = useState<TicketPriority>('Medium (P2)');
  const [assigneeId, setAssigneeId] = useState<string>('');
  const [steps, setSteps] = useState<TestStep[]>([{ order: 1, action: '', expected: '' }]);
  const [submitting, setSubmitting] = useState(false);

  const addStep = () => {
    setSteps((prev) => [...prev, { order: prev.length + 1, action: '', expected: '' }]);
  };

  const removeStep = (index: number) => {
    setSteps((prev) =>
      prev.filter((_, i) => i !== index).map((s, idx) => ({ ...s, order: idx + 1 }))
    );
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const cleanedSteps = steps
        .filter((s) => s.action.trim().length > 0)
        .map((s, i) => ({ order: i + 1, action: s.action.trim(), expected: s.expected.trim() }));

      await api.post(`/api/projects/${projectId}/tickets`, {
        type,
        title: title.trim(),
        description,
        preconditions,
        testSteps: cleanedSteps,
        testData,
        expectedResult,
        actualResult,
        environmentId: environmentId || undefined,
        severity,
        priority,
        assigneeId: assigneeId ? Number(assigneeId) : null,
      });

      toast.success('Ticket created');
      onCreated();
      onClose();
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed to create');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Create Ticket / Test Case</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-slate-800 text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <select value={type} onChange={(e) => setType(e.target.value as TicketType)} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm">
              <option value="Bug">Bug</option>
              <option value="Test Case">Test Case</option>
            </select>
            <select value={environmentId} onChange={(e) => setEnvironmentId(Number(e.target.value))} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm">
              {environments.map((env) => (
                <option key={env.id} value={env.id}>{env.name}</option>
              ))}
            </select>
            <select value={severity} onChange={(e) => setSeverity(e.target.value as TicketSeverity)} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm">
              <option value="Critical">Critical</option>
              <option value="Major">Major</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
            <select value={priority} onChange={(e) => setPriority(e.target.value as TicketPriority)} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm">
              <option value="Urgent (P0)">Urgent (P0)</option>
              <option value="High (P1)">High (P1)</option>
              <option value="Medium (P2)">Medium (P2)</option>
              <option value="Low (P3)">Low (P3)</option>
            </select>
          </div>

          <input
            required
            placeholder="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          />

          <select
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          >
            <option value="">Unassigned (DEV/QA project members only)</option>
            {assignees.map((m) => (
              <option key={m.id} value={m.id}>{m.name} ({m.role})</option>
            ))}
          </select>

          <textarea rows={2} placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />

          <div className="grid sm:grid-cols-2 gap-2">
            <textarea rows={2} placeholder="Preconditions" value={preconditions} onChange={(e) => setPreconditions(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
            <textarea rows={2} placeholder="Test Data" value={testData} onChange={(e) => setTestData(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">Test Steps</span>
              <button type="button" onClick={addStep} className="inline-flex items-center gap-1 text-xs text-emerald-300 hover:underline">
                <Plus className="w-3.5 h-3.5" /> Add Step
              </button>
            </div>
            {steps.map((step, idx) => (
              <div key={step.order} className="flex gap-2">
                <span className="text-xs text-slate-500 pt-2 w-5">{step.order}.</span>
                <input
                  placeholder="Action"
                  value={step.action}
                  onChange={(e) =>
                    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, action: e.target.value } : s)))
                  }
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm"
                />
                <input
                  placeholder="Expected"
                  value={step.expected}
                  onChange={(e) =>
                    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, expected: e.target.value } : s)))
                  }
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm"
                />
                {steps.length > 1 && (
                  <button type="button" onClick={() => removeStep(idx)} className="p-1.5 text-rose-400 hover:bg-slate-800 rounded">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="grid sm:grid-cols-2 gap-2">
            <textarea rows={2} placeholder="Expected Result" value={expectedResult} onChange={(e) => setExpectedResult(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
            <textarea rows={2} placeholder="Actual Result" value={actualResult} onChange={(e) => setActualResult(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-slate-700 px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={submitting} className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950 disabled:opacity-50">
              {submitting ? 'Creating...' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}