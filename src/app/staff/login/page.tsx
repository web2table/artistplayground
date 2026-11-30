'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { appPath, createAdminSupabaseBrowserClient, createStaffSupabaseBrowserClient, createSupabaseAuthClient } from '@/lib/supabase/browser';

export default function StaffLoginPage() {
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [passwordValue, setPasswordValue] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  useEffect(() => {
    const error = new URLSearchParams(window.location.search).get('error');
    if (error === 'missing') setMessage('Enter your email and password.');
    else if (error === 'unauthorized') setMessage('This account is not authorized for management access. Contact your system administrator.');
    else if (error === 'invalid') setMessage('Unable to sign in with those credentials.');
  }, []);

  async function requestEmailOtp(email: string, password: string) {
    const supabase = createSupabaseAuthClient();
    const { data, error } = await supabase.functions.invoke('staff-login-otp', {
      body: { action: 'request', email, password },
    });
    if (error || !data?.ok || !data?.challenge_id) {
      throw new Error(data?.error || error?.message || 'Unable to send the verification code.');
    }
    setChallengeId(data.challenge_id);
    setMaskedEmail(data.masked_email || email);
    setOtpCode('');
    setOtpStep(true);
    setMessage('Enter the six-digit code we sent to your email. The code expires in 5 minutes.');
    setPasswordValue('');
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const form = new FormData(event.currentTarget);
      const email = String(form.get('email') ?? '').trim().toLowerCase();
      const password = String(form.get('password') ?? '');
      setLoginEmail(email);
      setLoginPassword(password);
      await requestEmailOtp(email, password);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const authClient = createSupabaseAuthClient();
      const { data: verified, error: verifyError } = await authClient.functions.invoke('staff-login-otp', {
        body: { action: 'verify', challenge_id: challengeId, code: otpCode },
      });
      if (verifyError || !verified?.ok || !verified?.token_hash) {
        throw new Error(verified?.error || verifyError?.message || 'Unable to verify the code.');
      }

      const { data, error } = await authClient.auth.verifyOtp({
        token_hash: verified.token_hash,
        type: 'magiclink',
      });
      if (error || !data.user || !data.session) throw new Error('The verification code was accepted, but a secure session could not be created.');

      const { data: profile, error: profileError } = await authClient
        .from('staff_profiles').select('role, active').eq('user_id', data.user.id).maybeSingle();
      if (profileError || !profile?.active || !['staff', 'system_admin'].includes(profile.role)) {
        throw new Error('This account is not authorized for management access. Contact your system administrator.');
      }

      const workspaceClient = profile.role === 'system_admin'
        ? createAdminSupabaseBrowserClient()
        : createStaffSupabaseBrowserClient();
      const { error: sessionError } = await workspaceClient.auth.setSession({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      });
      if (sessionError) throw sessionError;

      setLoginPassword('');
      router.replace(profile.role === 'system_admin' ? '/admin/' : '/staff/');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to verify the code. Please try again.');
      setBusy(false);
    }
  }

  async function resendEmailOtp() {
    setBusy(true);
    setMessage('');
    try {
      await requestEmailOtp(loginEmail, loginPassword);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to resend the verification code.');
    } finally {
      setBusy(false);
    }
  }

  function useDifferentAccount() {
    setOtpStep(false);
    setOtpCode('');
    setChallengeId('');
    setMaskedEmail('');
    setLoginEmail('');
    setLoginPassword('');
    setPasswordValue('');
    setMessage('');
  }

  return (
    <section className="staff-auth">
      <div className="staff-auth-panel">
        <Link className="staff-auth-back" href="/" aria-label="Back to website" title="Back to website">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6M9 12h12" /></svg>
        </Link>
        <img className="staff-auth-logo" src={appPath('/ap.jpg')} alt="Artist Playground" />
        <h1>Sign in</h1>
        <p className="staff-auth-copy">Authorized personnel only.</p>
        {message && <p className="staff-auth-error" role="alert">{message}</p>}
        {!otpStep ? (
          <form onSubmit={handleSubmit} className="staff-auth-form">
            <label htmlFor="email">Email address</label>
            <input id="email" name="email" type="email" autoComplete="username" placeholder="Enter your email address" required />
            <label htmlFor="password">Password</label>
            <div className="staff-auth-password">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={passwordValue}
                onChange={event => setPasswordValue(event.target.value)}
                required
              />
              {passwordValue.length > 0 && (
                <button
                  className="staff-auth-password-toggle"
                  type="button"
                  onClick={() => setShowPassword(value => !value)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? (
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.2A10.8 10.8 0 0112 5c5.2 0 8.8 4.6 9.5 6-.3.7-1.3 2.1-3 3.4M6.2 6.2C3.9 7.6 2.7 9.7 2.5 11c.4.8 4 8 9.5 8 1.1 0 2.1-.2 3-.6" /></svg>
                  ) : (
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" /><circle cx="12" cy="12" r="2.5" /></svg>
                  )}
                </button>
              )}
            </div>
            <button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="staff-auth-form">
            <p className="staff-auth-otp-destination">Verification code sent to <strong>{maskedEmail}</strong></p>
            <label htmlFor="otp-code">Six-digit verification code</label>
            <input
              id="otp-code"
              name="otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              placeholder="Enter your 6-digit code"
              value={otpCode}
              onChange={event => setOtpCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              required
            />
            <button type="submit" disabled={busy || otpCode.length !== 6}>{busy ? 'Verifying…' : 'Verify'}</button>
            <div className="staff-auth-secondary-actions">
              <button type="button" onClick={resendEmailOtp} disabled={busy}>Send a new code</button>
              <button type="button" onClick={useDifferentAccount} disabled={busy}>Use a different account</button>
            </div>
          </form>
        )}
      </div>
      <style>{`
        .staff-auth{box-sizing:border-box;min-height:100vh;min-height:100svh;width:100%;display:grid;place-items:center;padding:1.5rem 1rem;background:#000;color:#fff}
        .staff-auth-panel{position:relative;box-sizing:border-box;width:min(100%,28rem);padding:3.5rem 2rem 2rem;border:1px solid #333;border-radius:1rem;background:#101010}
        .staff-auth-back{position:absolute;top:1.1rem;left:1.25rem;display:grid;place-items:center;width:2.25rem;height:2.25rem;border:1px solid #343434;border-radius:.55rem;color:#aaa;text-decoration:none;transition:color .15s,border-color .15s,background .15s}
        .staff-auth-back svg{width:1.15rem;height:1.15rem;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
        .staff-auth-back:hover{color:#f5e900;border-color:#f5e900;background:#1a1a1a}
        .staff-auth-back:focus-visible{outline:2px solid #00a8d6;outline-offset:3px}
        .staff-auth-logo{position:relative;top:-1rem;display:block;width:112px;height:112px;object-fit:contain;margin:0 auto 1.15rem}
        .staff-auth-panel h1{position:relative;top:-1rem;margin:0 0 .6rem;text-align:center;font-family:Manrope,sans-serif;font-size:2rem;letter-spacing:-.04em}
        .staff-auth-copy{color:#aaa;margin:0 0 1.5rem;text-align:center}
        .staff-auth-error{padding:.75rem;border:1px solid #8b3333;border-radius:.5rem;color:#ffb5b5;font-size:.9rem}
        .staff-auth-form{display:grid;gap:.55rem}
        .staff-auth-form label{margin-top:.65rem;font-size:.9rem}
        .staff-auth-form input{box-sizing:border-box;width:100%;padding:.8rem;border:1px solid #444;border-radius:.45rem;background:#080808;color:#fff;font:inherit}
        .staff-auth-form input:focus{outline:2px solid #00a8d6;outline-offset:2px}
        .staff-auth-password{position:relative;width:100%}
        .staff-auth-password input{padding-right:3rem}
        .staff-auth-password-toggle{position:absolute;top:50%;right:.55rem;display:grid;place-items:center;width:2rem;height:2rem;padding:0;transform:translateY(-50%);border:0;border-radius:.35rem;background:transparent;color:#999;cursor:pointer}
        .staff-auth-password-toggle:hover{color:#f5e900}
        .staff-auth-password-toggle:focus-visible{outline:2px solid #00a8d6;outline-offset:1px}
        .staff-auth-password-toggle svg{width:1.2rem;height:1.2rem;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
        .staff-auth-form button[type="submit"]{width:100%;margin-top:1rem;padding:.85rem;border:0;border-radius:.45rem;background:#f5e900;color:#000;font:inherit;font-weight:800;cursor:pointer}
        .staff-auth-form button:disabled{opacity:.65;cursor:not-allowed}
        .staff-auth-otp-destination{margin:.25rem 0 .5rem;color:#aeb9c5;font-size:.92rem;line-height:1.5}
        .staff-auth-otp-destination strong{color:#f5e900}
        .staff-auth-secondary-actions{display:flex;justify-content:space-between;gap:1rem;margin-top:.65rem}
        .staff-auth-secondary-actions button{padding:.25rem 0;border:0;background:transparent;color:#00b8df;font:inherit;font-size:.85rem;cursor:pointer}
        .staff-auth-secondary-actions button:hover{text-decoration:underline;color:#f5e900}
        .staff-auth-secondary-actions button:disabled{opacity:.5;cursor:not-allowed}
      `}</style>
    </section>
  );
}
