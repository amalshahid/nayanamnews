import { useState } from 'react';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import { ArrowLeft, LogOut, ShieldCheck } from 'lucide-react';
import { ADMIN_BOOTSTRAP_EMAIL, auth, googleProvider } from '../lib/firebase';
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
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleGoogleSignIn = async () => {
    setError('');
    setSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
      if (code === 'auth/popup-closed-by-user') {
        setError('Sign-in window was closed. Please try again.');
      } else if (code === 'auth/popup-blocked') {
        setError('Popup was blocked by your browser. Please allow popups and try again.');
      } else if (code === 'auth/unauthorized-domain') {
        setError('This website domain is not authorized in Firebase Authentication yet.');
      } else if (code === 'auth/network-request-failed') {
        setError('Network error during sign-in. Please check your connection and try again.');
      } else {
        setError('Could not sign in with Google. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwitchAccount = async () => {
    setError('');
    await signOut(auth);
    await handleGoogleSignIn();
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
          <h1 className="headline mt-5 text-2xl font-bold text-white">Admin Sign In</h1>
          <p className="mt-1 text-xs text-white/70">
            One-click sign-in to manage your live Cloud Firestore newspaper.
          </p>
        </div>

        <div className="space-y-5 p-8">
          <div className="flex items-start gap-2.5 rounded-sm border border-navy/12 bg-paper/60 p-3.5 text-xs leading-relaxed text-ink/70">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-navy" aria-hidden="true" />
            <span>
              Continue with <strong className="font-semibold text-navy">{ADMIN_BOOTSTRAP_EMAIL}</strong>.
              No password or extra setup is needed.
            </span>
          </div>

          {authUser && checkingAccess && !permissionError && (
            <p className="rounded-sm border border-navy/12 bg-paper/50 p-3.5 text-xs font-medium text-navy">
              Opening newsroom for <strong>{authUser.email}</strong>...
            </p>
          )}

          {authUser && permissionError && (
            <div className="space-y-2 rounded-sm border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
              <p>
                Signed in as <strong>{authUser.email}</strong>. Please switch to{' '}
                <strong>{ADMIN_BOOTSTRAP_EMAIL}</strong>.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-0.5">
                {onRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="font-semibold text-red-900 underline underline-offset-2"
                  >
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSwitchAccount}
                  className="inline-flex items-center gap-1.5 font-semibold text-red-900 underline underline-offset-2"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Switch Google account
                </button>
              </div>
            </div>
          )}

          {error && (
            <p className="text-xs font-medium leading-relaxed text-red-700">{error}</p>
          )}

          {!authUser ? (
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={!authReady || submitting}
              className="flex h-11 w-full items-center justify-center gap-2.5 rounded-sm bg-navy text-xs font-semibold tracking-[0.12em] text-gold uppercase transition-colors hover:bg-navy-700 disabled:opacity-60"
            >
              <span
                aria-hidden="true"
                className="grid h-5 w-5 place-items-center rounded-full bg-white text-[11px] font-bold text-navy"
              >
                G
              </span>
              <span>
                {submitting
                  ? 'Signing in...'
                  : !authReady
                    ? 'Loading...'
                    : 'Sign in with Google'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSwitchAccount}
              disabled={submitting}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-sm border border-navy/20 text-xs font-semibold text-navy transition-colors hover:bg-paper disabled:opacity-60"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Switch Google account</span>
            </button>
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
