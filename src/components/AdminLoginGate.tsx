import { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock } from 'lucide-react';
import { apiGetAdminStatus, apiLoginAdmin, apiSetupAdmin } from '../lib/api';
import { LogoIcon } from './BrandMark';

interface AdminLoginGateProps {
  siteTitle: string;
  onAuthenticated: (token: string) => void;
  onBack: () => void;
}

export function AdminLoginGate({ siteTitle, onAuthenticated, onBack }: AdminLoginGateProps) {
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [statusTick, setStatusTick] = useState(0);

  useEffect(() => {
    let active = true;
    const loadStatus = async () => {
      try {
        const status = await apiGetAdminStatus();
        if (active) {
          setNeedsSetup(status.needsSetup);
          setError('');
        }
      } catch (firstErr) {
        await new Promise((resolve) => window.setTimeout(resolve, 800));
        if (!active) return;
        try {
          const status = await apiGetAdminStatus();
          if (active) {
            setNeedsSetup(status.needsSetup);
            setError('');
          }
        } catch (err) {
          if (active) {
            setNeedsSetup(false);
            setError(
              err instanceof Error && err.message
                ? err.message
                : firstErr instanceof Error && firstErr.message
                  ? firstErr.message
                  : 'Could not connect to database server. Please refresh.'
            );
          }
        }
      }
    };
    void loadStatus();
    return () => {
      active = false;
    };
  }, [statusTick]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Please enter your admin password.');
      return;
    }
    if (needsSetup) {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    setError('');
    try {
      const token = needsSetup
        ? await apiSetupAdmin(password)
        : await apiLoginAdmin(password);
      onAuthenticated(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center bg-[#F5F6FA] px-4 py-12"
      dir="ltr"
    >
      <div className="w-full max-w-md rounded-sm border border-navy/12 bg-white shadow-sm">
        <div className="bg-navy px-8 py-7 text-white">
          <div className="flex items-center gap-3">
            <LogoIcon size="lg" />
            <div>
              <p className="text-[18px] font-bold leading-tight text-white">നയനം</p>
              <p className="text-[10px] font-semibold tracking-[0.22em] text-gold uppercase">
                {siteTitle} Newsroom
              </p>
            </div>
          </div>
          <h1 className="headline mt-5 text-2xl font-bold text-white">
            {needsSetup ? 'Set Admin Password' : 'Admin Sign In'}
          </h1>
          <p className="mt-1 text-xs text-white/70">
            {needsSetup
              ? 'First-time setup: create the newsroom password to protect your database.'
              : 'Enter your newsroom password to access the dashboard.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-8">
          <div>
            <label
              htmlFor="admin-password"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-navy"
            >
              <Lock className="h-3.5 w-3.5 text-navy/65" aria-hidden="true" />
              {needsSetup ? 'New Password' : 'Password'}
            </label>
            <div className="relative">
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                autoFocus
                required
                disabled={needsSetup === null || submitting}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder={needsSetup ? 'Choose a password (min 6 chars)' : 'Enter admin password'}
                className="h-11 w-full rounded-sm border border-navy/20 bg-white pe-11 ps-3.5 text-sm text-ink focus:border-navy focus:outline-none disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute end-1 top-1 grid h-9 w-9 place-items-center rounded-sm text-ink/50 hover:bg-paper hover:text-navy"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {needsSetup && (
            <div>
              <label
                htmlFor="admin-password-confirm"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-navy"
              >
                <Lock className="h-3.5 w-3.5 text-navy/65" aria-hidden="true" />
                Confirm Password
              </label>
              <input
                id="admin-password-confirm"
                type={showPassword ? 'text' : 'password'}
                required
                disabled={submitting}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Re-enter your password"
                className="h-11 w-full rounded-sm border border-navy/20 bg-white px-3.5 text-sm text-ink focus:border-navy focus:outline-none disabled:opacity-60"
              />
            </div>
          )}

          {error && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium leading-relaxed text-red-700">{error}</p>
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setNeedsSetup(null);
                  setStatusTick((n) => n + 1);
                }}
                className="text-xs font-semibold text-navy underline underline-offset-2 hover:text-navy-700"
              >
                Retry connection
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={needsSetup === null || submitting}
            className="h-11 w-full rounded-sm bg-navy text-xs font-semibold tracking-[0.14em] text-gold uppercase transition-colors hover:bg-navy-700 disabled:opacity-60"
          >
            {needsSetup === null
              ? 'Connecting...'
              : submitting
                ? 'Please wait...'
                : needsSetup
                  ? 'Save Password & Enter'
                  : 'Enter Newsroom'}
          </button>

          <button
            type="button"
            onClick={onBack}
            className="flex w-full items-center justify-center gap-1.5 pt-2 text-xs font-semibold text-navy/65 transition-colors hover:text-navy"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to website</span>
          </button>
        </form>
      </div>
    </div>
  );
}
