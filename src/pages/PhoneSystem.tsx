import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PhoneCall,
  Layers,
  Volume2,
  FileCheck2,
  Send,
  Upload,
  Trash2,
  Download,
  CheckCircle2,
  XCircle,
  Loader2,
  Radio,
  ShieldCheck,
  Search,
  MessageSquare,
  PhoneOutgoing,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../lib/auth';
import { auth } from '../lib/firebase';
import { PageHeader } from '../components/PageHeader';
import {
  buildCdrsCsv,
  callTypeLabelClient,
  DEFAULT_CALLER_IDS,
  formatBytes,
  loadGuestPhoneStore,
  matchCdrsAgainstLogsClient,
  normalizePhoneE164Client,
  parseBulkPreview,
  saveGuestPhoneStore,
  triggerCsvDownload,
  type LogVerificationReport,
  type PhoneAudioMessage,
  type PhoneBulkBatch,
  type PhoneCallType,
  type PhoneCdr,
  type PhoneSystemStatus,
} from '../lib/phoneSystemClient';

type TabKey = 'dispatch' | 'bulk' | 'audio' | 'cdrs';

const DEFAULT_TTS_MESSAGE =
  'Hello, this is Renova Restoration and Roofing following up on your recent roof inspection inquiry. Call us back at your convenience.';

export function PhoneSystem() {
  const { profile, isGuest } = useAuth();
  const [tab, setTab] = useState<TabKey>('dispatch');
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<PhoneSystemStatus>({
    configured: false,
    mode: 'simulated',
    defaultCallerId: DEFAULT_CALLER_IDS[0],
    callerIds: DEFAULT_CALLER_IDS,
    totals: { cdrs: 0, batches: 0, audioMessages: 0 },
    webhookUrls: { voice: '', messageTwiml: '', statusCallback: '' },
  });
  const [batches, setBatches] = useState<PhoneBulkBatch[]>([]);
  const [cdrs, setCdrs] = useState<PhoneCdr[]>([]);
  const [audioMessages, setAudioMessages] = useState<PhoneAudioMessage[]>([]);

  // Quick dispatch state
  const [singleTo, setSingleTo] = useState('');
  const [singleCallerId, setSingleCallerId] = useState(DEFAULT_CALLER_IDS[0]);
  const [singleType, setSingleType] = useState<PhoneCallType>('voice');
  const [singleMessage, setSingleMessage] = useState(DEFAULT_TTS_MESSAGE);
  const [singleAudioId, setSingleAudioId] = useState('');
  const [dispatching, setDispatching] = useState(false);

  // Bulk dialer state
  const [bulkName, setBulkName] = useState('');
  const [bulkFileName, setBulkFileName] = useState('bulk-numbers.csv');
  const [bulkCsvText, setBulkCsvText] = useState('');
  const [bulkCallerId, setBulkCallerId] = useState(DEFAULT_CALLER_IDS[0]);
  const [bulkType, setBulkType] = useState<PhoneCallType>('voice');
  const [bulkMessage, setBulkMessage] = useState(DEFAULT_TTS_MESSAGE);
  const [bulkAudioId, setBulkAudioId] = useState('');
  const [runningBulk, setRunningBulk] = useState(false);

  // Audio upload state
  const [audioLabel, setAudioLabel] = useState('');
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const audioFileRef = useRef<HTMLInputElement | null>(null);

  // CDR filter & Gateway Log Verification state
  const [cdrSearch, setCdrSearch] = useState('');
  const [cdrBatchFilter, setCdrBatchFilter] = useState('all');
  const [cdrTypeFilter, setCdrTypeFilter] = useState<'all' | PhoneCallType>('all');
  const [verifyBatchId, setVerifyBatchId] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verificationReport, setVerificationReport] = useState<LogVerificationReport | null>(null);
  const [verificationCsv, setVerificationCsv] = useState('');
  const logFileRef = useRef<HTMLInputElement | null>(null);

  const authFetch = useCallback(async (url: string, init?: RequestInit) => {
    const user = auth.currentUser;
    if (!user) throw new Error('Sign in required for live phone system operations.');
    const token = await user.getIdToken();
    const res = await fetch(url, {
      ...init,
      headers: {
        ...(init?.headers || {}),
        Authorization: `Bearer ${token}`,
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(typeof data?.detail === 'string' ? data.detail : `Request failed (${res.status})`);
    }
    return data;
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      if (isGuest) {
        const guest = loadGuestPhoneStore();
        setBatches(guest.batches);
        setCdrs(guest.cdrs);
        setAudioMessages(guest.audioMessages);
        setStatus({
          configured: false,
          mode: 'simulated',
          defaultCallerId: DEFAULT_CALLER_IDS[0],
          callerIds: DEFAULT_CALLER_IDS,
          totals: {
            cdrs: guest.cdrs.length,
            batches: guest.batches.length,
            audioMessages: guest.audioMessages.length,
          },
          webhookUrls: {
            voice: `${window.location.origin}/api/twilio/voice`,
            messageTwiml: `${window.location.origin}/api/twilio/message-twiml`,
            statusCallback: `${window.location.origin}/api/twilio/status-callback`,
          },
        });
        return;
      }

      const [statusRes, overviewRes] = await Promise.all([
        fetch('/api/phone/status').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        authFetch('/api/phone/overview'),
      ]);

      if (statusRes) {
        const st = statusRes as PhoneSystemStatus;
        setStatus(st);
        const ids = st.callerIds?.length ? st.callerIds : DEFAULT_CALLER_IDS;
        setSingleCallerId((prev) => (ids.includes(prev) ? prev : st.defaultCallerId || ids[0]));
        setBulkCallerId((prev) => (ids.includes(prev) ? prev : st.defaultCallerId || ids[0]));
      }
      setBatches(Array.isArray(overviewRes?.batches) ? overviewRes.batches : []);
      setCdrs(Array.isArray(overviewRes?.cdrs) ? overviewRes.cdrs : []);
      setAudioMessages(Array.isArray(overviewRes?.audioMessages) ? overviewRes.audioMessages : []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load phone system records.');
    } finally {
      setLoading(false);
    }
  }, [authFetch, isGuest]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const bulkPreview = useMemo(() => parseBulkPreview(bulkCsvText), [bulkCsvText]);

  const filteredCdrs = useMemo(() => {
    const q = cdrSearch.trim().toLowerCase();
    return cdrs.filter((c) => {
      if (cdrBatchFilter !== 'all' && c.bulkBatchId !== cdrBatchFilter) return false;
      if (cdrTypeFilter !== 'all' && c.callType !== cdrTypeFilter) return false;
      if (!q) return true;
      return (
        c.dialedNumber.toLowerCase().includes(q) ||
        c.callerId.toLowerCase().includes(q) ||
        c.message.toLowerCase().includes(q) ||
        c.providerSid.toLowerCase().includes(q) ||
        c.failureReason.toLowerCase().includes(q)
      );
    });
  }, [cdrs, cdrSearch, cdrBatchFilter, cdrTypeFilter]);

  const successRate = useMemo(() => {
    if (cdrs.length === 0) return 0;
    return Math.round((cdrs.filter((c) => c.successful).length / cdrs.length) * 100);
  }, [cdrs]);

  const handleSingleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const normTo = normalizePhoneE164Client(singleTo);
    if (!normTo) {
      toast.error('Enter a valid 10-digit US/CA phone number or E.164 format.');
      return;
    }
    if (singleType === 'audio' && !singleAudioId) {
      toast.error('Select an uploaded audio clip first.');
      return;
    }
    if ((singleType === 'voice' || singleType === 'text') && !singleMessage.trim()) {
      toast.error('Enter a message to speak or send via SMS.');
      return;
    }

    setDispatching(true);
    try {
      if (isGuest) {
        const nowIso = new Date().toISOString();
        const audio = audioMessages.find((a) => a.id === singleAudioId) || null;
        const cdr: PhoneCdr = {
          id: `cdr_${Date.now().toString(36)}`,
          bulkBatchId: null,
          dialedNumber: normTo,
          callerId: singleCallerId,
          callType: singleType,
          callTypeLabel: callTypeLabelClient(singleType),
          message: singleType === 'audio' && audio ? `[Audio] ${audio.label}` : singleMessage.trim(),
          audioMessageId: audio?.id || null,
          successful: true,
          failureReason: '',
          providerSid: `SIM_${Math.random().toString(36).slice(2, 10).toUpperCase()}`,
          providerStatus: singleType === 'text' ? 'simulated_sent' : 'simulated_queued',
          mode: 'simulated',
          createdBy: profile?.uid || 'guest_local',
          createdByName: profile?.name || 'Guest User',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const nextCdrs = [cdr, ...cdrs];
        setCdrs(nextCdrs);
        saveGuestPhoneStore({ batches, cdrs: nextCdrs, audioMessages });
        toast.success(`Simulated ${cdr.callTypeLabel} queued to ${cdr.dialedNumber}`);
        setSingleTo('');
        return;
      }

      const data = await authFetch('/api/phone/call', {
        method: 'POST',
        body: JSON.stringify({
          to: singleTo,
          callerId: singleCallerId,
          callType: singleType,
          message: singleMessage,
          audioMessageId: singleAudioId,
        }),
      });
      const cdr = data.cdr as PhoneCdr;
      setCdrs((prev) => [cdr, ...prev]);
      toast.success(
        `${cdr.mode === 'twilio_live' ? 'Live' : 'Simulated'} ${cdr.callTypeLabel} dispatched to ${cdr.dialedNumber}`
      );
      setSingleTo('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to place dispatch.');
    } finally {
      setDispatching(false);
    }
  };

  const handleBulkCsvFile = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    setBulkFileName(file.name);
    setBulkCsvText(text);
    if (!bulkName.trim()) {
      setBulkName(file.name.replace(/\.[^.]+$/, ''));
    }
    const parsed = parseBulkPreview(text);
    toast.success(`Loaded ${parsed.validNumbers.length} valid numbers from ${file.name}`);
  };

  const handleBulkDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bulkPreview.validNumbers.length === 0) {
      toast.error('Upload a CSV or paste at least one valid phone number.');
      return;
    }
    if (bulkType === 'audio' && !bulkAudioId) {
      toast.error('Select an uploaded audio clip for Audio call batches.');
      return;
    }
    if ((bulkType === 'voice' || bulkType === 'text') && !bulkMessage.trim()) {
      toast.error('Enter a message for your bulk campaign.');
      return;
    }

    setRunningBulk(true);
    try {
      if (isGuest) {
        const nowIso = new Date().toISOString();
        const batchId = `blk_${Date.now().toString(36)}`;
        const audio = audioMessages.find((a) => a.id === bulkAudioId) || null;
        const label = callTypeLabelClient(bulkType);
        const msg = bulkType === 'audio' && audio ? `[Audio] ${audio.label}` : bulkMessage.trim();
        const createdCdrs: PhoneCdr[] = bulkPreview.validNumbers.map((num, idx) => ({
          id: `cdr_${Date.now().toString(36)}_${idx}`,
          bulkBatchId: batchId,
          dialedNumber: num,
          callerId: bulkCallerId,
          callType: bulkType,
          callTypeLabel: label,
          message: msg,
          audioMessageId: audio?.id || null,
          successful: true,
          failureReason: '',
          providerSid: `SIM_${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
          providerStatus: bulkType === 'text' ? 'simulated_sent' : 'simulated_queued',
          mode: 'simulated',
          createdBy: profile?.uid || 'guest_local',
          createdByName: profile?.name || 'Guest User',
          createdAt: nowIso,
          updatedAt: nowIso,
        }));
        const batch: PhoneBulkBatch = {
          id: batchId,
          name: bulkName.trim() || 'Bulk Dialer Campaign',
          fileName: bulkFileName || 'bulk-numbers.csv',
          callType: bulkType,
          callerId: bulkCallerId,
          message: msg,
          audioMessageId: audio?.id || null,
          status: 'completed',
          mode: 'simulated',
          totalCount: createdCdrs.length,
          processedCount: createdCdrs.length,
          successCount: createdCdrs.length,
          failureCount: 0,
          lastVerifiedAt: null,
          lastMatchCount: null,
          lastLogFiles: [],
          createdBy: profile?.uid || 'guest_local',
          createdByName: profile?.name || 'Guest User',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const nextBatches = [batch, ...batches];
        const nextCdrs = [...createdCdrs, ...cdrs];
        setBatches(nextBatches);
        setCdrs(nextCdrs);
        saveGuestPhoneStore({ batches: nextBatches, cdrs: nextCdrs, audioMessages });
        toast.success(`Simulated bulk batch completed (${createdCdrs.length} numbers)`);
        setBulkCsvText('');
        setBulkName('');
        return;
      }

      const data = await authFetch('/api/phone/bulk', {
        method: 'POST',
        body: JSON.stringify({
          name: bulkName.trim() || 'Bulk Dialer Campaign',
          fileName: bulkFileName || 'bulk-numbers.csv',
          callerId: bulkCallerId,
          callType: bulkType,
          message: bulkMessage,
          audioMessageId: bulkAudioId,
          csvText: bulkCsvText,
        }),
      });
      const batch = data.batch as PhoneBulkBatch;
      const createdCdrs = (data.cdrs || []) as PhoneCdr[];
      setBatches((prev) => [batch, ...prev]);
      setCdrs((prev) => [...createdCdrs, ...prev]);
      toast.success(
        `Bulk batch finished: ${batch.successCount} sent, ${batch.failureCount} failed${
          data.invalidSkipped ? ` (${data.invalidSkipped} invalid skipped)` : ''
        }`
      );
      setBulkCsvText('');
      setBulkName('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bulk dispatch failed.');
    } finally {
      setRunningBulk(false);
    }
  };

  const handleDeleteBatch = async (batchId: string) => {
    try {
      if (isGuest) {
        const nextBatches = batches.filter((b) => b.id !== batchId);
        const nextCdrs = cdrs.filter((c) => c.bulkBatchId !== batchId);
        setBatches(nextBatches);
        setCdrs(nextCdrs);
        saveGuestPhoneStore({ batches: nextBatches, cdrs: nextCdrs, audioMessages });
        toast.success('Bulk batch removed');
        return;
      }
      await authFetch(`/api/phone/bulk/${batchId}`, { method: 'DELETE' });
      setBatches((prev) => prev.filter((b) => b.id !== batchId));
      setCdrs((prev) => prev.filter((c) => c.bulkBatchId !== batchId));
      toast.success('Bulk batch deleted');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete batch.');
    }
  };

  const handleAudioUpload = async (file: File | null) => {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      toast.error('Audio file must be 3 MB or smaller.');
      return;
    }
    setUploadingAudio(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read audio file.'));
        reader.readAsDataURL(file);
      });

      if (isGuest) {
        const audio: PhoneAudioMessage = {
          id: `aud_${Date.now().toString(36)}`,
          label: audioLabel.trim() || file.name.replace(/\.[^.]+$/, ''),
          fileName: file.name,
          originalName: file.name,
          mimeType: file.type || 'audio/mpeg',
          sizeBytes: file.size,
          createdBy: profile?.uid || 'guest_local',
          createdAt: new Date().toISOString(),
          previewDataUrl: file.size <= 450 * 1024 ? dataUrl : undefined,
        };
        const nextAudio = [audio, ...audioMessages];
        setAudioMessages(nextAudio);
        saveGuestPhoneStore({ batches, cdrs, audioMessages: nextAudio });
        setAudioLabel('');
        toast.success('Audio message saved locally for Guest Mode');
        return;
      }

      const data = await authFetch('/api/phone/audio', {
        method: 'POST',
        body: JSON.stringify({
          label: audioLabel.trim() || file.name.replace(/\.[^.]+$/, ''),
          originalName: file.name,
          mimeType: file.type || 'audio/mpeg',
          base64Data: dataUrl,
        }),
      });
      const audio = data.audio as PhoneAudioMessage;
      setAudioMessages((prev) => [audio, ...prev]);
      setAudioLabel('');
      toast.success(`Uploaded "${audio.label}"`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to upload audio message.');
    } finally {
      setUploadingAudio(false);
      if (audioFileRef.current) audioFileRef.current.value = '';
    }
  };

  const handleDeleteAudio = async (id: string) => {
    try {
      if (isGuest) {
        const nextAudio = audioMessages.filter((a) => a.id !== id);
        setAudioMessages(nextAudio);
        saveGuestPhoneStore({ batches, cdrs, audioMessages: nextAudio });
        toast.success('Audio clip deleted');
        return;
      }
      await authFetch(`/api/phone/audio/${id}`, { method: 'DELETE' });
      setAudioMessages((prev) => prev.filter((a) => a.id !== id));
      toast.success('Audio clip deleted');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete audio clip.');
    }
  };

  const handleDeleteCdr = async (id: string) => {
    try {
      if (isGuest) {
        const nextCdrs = cdrs.filter((c) => c.id !== id);
        setCdrs(nextCdrs);
        saveGuestPhoneStore({ batches, cdrs: nextCdrs, audioMessages });
        toast.success('CDR deleted');
        return;
      }
      await authFetch(`/api/phone/cdrs/${id}`, { method: 'DELETE' });
      setCdrs((prev) => prev.filter((c) => c.id !== id));
      toast.success('CDR deleted');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete CDR.');
    }
  };

  const handleVerifyGatewayLogs = async (batchId: string, files: FileList | null) => {
    if (!files || files.length === 0) return;
    setVerifying(true);
    try {
      const logs = await Promise.all(
        Array.from(files)
          .slice(0, 10)
          .map(async (f) => ({
            fileName: f.name,
            content: await f.text(),
          }))
      );

      if (isGuest) {
        const batch = batches.find((b) => b.id === batchId);
        const batchCdrs = cdrs.filter((c) => c.bulkBatchId === batchId);
        const { report, csv } = matchCdrsAgainstLogsClient(
          batchId,
          batch?.name || 'Bulk Batch',
          batchCdrs,
          logs
        );
        const nextBatches = batches.map((b) =>
          b.id === batchId
            ? {
                ...b,
                lastVerifiedAt: report.verifiedAt,
                lastMatchCount: report.matchedCount,
                lastLogFiles: report.logFiles,
                updatedAt: report.verifiedAt,
              }
            : b
        );
        setBatches(nextBatches);
        saveGuestPhoneStore({ batches: nextBatches, cdrs, audioMessages });
        setVerificationReport(report);
        setVerificationCsv(csv);
        setTab('cdrs');
        toast.success(`Verified ${report.matchedCount}/${report.totalCdrs} calls (${report.matchRatePct}%)`);
        return;
      }

      const data = await authFetch(`/api/phone/bulk/${batchId}/verify-logs`, {
        method: 'POST',
        body: JSON.stringify({ logs }),
      });
      const report = data.report as LogVerificationReport;
      setVerificationReport(report);
      setVerificationCsv(String(data.csv || ''));
      setBatches((prev) =>
        prev.map((b) =>
          b.id === batchId
            ? {
                ...b,
                lastVerifiedAt: report.verifiedAt,
                lastMatchCount: report.matchedCount,
                lastLogFiles: report.logFiles,
                updatedAt: report.verifiedAt,
              }
            : b
        )
      );
      setTab('cdrs');
      toast.success(`Verified ${report.matchedCount}/${report.totalCdrs} calls (${report.matchRatePct}%)`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to verify gateway logs.');
    } finally {
      setVerifying(false);
      setVerifyBatchId(null);
      if (logFileRef.current) logFileRef.current.value = '';
    }
  };

  const callerIdOptions = status.callerIds.length ? status.callerIds : DEFAULT_CALLER_IDS;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Twilio Phone System & Bulk Autodialer"
        subtitle="Single & bulk Voice TTS calls, recorded audio message playback, SMS dispatch, CDR tracking, and PSTN/SIP gateway log verification."
        actions={
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
                status.configured
                  ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-400'
                  : 'bg-amber-500/12 border-amber-500/35 text-amber-400'
              }`}
            >
              <Radio size={13} />
              {status.configured ? 'Twilio Live PSTN' : 'Simulator Mode'}
            </span>
          </div>
        }
      />

      {/* Hidden shared log file input */}
      <input
        ref={logFileRef}
        type="file"
        multiple
        accept=".log,.txt,.csv"
        className="hidden"
        onChange={(e) => {
          if (verifyBatchId) {
            void handleVerifyGatewayLogs(verifyBatchId, e.target.files);
          }
        }}
      />

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="surface-panel p-4">
          <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
            Total CDRs
          </div>
          <div className="mt-1.5 font-display text-2xl font-bold text-[var(--text-primary)]">
            {cdrs.length}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
            {successRate}% dispatch success
          </div>
        </div>
        <div className="surface-panel p-4">
          <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
            Bulk Batches
          </div>
          <div className="mt-1.5 font-display text-2xl font-bold text-[var(--text-primary)]">
            {batches.length}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
            CSV campaign runs
          </div>
        </div>
        <div className="surface-panel p-4">
          <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
            Audio Library
          </div>
          <div className="mt-1.5 font-display text-2xl font-bold text-[var(--text-primary)]">
            {audioMessages.length}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
            MP3 / WAV / OGG / M4A
          </div>
        </div>
        <div className="surface-panel p-4">
          <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
            Default Caller ID
          </div>
          <div className="mt-1.5 font-mono text-sm font-bold text-[#8BF000] truncate">
            {status.defaultCallerId}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
            {status.configured ? 'Verified Twilio number' : 'Configure TWILIO_* in Secrets'}
          </div>
        </div>
      </div>

      {/* Mode Notice */}
      {!status.configured && (
        <div className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldCheck size={17} className="text-[#8BF000] shrink-0 mt-0.5" />
            <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
              <strong className="text-[var(--text-primary)]">Simulator Mode Active.</strong> Set{' '}
              <code className="font-mono text-[11px] text-[#8BF000]">TWILIO_ACCOUNT_SID</code>,{' '}
              <code className="font-mono text-[11px] text-[#8BF000]">TWILIO_AUTH_TOKEN</code>, and{' '}
              <code className="font-mono text-[11px] text-[#8BF000]">TWILIO_CALLER_ID</code> in
              server environment secrets to switch to live PSTN calls and SMS.
            </div>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3">
        {(
          [
            { key: 'dispatch', label: 'Quick Dispatch', icon: PhoneOutgoing },
            { key: 'bulk', label: 'Bulk Autodialer', icon: Layers },
            { key: 'audio', label: 'Audio Messages', icon: Volume2 },
            { key: 'cdrs', label: 'CDR & Log Reports', icon: FileCheck2 },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold transition-colors ${
              tab === key
                ? 'bg-[#8BF000] text-[#070A05]'
                : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="surface-panel p-10 flex items-center justify-center gap-2 text-sm text-[var(--text-secondary)]">
          <Loader2 size={16} className="animate-spin text-[#8BF000]" />
          Loading phone system…
        </div>
      ) : (
        <>
          {/* TAB 1: QUICK DISPATCH */}
          {tab === 'dispatch' && (
            <div className="grid lg:grid-cols-3 gap-5">
              <form onSubmit={handleSingleDispatch} className="surface-panel p-5 lg:col-span-2 space-y-4">
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  Single Call or SMS Dispatch
                </h2>
                <div className="grid sm:grid-cols-2 gap-3.5">
                  <label className="space-y-1.5 text-xs">
                    <span className="font-semibold text-[var(--text-secondary)]">Destination Number</span>
                    <input
                      type="tel"
                      value={singleTo}
                      onChange={(e) => setSingleTo(e.target.value)}
                      placeholder="+1 (813) 555-0142"
                      className="w-full h-10 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#8BF000]"
                    />
                  </label>
                  <label className="space-y-1.5 text-xs">
                    <span className="font-semibold text-[var(--text-secondary)]">Verified Caller ID</span>
                    <select
                      value={singleCallerId}
                      onChange={(e) => setSingleCallerId(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:border-[#8BF000]"
                    >
                      {callerIdOptions.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { key: 'voice', label: 'Voice (TTS)', icon: PhoneCall },
                      { key: 'audio', label: 'Audio Playback', icon: Volume2 },
                      { key: 'text', label: 'SMS Text', icon: MessageSquare },
                    ] as const
                  ).map(({ key, label, icon: Icon }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSingleType(key)}
                      className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                        singleType === key
                          ? 'bg-[#8BF000]/15 border-[#8BF000] text-[#8BF000]'
                          : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <Icon size={14} />
                      {label}
                    </button>
                  ))}
                </div>

                {singleType === 'audio' ? (
                  <label className="block space-y-1.5 text-xs">
                    <span className="font-semibold text-[var(--text-secondary)]">Audio Message Clip</span>
                    <select
                      value={singleAudioId}
                      onChange={(e) => setSingleAudioId(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#8BF000]"
                    >
                      <option value="">Select an audio clip…</option>
                      {audioMessages.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label} ({formatBytes(a.sizeBytes)})
                        </option>
                      ))}
                    </select>
                    {audioMessages.length === 0 && (
                      <p className="text-[11px] text-amber-400">
                        Upload an MP3/WAV clip in the Audio Messages tab first.
                      </p>
                    )}
                  </label>
                ) : (
                  <label className="block space-y-1.5 text-xs">
                    <span className="font-semibold text-[var(--text-secondary)]">
                      {singleType === 'voice' ? 'Message Spoken on Answer (TwiML Say)' : 'SMS Body'}
                    </span>
                    <textarea
                      rows={4}
                      value={singleMessage}
                      onChange={(e) => setSingleMessage(e.target.value)}
                      maxLength={1200}
                      className="w-full p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#8BF000]"
                    />
                  </label>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button type="submit" disabled={dispatching} className="btn-primary text-xs">
                    {dispatching ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    {singleType === 'text' ? 'Send SMS' : 'Place Call'}
                  </button>
                </div>
              </form>

              <div className="surface-panel p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Recent Dispatches
                </h3>
                {cdrs.slice(0, 6).map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                        {c.dialedNumber}
                      </span>
                      {c.successful ? (
                        <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                      ) : (
                        <XCircle size={14} className="text-rose-400 shrink-0" />
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">
                      {c.callTypeLabel} · {c.providerStatus}
                    </div>
                  </div>
                ))}
                {cdrs.length === 0 && (
                  <p className="text-xs text-[var(--text-muted)]">No calls or texts dispatched yet.</p>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: BULK AUTODIALER */}
          {tab === 'bulk' && (
            <div className="space-y-5">
              <form onSubmit={handleBulkDispatch} className="surface-panel p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                      Bulk Autodialer CSV Launcher
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Upload a CSV (phone numbers in column 1) or paste numbers one per line (up to 500 per batch).
                    </p>
                  </div>
                  <label className="btn-secondary text-xs cursor-pointer">
                    <Upload size={14} />
                    Upload CSV
                    <input
                      type="file"
                      accept=".csv,.txt"
                      className="hidden"
                      onChange={(e) => void handleBulkCsvFile(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>

                <div className="grid sm:grid-cols-3 gap-3.5">
                  <label className="space-y-1.5 text-xs">
                    <span className="font-semibold text-[var(--text-secondary)]">Campaign Name</span>
                    <input
                      type="text"
                      value={bulkName}
                      onChange={(e) => setBulkName(e.target.value)}
                      placeholder="Hillsborough Port Check"
                      className="w-full h-10 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#8BF000]"
                    />
                  </label>
                  <label className="space-y-1.5 text-xs">
                    <span className="font-semibold text-[var(--text-secondary)]">Verified Caller ID</span>
                    <select
                      value={bulkCallerId}
                      onChange={(e) => setBulkCallerId(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:border-[#8BF000]"
                    >
                      {callerIdOptions.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1.5 text-xs">
                    <span className="font-semibold text-[var(--text-secondary)]">Call Mode</span>
                    <select
                      value={bulkType}
                      onChange={(e) => setBulkType(e.target.value as PhoneCallType)}
                      className="w-full h-10 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#8BF000]"
                    >
                      <option value="voice">Phone Call (TTS Say)</option>
                      <option value="audio">Phone Call (Audio Clip)</option>
                      <option value="text">SMS Text Message</option>
                    </select>
                  </label>
                </div>

                <label className="block space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--text-secondary)]">
                      Phone Numbers CSV / List
                    </span>
                    <span className="text-[11px] font-mono text-[#8BF000]">
                      {bulkPreview.validNumbers.length} valid
                      {bulkPreview.invalidCount > 0 ? ` · ${bulkPreview.invalidCount} invalid` : ''}
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    value={bulkCsvText}
                    onChange={(e) => setBulkCsvText(e.target.value)}
                    placeholder={'phone\n813-555-0142\n407-555-0188\n305-555-0163'}
                    className="w-full p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#8BF000]"
                  />
                </label>

                {bulkType === 'audio' ? (
                  <label className="block space-y-1.5 text-xs">
                    <span className="font-semibold text-[var(--text-secondary)]">Audio Clip</span>
                    <select
                      value={bulkAudioId}
                      onChange={(e) => setBulkAudioId(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#8BF000]"
                    >
                      <option value="">Select an audio clip…</option>
                      {audioMessages.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="block space-y-1.5 text-xs">
                    <span className="font-semibold text-[var(--text-secondary)]">
                      {bulkType === 'voice' ? 'Spoken Message (TTS)' : 'SMS Message Body'}
                    </span>
                    <textarea
                      rows={2}
                      value={bulkMessage}
                      onChange={(e) => setBulkMessage(e.target.value)}
                      className="w-full p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#8BF000]"
                    />
                  </label>
                )}

                <div className="flex justify-end">
                  <button type="submit" disabled={runningBulk} className="btn-primary text-xs">
                    {runningBulk ? <Loader2 size={14} className="animate-spin" /> : <Layers size={14} />}
                    Launch Bulk Batch ({bulkPreview.validNumbers.length})
                  </button>
                </div>
              </form>

              {/* Batches List */}
              <div className="surface-panel p-5 space-y-3.5">
                <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Bulk Campaign Runs ({batches.length})
                </h3>
                {batches.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No bulk batches launched yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {batches.map((b) => (
                      <div
                        key={b.id}
                        className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm text-[var(--text-primary)] truncate">
                              {b.name}
                            </span>
                            <span className="text-[11px] font-mono text-[var(--text-muted)]">
                              {b.fileName}
                            </span>
                            <span className="text-[11px] font-semibold text-[#8BF000]">
                              {b.mode === 'twilio_live' ? 'Live' : 'Simulated'}
                            </span>
                          </div>
                          <div className="text-xs text-[var(--text-secondary)]">
                            {b.successCount}/{b.totalCount} succeeded · {b.failureCount} failed ·{' '}
                            {callTypeLabelClient(b.callType)} · From {b.callerId}
                            {b.lastVerifiedAt && (
                              <span className="text-emerald-400">
                                {' '}
                                · Gateway verified: {b.lastMatchCount}/{b.totalCount}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={verifying}
                            onClick={() => {
                              setVerifyBatchId(b.id);
                              logFileRef.current?.click();
                            }}
                            className="btn-secondary text-xs"
                          >
                            {verifying && verifyBatchId === b.id ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <FileCheck2 size={13} />
                            )}
                            Verify Gateway Logs
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCdrBatchFilter(b.id);
                              setTab('cdrs');
                            }}
                            className="btn-secondary text-xs"
                          >
                            View CDRs
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteBatch(b.id)}
                            className="p-2 rounded-xl border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-rose-400 hover:border-rose-500/40"
                            aria-label="Delete bulk batch"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: AUDIO MESSAGES */}
          {tab === 'audio' && (
            <div className="space-y-5">
              <div className="surface-panel p-5 space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                    Audio Message Library
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Upload pre-recorded .mp3, .wav, .ogg, or .m4a audio messages (max 3 MB) to play back when Twilio calls are answered.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={audioLabel}
                    onChange={(e) => setAudioLabel(e.target.value)}
                    placeholder="Clip label (e.g., Storm Inspection Voicemail)"
                    className="flex-1 h-10 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#8BF000]"
                  />
                  <label className="btn-primary text-xs cursor-pointer justify-center">
                    {uploadingAudio ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                    Upload Audio File
                    <input
                      ref={audioFileRef}
                      type="file"
                      accept=".mp3,.wav,.ogg,.m4a,audio/*"
                      className="hidden"
                      onChange={(e) => void handleAudioUpload(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-3.5">
                {audioMessages.map((clip) => (
                  <div key={clip.id} className="surface-panel p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-[var(--text-primary)] truncate">
                          {clip.label}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {clip.originalName} · {formatBytes(clip.sizeBytes)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAudio(clip.id)}
                        className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-rose-400"
                        aria-label="Delete audio clip"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    {(clip.previewDataUrl || !isGuest) && (
                      <audio
                        controls
                        preload="none"
                        className="w-full h-9"
                        src={clip.previewDataUrl || `/api/phone/audio-file/${clip.id}`}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSingleType('audio');
                        setSingleAudioId(clip.id);
                        setTab('dispatch');
                      }}
                      className="btn-secondary text-xs w-full"
                    >
                      Use in Quick Dispatch
                    </button>
                  </div>
                ))}
                {audioMessages.length === 0 && (
                  <div className="surface-panel p-8 md:col-span-2 text-center text-xs text-[var(--text-muted)]">
                    No audio clips uploaded yet. Upload an MP3 or WAV file above to play automated messages on answered calls.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: CDR & LOG REPORTS */}
          {tab === 'cdrs' && (
            <div className="space-y-5">
              {verificationReport && (
                <div className="surface-panel p-5 border-[#8BF000]/40 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#8BF000]">
                        Gateway Log Verification Report
                      </div>
                      <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                        {verificationReport.batchName} — {verificationReport.matchedCount}/
                        {verificationReport.totalCdrs} Confirmed ({verificationReport.matchRatePct}%)
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Scanned {verificationReport.logFiles.join(', ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          triggerCsvDownload(
                            `gateway_verified_${verificationReport.batchId}.csv`,
                            verificationCsv
                          )
                        }
                        className="btn-primary text-xs"
                      >
                        <Download size={14} />
                        Download Report CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => setVerificationReport(null)}
                        className="btn-secondary text-xs"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                  <div className="overflow-x-auto max-h-64 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                        <tr>
                          <th className="py-2 pr-3">Dialed Number</th>
                          <th className="py-2 pr-3">Gateway Match</th>
                          <th className="py-2">Matching Log File</th>
                        </tr>
                      </thead>
                      <tbody>
                        {verificationReport.rows.map((r) => (
                          <tr key={r.cdrId} className="border-b border-[var(--border-subtle)]/50">
                            <td className="py-2 pr-3 font-mono text-[var(--text-primary)]">
                              {r.dialedNumber}
                            </td>
                            <td className="py-2 pr-3">
                              {r.matched ? (
                                <span className="text-emerald-400 font-semibold">Confirmed</span>
                              ) : (
                                <span className="text-rose-400 font-semibold">Missing</span>
                              )}
                            </td>
                            <td className="py-2 font-mono text-[var(--text-secondary)]">
                              {r.matchingLogFile || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="surface-panel p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-sm">
                    <Search
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                    />
                    <input
                      type="text"
                      value={cdrSearch}
                      onChange={(e) => setCdrSearch(e.target.value)}
                      placeholder="Search number, SID, message…"
                      className="w-full h-9 pl-9 pr-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#8BF000]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={cdrBatchFilter}
                      onChange={(e) => setCdrBatchFilter(e.target.value)}
                      className="h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                    >
                      <option value="all">All Batches</option>
                      {batches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={cdrTypeFilter}
                      onChange={(e) => setCdrTypeFilter(e.target.value as 'all' | PhoneCallType)}
                      className="h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                    >
                      <option value="all">All Types</option>
                      <option value="voice">Voice (TTS)</option>
                      <option value="audio">Audio Clip</option>
                      <option value="text">SMS Text</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => triggerCsvDownload('renova_phone_cdrs.csv', buildCdrsCsv(filteredCdrs))}
                      className="btn-secondary text-xs"
                    >
                      <Download size={13} />
                      Export CSV
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                      <tr>
                        <th className="py-2.5 pr-3">Dialed</th>
                        <th className="py-2.5 pr-3">Caller ID</th>
                        <th className="py-2.5 pr-3">Type</th>
                        <th className="py-2.5 pr-3">Message</th>
                        <th className="py-2.5 pr-3">Status</th>
                        <th className="py-2.5 pr-3">SID / Reason</th>
                        <th className="py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCdrs.map((c) => (
                        <tr key={c.id} className="border-b border-[var(--border-subtle)]/50">
                          <td className="py-2.5 pr-3 font-mono text-[var(--text-primary)] whitespace-nowrap">
                            {c.dialedNumber}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[var(--text-secondary)] whitespace-nowrap">
                            {c.callerId}
                          </td>
                          <td className="py-2.5 pr-3 text-[var(--text-secondary)] whitespace-nowrap">
                            {c.callTypeLabel}
                          </td>
                          <td className="py-2.5 pr-3 text-[var(--text-secondary)] max-w-[240px] truncate">
                            {c.message}
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            {c.successful ? (
                              <span className="text-emerald-400 font-semibold">
                                {c.providerStatus || 'OK'}
                              </span>
                            ) : (
                              <span className="text-rose-400 font-semibold">Failed</span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[11px] text-[var(--text-muted)] max-w-[180px] truncate">
                            {c.failureReason || c.providerSid || '—'}
                          </td>
                          <td className="py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => void handleDeleteCdr(c.id)}
                              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-rose-400"
                              aria-label="Delete CDR"
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                      {filteredCdrs.length === 0 && (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-[var(--text-muted)]">
                            No Call Detail Records match your filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
