import React, { useState } from 'react';
import { Lock, User as UserIcon } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { btnPrimaryCls, cardCls, inputCls, labelCls, PageHeader, useToast } from '../components/ui';

export function ProfilePage({
  user,
  onUpdated,
}: {
  user: { name: string; email: string; phone: string; role: string };
  onUpdated: (data: any) => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const data = await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name, phone }),
      });
      onUpdated(data);
      toast('Profile updated.', 'success');
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setSavingPw(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      toast('Password changed. Other sessions were signed out.', 'success');
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setSavingPw(false);
    }
  }

  return (
    <div className="max-w-3xl">
      <PageHeader title="My Profile" subtitle="Manage your personal information and login security." />
      <div className="grid gap-6">
        <form onSubmit={saveProfile} className={`${cardCls} overflow-hidden`}>
          <div className="h-[2.5px] bg-gradient-to-r from-[#2563EB] to-[#06B6D4]" />
          <div className="p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center">
                <UserIcon className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-bold text-[#172033]">Account Details</h3>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Full Name</label>
                <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div>
                <label className={labelCls}>Phone Number</label>
                <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div>
                <label className={labelCls}>Email Address</label>
                <input className={`${inputCls} bg-slate-50 text-slate-500`} value={user.email} disabled />
              </div>
              <div>
                <label className={labelCls}>Assigned Role</label>
                <input className={`${inputCls} bg-slate-50 text-slate-500 capitalize`} value={user.role.replace('_', ' ')} disabled />
              </div>
            </div>
            <div className="pt-2">
              <button type="submit" disabled={savingProfile} className={btnPrimaryCls}>
                {savingProfile ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </form>

        <form onSubmit={changePassword} className={`${cardCls} overflow-hidden`}>
          <div className="h-[2.5px] bg-gradient-to-r from-[#7C3AED] to-[#2563EB]" />
          <div className="p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-violet-50 text-[#7C3AED] flex items-center justify-center">
                <Lock className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-bold text-[#172033]">Change Password</h3>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Current Password</label>
                <input type="password" className={inputCls} value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
              </div>
              <div>
                <label className={labelCls}>New Password (min. 8 characters)</label>
                <input type="password" className={inputCls} minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
              </div>
            </div>
            <div className="pt-2">
              <button type="submit" disabled={savingPw} className={btnPrimaryCls}>
                {savingPw ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
