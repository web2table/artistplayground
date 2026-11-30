'use client';

import { useEffect, useState } from 'react';
import { appPath, createStaffSupabaseBrowserClient } from '@/lib/supabase/browser';

export default function SetStaffPasswordPage() {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [passwordValue, setPasswordValue] = useState('');
  const [confirmationValue, setConfirmationValue] = useState('');

  useEffect(() => {
    async function checkSession() {
      try {
        const supabase = createStaffSupabaseBrowserClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) window.location.replace(appPath('/staff/login/'));
      } catch { setMessage('The authentication service is not configured.'); }
    }
    void checkSession();
  }, []);

  async function savePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage('');
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') ?? '');
    const confirmation = String(form.get('confirm_password') ?? '');
    if (password.length < 10) { setMessage('Use a password with at least 10 characters.'); setBusy(false); return; }
    if (password !== confirmation) { setMessage('The passwords do not match.'); setBusy(false); return; }
    try {
      const supabase = createStaffSupabaseBrowserClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { window.location.replace(appPath('/staff/login/')); return; }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      const { data: profile, error: profileError } = await supabase.from('staff_profiles')
        .select('role, active').eq('user_id', user.id).maybeSingle();
      if (profileError || !profile?.active || !['staff', 'system_admin'].includes(profile.role)) {
        await supabase.auth.signOut();
        window.location.replace(appPath('/staff/login/?error=unauthorized'));
        return;
      }
      window.location.replace(appPath(profile.role === 'system_admin' ? '/admin/' : '/staff/'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'We could not update your password. Please try again.');
      setBusy(false);
    }
  }

  return (
    <main style={{ boxSizing: 'border-box', width: '100%', minHeight: '100svh', display: 'grid', placeItems: 'center', padding: '2rem 1.25rem', background: '#080a0c' }}>
      <section style={{ width: '100%', maxWidth: 480, background: '#111', color: '#fff', padding: '2rem', border: '1px solid #333', borderRadius: 12 }}>
        <p style={{ color: '#00a8d6', letterSpacing: '.12em', fontSize: '.75rem' }}>ARTIST PLAYGROUND</p>
        <h1 style={{ color: '#f5e900', marginBottom: '.75rem' }}>Set your password</h1>
        <p>Choose a password to finish setting up your management account.</p>
        {message && <p role="alert" style={{ color: '#ff8b8b' }}>{message}</p>}
        <form onSubmit={savePassword} style={{ display: 'grid', gap: '1rem', marginTop: '1.5rem' }}>
          <label style={{ display: 'grid', gap: '.4rem' }}>New password
            <span style={{ position: 'relative', display: 'block' }}>
              <input name="password" type={showPassword ? 'text' : 'password'} value={passwordValue} onChange={event => { setPasswordValue(event.target.value); if (!event.target.value) setShowPassword(false); }} minLength={10} autoComplete="new-password" required style={{ boxSizing: 'border-box', width: '100%', padding: '.8rem 3rem .8rem .8rem', borderRadius: 6, border: '1px solid #555', background: '#222', color: '#fff' }} />
              {passwordValue.length > 0 && <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide new password' : 'Show new password'} aria-pressed={showPassword} style={{ position: 'absolute', top: '50%', right: '.65rem', transform: 'translateY(-50%)', display: 'grid', placeItems: 'center', width: 32, height: 32, padding: 0, border: 0, borderRadius: 5, background: 'transparent', color: '#aab4be', cursor: 'pointer' }}>
                {showPassword ? <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 002.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0112 5c5 0 8.5 4.5 9.5 7-.4 1-1.2 2.2-2.4 3.3"/><path d="M6.2 6.2C3.8 7.6 2.5 10 2.5 12c1 2.5 4.5 7 9.5 7 1.3 0 2.5-.3 3.6-.8"/></svg> : <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z"/><circle cx="12" cy="12" r="2.7"/></svg>}
              </button>}
            </span>
          </label>
          <label style={{ display: 'grid', gap: '.4rem' }}>Confirm password
            <span style={{ position: 'relative', display: 'block' }}>
              <input name="confirm_password" type={showConfirmation ? 'text' : 'password'} value={confirmationValue} onChange={event => { setConfirmationValue(event.target.value); if (!event.target.value) setShowConfirmation(false); }} minLength={10} autoComplete="new-password" required style={{ boxSizing: 'border-box', width: '100%', padding: '.8rem 3rem .8rem .8rem', borderRadius: 6, border: '1px solid #555', background: '#222', color: '#fff' }} />
              {confirmationValue.length > 0 && <button type="button" onClick={() => setShowConfirmation(value => !value)} aria-label={showConfirmation ? 'Hide confirmation password' : 'Show confirmation password'} aria-pressed={showConfirmation} style={{ position: 'absolute', top: '50%', right: '.65rem', transform: 'translateY(-50%)', display: 'grid', placeItems: 'center', width: 32, height: 32, padding: 0, border: 0, borderRadius: 5, background: 'transparent', color: '#aab4be', cursor: 'pointer' }}>
                {showConfirmation ? <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 002.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0112 5c5 0 8.5 4.5 9.5 7-.4 1-1.2 2.2-2.4 3.3"/><path d="M6.2 6.2C3.8 7.6 2.5 10 2.5 12c1 2.5 4.5 7 9.5 7 1.3 0 2.5-.3 3.6-.8"/></svg> : <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z"/><circle cx="12" cy="12" r="2.7"/></svg>}
              </button>}
            </span>
          </label>
          <button type="submit" disabled={busy} style={{ padding: '.85rem 1rem', border: 0, borderRadius: 6, background: '#f5e900', color: '#000', fontWeight: 800, cursor: 'pointer' }}>{busy ? 'Saving…' : 'Save password'}</button>
        </form>
      </section>
    </main>
  );
}
