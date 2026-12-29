import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck, Zap } from 'lucide-react';

export function PrivacyPolicy() {
  const updated = 'December 27, 2026';

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] px-4 sm:px-6 py-10">
      <div className="max-w-3xl mx-auto space-y-6">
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

        <article className="surface-panel p-6 sm:p-8 space-y-6">
          <header className="space-y-2 border-b border-[var(--border-subtle)] pb-5">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#8BF000]">
              <ShieldCheck size={14} />
              Google Play Compliance
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
              Privacy Policy
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">Last updated: {updated}</p>
          </header>

          <section className="space-y-2 text-sm text-[var(--text-secondary)] leading-relaxed">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              1. Information We Collect
            </h2>
            <p>
              Renova Restoration &amp; Roofing Operations (&ldquo;Renova Ops&rdquo;) collects only
              the data needed to operate your team&rsquo;s CRM, power dialer, territory mapping,
              estimates, and field job scheduling:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong className="text-[var(--text-primary)]">Account &amp; Profile:</strong> Name,
                email address, and profile photo provided through Google Sign-In.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">CRM &amp; Business Records:</strong>{' '}
                Customer leads, phone numbers, property addresses, call logs, estimates, and job
                assignments entered by authorized team members.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">Microphone Audio (Optional):</strong>{' '}
                Accessed only when you actively place outbound VoIP calls using the dialer.
              </li>
              <li>
                <strong className="text-[var(--text-primary)]">Device Location (Optional):</strong>{' '}
                Used only when you tap &ldquo;My location&rdquo; on the Live Territory Map to center
                nearby leads and permits.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-sm text-[var(--text-secondary)] leading-relaxed">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              2. How We Use &amp; Protect Data
            </h2>
            <p>
              All network communications are encrypted in transit over HTTPS/TLS. Authentication and
              role-based data access are enforced via Firebase Authentication and Firestore Security
              Rules. We do not sell personal data or run third-party advertising trackers.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[var(--text-secondary)] leading-relaxed">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              3. Third-Party Service Providers
            </h2>
            <p>
              Depending on workspace configuration, Renova Ops may process data with trusted
              infrastructure providers strictly to deliver app functionality: Google Firebase
              (auth &amp; database), Google Maps Platform (maps &amp; geocoding), and Twilio (VoIP
              telephony &amp; SMS when configured).
            </p>
          </section>

          <section className="space-y-2 text-sm text-[var(--text-secondary)] leading-relaxed">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              4. Account Deletion &amp; Data Rights
            </h2>
            <p>
              You may request deletion of your account and associated personal data at any time via
              our{' '}
              <Link to="/delete-account" className="text-[#8BF000] underline font-semibold">
                Account &amp; Data Deletion page
              </Link>
              .
            </p>
          </section>

          <section className="space-y-2 text-sm text-[var(--text-secondary)] leading-relaxed">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              5. Contact
            </h2>
            <p>
              For privacy questions, contact your workspace administrator or email{' '}
              <a
                href="mailto:support@renovaops.app"
                className="text-[#8BF000] underline font-medium"
              >
                support@renovaops.app
              </a>
              .
            </p>
          </section>
        </article>
      </div>
    </div>
  );
}
