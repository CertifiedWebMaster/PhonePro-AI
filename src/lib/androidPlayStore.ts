export type TwaFallbackType = 'customtabs' | 'webview';
export type TwaOrientation = 'portrait-primary' | 'portrait' | 'landscape' | 'default';

export interface AndroidPlayStoreConfig {
  packageName: string;
  appName: string;
  shortName: string;
  versionName: string;
  versionCode: number;
  sha256Fingerprints: string[];
  themeColor: string;
  backgroundColor: string;
  navigationColor: string;
  orientation: TwaOrientation;
  fallbackType: TwaFallbackType;
  enableNotifications: boolean;
  privacyPolicyPath: string;
  deleteAccountPath: string;
  supportEmail: string;
  listingTitle: string;
  listingShortDescription: string;
  listingFullDescription: string;
  updatedAt?: string;
}

export const DEFAULT_ANDROID_CONFIG: AndroidPlayStoreConfig = {
  packageName: 'com.renova.operations',
  appName: 'Renova — Restoration & Roofing Operations',
  shortName: 'Renova Ops',
  versionName: '1.0.0',
  versionCode: 1,
  sha256Fingerprints: [],
  themeColor: '#060708',
  backgroundColor: '#060708',
  navigationColor: '#060708',
  orientation: 'portrait-primary',
  fallbackType: 'customtabs',
  enableNotifications: true,
  privacyPolicyPath: '/privacy-policy',
  deleteAccountPath: '/delete-account',
  supportEmail: 'support@renovaops.app',
  listingTitle: 'Renova Ops: Roofing & CRM',
  listingShortDescription:
    'Power dialer, live territory maps, permits, estimates & field crew ops.',
  listingFullDescription:
    'Renova Ops brings your entire Restoration & Roofing operation to Android.\n\n' +
    'KEY FEATURES\n' +
    '• Multi-Line Power Dialer: Call queues, live qualification scripts, AI talking points, and call outcome logging.\n' +
    '• Live Territory Map: View homeowner leads, roof dossiers, and county re-roof permits on satellite maps.\n' +
    '• Estimates & Field Jobs: Build trade-specific estimates, track deposits, schedule crews, and calculate rep commissions.\n' +
    '• AI Business Intelligence: Ask Jarvis for daily reports, lead prioritization, and follow-up recommendations.\n' +
    '• Offline Shell & Quick Shortcuts: Jump straight to the Dialer, Map, Leads, or Estimates from your Android launcher.\n\n' +
    'Built for field teams across Roofing, Solar, HVAC, Plumbing, Electrical, Restoration, and Contracting.',
};

const PACKAGE_NAME_RE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidAndroidPackageName(raw: string): boolean {
  const value = raw.trim();
  if (!value || value.length > 150) return false;
  return PACKAGE_NAME_RE.test(value);
}

/**
 * Accepts SHA-256 fingerprint as either colon-separated hex pairs
 * ("AA:BB:...") or 64 contiguous hex characters, and returns canonical
 * uppercase colon-separated form. Returns null if invalid.
 */
export function normalizeSha256Fingerprint(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/[:\s-]/g, '').toUpperCase();
  if (!/^[0-9A-F]{64}$/.test(cleaned)) return null;
  const pairs: string[] = [];
  for (let i = 0; i < 64; i += 2) {
    pairs.push(cleaned.slice(i, i + 2));
  }
  return pairs.join(':');
}

export function parseFingerprintList(raw: string): {
  valid: string[];
  invalid: string[];
} {
  const parts = raw
    .split(/[\n,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const valid: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const normalized = normalizeSha256Fingerprint(part);
    if (!normalized) {
      invalid.push(part);
    } else if (!seen.has(normalized)) {
      seen.add(normalized);
      valid.push(normalized);
    }
  }
  return { valid, invalid };
}

export interface AssetLinkStatement {
  relation: string[];
  target: {
    namespace: 'android_app';
    package_name: string;
    sha256_cert_fingerprints: string[];
  };
}

export function buildAssetLinksJson(
  config: Pick<AndroidPlayStoreConfig, 'packageName' | 'sha256Fingerprints'>
): AssetLinkStatement[] {
  const pkg = config.packageName.trim();
  const fingerprints = config.sha256Fingerprints
    .map((fp) => normalizeSha256Fingerprint(fp))
    .filter((fp): fp is string => Boolean(fp));

  if (!isValidAndroidPackageName(pkg) || fingerprints.length === 0) {
    return [];
  }

  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: pkg,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];
}

export interface TwaManifestOutput {
  packageId: string;
  host: string;
  name: string;
  launcherName: string;
  display: 'standalone';
  themeColor: string;
  themeColorDark: string;
  navigationColor: string;
  navigationColorDark: string;
  navigationDividerColor: string;
  navigationDividerColorDark: string;
  backgroundColor: string;
  enableNotifications: boolean;
  startUrl: string;
  iconUrl: string;
  maskableIconUrl: string;
  splashScreenFadeOutDuration: number;
  signingKey: {
    path: string;
    alias: string;
  };
  appVersionName: string;
  appVersionCode: number;
  shortcuts: Array<{
    name: string;
    shortName: string;
    url: string;
    chosenIconUrl: string;
  }>;
  generatorApp: string;
  webManifestUrl: string;
  fallbackType: TwaFallbackType;
  features: Record<string, unknown>;
  alphaDependencies: { enabled: boolean };
  enableSiteSettingsShortcut: boolean;
  isChromeOSOnly: boolean;
  isMetaQuest: boolean;
  orientation: TwaOrientation;
  fingerprints: Array<{ name: string; value: string }>;
}

export function buildTwaManifest(
  config: AndroidPlayStoreConfig,
  origin: string
): TwaManifestOutput {
  const cleanOrigin = origin.replace(/\/+$/, '');
  let host = 'example.com';
  try {
    host = new URL(cleanOrigin).host;
  } catch {
    host = cleanOrigin.replace(/^https?:\/\//, '');
  }

  const theme = HEX_COLOR_RE.test(config.themeColor) ? config.themeColor : '#060708';
  const bg = HEX_COLOR_RE.test(config.backgroundColor) ? config.backgroundColor : '#060708';
  const nav = HEX_COLOR_RE.test(config.navigationColor) ? config.navigationColor : '#060708';
  const shortName = config.shortName.trim().slice(0, 12) || 'Renova Ops';
  const fingerprints = config.sha256Fingerprints
    .map((fp, i) => {
      const normalized = normalizeSha256Fingerprint(fp);
      return normalized ? { name: `play-signing-${i + 1}`, value: normalized } : null;
    })
    .filter((x): x is { name: string; value: string } => Boolean(x));

  return {
    packageId: config.packageName.trim() || DEFAULT_ANDROID_CONFIG.packageName,
    host,
    name: config.appName.trim() || DEFAULT_ANDROID_CONFIG.appName,
    launcherName: shortName,
    display: 'standalone',
    themeColor: theme,
    themeColorDark: theme,
    navigationColor: nav,
    navigationColorDark: nav,
    navigationDividerColor: nav,
    navigationDividerColorDark: nav,
    backgroundColor: bg,
    enableNotifications: Boolean(config.enableNotifications),
    startUrl: '/?source=android_twa',
    iconUrl: `${cleanOrigin}/pwa-512x512.png`,
    maskableIconUrl: `${cleanOrigin}/pwa-maskable-512x512.png`,
    splashScreenFadeOutDuration: 300,
    signingKey: {
      path: './android.keystore',
      alias: 'renova-release',
    },
    appVersionName: config.versionName.trim() || '1.0.0',
    appVersionCode: Math.max(1, Math.floor(Number(config.versionCode) || 1)),
    shortcuts: [
      {
        name: 'Power Dialer',
        shortName: 'Dialer',
        url: `${cleanOrigin}/dialer?source=shortcut`,
        chosenIconUrl: `${cleanOrigin}/pwa-192x192.png`,
      },
      {
        name: 'Live Territory Map',
        shortName: 'Live Map',
        url: `${cleanOrigin}/map?source=shortcut`,
        chosenIconUrl: `${cleanOrigin}/pwa-192x192.png`,
      },
      {
        name: 'Leads & CRM',
        shortName: 'Leads',
        url: `${cleanOrigin}/leads?source=shortcut`,
        chosenIconUrl: `${cleanOrigin}/pwa-192x192.png`,
      },
      {
        name: 'Estimates',
        shortName: 'Estimates',
        url: `${cleanOrigin}/estimates?source=shortcut`,
        chosenIconUrl: `${cleanOrigin}/pwa-192x192.png`,
      },
    ],
    generatorApp: 'bubblewrap-cli',
    webManifestUrl: `${cleanOrigin}/manifest.webmanifest`,
    fallbackType: config.fallbackType === 'webview' ? 'webview' : 'customtabs',
    features: {
      locationDelegation: { enabled: true },
    },
    alphaDependencies: { enabled: false },
    enableSiteSettingsShortcut: true,
    isChromeOSOnly: false,
    isMetaQuest: false,
    orientation: config.orientation || 'portrait-primary',
    fingerprints,
  };
}

export interface ListingValidation {
  titleValid: boolean;
  titleLen: number;
  titleMax: number;
  shortDescValid: boolean;
  shortDescLen: number;
  shortDescMax: number;
  fullDescValid: boolean;
  fullDescLen: number;
  fullDescMax: number;
  shortNameValid: boolean;
  shortNameLen: number;
  shortNameMax: number;
  allValid: boolean;
}

export function validatePlayStoreListing(input: {
  title: string;
  shortDescription: string;
  fullDescription: string;
  shortName: string;
}): ListingValidation {
  const titleLen = input.title.trim().length;
  const shortDescLen = input.shortDescription.trim().length;
  const fullDescLen = input.fullDescription.trim().length;
  const shortNameLen = input.shortName.trim().length;

  const titleValid = titleLen >= 1 && titleLen <= 30;
  const shortDescValid = shortDescLen >= 1 && shortDescLen <= 80;
  const fullDescValid = fullDescLen >= 20 && fullDescLen <= 4000;
  const shortNameValid = shortNameLen >= 1 && shortNameLen <= 12;

  return {
    titleValid,
    titleLen,
    titleMax: 30,
    shortDescValid,
    shortDescLen,
    shortDescMax: 80,
    fullDescValid,
    fullDescLen,
    fullDescMax: 4000,
    shortNameValid,
    shortNameLen,
    shortNameMax: 12,
    allValid: titleValid && shortDescValid && fullDescValid && shortNameValid,
  };
}

export interface SharedLeadDraft {
  name: string;
  address: string;
  phone: string;
  notes: string;
  sourceUrl: string;
}

/**
 * Parses incoming Android Web Share Target URL parameters
 * (/?share_lead=1&title=...&text=...&url=...) into a clean lead draft.
 */
export function parseSharedLeadParams(search: string): SharedLeadDraft | null {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const flag = params.get('share_lead');
  const title = (params.get('title') || '').trim();
  const text = (params.get('text') || '').trim();
  const url = (params.get('url') || '').trim();

  if (flag !== '1' && !title && !text && !url) return null;

  const combined = [title, text].filter(Boolean).join('\n');
  const phoneMatch = combined.match(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/);
  const addressMatch = combined.match(
    /\b\d{1,5}\s+[A-Za-z0-9.\s]+(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Ct|Court|Way|Pkwy|Parkway|Cir|Circle|Pl|Place)\b[^\n]*/i
  );

  return {
    name: title.slice(0, 120) || 'Shared Android Lead',
    address: addressMatch ? addressMatch[0].trim().slice(0, 200) : '',
    phone: phoneMatch ? phoneMatch[0].trim() : '',
    notes: [text, url].filter(Boolean).join('\n').slice(0, 1000),
    sourceUrl: url.startsWith('http://') || url.startsWith('https://') ? url : '',
  };
}

export interface DataSafetyItem {
  category: string;
  dataType: string;
  collected: boolean;
  shared: boolean;
  purpose: string;
  encryptedInTransit: boolean;
  optional: boolean;
}

export const PLAY_STORE_DATA_SAFETY: DataSafetyItem[] = [
  {
    category: 'Personal info',
    dataType: 'Name & Email address',
    collected: true,
    shared: false,
    purpose: 'App functionality, Account management (Google Sign-In)',
    encryptedInTransit: true,
    optional: false,
  },
  {
    category: 'Personal info',
    dataType: 'Phone number (CRM leads & caller IDs)',
    collected: true,
    shared: false,
    purpose: 'App functionality, Outbound customer calling & SMS',
    encryptedInTransit: true,
    optional: true,
  },
  {
    category: 'Audio',
    dataType: 'Microphone voice audio',
    collected: true,
    shared: true,
    purpose: 'App functionality (real-time VoIP outbound calls via Twilio when enabled)',
    encryptedInTransit: true,
    optional: true,
  },
  {
    category: 'Location',
    dataType: 'Approximate & precise location',
    collected: true,
    shared: false,
    purpose: 'App functionality (Live Map "My location" centering & territory routing)',
    encryptedInTransit: true,
    optional: true,
  },
  {
    category: 'App activity',
    dataType: 'CRM records, estimates & call logs',
    collected: true,
    shared: false,
    purpose: 'App functionality & business analytics',
    encryptedInTransit: true,
    optional: false,
  },
];

export interface RuntimeInstallInfo {
  mode: 'twa' | 'standalone' | 'browser';
  label: string;
}

export function detectAndroidRuntime(input: {
  displayModeStandalone: boolean;
  iosStandalone: boolean;
  referrer: string;
  userAgent: string;
}): RuntimeInstallInfo {
  if (input.referrer.startsWith('android-app://')) {
    return { mode: 'twa', label: 'Google Play TWA App' };
  }
  if (input.displayModeStandalone || input.iosStandalone) {
    return { mode: 'standalone', label: 'Installed Standalone App' };
  }
  const isAndroid = /android/i.test(input.userAgent);
  return {
    mode: 'browser',
    label: isAndroid ? 'Android Browser' : 'Web Browser',
  };
}
