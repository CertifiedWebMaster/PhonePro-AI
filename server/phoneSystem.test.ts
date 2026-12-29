import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMessageTwiml,
  buildSafeAudioFilename,
  escapeXml,
  generateVerificationCsv,
  isSafeAudioId,
  matchCdrsAgainstGatewayLogs,
  normalizeNorthAmericanE164,
  parseBulkNumbersCsv,
  signTwimlMessage,
  verifyTwimlMessageToken,
  type PhoneCdr,
} from './phoneSystem';

test('normalizeNorthAmericanE164 normalizes 10-digit, 11-digit, and formatted numbers', () => {
  assert.deepEqual(normalizeNorthAmericanE164('(813) 555-0142'), {
    ok: true,
    e164: '+18135550142',
    tenDigit: '8135550142',
  });
  assert.deepEqual(normalizeNorthAmericanE164('1-407-555-0199'), {
    ok: true,
    e164: '+14075550199',
    tenDigit: '4075550199',
  });
  assert.equal(normalizeNorthAmericanE164('555-01').ok, false);
});

test('parseBulkNumbersCsv skips headers, deduplicates, and reports invalid rows', () => {
  const csv = [
    'phone_number,name',
    '(813) 555-0142,Robert',
    '18135550142,Duplicate',
    '407-555-0188,Carlos',
    'not-a-phone,Bad',
    '3055550163,Daniel',
  ].join('\n');
  const parsed = parseBulkNumbersCsv(csv);
  assert.deepEqual(parsed.numbers, ['+18135550142', '+14075550188', '+13055550163']);
  assert.equal(parsed.invalidCount, 1);
  assert.deepEqual(parsed.invalidSamples, ['not-a-phone']);
});

test('escapeXml and buildMessageTwiml neutralize XML injection and reject external audio URLs', () => {
  assert.equal(escapeXml('<Say>"Hi" & \'Bye\'</Say>'), '&lt;Say&gt;&quot;Hi&quot; &amp; &apos;Bye&apos;&lt;/Say&gt;');
  const ttsXml = buildMessageTwiml({ text: 'Storm check <script>alert(1)</script>' });
  assert.ok(ttsXml.includes('&lt;script&gt;'));
  assert.ok(!ttsXml.includes('<script>'));

  const validAudio = buildMessageTwiml({ audioUrl: 'https://example.com/api/phone/audio-file/aud_1234567890ab' });
  assert.ok(validAudio.includes('<Play>https://example.com/api/phone/audio-file/aud_1234567890ab</Play>'));

  // Disallow arbitrary external URLs in <Play>
  const blockedAudio = buildMessageTwiml({ audioUrl: 'https://evil.example/payload.mp3', text: 'Fallback' });
  assert.ok(!blockedAudio.includes('evil.example'));
  assert.ok(blockedAudio.includes('<Say voice="alice">Fallback</Say>'));
});

test('signed TwiML tokens verify cleanly and reject tampering', () => {
  const token = signTwimlMessage({ text: 'Inspection reminder' });
  const verified = verifyTwimlMessageToken(token);
  assert.deepEqual(verified, { text: 'Inspection reminder', audioId: '' });
  assert.equal(verifyTwimlMessageToken(`${token}tampered`), null);
});

test('safe audio ID and filename helpers block path traversal and unsupported formats', () => {
  assert.equal(isSafeAudioId('aud_123456abcdef'), true);
  assert.equal(isSafeAudioId('../secret'), false);
  assert.equal(buildSafeAudioFilename('aud_123456abcdef', 'audio/mpeg', '../../evil.mp3')?.filename, 'aud_123456abcdef.mp3');
  assert.equal(buildSafeAudioFilename('aud_123456abcdef', 'text/html', 'bad.html'), null);
});

test('matchCdrsAgainstGatewayLogs reconciles formatted gateway logs and neutralizes CSV formulas', () => {
  const cdrs: PhoneCdr[] = [
    {
      id: 'cdr_1',
      bulkBatchId: 'blk_1',
      dialedNumber: '+18135550142',
      callerId: '+18135550194',
      callType: 'voice',
      callTypeLabel: 'Phone Call (TTS)',
      message: '=SUM(A1:A2)',
      audioMessageId: null,
      successful: true,
      failureReason: '',
      providerSid: 'SIM_1',
      providerStatus: 'simulated_queued',
      mode: 'simulated',
      createdBy: 'u1',
      createdByName: 'Agent',
      createdAt: '2026-12-29T00:00:00Z',
      updatedAt: '2026-12-29T00:00:00Z',
    },
    {
      id: 'cdr_2',
      bulkBatchId: 'blk_1',
      dialedNumber: '+14075550188',
      callerId: '+18135550194',
      callType: 'voice',
      callTypeLabel: 'Phone Call (TTS)',
      message: 'Reminder',
      audioMessageId: null,
      successful: true,
      failureReason: '',
      providerSid: 'SIM_2',
      providerStatus: 'simulated_queued',
      mode: 'simulated',
      createdBy: 'u1',
      createdByName: 'Agent',
      createdAt: '2026-12-29T00:00:00Z',
      updatedAt: '2026-12-29T00:00:00Z',
    },
  ];
  const report = matchCdrsAgainstGatewayLogs('blk_1', 'Test Batch', cdrs, [
    { fileName: 'sip-gateway-a.log', content: 'INVITE sip:(813) 555-0142@gw.local SIP/2.0' },
  ]);
  assert.equal(report.totalCdrs, 2);
  assert.equal(report.matchedCount, 1);
  assert.equal(report.unmatchedCount, 1);
  assert.equal(report.matchRatePct, 50);
  assert.equal(report.rows[0].matchingLogFile, 'sip-gateway-a.log');
  assert.equal(report.rows[1].matched, false);

  const csv = generateVerificationCsv(report);
  assert.ok(csv.includes('"\'=SUM(A1:A2)"'));
  assert.ok(csv.includes('"Confirmed"'));
  assert.ok(csv.includes('"Missing"'));
});
