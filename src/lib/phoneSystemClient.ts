export type PhoneCallType = 'voice' | 'audio' | 'text';
export type PhoneDeliveryMode = 'twilio_live' | 'simulated';

export interface PhoneAudioMessage {
  id: string;
  label: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdBy: string;
  createdAt: string;
  previewDataUrl?: string;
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
  status: 'processing' | 'completed';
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

export interface PhoneSystemStatus {
  configured: boolean;
  mode: PhoneDeliveryMode;
  defaultCallerId: string;
  callerIds: string[];
  totals: {
    cdrs: number;
    batches: number;
    audioMessages: number;
  };
  webhookUrls: {
    voice: string;
    messageTwiml: string;
    statusCallback: string;
  };
}

export const DEFAULT_CALLER_IDS = ['+18135550194', '+14075550148', '+13055550127'];
const GUEST_PHONE_STORAGE_KEY = 'renova_phone_guest_v1';

export interface GuestPhoneStore {
  batches: PhoneBulkBatch[];
  cdrs: PhoneCdr[];
  audioMessages: PhoneAudioMessage[];
}

export function normalizePhoneE164Client(raw: string): string | null {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+1${digits.slice(1)}`;
  if (digits.length > 11 && digits.length <= 15 && raw.trim().startsWith('+')) return `+${digits}`;
  return null;
}

export function parseBulkPreview(csvText: string): {
  validNumbers: string[];
  invalidCount: number;
} {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const validNumbers: string[] = [];
  let invalidCount = 0;
  const seen = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const first = lines[i].split(/[,;\t]/)[0].replace(/^["']|["']$/g, '').trim();
    if (!first) continue;
    if (i === 0 && /[a-zA-Z]{2,}/.test(first) && first.replace(/\D/g, '').length < 7) continue;
    const norm = normalizePhoneE164Client(first);
    if (!norm) {
      invalidCount++;
      continue;
    }
    if (!seen.has(norm)) {
      seen.add(norm);
      validNumbers.push(norm);
    }
  }
  return { validNumbers, invalidCount };
}

export function callTypeLabelClient(t: PhoneCallType): PhoneCdr['callTypeLabel'] {
  if (t === 'audio') return 'Phone Call (Audio)';
  if (t === 'text') return 'Text Message';
  return 'Phone Call (TTS)';
}

function safeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildCdrsCsv(cdrs: PhoneCdr[]): string {
  const header = [
    'Timestamp',
    'Dialed Number',
    'Caller Id',
    'Call Type',
    'Message',
    'Successful',
    'Provider Status',
    'Mode',
    'Failure Reason',
    'Batch Id',
  ];
  const rows = cdrs.map((c) =>
    [
      c.createdAt,
      c.dialedNumber,
      c.callerId,
      c.callTypeLabel,
      c.message,
      c.successful ? 'Yes' : 'No',
      c.providerStatus,
      c.mode,
      c.failureReason,
      c.bulkBatchId || '',
    ]
      .map(safeCsvCell)
      .join(',')
  );
  return [header.map(safeCsvCell).join(','), ...rows].join('\r\n');
}

export function matchCdrsAgainstLogsClient(
  batchId: string,
  batchName: string,
  cdrs: PhoneCdr[],
  logs: Array<{ fileName: string; content: string }>
): { report: LogVerificationReport; csv: string } {
  const indexed = logs.map((l) => ({
    fileName: l.fileName.slice(0, 160),
    raw: l.content,
    digitsOnly: l.content.replace(/\D+/g, ''),
  }));
  const rows: LogVerificationRow[] = cdrs.map((c) => {
    const digits = c.dialedNumber.replace(/\D/g, '');
    const tenDigit = digits.length >= 10 ? digits.slice(-10) : digits;
    let matchingLogFile = '';
    if (tenDigit.length >= 7) {
      for (const l of indexed) {
        if (l.raw.includes(tenDigit) || l.digitsOnly.includes(tenDigit)) {
          matchingLogFile = l.fileName;
          break;
        }
      }
    }
    return {
      cdrId: c.id,
      dialedNumber: c.dialedNumber,
      tenDigit,
      callerId: c.callerId,
      callTypeLabel: c.callTypeLabel,
      message: c.message,
      successful: c.successful,
      failureReason: c.failureReason,
      matched: Boolean(matchingLogFile),
      matchingLogFile,
    };
  });
  const matchedCount = rows.filter((r) => r.matched).length;
  const totalCdrs = rows.length;
  const report: LogVerificationReport = {
    batchId,
    batchName,
    verifiedAt: new Date().toISOString(),
    totalCdrs,
    matchedCount,
    unmatchedCount: totalCdrs - matchedCount,
    matchRatePct: totalCdrs > 0 ? Math.round((matchedCount / totalCdrs) * 1000) / 10 : 0,
    logFiles: indexed.map((l) => l.fileName),
    rows,
  };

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
  const csv = [
    header.map(safeCsvCell).join(','),
    ...rows.map((r) =>
      [
        r.dialedNumber,
        r.callerId,
        r.callTypeLabel,
        r.message,
        r.successful ? 'Yes' : 'No',
        r.failureReason,
        r.matched ? 'Confirmed' : 'Missing',
        r.matchingLogFile,
      ]
        .map(safeCsvCell)
        .join(',')
    ),
  ].join('\r\n');

  return { report, csv };
}

export function triggerCsvDownload(fileName: string, csvText: string): void {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function loadGuestPhoneStore(): GuestPhoneStore {
  try {
    const raw = window.localStorage.getItem(GUEST_PHONE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GuestPhoneStore>;
      if (parsed && Array.isArray(parsed.cdrs) && Array.isArray(parsed.batches)) {
        return {
          batches: parsed.batches,
          cdrs: parsed.cdrs,
          audioMessages: Array.isArray(parsed.audioMessages) ? parsed.audioMessages : [],
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  const nowIso = new Date().toISOString();
  const batchId = 'blk_guest_storm_demo';
  const seeded: GuestPhoneStore = {
    batches: [
      {
        id: batchId,
        name: 'Tampa Bay Storm Verification Batch',
        fileName: 'tampa_port_verify.csv',
        callType: 'voice',
        callerId: '+18135550194',
        message: 'Hello, this is a complimentary roof inspection reminder from Renova Restoration and Roofing.',
        audioMessageId: null,
        status: 'completed',
        mode: 'simulated',
        totalCount: 3,
        processedCount: 3,
        successCount: 3,
        failureCount: 0,
        lastVerifiedAt: null,
        lastMatchCount: null,
        lastLogFiles: [],
        createdBy: 'guest_local',
        createdByName: 'Guest User',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    cdrs: [
      {
        id: 'cdr_guest_1',
        bulkBatchId: batchId,
        dialedNumber: '+18135550142',
        callerId: '+18135550194',
        callType: 'voice',
        callTypeLabel: 'Phone Call (TTS)',
        message: 'Hello, this is a complimentary roof inspection reminder from Renova Restoration and Roofing.',
        audioMessageId: null,
        successful: true,
        failureReason: '',
        providerSid: 'SIM_GUEST001',
        providerStatus: 'simulated_queued',
        mode: 'simulated',
        createdBy: 'guest_local',
        createdByName: 'Guest User',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'cdr_guest_2',
        bulkBatchId: batchId,
        dialedNumber: '+14075550188',
        callerId: '+18135550194',
        callType: 'voice',
        callTypeLabel: 'Phone Call (TTS)',
        message: 'Hello, this is a complimentary roof inspection reminder from Renova Restoration and Roofing.',
        audioMessageId: null,
        successful: true,
        failureReason: '',
        providerSid: 'SIM_GUEST002',
        providerStatus: 'simulated_queued',
        mode: 'simulated',
        createdBy: 'guest_local',
        createdByName: 'Guest User',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'cdr_guest_3',
        bulkBatchId: batchId,
        dialedNumber: '+13055550163',
        callerId: '+18135550194',
        callType: 'voice',
        callTypeLabel: 'Phone Call (TTS)',
        message: 'Hello, this is a complimentary roof inspection reminder from Renova Restoration and Roofing.',
        audioMessageId: null,
        successful: true,
        failureReason: '',
        providerSid: 'SIM_GUEST003',
        providerStatus: 'simulated_queued',
        mode: 'simulated',
        createdBy: 'guest_local',
        createdByName: 'Guest User',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    audioMessages: [],
  };
  saveGuestPhoneStore(seeded);
  return seeded;
}

export function saveGuestPhoneStore(store: GuestPhoneStore): void {
  try {
    window.localStorage.setItem(GUEST_PHONE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
