import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type PhoneCallType = 'voice' | 'audio' | 'text';
export type PhoneDeliveryMode = 'twilio_live' | 'simulated';
export type BulkBatchStatus = 'processing' | 'completed';

export interface PhoneAudioMessage {
  id: string;
  label: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdBy: string;
  createdAt: string;
}

export interface PhoneCdr {
  id: string;
  bulkBatchId: string | null;
  dialedNumber: string;
  callerId: string;
  callType: PhoneCallType;
  callTypeLabel: 'Phone Call (TTS)' | 'Phone Call (Audio)' | 'Text Message';
  message: string;
  audioMessageId: string | null;
  successful: boolean;
  failureReason: string;
  providerSid: string;
  providerStatus: string;
  mode: PhoneDeliveryMode;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface PhoneBulkBatch {
  id: string;
  name: string;
  fileName: string;
  callType: PhoneCallType;
  callerId: string;
  message: string;
  audioMessageId: string | null;
  status: BulkBatchStatus;
  mode: PhoneDeliveryMode;
  totalCount: number;
  processedCount: number;
  successCount: number;
  failureCount: number;
  lastVerifiedAt: string | null;
  lastMatchCount: number | null;
  lastLogFiles: string[];
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface LogVerificationRow {
  cdrId: string;
  dialedNumber: string;
  tenDigit: string;
  callerId: string;
  callTypeLabel: string;
  message: string;
  successful: boolean;
  failureReason: string;
  matched: boolean;
  matchingLogFile: string;
}

export interface LogVerificationReport {
  batchId: string;
  batchName: string;
  verifiedAt: string;
  totalCdrs: number;
  matchedCount: number;
  unmatchedCount: number;
  matchRatePct: number;
  logFiles: string[];
  rows: LogVerificationRow[];
}

interface PersistedPhoneState {
  cdrs: PhoneCdr[];
  batches: PhoneBulkBatch[];
  audioMessages: PhoneAudioMessage[];
}

const DATA_DIR = path.resolve(__dirname, 'data', 'phone-system');
const AUDIO_DIR = path.resolve(DATA_DIR, 'audio');
const STATE_FILE = path.resolve(DATA_DIR, 'state.json');

const TWIML_SIGNING_SECRET =
  process.env.TWILIO_AUTH_TOKEN || crypto.randomBytes(32).toString('hex');

const AUDIO_EXT_BY_MIME: Record<string, string> = {
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/wave': '.wav',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
};

const AUDIO_MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
};

export const MAX_AUDIO_BYTES = 3 * 1024 * 1024; // 3 MB
export const MAX_BULK_NUMBERS = 500;
export const DEFAULT_SIMULATED_CALLER_IDS = ['+18135550194', '+14075550148', '+13055550127'];

export function ensurePhoneStorage(): void {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
}

export function loadPhoneState(): PersistedPhoneState {
  ensurePhoneStorage();
  try {
    if (!fs.existsSync(STATE_FILE)) {
      return { cdrs: [], batches: [], audioMessages: [] };
    }
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedPhoneState>;
    return {
      cdrs: Array.isArray(parsed.cdrs) ? parsed.cdrs : [],
      batches: Array.isArray(parsed.batches) ? parsed.batches : [],
      audioMessages: Array.isArray(parsed.audioMessages) ? parsed.audioMessages : [],
    };
  } catch {
    return { cdrs: [], batches: [], audioMessages: [] };
  }
}

export function savePhoneState(state: PersistedPhoneState): void {
  ensurePhoneStorage();
  const trimmed: PersistedPhoneState = {
    cdrs: state.cdrs.slice(0, 2000),
    batches: state.batches.slice(0, 200),
    audioMessages: state.audioMessages.slice(0, 100),
  };
  fs.writeFileSync(STATE_FILE, JSON.stringify(trimmed, null, 2), 'utf8');
}

export function makePhoneId(prefix: string): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'ph';
  return `${safePrefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function isSafeAudioId(id: string): boolean {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{6,64}$/.test(id);
}

export function buildSafeAudioFilename(
  id: string,
  mimeType: string,
  originalName: string
): { filename: string; ext: string; normalizedMime: string } | null {
  if (!isSafeAudioId(id)) return null;
  const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase();
  const extFromMime = AUDIO_EXT_BY_MIME[cleanMime];
  const rawExt = path.extname(String(originalName || '')).toLowerCase();
  const ext = extFromMime || (AUDIO_MIME_BY_EXT[rawExt] ? rawExt : '');
  if (!ext || !AUDIO_MIME_BY_EXT[ext]) return null;
  return {
    filename: `${id}${ext}`,
    ext,
    normalizedMime: AUDIO_MIME_BY_EXT[ext],
  };
}

export function resolveSafeAudioPath(fileName: string): string | null {
  const base = path.basename(String(fileName || ''));
  if (!/^[a-zA-Z0-9_-]{6,64}\.(mp3|wav|ogg|m4a)$/.test(base)) return null;
  const resolved = path.resolve(AUDIO_DIR, base);
  if (!resolved.startsWith(AUDIO_DIR + path.sep)) return null;
  return resolved;
}

export function normalizeNorthAmericanE164(
  raw: string
): { ok: true; e164: string; tenDigit: string } | { ok: false; error: string } {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) {
    return { ok: true, e164: `+1${digits}`, tenDigit: digits };
  }
  if (digits.length === 11 && digits.startsWith('1')) {
    const tenDigit = digits.slice(1);
    return { ok: true, e164: `+1${tenDigit}`, tenDigit };
  }
  if (digits.length > 11 && digits.length <= 15 && String(raw || '').trim().startsWith('+')) {
    return { ok: true, e164: `+${digits}`, tenDigit: digits.slice(-10) };
  }
  return {
    ok: false,
    error: `Invalid phone number "${String(raw || '').slice(0, 32)}". Enter a valid 10-digit US/CA number or E.164 number.`,
  };
}

export function parseBulkNumbersCsv(csvText: string): {
  numbers: string[];
  invalidSamples: string[];
  invalidCount: number;
} {
  const rawLines = String(csvText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const numbers: string[] = [];
  const invalidSamples: string[] = [];
  let invalidCount = 0;
  const seen = new Set<string>();

  for (let i = 0; i < rawLines.length; i++) {
    const firstCell = rawLines[i]
      .split(/[,;\t]/)[0]
      .replace(/^["']|["']$/g, '')
      .trim();

    if (!firstCell) continue;
    // Skip common header row on first line
    if (i === 0 && /[a-zA-Z]{2,}/.test(firstCell) && firstCell.replace(/\D/g, '').length < 7) {
      continue;
    }
    const parsed = normalizeNorthAmericanE164(firstCell);
    if (!parsed.ok) {
      invalidCount++;
      if (invalidSamples.length < 5) invalidSamples.push(firstCell.slice(0, 40));
      continue;
    }
    if (!seen.has(parsed.e164)) {
      seen.add(parsed.e164);
      numbers.push(parsed.e164);
      if (numbers.length >= MAX_BULK_NUMBERS) break;
    }
  }

  return { numbers, invalidSamples, invalidCount };
}

export function escapeXml(input: string): string {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function signTwimlMessage(params: { text?: string; audioId?: string }): string {
  const payload = JSON.stringify({
    t: params.text ? String(params.text).slice(0, 1200) : '',
    a: params.audioId && isSafeAudioId(params.audioId) ? params.audioId : '',
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24,
  });
  const b64 = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', TWIML_SIGNING_SECRET)
    .update(b64)
    .digest('base64url');
  return `${b64}.${sig}`;
}

export function verifyTwimlMessageToken(token: string): { text: string; audioId: string } | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [b64, sig] = token.split('.');
  if (!b64 || !sig) return null;
  const expected = crypto
    .createHmac('sha256', TWIML_SIGNING_SECRET)
    .update(b64)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as {
      t?: string;
      a?: string;
      exp?: number;
    };
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      text: typeof parsed.t === 'string' ? parsed.t.slice(0, 1200) : '',
      audioId: typeof parsed.a === 'string' && isSafeAudioId(parsed.a) ? parsed.a : '',
    };
  } catch {
    return null;
  }
}

export function buildMessageTwiml(params: { text?: string; audioUrl?: string }): string {
  if (params.audioUrl && /^https?:\/\/[a-zA-Z0-9.:-]+(\/api\/phone\/audio-file\/[a-zA-Z0-9_-]+)$/.test(params.audioUrl)) {
    return `<?xml version="1.0" encoding="UTF-8"?><Response><Play>${escapeXml(params.audioUrl)}</Play></Response>`;
  }
  const safeText = escapeXml(
    (params.text || 'Hello, this is a call from Renova Restoration and Roofing.').slice(0, 1200)
  );
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Say voice="alice">${safeText}</Say></Response>`;
}

export function matchCdrsAgainstGatewayLogs(
  batchId: string,
  batchName: string,
  cdrs: PhoneCdr[],
  logs: Array<{ fileName: string; content: string }>
): LogVerificationReport {
  // Normalize each log file content to digits-only alongside raw text for fast, safe matching
  const indexedLogs = logs.map((l) => ({
    fileName: String(l.fileName || 'gateway.log').slice(0, 160),
    raw: String(l.content || ''),
    digitsOnly: String(l.content || '').replace(/\D+/g, ''),
  }));

  const rows: LogVerificationRow[] = cdrs.map((cdr) => {
    const digits = cdr.dialedNumber.replace(/\D/g, '');
    const tenDigit = digits.length >= 10 ? digits.slice(-10) : digits;

    let matchingLogFile = '';
    if (tenDigit.length >= 7) {
      for (const log of indexedLogs) {
        if (log.raw.includes(tenDigit) || log.digitsOnly.includes(tenDigit)) {
          matchingLogFile = log.fileName;
          break;
        }
      }
    }

    return {
      cdrId: cdr.id,
      dialedNumber: cdr.dialedNumber,
      tenDigit,
      callerId: cdr.callerId,
      callTypeLabel: cdr.callTypeLabel,
      message: cdr.message,
      successful: cdr.successful,
      failureReason: cdr.failureReason,
      matched: Boolean(matchingLogFile),
      matchingLogFile,
    };
  });

  const matchedCount = rows.filter((r) => r.matched).length;
  const totalCdrs = rows.length;
  const unmatchedCount = totalCdrs - matchedCount;
  const matchRatePct = totalCdrs > 0 ? Math.round((matchedCount / totalCdrs) * 1000) / 10 : 0;

  return {
    batchId,
    batchName,
    verifiedAt: new Date().toISOString(),
    totalCdrs,
    matchedCount,
    unmatchedCount,
    matchRatePct,
    logFiles: indexedLogs.map((l) => l.fileName),
    rows,
  };
}

function csvCell(value: unknown): string {
  const s = String(value ?? '');
  // Neutralize spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function generateVerificationCsv(report: LogVerificationReport): string {
  const header = [
    'Dialed Number',
    'Caller Id',
    'Call Type',
    'Message',
    'Successful',
    'Fail Reason',
    'Gateway Matched',
    'Matching Log File',
  ];
  const lines = [header.map(csvCell).join(',')];
  for (const row of report.rows) {
    lines.push(
      [
        row.dialedNumber,
        row.callerId,
        row.callTypeLabel,
        row.message,
        row.successful ? 'Yes' : 'No',
        row.failureReason,
        row.matched ? 'Confirmed' : 'Missing',
        row.matchingLogFile,
      ]
        .map(csvCell)
        .join(',')
    );
  }
  return lines.join('\r\n');
}

export function getTwilioRestConfig() {
  const sid = process.env.TWILIO_ACCOUNT_SID || '';
  const token = process.env.TWILIO_AUTH_TOKEN || '';
  const defaultCallerId = process.env.TWILIO_CALLER_ID || '';
  return {
    live: Boolean(sid && token),
    sid,
    token,
    defaultCallerId,
  };
}

export function callTypeLabelOf(type: PhoneCallType): PhoneCdr['callTypeLabel'] {
  if (type === 'audio') return 'Phone Call (Audio)';
  if (type === 'text') return 'Text Message';
  return 'Phone Call (TTS)';
}

export async function dispatchTwilioRecord(params: {
  to: string;
  callerId: string;
  callType: PhoneCallType;
  message: string;
  audioMessage: PhoneAudioMessage | null;
  bulkBatchId: string | null;
  baseUrl: string;
  userId: string;
  userName: string;
}): Promise<PhoneCdr> {
  const nowIso = new Date().toISOString();
  const id = makePhoneId('cdr');
  const label = callTypeLabelOf(params.callType);
  const config = getTwilioRestConfig();
  const mode: PhoneDeliveryMode = config.live ? 'twilio_live' : 'simulated';

  const toParsed = normalizeNorthAmericanE164(params.to);
  const fromParsed = normalizeNorthAmericanE164(params.callerId || config.defaultCallerId || DEFAULT_SIMULATED_CALLER_IDS[0]);

  if (!toParsed.ok) {
    return {
      id,
      bulkBatchId: params.bulkBatchId,
      dialedNumber: String(params.to || '').slice(0, 32),
      callerId: fromParsed.ok ? fromParsed.e164 : String(params.callerId || '').slice(0, 32),
      callType: params.callType,
      callTypeLabel: label,
      message: params.audioMessage ? `[Audio] ${params.audioMessage.label}` : params.message.slice(0, 1200),
      audioMessageId: params.audioMessage?.id || null,
      successful: false,
      failureReason: toParsed.error,
      providerSid: '',
      providerStatus: 'invalid',
      mode,
      createdBy: params.userId,
      createdByName: params.userName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  if (!fromParsed.ok) {
    return {
      id,
      bulkBatchId: params.bulkBatchId,
      dialedNumber: toParsed.e164,
      callerId: String(params.callerId || '').slice(0, 32),
      callType: params.callType,
      callTypeLabel: label,
      message: params.audioMessage ? `[Audio] ${params.audioMessage.label}` : params.message.slice(0, 1200),
      audioMessageId: params.audioMessage?.id || null,
      successful: false,
      failureReason: 'A valid verified Caller ID is required.',
      providerSid: '',
      providerStatus: 'invalid',
      mode,
      createdBy: params.userId,
      createdByName: params.userName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  const displayMessage =
    params.callType === 'audio' && params.audioMessage
      ? `[Audio] ${params.audioMessage.label}`
      : params.message.trim().slice(0, 1200);

  if (params.callType === 'audio' && !params.audioMessage) {
    return {
      id,
      bulkBatchId: params.bulkBatchId,
      dialedNumber: toParsed.e164,
      callerId: fromParsed.e164,
      callType: params.callType,
      callTypeLabel: label,
      message: '',
      audioMessageId: null,
      successful: false,
      failureReason: 'Select an uploaded audio message for Audio call mode.',
      providerSid: '',
      providerStatus: 'failed',
      mode,
      createdBy: params.userId,
      createdByName: params.userName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  if ((params.callType === 'voice' || params.callType === 'text') && !displayMessage) {
    return {
      id,
      bulkBatchId: params.bulkBatchId,
      dialedNumber: toParsed.e164,
      callerId: fromParsed.e164,
      callType: params.callType,
      callTypeLabel: label,
      message: '',
      audioMessageId: null,
      successful: false,
      failureReason: 'Enter a message to speak or send via SMS.',
      providerSid: '',
      providerStatus: 'failed',
      mode,
      createdBy: params.userId,
      createdByName: params.userName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  // Simulated fallback when Twilio credentials are not configured in server secrets
  if (!config.live) {
    return {
      id,
      bulkBatchId: params.bulkBatchId,
      dialedNumber: toParsed.e164,
      callerId: fromParsed.e164,
      callType: params.callType,
      callTypeLabel: label,
      message: displayMessage,
      audioMessageId: params.audioMessage?.id || null,
      successful: true,
      failureReason: '',
      providerSid: `SIM_${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
      providerStatus: params.callType === 'text' ? 'simulated_sent' : 'simulated_queued',
      mode: 'simulated',
      createdBy: params.userId,
      createdByName: params.userName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  // Live Twilio REST dispatch
  const authHeader = `Basic ${Buffer.from(`${config.sid}:${config.token}`).toString('base64')}`;
  const baseApi = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.sid)}`;
  const statusCallbackUrl = `${params.baseUrl.replace(/\/$/, '')}/api/twilio/status-callback?cdrId=${encodeURIComponent(id)}`;

  try {
    if (params.callType === 'text') {
      const form = new URLSearchParams({
        To: toParsed.e164,
        From: fromParsed.e164,
        Body: displayMessage,
      });
      if (params.baseUrl.startsWith('https://')) {
        form.set('StatusCallback', statusCallbackUrl);
      }
      const res = await fetch(`${baseApi}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        signal: AbortSignal.timeout(12000),
      });
      const json = (await res.json().catch(() => ({}))) as {
        sid?: string;
        status?: string;
        message?: string;
      };
      if (!res.ok) {
        return {
          id,
          bulkBatchId: params.bulkBatchId,
          dialedNumber: toParsed.e164,
          callerId: fromParsed.e164,
          callType: params.callType,
          callTypeLabel: label,
          message: displayMessage,
          audioMessageId: null,
          successful: false,
          failureReason: json.message || `Twilio SMS error (${res.status})`,
          providerSid: '',
          providerStatus: 'failed',
          mode: 'twilio_live',
          createdBy: params.userId,
          createdByName: params.userName,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      }
      return {
        id,
        bulkBatchId: params.bulkBatchId,
        dialedNumber: toParsed.e164,
        callerId: fromParsed.e164,
        callType: params.callType,
        callTypeLabel: label,
        message: displayMessage,
        audioMessageId: null,
        successful: true,
        failureReason: '',
        providerSid: String(json.sid || ''),
        providerStatus: String(json.status || 'queued'),
        mode: 'twilio_live',
        createdBy: params.userId,
        createdByName: params.userName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    // Voice TTS or Audio Playback via our own signed XML-safe TwiML endpoint
    const twimlToken = signTwimlMessage(
      params.callType === 'audio' && params.audioMessage
        ? { audioId: params.audioMessage.id }
        : { text: displayMessage }
    );
    const twimlUrl = `${params.baseUrl.replace(/\/$/, '')}/api/twilio/message-twiml?t=${encodeURIComponent(twimlToken)}`;

    const form = new URLSearchParams({
      To: toParsed.e164,
      From: fromParsed.e164,
      Url: twimlUrl,
    });
    if (params.baseUrl.startsWith('https://')) {
      form.set('StatusCallback', statusCallbackUrl);
    }

    const res = await fetch(`${baseApi}/Calls.json`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(12000),
    });
    const json = (await res.json().catch(() => ({}))) as {
      sid?: string;
      status?: string;
      message?: string;
    };
    if (!res.ok) {
      return {
        id,
        bulkBatchId: params.bulkBatchId,
        dialedNumber: toParsed.e164,
        callerId: fromParsed.e164,
        callType: params.callType,
        callTypeLabel: label,
        message: displayMessage,
        audioMessageId: params.audioMessage?.id || null,
        successful: false,
        failureReason: json.message || `Twilio Voice error (${res.status})`,
        providerSid: '',
        providerStatus: 'failed',
        mode: 'twilio_live',
        createdBy: params.userId,
        createdByName: params.userName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    return {
      id,
      bulkBatchId: params.bulkBatchId,
      dialedNumber: toParsed.e164,
      callerId: fromParsed.e164,
      callType: params.callType,
      callTypeLabel: label,
      message: displayMessage,
      audioMessageId: params.audioMessage?.id || null,
      successful: true,
      failureReason: '',
      providerSid: String(json.sid || ''),
      providerStatus: String(json.status || 'queued'),
      mode: 'twilio_live',
      createdBy: params.userId,
      createdByName: params.userName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (err) {
    return {
      id,
      bulkBatchId: params.bulkBatchId,
      dialedNumber: toParsed.e164,
      callerId: fromParsed.e164,
      callType: params.callType,
      callTypeLabel: label,
      message: displayMessage,
      audioMessageId: params.audioMessage?.id || null,
      successful: false,
      failureReason: err instanceof Error ? err.message : 'Unable to reach Twilio REST API.',
      providerSid: '',
      providerStatus: 'failed',
      mode: 'twilio_live',
      createdBy: params.userId,
      createdByName: params.userName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }
}

export function saveUploadedAudioFile(params: {
  label: string;
  originalName: string;
  mimeType: string;
  base64Data: string;
  userId: string;
}): { ok: true; audio: PhoneAudioMessage } | { ok: false; error: string } {
  const id = makePhoneId('aud');
  const safe = buildSafeAudioFilename(id, params.mimeType, params.originalName);
  if (!safe) {
    return {
      ok: false,
      error: 'Unsupported audio format. Upload an .mp3, .wav, .ogg, or .m4a file.',
    };
  }

  const stripped = String(params.base64Data || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!stripped) {
    return { ok: false, error: 'Audio file data is empty.' };
  }

  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.length === 0) {
    return { ok: false, error: 'Audio file could not be decoded.' };
  }
  if (buffer.length > MAX_AUDIO_BYTES) {
    return { ok: false, error: 'Audio file exceeds the 3 MB upload limit.' };
  }

  ensurePhoneStorage();
  const dest = resolveSafeAudioPath(safe.filename);
  if (!dest) {
    return { ok: false, error: 'Invalid destination audio path.' };
  }
  fs.writeFileSync(dest, buffer);

  const audio: PhoneAudioMessage = {
    id,
    label: String(params.label || params.originalName || 'Audio Clip').trim().slice(0, 120) || 'Audio Clip',
    fileName: safe.filename,
    originalName: path.basename(String(params.originalName || safe.filename)).slice(0, 160),
    mimeType: safe.normalizedMime,
    sizeBytes: buffer.length,
    createdBy: params.userId,
    createdAt: new Date().toISOString(),
  };

  return { ok: true, audio };
}

export function getAudioDir(): string {
  return AUDIO_DIR;
}
