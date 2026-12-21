import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export default function ProfilePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/auth/change-password', { currentPassword, newPassword });
      toast.success('Password changed. Please log in again.');
      await logout();
      navigate('/login', { replace: true });
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed');
    }
  };

  return (
    <div className="max-w-md space-y-6">
      <h1 className="text-2xl font-semibold">Profile & Password</h1>
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 text-sm space-y-1">
        <div><span className="text-slate-400">Name:</span> {user?.name}</div>
        <div><span className="text-slate-400">Email:</span> {user?.email}</div>
        <div><span className="text-slate-400">Role:</span> {user?.role}</div>
      </div>

      <form onSubmit={handleSubmit} className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
        <h2 className="font-medium">Change Password</h2>
        <input
          required
          type="password"
          placeholder="Current password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
        />
        <input
          required
          type="password"
          minLength={8}
          placeholder="New password (min 8 chars)"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
        />
        <button type="submit" className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950">
          Update Password
        </button>
      </form>
    </div>
  );
}