import { useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { ArrowLeft, Eye, EyeOff, Lock, LogOut } from 'lucide-react';
import {
  ADMIN_EMAIL,
  SUPABASE_AUTH_USERS_URL,
  SUPABASE_SQL_EDITOR_URL,
  supabase,
} from '../lib/supabase';
import { LogoIcon } from './BrandMark';

interface AdminLoginGateProps {
  siteTitle: string;
  authUser: User | null;
  authReady: boolean;
  checkingAccess?: boolean;
  permissionError?: string | null;
  onRetry?: () => void;
  onBack: () => void;
}

export function AdminLoginGate({
  siteTitle,
  authUser,
  authReady,
  checkingAccess = false,
  permissionError,
  onRetry,
  onBack,
}: AdminLoginGateProps) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [showSetupLinks, setShowSetupLinks] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Please enter your newsroom password.');
      return;
    }
    setError('');
    setShowSetupLinks(false);
    setSubmitting(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: ADMIN_EMAIL,
        password,
      });
      if (authError) {
        const msg = authError.message.toLowerCase();
        if (msg.includes('invalid login credentials')) {
          setShowSetupLinks(true);
          setError(
            `Wrong password, or ${ADMIN_EMAIL} has not been added in Supabase Authentication yet.`
          );
        } else if (msg.includes('email not confirmed')) {
          setShowSetupLinks(true);
          setError(`Please confirm ${ADMIN_EMAIL} in Supabase Authentication → Users.`);
        } else {
          setError(authError.message || 'Could not sign in. Please try again.');
        }
        return;
      }
      setPassword('');
    } catch {
      setError('Network error. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const isSchemaMissing = Boolean(permissionError?.includes('SUPABASE_SCHEMA_MISSING'));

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
          <h1 className="headline mt-5 text-2xl font-bold text-white">Admin Sign In</h1>
          <p className="mt-1 text-xs text-white/70">
            Enter your newsroom password to access the dashboard.
          </p>
        </div>

        <div className="space-y-5 p-8">
          {!authUser ? (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-password"
                  className="flex items-center gap-1.5 text-xs font-semibold text-navy"
                >
                  <Lock className="h-3.5 w-3.5 text-navy/70" aria-hidden="true" />
                  <span>Password</span>
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Enter admin password"
                    autoComplete="current-password"
                    className="h-11 w-full rounded-sm border border-navy/20 bg-white pr-11 pl-3.5 text-sm text-ink outline-none transition-colors focus:border-navy"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 grid w-10 place-items-center text-ink/45 transition-colors hover:text-navy"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <div className="space-y-2 rounded-sm border border-red-200 bg-red-50 p-3.5 text-xs leading-relaxed text-red-800">
                  <p className="font-medium">{error}</p>
                  {showSetupLinks && (
                    <p className="text-[11px] text-red-900/90">
                      Open{' '}
                      <a
                        href={SUPABASE_AUTH_USERS_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold underline underline-offset-2"
                      >
                        Supabase Users
                      </a>
                      , click <strong>Add user → Create new user</strong>, enter{' '}
                      <strong>{ADMIN_EMAIL}</strong>, check <strong>Auto Confirm User</strong>,
                      and set your password.
                    </p>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={!authReady || submitting}
                className="flex h-11 w-full items-center justify-center rounded-sm bg-navy text-xs font-semibold tracking-[0.14em] text-gold uppercase transition-colors hover:bg-navy-700 disabled:opacity-60"
              >
                {submitting
                  ? 'Signing in...'
                  : !authReady
                    ? 'Loading...'
                    : 'Enter Newsroom'}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              {checkingAccess && !permissionError && (
                <p className="rounded-sm border border-navy/12 bg-paper/50 p-3.5 text-xs font-medium text-navy">
                  Opening newsroom...
                </p>
              )}

              {permissionError && (
                <div className="space-y-2 rounded-sm border border-red-200 bg-red-50 p-3.5 text-xs leading-relaxed text-red-800">
                  <p>
                    {isSchemaMissing
                      ? 'Your Supabase tables are not created yet.'
                      : permissionError}
                  </p>
                  {isSchemaMissing && (
                    <p className="text-[11px] text-red-900/90">
                      Open{' '}
                      <a
                        href={SUPABASE_SQL_EDITOR_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold underline underline-offset-2"
                      >
                        Supabase SQL Editor
                      </a>
                      , paste and run <strong>supabase/schema.sql</strong>, then click Retry.
                    </p>
                  )}
                  {onRetry && (
                    <button
                      type="button"
                      onClick={onRetry}
                      className="font-semibold text-red-900 underline underline-offset-2"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => void supabase.auth.signOut()}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-sm border border-navy/20 text-xs font-semibold text-navy transition-colors hover:bg-paper"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onBack}
            className="flex w-full items-center justify-center gap-1.5 pt-1 text-xs font-semibold text-navy/65 transition-colors hover:text-navy"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to website</span>
          </button>
        </div>
      </div>
    </div>
  );
}
