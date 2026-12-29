import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Trash2, Zap } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { signOutUser } from '../lib/firebase';

export function DeleteAccount() {
  const { profile } = useAuth();
  const [email, setEmail] = useState(profile?.email || '');
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [cacheCleared, setCacheCleared] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !confirmed) return;
    setSubmitted(true);
  };

  const handleClearLocalData = async () => {
    setClearingCache(true);
    try {
      window.localStorage.clear();
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      setCacheCleared(true);
      if (profile) {
        await signOutUser().catch(() => undefined);
      }
    } finally {
      setClearingCache(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] px-4 sm:px-6 py-10">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[#8BF000] transition-colors"
          >
            <ArrowLeft size={14} />
            Back to Renova Ops
          </Link>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#8BF000]">
            <Zap size={14} />
            Renova Ops
          </span>
        </div>

        <section className="surface-panel p-6 sm:p-8 space-y-6">
          <header className="space-y-2 border-b border-[var(--border-subtle)] pb-5">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-400">
              <Trash2 size={14} />
              Account &amp; Data Deletion
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
              Delete Your Renova Ops Account
            </h1>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              In compliance with Google Play&rsquo;s User Data policy, you can clear local app data
              immediately or submit a deletion request for your Google Sign-In profile and personal
              records.
            </p>
          </header>

          <div className="space-y-3 text-sm text-[var(--text-secondary)]">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              What gets removed
            </h2>
            <ul className="list-disc pl-5 space-y-1">
              <li>Your Renova Ops user profile (name, email address, and photo URL).</li>
              <li>Your device session, cached offline shell, and local preferences.</li>
              <li>
                Shared company CRM records (e.g. signed contracts, compliance logs, or customer
                invoices) are retained only as required by your employer&rsquo;s business and legal
                retention policies.
              </li>
            </ul>
          </div>

          <div className="surface-elevated p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-[var(--text-primary)]">
                Clear On-Device Data &amp; Sign Out
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Removes local storage, offline service worker caches, and ends your current session.
              </div>
            </div>
            <button
              type="button"
              disabled={clearingCache}
              onClick={() => void handleClearLocalData()}
              className="btn-danger text-xs"
            >
              {cacheCleared ? 'Cleared' : clearingCache ? 'Clearing…' : 'Clear Device Data'}
            </button>
          </div>

          {submitted ? (
            <div className="rounded-2xl bg-[#8BF000]/10 border border-[#8BF000]/35 p-5 space-y-2">
              <div className="flex items-center gap-2 text-[#8BF000] font-bold text-sm">
                <CheckCircle2 size={17} />
                Deletion request prepared
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                To finalize server-side account removal for{' '}
                <strong className="text-[var(--text-primary)]">{email}</strong>, contact your
                workspace administrator or email{' '}
                <a
                  href={`mailto:support@renovaops.app?subject=${encodeURIComponent(
                    'Account Deletion Request — Renova Ops'
                  )}&body=${encodeURIComponent(
                    `Please delete my Renova Ops account and personal data.\nAccount Email: ${email}\nNotes: ${reason || 'N/A'}`
                  )}`}
                  className="text-[#8BF000] underline font-semibold"
                >
                  support@renovaops.app
                </a>
                .
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="field-label" htmlFor="del-email">
                  Account Email *
                </label>
                <input
                  id="del-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="field-input"
                />
              </div>

              <div>
                <label className="field-label" htmlFor="del-reason">
                  Notes (Optional)
                </label>
                <textarea
                  id="del-reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Tell us if you need specific personal data removed..."
                  className="field-input resize-none"
                />
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5 accent-[#8BF000]"
                />
                <span>
                  I understand this prepares a request to delete my Renova Ops user account and
                  revoke access.
                </span>
              </label>

              <button
                type="submit"
                disabled={!email.trim() || !confirmed}
                className="btn-danger w-full text-xs !py-2.5"
              >
                <Trash2 size={14} />
                Prepare Account Deletion Request
              </button>
            </form>
          )}

          <p className="text-[11px] text-[var(--text-muted)] text-center">
            Review our{' '}
            <Link to="/privacy-policy" className="text-[#8BF000] underline">
              Privacy Policy
            </Link>{' '}
            for details on data handling.
          </p>
        </section>
      </div>
    </div>
  );
}
