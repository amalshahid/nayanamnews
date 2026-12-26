import { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock } from 'lucide-react';
import { LogoIcon } from './BrandMark';

interface AdminLoginGateProps {
  siteTitle: string;
  onSuccess: () => void;
  onBack: () => void;
}

const ADMIN_PASSCODE_HASH =
  '2f353c2537871b2a247b27239d099248b85fda8ae787e82bb6e34aae3f1e3b34';

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function AdminLoginGate({ siteTitle, onSuccess, onBack }: AdminLoginGateProps) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Please enter your admin password.');
      return;
    }
    setChecking(true);
    setError('');
    try {
      const hash = await sha256Hex(password);
      if (hash === ADMIN_PASSCODE_HASH) {
        onSuccess();
      } else {
        setError('Incorrect password. Please try again.');
      }
    } catch {
      setError('Could not verify password in this browser.');
    } finally {
      setChecking(false);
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
          <h1 className="headline mt-5 text-2xl font-bold text-white">Admin Sign In</h1>
          <p className="mt-1 text-xs text-white/70">
            Enter your newsroom password to access the dashboard.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-8">
          <div>
            <label
              htmlFor="admin-password"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-navy"
            >
              <Lock className="h-3.5 w-3.5 text-navy/65" aria-hidden="true" />
              Password
            </label>
            <div className="relative">
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                autoFocus
                required
                disabled={checking}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Enter admin password"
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
            {error && <p className="mt-2 text-xs font-medium text-red-700">{error}</p>}
          </div>

          <button
            type="submit"
            disabled={checking}
            className="h-11 w-full rounded-sm bg-navy text-xs font-semibold tracking-[0.14em] text-gold uppercase transition-colors hover:bg-navy-700 disabled:opacity-60"
          >
            {checking ? 'Checking...' : 'Enter Newsroom'}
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
