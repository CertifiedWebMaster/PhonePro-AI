import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAssetLinksJson,
  buildTwaManifest,
  DEFAULT_ANDROID_CONFIG,
  detectAndroidRuntime,
  isValidAndroidPackageName,
  normalizeSha256Fingerprint,
  parseFingerprintList,
  parseSharedLeadParams,
  validatePlayStoreListing,
} from './androidPlayStore';

const SAMPLE_FP_HEX = '0123456789abcdef'.repeat(4);
const SAMPLE_FP_COLON =
  '01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF';

test('validates Android package names according to Play Store rules', () => {
  assert.equal(isValidAndroidPackageName('com.renova.operations'), true);
  assert.equal(isValidAndroidPackageName('com.my_company.app2'), true);
  assert.equal(isValidAndroidPackageName('Renova.App'), false);
  assert.equal(isValidAndroidPackageName('com'), false);
  assert.equal(isValidAndroidPackageName('123.renova.app'), false);
  assert.equal(isValidAndroidPackageName('com.renova-ops.app'), false);
});

test('normalizes SHA-256 certificate fingerprints into colon-separated uppercase', () => {
  assert.equal(normalizeSha256Fingerprint(SAMPLE_FP_HEX), SAMPLE_FP_COLON);
  assert.equal(normalizeSha256Fingerprint(SAMPLE_FP_COLON.toLowerCase()), SAMPLE_FP_COLON);
  assert.equal(normalizeSha256Fingerprint('AA:BB:CC'), null);
  assert.equal(normalizeSha256Fingerprint('Z'.repeat(64)), null);
});

test('parseFingerprintList deduplicates valid fingerprints and separates invalid ones', () => {
  const parsed = parseFingerprintList(`${SAMPLE_FP_HEX}\n${SAMPLE_FP_COLON}\nbad-fp`);
  assert.deepEqual(parsed.valid, [SAMPLE_FP_COLON]);
  assert.deepEqual(parsed.invalid, ['bad-fp']);
});

test('buildAssetLinksJson emits empty array until package name and fingerprint are valid', () => {
  assert.deepEqual(
    buildAssetLinksJson({ packageName: 'com.renova.operations', sha256Fingerprints: [] }),
    []
  );
  assert.deepEqual(
    buildAssetLinksJson({ packageName: 'Invalid', sha256Fingerprints: [SAMPLE_FP_COLON] }),
    []
  );

  const statements = buildAssetLinksJson({
    packageName: 'com.renova.operations',
    sha256Fingerprints: [SAMPLE_FP_HEX],
  });
  assert.equal(statements.length, 1);
  assert.deepEqual(statements[0].relation, ['delegate_permission/common.handle_all_urls']);
  assert.equal(statements[0].target.namespace, 'android_app');
  assert.equal(statements[0].target.package_name, 'com.renova.operations');
  assert.deepEqual(statements[0].target.sha256_cert_fingerprints, [SAMPLE_FP_COLON]);
});

test('buildTwaManifest outputs valid Bubblewrap configuration with origin URLs', () => {
  const manifest = buildTwaManifest(
    {
      ...DEFAULT_ANDROID_CONFIG,
      sha256Fingerprints: [SAMPLE_FP_COLON],
    },
    'https://renovaops.app/'
  );
  assert.equal(manifest.packageId, 'com.renova.operations');
  assert.equal(manifest.host, 'renovaops.app');
  assert.equal(manifest.webManifestUrl, 'https://renovaops.app/manifest.webmanifest');
  assert.equal(manifest.iconUrl, 'https://renovaops.app/pwa-512x512.png');
  assert.equal(manifest.maskableIconUrl, 'https://renovaops.app/pwa-maskable-512x512.png');
  assert.equal(manifest.shortcuts.length, 4);
  assert.equal(manifest.fingerprints[0].value, SAMPLE_FP_COLON);
});

test('validatePlayStoreListing enforces Google Play length limits', () => {
  const ok = validatePlayStoreListing({
    title: DEFAULT_ANDROID_CONFIG.listingTitle,
    shortDescription: DEFAULT_ANDROID_CONFIG.listingShortDescription,
    fullDescription: DEFAULT_ANDROID_CONFIG.listingFullDescription,
    shortName: DEFAULT_ANDROID_CONFIG.shortName,
  });
  assert.equal(ok.allValid, true);

  const bad = validatePlayStoreListing({
    title: 'A'.repeat(35),
    shortDescription: 'B'.repeat(85),
    fullDescription: 'Too short',
    shortName: 'NameTooLongForHome',
  });
  assert.equal(bad.titleValid, false);
  assert.equal(bad.shortDescValid, false);
  assert.equal(bad.fullDescValid, false);
  assert.equal(bad.shortNameValid, false);
  assert.equal(bad.allValid, false);
});

test('parseSharedLeadParams extracts address, phone, and url from Android share intent', () => {
  const parsed = parseSharedLeadParams(
    '?share_lead=1&title=Maria+Lopez&text=Call+813-555-0142+about+1204+Bayshore+Blvd,+Tampa,+FL&url=https%3A%2F%2Fexample.com%2Flisting'
  );
  assert.ok(parsed);
  assert.equal(parsed.name, 'Maria Lopez');
  assert.equal(parsed.phone, '813-555-0142');
  assert.match(parsed.address, /1204 Bayshore Blvd/);
  assert.equal(parsed.sourceUrl, 'https://example.com/listing');
  assert.equal(parseSharedLeadParams(''), null);
});

test('detectAndroidRuntime distinguishes TWA, standalone PWA, and browser', () => {
  assert.equal(
    detectAndroidRuntime({
      displayModeStandalone: true,
      iosStandalone: false,
      referrer: 'android-app://com.renova.operations',
      userAgent: 'Mozilla/5.0 Android',
    }).mode,
    'twa'
  );
  assert.equal(
    detectAndroidRuntime({
      displayModeStandalone: true,
      iosStandalone: false,
      referrer: '',
      userAgent: 'Mozilla/5.0 Android',
    }).mode,
    'standalone'
  );
  assert.equal(
    detectAndroidRuntime({
      displayModeStandalone: false,
      iosStandalone: false,
      referrer: '',
      userAgent: 'Mozilla/5.0 Android',
    }).mode,
    'browser'
  );
});
