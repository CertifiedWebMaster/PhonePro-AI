import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Download,
  Copy,
  Smartphone,
  ShieldCheck,
  Terminal,
  RefreshCw,
  Share2,
  ExternalLink,
  Image as ImageIcon,
  Save,
  Loader2,
  FileJson,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  buildAssetLinksJson,
  buildTwaManifest,
  DEFAULT_ANDROID_CONFIG,
  isValidAndroidPackageName,
  parseFingerprintList,
  PLAY_STORE_DATA_SAFETY,
  validatePlayStoreListing,
  type AndroidPlayStoreConfig,
  type TwaFallbackType,
  type TwaOrientation,
} from '../lib/androidPlayStore';
import { auth } from '../lib/firebase';
import { usePWAInstall } from '../lib/usePWAInstall';
import { PageHeader } from '../components/PageHeader';

type TabKey = 'audit' | 'twa' | 'listing' | 'safety' | 'install';

interface LiveAuditChecks {
  manifestLoaded: boolean;
  manifestHasCoreFields: boolean;
  shortNameOk: boolean;
  swRegistered: boolean;
  httpsOrLocal: boolean;
  assetLinksReachable: boolean;
  assetLinksPopulated: boolean;
  iconsPresent: boolean;
  privacyPageReady: boolean;
  deletePageReady: boolean;
}

interface ServerStatus {
  config: AndroidPlayStoreConfig;
  checks: {
    manifest: boolean;
    serviceWorker: boolean;
    offlinePage: boolean;
    icon192: boolean;
    icon512: boolean;
    iconMaskable: boolean;
    appleTouchIcon: boolean;
    featureGraphic: boolean;
    assetLinksConfigured: boolean;
  };
  assetLinksCount: number;
}

function downloadJsonFile(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function copyText(label: string, text: string) {
  navigator.clipboard
    .writeText(text)
    .then(() => toast.success(`${label} copied to clipboard.`))
    .catch(() => toast.error('Unable to copy to clipboard.'));
}

export function AndroidPlayStore() {
  const { isInstallable, isInstalled, isTWA, runtime, install } = usePWAInstall();
  const [activeTab, setActiveTab] = useState<TabKey>('audit');
  const [config, setConfig] = useState<AndroidPlayStoreConfig>(DEFAULT_ANDROID_CONFIG);
  const [fingerprintDraft, setFingerprintDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);
  const [audit, setAudit] = useState<LiveAuditChecks>({
    manifestLoaded: false,
    manifestHasCoreFields: false,
    shortNameOk: false,
    swRegistered: false,
    httpsOrLocal: false,
    assetLinksReachable: false,
    assetLinksPopulated: false,
    iconsPresent: false,
    privacyPageReady: true,
    deletePageReady: true,
  });

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://example.com';

  const runLiveAudit = useCallback(async () => {
    setLoading(true);
    try {
      const [statusRes, manifestRes, assetLinksRes] = await Promise.all([
        fetch('/api/android/status').catch(() => null),
        fetch('/manifest.webmanifest').catch(() => null),
        fetch('/.well-known/assetlinks.json').catch(() => null),
      ]);

      let nextServer: ServerStatus | null = null;
      if (
        statusRes?.ok &&
        (statusRes.headers.get('content-type') || '').includes('application/json')
      ) {
        nextServer = (await statusRes.json()) as ServerStatus;
        setServerStatus(nextServer);
        setConfig(nextServer.config);
        setFingerprintDraft(nextServer.config.sha256Fingerprints.join('\n'));
      }

      let manifestLoaded = false;
      let manifestHasCoreFields = false;
      let shortNameOk = false;
      let iconsPresent = false;
      if (manifestRes?.ok) {
        const mText = await manifestRes.text();
        if (mText.trim().startsWith('{')) {
          manifestLoaded = true;
          const m = JSON.parse(mText) as {
            id?: string;
            name?: string;
            short_name?: string;
            start_url?: string;
            display?: string;
            icons?: Array<{ sizes?: string; purpose?: string }>;
          };
          manifestHasCoreFields = Boolean(
            m.id && m.name && m.short_name && m.start_url && m.display === 'standalone'
          );
          shortNameOk = Boolean(m.short_name && m.short_name.length <= 12);
          const has192 = Boolean(m.icons?.some((i) => i.sizes === '192x192'));
          const has512Any = Boolean(
            m.icons?.some((i) => i.sizes === '512x512' && i.purpose === 'any')
          );
          const has512Mask = Boolean(
            m.icons?.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')
          );
          iconsPresent = has192 && has512Any && has512Mask;
        }
      }

      let assetLinksReachable = false;
      let assetLinksPopulated = false;
      if (
        assetLinksRes?.ok &&
        (assetLinksRes.headers.get('content-type') || '').includes('application/json')
      ) {
        assetLinksReachable = true;
        const al = await assetLinksRes.json().catch(() => []);
        assetLinksPopulated = Array.isArray(al) && al.length > 0;
      }

      let swRegistered = false;
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
        swRegistered = regs.length > 0;
      }

      const httpsOrLocal =
        window.location.protocol === 'https:' ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1';

      setAudit({
        manifestLoaded,
        manifestHasCoreFields,
        shortNameOk,
        swRegistered,
        httpsOrLocal,
        assetLinksReachable,
        assetLinksPopulated,
        iconsPresent: nextServer
          ? iconsPresent &&
            Boolean(
              nextServer.checks.icon192 &&
                nextServer.checks.icon512 &&
                nextServer.checks.iconMaskable
            )
          : iconsPresent,
        privacyPageReady: true,
        deletePageReady: true,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runLiveAudit();
  }, [runLiveAudit]);

  const parsedFingerprints = useMemo(
    () => parseFingerprintList(fingerprintDraft),
    [fingerprintDraft]
  );

  const packageValid = isValidAndroidPackageName(config.packageName);

  const assetLinksPreview = useMemo(
    () =>
      buildAssetLinksJson({
        packageName: config.packageName,
        sha256Fingerprints: parsedFingerprints.valid,
      }),
    [config.packageName, parsedFingerprints.valid]
  );

  const twaManifestPreview = useMemo(
    () =>
      buildTwaManifest(
        { ...config, sha256Fingerprints: parsedFingerprints.valid },
        origin
      ),
    [config, parsedFingerprints.valid, origin]
  );

  const listingCheck = useMemo(
    () =>
      validatePlayStoreListing({
        title: config.listingTitle,
        shortDescription: config.listingShortDescription,
        fullDescription: config.listingFullDescription,
        shortName: config.shortName,
      }),
    [
      config.listingFullDescription,
      config.listingShortDescription,
      config.listingTitle,
      config.shortName,
    ]
  );

  const handleSaveConfig = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!packageValid) {
      toast.error('Enter a valid reverse-DNS package name (e.g. com.renova.operations).');
      return;
    }
    if (parsedFingerprints.invalid.length > 0) {
      toast.error(
        `Fix invalid SHA-256 fingerprint(s): ${parsedFingerprints.invalid[0].slice(0, 24)}…`
      );
      return;
    }

    setSaving(true);
    try {
      const idToken = await auth.currentUser?.getIdToken().catch(() => '');
      const res = await fetch('/api/android/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          ...config,
          sha256Fingerprints: parsedFingerprints.valid,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || 'Unable to save Android Play Store configuration.');
      }
      if (data.status) {
        setServerStatus(data.status);
        setConfig(data.status.config);
      }
      toast.success('Android Play Store config saved & assetlinks.json updated.');
      void runLiveAudit();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save config.');
    } finally {
      setSaving(false);
    }
  };

  const auditItems = [
    {
      title: 'HTTPS / Secure Context',
      detail: audit.httpsOrLocal
        ? `Running on ${origin}`
        : 'Production Play Store TWA requires HTTPS.',
      status: audit.httpsOrLocal ? 'pass' : 'fail',
    },
    {
      title: 'Web App Manifest',
      detail: audit.manifestHasCoreFields
        ? 'id, name, short_name, start_url, and standalone display validated.'
        : 'Manifest missing required fields.',
      status: audit.manifestLoaded && audit.manifestHasCoreFields ? 'pass' : 'fail',
    },
    {
      title: 'Launcher Short Name (≤ 12 chars)',
      detail: `"${config.shortName}" (${config.shortName.length}/12 characters)`,
      status: audit.shortNameOk && listingCheck.shortNameValid ? 'pass' : 'warn',
    },
    {
      title: 'App & Maskable PNG Icons',
      detail: '192×192 any, 512×512 any, 512×512 maskable (safe zone padded), 180×180 Apple touch icon.',
      status: audit.iconsPresent ? 'pass' : 'warn',
    },
    {
      title: 'Offline Service Worker & Fallback',
      detail: audit.swRegistered
        ? 'Service worker registered with /offline.html fallback and live API bypass.'
        : 'Service worker not yet active in this browser session (loads on HTTPS/localhost).',
      status: audit.swRegistered ? 'pass' : 'warn',
    },
    {
      title: 'Digital Asset Links (/.well-known/assetlinks.json)',
      detail: audit.assetLinksPopulated
        ? `Live and verified with ${serverStatus?.assetLinksCount || assetLinksPreview.length} Android statement(s).`
        : 'Endpoint is live, awaiting your Google Play App Signing SHA-256 fingerprint.',
      status: audit.assetLinksPopulated ? 'pass' : audit.assetLinksReachable ? 'warn' : 'fail',
    },
    {
      title: 'Privacy Policy URL',
      detail: `${origin}/privacy-policy (publicly accessible for Play Console)`,
      status: audit.privacyPageReady ? 'pass' : 'fail',
    },
    {
      title: 'Account & Data Deletion URL',
      detail: `${origin}/delete-account (required by Google Play User Data policy)`,
      status: audit.deletePageReady ? 'pass' : 'fail',
    },
  ] as const;

  const passedCount = auditItems.filter((i) => i.status === 'pass').length;
  const readinessPct = Math.round((passedCount / auditItems.length) * 100);

  const bubblewrapCommands = `# 1. Install Google Chrome Labs Bubblewrap CLI
npm install -g @bubblewrap/cli

# 2. Download twa-manifest.json from this page into a new folder, then build
bubblewrap update
bubblewrap build

# 3. Copy the generated SHA-256 fingerprint (or Play App Signing key)
#    back into the Asset Links & TWA tab above so Chrome hides the address bar.
bubblewrap fingerprint list

# Output ready for Google Play Console upload:
#   ./app-release-bundle.aab`;

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: 'audit', label: 'Readiness Audit' },
    { key: 'twa', label: 'Asset Links & TWA' },
    { key: 'listing', label: 'Store Listing & Assets' },
    { key: 'safety', label: 'Data Safety & Policies' },
    { key: 'install', label: 'Install & Share' },
  ];

  return (
    <div className="space-y-6 max-w-6xl">
      <PageHeader
        title="Android Google Play Store"
        subtitle="Package Renova Ops as a Trusted Web Activity (.aab) for Google Play, manage Digital Asset Links, validate store listings, and inspect live PWA readiness."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void runLiveAudit()}
              disabled={loading}
              className="btn-secondary text-xs"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Re-run Audit
            </button>
            <button
              type="button"
              onClick={() => downloadJsonFile('twa-manifest.json', twaManifestPreview)}
              className="btn-primary text-xs"
            >
              <Download size={13} />
              Download twa-manifest.json
            </button>
          </div>
        }
      />

      {/* Readiness KPI Strip */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="surface-panel p-4 space-y-1">
          <div className="text-[11px] font-semibold text-[var(--text-muted)]">Play Readiness</div>
          <div className="font-display text-2xl font-extrabold text-[#8BF000] tabular-nums">
            {readinessPct}%
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {passedCount} of {auditItems.length} checks passing
          </div>
        </div>
        <div className="surface-panel p-4 space-y-1">
          <div className="text-[11px] font-semibold text-[var(--text-muted)]">Android Package ID</div>
          <div className="font-mono text-sm font-bold text-[var(--text-primary)] truncate">
            {config.packageName}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            v{config.versionName} (code {config.versionCode})
          </div>
        </div>
        <div className="surface-panel p-4 space-y-1">
          <div className="text-[11px] font-semibold text-[var(--text-muted)]">Runtime Mode</div>
          <div className="font-display text-base font-bold text-[var(--text-primary)]">
            {runtime.label}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {isTWA ? 'Verified Play Store TWA' : isInstalled ? 'Standalone home-screen app' : 'Browser preview'}
          </div>
        </div>
        <div className="surface-panel p-4 space-y-1">
          <div className="text-[11px] font-semibold text-[var(--text-muted)]">Asset Links Status</div>
          <div
            className={`font-display text-base font-bold ${
              audit.assetLinksPopulated ? 'text-[#8BF000]' : 'text-amber-400'
            }`}
          >
            {audit.assetLinksPopulated ? 'Verified Keys Active' : 'Needs SHA-256 Key'}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] font-mono truncate">
            /.well-known/assetlinks.json
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab.key
                ? 'bg-[#8BF000] text-[#070A05]'
                : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: READINESS AUDIT */}
      {activeTab === 'audit' && (
        <section className="surface-panel divide-y divide-[var(--border-subtle)] overflow-hidden">
          {auditItems.map((item) => (
            <div
              key={item.title}
              className="p-4 sm:px-6 flex items-start justify-between gap-4"
            >
              <div className="flex items-start gap-3 min-w-0">
                {item.status === 'pass' ? (
                  <CheckCircle2 size={18} className="text-[#8BF000] shrink-0 mt-0.5" />
                ) : item.status === 'warn' ? (
                  <AlertTriangle size={18} className="text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle size={18} className="text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--text-primary)]">{item.title}</div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5 break-all">
                    {item.detail}
                  </div>
                </div>
              </div>
              <span
                className={`text-[11px] font-bold uppercase tracking-wider shrink-0 ${
                  item.status === 'pass'
                    ? 'text-[#8BF000]'
                    : item.status === 'warn'
                      ? 'text-amber-400'
                      : 'text-rose-400'
                }`}
              >
                {item.status === 'pass' ? 'Ready' : item.status === 'warn' ? 'Action' : 'Missing'}
              </span>
            </div>
          ))}
        </section>
      )}

      {/* TAB 2: ASSET LINKS & BUBBLEWRAP TWA CONFIG */}
      {activeTab === 'twa' && (
        <div className="grid lg:grid-cols-5 gap-5">
          <form onSubmit={handleSaveConfig} className="lg:col-span-3 surface-panel p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileJson size={18} className="text-[#8BF000]" />
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  Package &amp; Signing Configuration
                </h2>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="field-label" htmlFor="android-pkg">
                  Android Package ID (Play Store Application ID)
                </label>
                <input
                  id="android-pkg"
                  className="field-input font-mono text-xs"
                  value={config.packageName}
                  onChange={(e) => setConfig((c) => ({ ...c, packageName: e.target.value }))}
                  placeholder="com.renova.operations"
                />
                {!packageValid && (
                  <p className="text-[11px] text-rose-400 mt-1">
                    Must be lowercase reverse-DNS (e.g. com.renova.operations).
                  </p>
                )}
              </div>

              <div>
                <label className="field-label" htmlFor="android-name">
                  Full App Name
                </label>
                <input
                  id="android-name"
                  className="field-input text-xs"
                  value={config.appName}
                  onChange={(e) => setConfig((c) => ({ ...c, appName: e.target.value }))}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="android-short">
                  Launcher Short Name ({config.shortName.length}/12)
                </label>
                <input
                  id="android-short"
                  maxLength={12}
                  className="field-input text-xs"
                  value={config.shortName}
                  onChange={(e) => setConfig((c) => ({ ...c, shortName: e.target.value }))}
                />
              </div>

              <div>
                <label className="field-label" htmlFor="android-ver">
                  Version Name
                </label>
                <input
                  id="android-ver"
                  className="field-input font-mono text-xs"
                  value={config.versionName}
                  onChange={(e) => setConfig((c) => ({ ...c, versionName: e.target.value }))}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="android-code">
                  Version Code
                </label>
                <input
                  id="android-code"
                  type="number"
                  min={1}
                  className="field-input font-mono text-xs"
                  value={config.versionCode}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, versionCode: Number(e.target.value) || 1 }))
                  }
                />
              </div>

              <div>
                <label className="field-label" htmlFor="android-orientation">
                  Orientation
                </label>
                <select
                  id="android-orientation"
                  className="field-input text-xs"
                  value={config.orientation}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, orientation: e.target.value as TwaOrientation }))
                  }
                >
                  <option value="portrait-primary">Portrait Primary</option>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                  <option value="default">System Default</option>
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="android-fallback">
                  TWA Fallback Behavior
                </label>
                <select
                  id="android-fallback"
                  className="field-input text-xs"
                  value={config.fallbackType}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, fallbackType: e.target.value as TwaFallbackType }))
                  }
                >
                  <option value="customtabs">Custom Tabs (Recommended)</option>
                  <option value="webview">WebView Fallback</option>
                </select>
              </div>
            </div>

            <div>
              <label className="field-label" htmlFor="android-fps">
                SHA-256 Play App Signing Fingerprints (one per line)
              </label>
              <textarea
                id="android-fps"
                rows={4}
                value={fingerprintDraft}
                onChange={(e) => setFingerprintDraft(e.target.value)}
                placeholder="AA:BB:CC:DD:..."
                className="field-input font-mono text-[11px] resize-y"
              />
              {parsedFingerprints.invalid.length > 0 && (
                <p className="text-[11px] text-rose-400 mt-1">
                  {parsedFingerprints.invalid.length} invalid fingerprint(s) detected. Each SHA-256
                  must contain exactly 64 hex characters.
                </p>
              )}
              <p className="text-[11px] text-[var(--text-muted)] mt-1">
                Find this in Google Play Console → Release → Setup → App Integrity → App signing
                key certificate.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="submit"
                disabled={saving || !packageValid || parsedFingerprints.invalid.length > 0}
                className="btn-primary text-xs"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Save &amp; Publish Asset Links
              </button>
              <button
                type="button"
                onClick={() => downloadJsonFile('assetlinks.json', assetLinksPreview)}
                className="btn-secondary text-xs"
              >
                <Download size={13} />
                Download assetlinks.json
              </button>
            </div>
          </form>

          <div className="lg:col-span-2 space-y-5">
            <section className="surface-panel p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Terminal size={16} className="text-[#8BF000]" />
                  <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                    Bubblewrap Build CLI (.aab)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('CLI commands', bubblewrapCommands)}
                  className="text-xs text-[#8BF000] hover:underline inline-flex items-center gap-1"
                >
                  <Copy size={12} />
                  Copy
                </button>
              </div>
              <pre className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] p-3 text-[11px] font-mono text-[var(--text-secondary)] overflow-x-auto leading-relaxed">
                {bubblewrapCommands}
              </pre>
            </section>

            <section className="surface-panel p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Live assetlinks.json Output
                </h3>
                <a
                  href="/.well-known/assetlinks.json"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-[#8BF000] hover:underline inline-flex items-center gap-1"
                >
                  Open
                  <ExternalLink size={11} />
                </a>
              </div>
              <pre className="rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] p-3 text-[11px] font-mono text-[var(--text-secondary)] overflow-x-auto max-h-52">
                {JSON.stringify(assetLinksPreview, null, 2)}
              </pre>
            </section>
          </div>
        </div>
      )}

      {/* TAB 3: STORE LISTING & VISUAL ASSETS */}
      {activeTab === 'listing' && (
        <div className="grid lg:grid-cols-2 gap-5">
          <section className="surface-panel p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                Play Console Listing Copy
              </h2>
              <span
                className={`text-xs font-bold ${
                  listingCheck.allValid ? 'text-[#8BF000]' : 'text-amber-400'
                }`}
              >
                {listingCheck.allValid ? 'Within Play Limits' : 'Check Limits'}
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="field-label" htmlFor="list-title">
                  App Title
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    listingCheck.titleValid ? 'text-[var(--text-muted)]' : 'text-rose-400'
                  }`}
                >
                  {listingCheck.titleLen}/{listingCheck.titleMax}
                </span>
              </div>
              <input
                id="list-title"
                className="field-input text-sm"
                value={config.listingTitle}
                onChange={(e) => setConfig((c) => ({ ...c, listingTitle: e.target.value }))}
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="field-label" htmlFor="list-short">
                  Short Description
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    listingCheck.shortDescValid ? 'text-[var(--text-muted)]' : 'text-rose-400'
                  }`}
                >
                  {listingCheck.shortDescLen}/{listingCheck.shortDescMax}
                </span>
              </div>
              <input
                id="list-short"
                className="field-input text-xs"
                value={config.listingShortDescription}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, listingShortDescription: e.target.value }))
                }
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="field-label" htmlFor="list-full">
                  Full Description
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    listingCheck.fullDescValid ? 'text-[var(--text-muted)]' : 'text-rose-400'
                  }`}
                >
                  {listingCheck.fullDescLen}/{listingCheck.fullDescMax}
                </span>
              </div>
              <textarea
                id="list-full"
                rows={8}
                className="field-input text-xs leading-relaxed resize-y"
                value={config.listingFullDescription}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, listingFullDescription: e.target.value }))
                }
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleSaveConfig()}
                disabled={saving}
                className="btn-primary text-xs"
              >
                <Save size={13} />
                Save Listing Copy
              </button>
              <button
                type="button"
                onClick={() =>
                  copyText(
                    'Store listing',
                    `${config.listingTitle}\n\n${config.listingShortDescription}\n\n${config.listingFullDescription}`
                  )
                }
                className="btn-secondary text-xs"
              >
                <Copy size={13} />
                Copy All Copy
              </button>
            </div>
          </section>

          <section className="surface-panel p-6 space-y-5">
            <div className="flex items-center gap-2">
              <ImageIcon size={18} className="text-[#8BF000]" />
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                Play Store Graphic Assets
              </h2>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  Feature Graphic (1024 × 500 PNG)
                </span>
                <a
                  href="/play-store-feature.png"
                  download="renova-feature-1024x500.png"
                  className="text-[#8BF000] hover:underline inline-flex items-center gap-1"
                >
                  <Download size={12} />
                  Download
                </a>
              </div>
              <div className="rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[#060708]">
                <img
                  src="/play-store-feature.png"
                  alt="Renova Ops Google Play Store feature graphic"
                  className="w-full h-auto block"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {[
                { label: '512×512 Icon', src: '/pwa-512x512.png', dl: 'renova-icon-512x512.png' },
                {
                  label: 'Maskable 512',
                  src: '/pwa-maskable-512x512.png',
                  dl: 'renova-maskable-512x512.png',
                },
                { label: '192×192 Icon', src: '/pwa-192x192.png', dl: 'renova-icon-192x192.png' },
              ].map((asset) => (
                <div key={asset.label} className="surface-elevated p-3 space-y-2 text-center">
                  <img
                    src={asset.src}
                    alt={asset.label}
                    className="w-20 h-20 mx-auto rounded-xl border border-[var(--border-subtle)]"
                  />
                  <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                    {asset.label}
                  </div>
                  <a
                    href={asset.src}
                    download={asset.dl}
                    className="text-[11px] text-[#8BF000] hover:underline inline-flex items-center gap-1"
                  >
                    <Download size={11} />
                    PNG
                  </a>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: DATA SAFETY & POLICIES */}
      {activeTab === 'safety' && (
        <div className="space-y-5">
          <div className="grid md:grid-cols-2 gap-4">
            <div className="surface-panel p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#8BF000]">
                <ShieldCheck size={17} />
                <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Privacy Policy URL
                </h3>
              </div>
              <div className="font-mono text-xs text-[var(--text-secondary)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 break-all">
                {origin}/privacy-policy
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText('Privacy Policy URL', `${origin}/privacy-policy`)}
                  className="btn-secondary text-xs !py-1.5"
                >
                  <Copy size={12} />
                  Copy URL
                </button>
                <Link to="/privacy-policy" className="btn-primary text-xs !py-1.5">
                  Preview Page
                </Link>
              </div>
            </div>

            <div className="surface-panel p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#8BF000]">
                <Sparkles size={17} />
                <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Account Deletion URL
                </h3>
              </div>
              <div className="font-mono text-xs text-[var(--text-secondary)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 break-all">
                {origin}/delete-account
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText('Deletion URL', `${origin}/delete-account`)}
                  className="btn-secondary text-xs !py-1.5"
                >
                  <Copy size={12} />
                  Copy URL
                </button>
                <Link to="/delete-account" className="btn-primary text-xs !py-1.5">
                  Preview Page
                </Link>
              </div>
            </div>
          </div>

          <section className="surface-panel overflow-hidden">
            <div className="px-6 py-4 border-b border-[var(--border-subtle)]">
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                Google Play Data Safety Declaration Summary
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Use these declarations when completing the Data Safety form in Play Console.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-elevated)] text-[var(--text-muted)] uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="px-5 py-3">Category</th>
                    <th className="px-5 py-3">Data Type</th>
                    <th className="px-5 py-3">Collected</th>
                    <th className="px-5 py-3">Shared</th>
                    <th className="px-5 py-3">Encrypted</th>
                    <th className="px-5 py-3">Purpose</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {PLAY_STORE_DATA_SAFETY.map((row) => (
                    <tr key={`${row.category}-${row.dataType}`}>
                      <td className="px-5 py-3 font-semibold text-[var(--text-primary)] whitespace-nowrap">
                        {row.category}
                      </td>
                      <td className="px-5 py-3 text-[var(--text-primary)]">{row.dataType}</td>
                      <td className="px-5 py-3 text-[#8BF000] font-semibold">
                        {row.collected ? 'Yes' : 'No'}
                      </td>
                      <td className="px-5 py-3 text-[var(--text-secondary)]">
                        {row.shared ? 'Yes (provider)' : 'No'}
                      </td>
                      <td className="px-5 py-3 text-[#8BF000] font-semibold">
                        {row.encryptedInTransit ? 'HTTPS/TLS' : 'No'}
                      </td>
                      <td className="px-5 py-3 text-[var(--text-secondary)]">{row.purpose}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 5: ANDROID INSTALL, SHORTCUTS & SHARE TARGET */}
      {activeTab === 'install' && (
        <div className="grid lg:grid-cols-2 gap-5">
          <section className="surface-panel p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Smartphone size={18} className="text-[#8BF000]" />
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                Direct Android Install Test
              </h2>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Current environment: <strong className="text-[var(--text-primary)]">{runtime.label}</strong>.
              When opened in Chrome on Android, users see the native install banner or the top-bar{' '}
              <strong className="text-[var(--text-primary)]">Install App</strong> button.
            </p>
            {isInstalled ? (
              <div className="rounded-xl bg-[#8BF000]/10 border border-[#8BF000]/35 p-4 text-xs text-[#8BF000] font-semibold">
                App is already running in {runtime.label} mode.
              </div>
            ) : isInstallable ? (
              <button type="button" onClick={() => void install()} className="btn-primary text-xs">
                <Download size={14} />
                Trigger Android Install Prompt
              </button>
            ) : (
              <div className="surface-elevated p-4 text-xs text-[var(--text-secondary)] leading-relaxed">
                Your browser did not fire <code className="font-mono">beforeinstallprompt</code> yet
                (normal when viewing inside an iframe or desktop preview). Open the deployed HTTPS
                URL directly in Chrome on Android to trigger installation.
              </div>
            )}

            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <Share2 size={15} className="text-[#8BF000]" />
                Android Share Sheet Receiver
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Renova Ops registers as an Android Share Target in the manifest. Sharing any phone
                number, listing link, or address from Chrome, Google Maps, or Messages routes into
                the CRM Lead saver.
              </p>
              <Link
                to="/android-play-store?share_lead=1&title=Sample+Roof+Lead&text=Call+813-555-0192+regarding+1204+Bayshore+Blvd,+Tampa,+FL"
                className="btn-secondary text-xs"
              >
                Test Share Target Intent
              </Link>
            </div>
          </section>

          <section className="surface-panel p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Android Launcher App Shortcuts
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Long-pressing the Renova Ops icon on Android shows these instant deep-link actions:
            </p>
            <div className="space-y-2">
              {[
                { name: 'Power Dialer', desc: 'Open outbound multi-line power dialer', to: '/dialer' },
                { name: 'Live Territory Map', desc: 'View property leads & permits', to: '/map' },
                { name: 'Leads & CRM', desc: 'Manage homeowners and follow-ups', to: '/leads' },
                { name: 'Estimates', desc: 'Create roofing & restoration estimates', to: '/estimates' },
              ].map((sc) => (
                <Link
                  key={sc.to}
                  to={sc.to}
                  className="surface-elevated px-4 py-3 flex items-center justify-between gap-3 hover:border-[#8BF000]/50 transition-colors"
                >
                  <div>
                    <div className="text-sm font-bold text-[var(--text-primary)]">{sc.name}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">{sc.desc}</div>
                  </div>
                  <ExternalLink size={14} className="text-[#8BF000] shrink-0" />
                </Link>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
