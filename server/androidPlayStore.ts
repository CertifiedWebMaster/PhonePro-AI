import fs from 'fs';
import path from 'path';
import {
  buildAssetLinksJson,
  buildTwaManifest,
  DEFAULT_ANDROID_CONFIG,
  isValidAndroidPackageName,
  normalizeSha256Fingerprint,
  type AndroidPlayStoreConfig,
  type TwaFallbackType,
  type TwaOrientation,
} from '../src/lib/androidPlayStore.ts';

const CONFIG_PATH = path.resolve(process.cwd(), '.android-play-store-config.json');

function loadFromDisk(): Partial<AndroidPlayStoreConfig> {
  try {
    if (!fs.existsSync(CONFIG_PATH)) return {};
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function seedFromEnv(base: AndroidPlayStoreConfig): AndroidPlayStoreConfig {
  const envPkg = (process.env.ANDROID_PACKAGE_NAME || '').trim();
  const envFps = (process.env.ANDROID_SHA256_FINGERPRINTS || '')
    .split(/[\n,;]+/)
    .map((s) => normalizeSha256Fingerprint(s))
    .filter((s): s is string => Boolean(s));

  return {
    ...base,
    packageName: envPkg && isValidAndroidPackageName(envPkg) ? envPkg : base.packageName,
    sha256Fingerprints: envFps.length > 0 ? envFps : base.sha256Fingerprints,
  };
}

const VALID_ORIENTATIONS: TwaOrientation[] = ['portrait-primary', 'portrait', 'landscape', 'default'];
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

let currentConfig: AndroidPlayStoreConfig = seedFromEnv({
  ...DEFAULT_ANDROID_CONFIG,
  ...loadFromDisk(),
});

export function getAndroidConfig(): AndroidPlayStoreConfig {
  return { ...currentConfig, sha256Fingerprints: [...currentConfig.sha256Fingerprints] };
}

export function sanitizeAndroidConfigPatch(
  raw: Record<string, unknown>
): { ok: true; next: AndroidPlayStoreConfig } | { ok: false; error: string } {
  const next: AndroidPlayStoreConfig = getAndroidConfig();

  if (raw.packageName !== undefined) {
    const pkg = String(raw.packageName).trim();
    if (!isValidAndroidPackageName(pkg)) {
      return {
        ok: false,
        error: 'Package name must be lowercase reverse-DNS format (e.g. com.renova.operations).',
      };
    }
    next.packageName = pkg;
  }

  if (raw.appName !== undefined) {
    const name = String(raw.appName).trim().slice(0, 80);
    if (!name) return { ok: false, error: 'App name cannot be empty.' };
    next.appName = name;
  }

  if (raw.shortName !== undefined) {
    const shortName = String(raw.shortName).trim().slice(0, 12);
    if (!shortName) return { ok: false, error: 'Short launcher name cannot be empty.' };
    next.shortName = shortName;
  }

  if (raw.versionName !== undefined) {
    const ver = String(raw.versionName).trim().slice(0, 24);
    if (!/^[0-9]+(\.[0-9]+){0,3}$/.test(ver)) {
      return { ok: false, error: 'Version name must look like 1.0.0.' };
    }
    next.versionName = ver;
  }

  if (raw.versionCode !== undefined) {
    const code = Math.floor(Number(raw.versionCode));
    if (!Number.isFinite(code) || code < 1 || code > 2100000000) {
      return { ok: false, error: 'Version code must be a positive integer.' };
    }
    next.versionCode = code;
  }

  if (raw.sha256Fingerprints !== undefined) {
    if (!Array.isArray(raw.sha256Fingerprints)) {
      return { ok: false, error: 'sha256Fingerprints must be an array.' };
    }
    const normalized: string[] = [];
    const seen = new Set<string>();
    for (const item of raw.sha256Fingerprints) {
      const fp = normalizeSha256Fingerprint(String(item || ''));
      if (!fp) {
        return {
          ok: false,
          error: `Invalid SHA-256 fingerprint: "${String(item || '').slice(0, 32)}". Expected 64 hex characters.`,
        };
      }
      if (!seen.has(fp)) {
        seen.add(fp);
        normalized.push(fp);
      }
    }
    next.sha256Fingerprints = normalized;
  }

  if (raw.themeColor !== undefined && HEX_COLOR_RE.test(String(raw.themeColor))) {
    next.themeColor = String(raw.themeColor);
  }
  if (raw.backgroundColor !== undefined && HEX_COLOR_RE.test(String(raw.backgroundColor))) {
    next.backgroundColor = String(raw.backgroundColor);
  }
  if (raw.navigationColor !== undefined && HEX_COLOR_RE.test(String(raw.navigationColor))) {
    next.navigationColor = String(raw.navigationColor);
  }
  if (raw.orientation !== undefined) {
    const ori = String(raw.orientation) as TwaOrientation;
    if (VALID_ORIENTATIONS.includes(ori)) next.orientation = ori;
  }
  if (raw.fallbackType !== undefined) {
    const fb = String(raw.fallbackType) as TwaFallbackType;
    if (fb === 'customtabs' || fb === 'webview') next.fallbackType = fb;
  }
  if (typeof raw.enableNotifications === 'boolean') {
    next.enableNotifications = raw.enableNotifications;
  }
  if (raw.supportEmail !== undefined) {
    next.supportEmail = String(raw.supportEmail).trim().slice(0, 120);
  }
  if (raw.listingTitle !== undefined) {
    next.listingTitle = String(raw.listingTitle).trim().slice(0, 60);
  }
  if (raw.listingShortDescription !== undefined) {
    next.listingShortDescription = String(raw.listingShortDescription).trim().slice(0, 120);
  }
  if (raw.listingFullDescription !== undefined) {
    next.listingFullDescription = String(raw.listingFullDescription).trim().slice(0, 4200);
  }

  next.updatedAt = new Date().toISOString();
  return { ok: true, next };
}

export function saveAndroidConfig(next: AndroidPlayStoreConfig): AndroidPlayStoreConfig {
  currentConfig = { ...next, sha256Fingerprints: [...next.sha256Fingerprints] };
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(currentConfig, null, 2), 'utf8');
  } catch {
    // keep in-memory config if filesystem is read-only
  }
  return getAndroidConfig();
}

export function getAssetLinksResponse() {
  return buildAssetLinksJson(currentConfig);
}

export function getTwaManifestResponse(origin: string) {
  return buildTwaManifest(currentConfig, origin);
}

export function getAndroidAssetStatus() {
  const pubDir = path.resolve(process.cwd(), 'public');
  const distDir = path.resolve(process.cwd(), 'dist');
  const check = (name: string) =>
    fs.existsSync(path.join(pubDir, name)) || fs.existsSync(path.join(distDir, name));

  const assetLinks = buildAssetLinksJson(currentConfig);
  return {
    config: getAndroidConfig(),
    checks: {
      manifest: check('manifest.webmanifest'),
      serviceWorker: check('sw.js'),
      offlinePage: check('offline.html'),
      icon192: check('pwa-192x192.png'),
      icon512: check('pwa-512x512.png'),
      iconMaskable: check('pwa-maskable-512x512.png'),
      appleTouchIcon: check('apple-touch-icon.png'),
      featureGraphic: check('play-store-feature.png'),
      assetLinksConfigured: assetLinks.length > 0,
    },
    assetLinksCount: assetLinks.length,
  };
}
