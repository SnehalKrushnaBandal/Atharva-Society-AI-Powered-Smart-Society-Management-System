require('dotenv').config({ path: './server/.env.local' });
const assert = require('assert');
const {
  isValidPhone,
  normalizePhone,
  isValidE164,
  resolveCountryDialCode
} = require('./utils/validators');
const smsService = require('./services/sms.service');

console.log('====================================================');
console.log('RUNNING ATHARVA SOCIETY PHONE VERIFICATION TEST SUITE');
console.log('====================================================\n');

let passedTests = 0;
let totalTests = 0;

async function runTests() {
  async function it(desc, fn) {
    totalTests++;
    try {
      await fn();
      console.log(`  ✓ ${desc}`);
      passedTests++;
    } catch (err) {
      console.error(`  ✗ ${desc}`);
      console.error(`    Error: ${err.message}`);
    }
  }

  // ── Test Suite 1: Indian Mobile Numbers Normalization ──────────────
  console.log('Suite 1: Indian Phone Normalization (E.164)');

  await it('Normalizes standard 10-digit Indian mobile number to E.164 format', () => {
    const normalized = normalizePhone('7304216840', '+91');
    assert.strictEqual(normalized, '+917304216840');
    assert.strictEqual(isValidE164(normalized), true);
    assert.strictEqual(isValidPhone('7304216840', '+91'), true);
  });

  await it('Handles Indian number already entered with +91 without duplicate country code', () => {
    const normalized = normalizePhone('+917304216840', '+91');
    assert.strictEqual(normalized, '+917304216840');
    assert.strictEqual(isValidPhone('+917304216840', '+91'), true);
  });

  await it('Handles Indian number entered with 91 prefix without duplicate country code', () => {
    const normalized = normalizePhone('917304216840', '+91');
    assert.strictEqual(normalized, '+917304216840');
    assert.strictEqual(isValidPhone('917304216840', '+91'), true);
  });

  await it('Handles Indian number entered with domestic trunk 0 without duplicate country code', () => {
    const normalized = normalizePhone('07304216840', '+91');
    assert.strictEqual(normalized, '+917304216840');
    assert.strictEqual(isValidPhone('07304216840', '+91'), true);
  });

  await it('Preserves 10-digit Indian mobile numbers whose national digits start with 91', () => {
    const normalized = normalizePhone('9123456789', '+91');
    assert.strictEqual(normalized, '+919123456789');
    assert.strictEqual(isValidPhone('9123456789', '+91'), true);
  });

  await it('De-duplicates accidentally doubled +9191 prefix', () => {
    const normalized = normalizePhone('+91917304216840', '+91');
    assert.strictEqual(normalized, '+917304216840');
  });

  await it('Handles formatting characters (spaces, dashes, parentheses)', () => {
    const normalized = normalizePhone(' 730-421 6840 ', '+91');
    assert.strictEqual(normalized, '+917304216840');
    assert.strictEqual(isValidPhone(' 730-421 6840 ', '+91'), true);
  });

  await it('Accepts ISO country code IN and 91 string as country code', () => {
    assert.strictEqual(normalizePhone('7304216840', 'IN'), '+917304216840');
    assert.strictEqual(normalizePhone('7304216840', '91'), '+917304216840');
    assert.strictEqual(isValidPhone('7304216840', 'IN'), true);
  });

  // ── Test Suite 2: International Numbers Normalization ──────────────
  console.log('\nSuite 2: International Numbers (No duplicate country code)');

  await it('US number: 10 digits to +1 E.164', () => {
    assert.strictEqual(normalizePhone('4155552671', '+1'), '+14155552671');
    assert.strictEqual(isValidPhone('4155552671', '+1'), true);
  });

  await it('US number with 1 prefix does not duplicate country code', () => {
    assert.strictEqual(normalizePhone('14155552671', '+1'), '+14155552671');
    assert.strictEqual(isValidPhone('14155552671', '+1'), true);
  });

  await it('US number already with +1 does not duplicate country code', () => {
    assert.strictEqual(normalizePhone('+14155552671', '+1'), '+14155552671');
    assert.strictEqual(isValidPhone('+14155552671', '+1'), true);
  });

  await it('UK number: trunk 0 stripped and +44 added', () => {
    assert.strictEqual(normalizePhone('07911123456', '+44'), '+447911123456');
    assert.strictEqual(isValidPhone('07911123456', '+44'), true);
  });

  await it('UK number: 44 prefix does not duplicate country code', () => {
    assert.strictEqual(normalizePhone('447911123456', '+44'), '+447911123456');
    assert.strictEqual(isValidPhone('447911123456', '+44'), true);
  });

  await it('UK number: already with +44 does not duplicate', () => {
    assert.strictEqual(normalizePhone('+447911123456', '+44'), '+447911123456');
    assert.strictEqual(isValidPhone('+447911123456', '+44'), true);
  });

  await it('UAE number: national digits to +971 E.164', () => {
    assert.strictEqual(normalizePhone('501234567', '+971'), '+971501234567');
    assert.strictEqual(isValidPhone('501234567', '+971'), true);
  });

  await it('UAE number: with 971 prefix does not duplicate country code', () => {
    assert.strictEqual(normalizePhone('971501234567', '+971'), '+971501234567');
    assert.strictEqual(isValidPhone('971501234567', '+971'), true);
  });

  await it('UAE number: already with +971 does not duplicate', () => {
    assert.strictEqual(normalizePhone('+971501234567', '+971'), '+971501234567');
    assert.strictEqual(isValidPhone('+971501234567', '+971'), true);
  });

  // ── Test Suite 3: Invalid and Incomplete Numbers ───────────────────
  console.log('\nSuite 3: Validation of Invalid & Incomplete Numbers');

  await it('Rejects incomplete phone number (less than 10 digits for India)', () => {
    assert.strictEqual(isValidPhone('730421', '+91'), false);
    assert.strictEqual(isValidPhone('730421684', '+91'), false);
  });

  await it('Rejects Indian mobile number starting with invalid leading digit (e.g. 5, 4, 3, 2, 1)', () => {
    assert.strictEqual(isValidPhone('5304216840', '+91'), false);
    assert.strictEqual(isValidPhone('1234567890', '+91'), false);
    assert.strictEqual(isValidPhone('0123456789', '+91'), false);
  });

  await it('Rejects all-repeated digits', () => {
    assert.strictEqual(isValidPhone('0000000000', '+91'), false);
    assert.strictEqual(isValidPhone('1111111111', '+91'), false);
    assert.strictEqual(isValidPhone('9999999999', '+91'), false);
  });

  await it('Rejects numbers with alphabetical or special characters', () => {
    assert.strictEqual(isValidPhone('730421684a', '+91'), false);
    assert.strictEqual(isValidPhone('730421684#', '+91'), false);
    assert.strictEqual(isValidPhone('+91+917304216840', '+91'), false);
  });

  await it('Rejects empty or non-string inputs', () => {
    assert.strictEqual(isValidPhone('', '+91'), false);
    assert.strictEqual(isValidPhone(null, '+91'), false);
    assert.strictEqual(isValidPhone(undefined, '+91'), false);
    assert.strictEqual(isValidPhone(12345, '+91'), false);
  });

  // ── Test Suite 4: Twilio Verify Request "To" Parameter & Safety ──
  console.log('\nSuite 4: Twilio Verify Request "To" Parameter & Safety');

  await it('Verifies Twilio Verify service intercepts invalid / non-E.164 phone formats safely', async () => {
    // Ensure twilio credentials exist for this test step
    const origSid = process.env.TWILIO_ACCOUNT_SID;
    const origToken = process.env.TWILIO_AUTH_TOKEN;
    const origService = process.env.TWILIO_VERIFY_SERVICE_SID;

    process.env.TWILIO_ACCOUNT_SID = origSid || 'ACmockmockmockmockmockmockmockmock';
    process.env.TWILIO_AUTH_TOKEN = origToken || 'mockauthtokenmockauthtoken1234';
    process.env.TWILIO_VERIFY_SERVICE_SID = origService || 'VAmockmockmockmockmockmockmockmock';

    try {
      const result = await smsService.sendPhoneOTP({ phone: '7304216840' }); // Non-E.164 (missing +)
      assert.strictEqual(result.success, false);
      assert.strictEqual(result.message.includes('Invalid phone number format'), true);
      // Ensure credentials and secrets are never exposed
      assert.strictEqual(result.message.includes('TWILIO'), false);
      assert.strictEqual(result.message.includes('AC'), false);
    } finally {
      process.env.TWILIO_ACCOUNT_SID = origSid;
      process.env.TWILIO_AUTH_TOKEN = origToken;
      process.env.TWILIO_VERIFY_SERVICE_SID = origService;
    }
  });

  await it('Verifies Twilio Verify service intercepts empty phone safely', async () => {
    const origSid = process.env.TWILIO_ACCOUNT_SID;
    const origToken = process.env.TWILIO_AUTH_TOKEN;
    const origService = process.env.TWILIO_VERIFY_SERVICE_SID;

    process.env.TWILIO_ACCOUNT_SID = origSid || 'ACmockmockmockmockmockmockmockmock';
    process.env.TWILIO_AUTH_TOKEN = origToken || 'mockauthtokenmockauthtoken1234';
    process.env.TWILIO_VERIFY_SERVICE_SID = origService || 'VAmockmockmockmockmockmockmockmock';

    try {
      const result = await smsService.sendPhoneOTP({ phone: '' });
      assert.strictEqual(result.success, false);
      assert.strictEqual(result.message.includes('Invalid phone number format'), true);
    } finally {
      process.env.TWILIO_ACCOUNT_SID = origSid;
      process.env.TWILIO_AUTH_TOKEN = origToken;
      process.env.TWILIO_VERIFY_SERVICE_SID = origService;
    }
  });

  await it('Verifies Twilio Verify service reports unconfigured safely without leaking paths or keys', async () => {
    const origSid = process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_ACCOUNT_SID;

    try {
      const result = await smsService.sendPhoneOTP({ phone: '+917304216840' });
      assert.strictEqual(result.success, false);
      assert.strictEqual(result.configured, false);
      assert.strictEqual(result.message.includes('not configured'), true);
      assert.strictEqual(result.message.includes('.env'), false);
    } finally {
      process.env.TWILIO_ACCOUNT_SID = origSid;
    }
  });

  await it('Verifies Twilio Verify service formats E.164 "To" parameter correctly', () => {
    const normalized = normalizePhone('7304216840', '+91');
    const params = new URLSearchParams({
      To: normalized,
      Channel: 'sms'
    });
    assert.strictEqual(params.get('To'), '+917304216840');
    assert.strictEqual(params.get('To').startsWith('+91'), true);
    assert.strictEqual(params.get('To').length, 13);
  });

  await it('Verifies Twilio Verify Check formats E.164 "To" parameter correctly', () => {
    const normalized = normalizePhone('7304216840', '+91');
    const params = new URLSearchParams({
      To: normalized,
      Code: '123456'
    });
    assert.strictEqual(params.get('To'), '+917304216840');
    assert.strictEqual(params.get('Code'), '123456');
  });

  // ── Summary ────────────────────────────────────────────────────────
  console.log('\n====================================================');
  console.log(`TEST RESULTS: ${passedTests}/${totalTests} tests passed`);
  console.log('====================================================\n');

  if (passedTests !== totalTests) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
