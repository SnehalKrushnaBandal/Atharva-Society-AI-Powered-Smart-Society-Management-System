/**
 * SMS Verification Service
 * Integrates with Twilio Verify v2 REST API using native fetch.
 * Does not simulate delivery or mark phone verified without successful provider verification.
 */

const isTwilioConfigured = () => {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_VERIFY_SERVICE_SID
  );
};

/**
 * Send Phone Verification OTP via Twilio Verify
 * @param {Object} data
 * @param {string} data.phone - E.164 formatted phone number (e.g. +919876543210)
 * @returns {Promise<{success: boolean, message: string, sid?: string, configured: boolean}>}
 */
exports.sendPhoneOTP = async ({ phone }) => {
  if (!isTwilioConfigured()) {
    return {
      success: false,
      configured: false,
      message: 'SMS verification provider is not configured. Please contact the administrator.'
    };
  }

  // Pre-validate that recipient number strictly conforms to E.164 before dispatching to Twilio
  if (!phone || !/^\+[1-9]\d{6,14}$/.test(phone)) {
    return {
      success: false,
      configured: true,
      message: 'Invalid phone number format. Please provide a valid mobile number with country code.'
    };
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID;

  const url = `https://verify.twilio.com/v2/Services/${serviceSid}/Verifications`;

  const body = new URLSearchParams({
    To: phone,
    Channel: 'sms'
  });

  const basicAuth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: body.toString()
    });

    const result = await res.json();

    if (!res.ok) {
      console.error('Twilio Verify send request failed. HTTP status:', res.status, 'code:', result?.code);
      let userMessage = 'Failed to send SMS verification code. Please try again.';
      if (result?.code === 60200) {
        userMessage = 'Invalid phone number format. Please check your mobile number.';
      } else if (result?.code === 60203) {
        userMessage = 'Max verification attempts reached for this phone number. Please try again later.';
      } else if (result?.code === 60212 || res.status === 429) {
        userMessage = 'Too many requests. Please wait a moment and try again.';
      } else if (result?.code === 21608) {
        userMessage = 'Twilio trial account restriction: this recipient number must be added as a verified caller ID in the Twilio Console, or upgrade the account.';
      } else if (result?.code === 21211 || result?.code === 21614) {
        userMessage = 'The mobile number provided is invalid or not reachable.';
      } else if (res.status === 400) {
        userMessage = 'Invalid request. Please check your mobile number and try again.';
      }
      return {
        success: false,
        configured: true,
        message: userMessage
      };
    }

    return {
      success: true,
      configured: true,
      sid: result.sid,
      message: 'Verification code sent via SMS.'
    };
  } catch (err) {
    console.error('Twilio request error:', err.message);
    return {
      success: false,
      configured: true,
      message: 'Network error communicating with SMS provider. Please try again.'
    };
  }
};

/**
 * Verify Phone OTP code with Twilio Verify
 * @param {Object} data
 * @param {string} data.phone - E.164 formatted phone number
 * @param {string} data.otp - 6-digit code entered by user
 * @returns {Promise<{success: boolean, verified: boolean, message: string, configured: boolean}>}
 */
exports.verifyPhoneOTP = async ({ phone, otp }) => {
  if (!isTwilioConfigured()) {
    return {
      success: false,
      verified: false,
      configured: false,
      message: 'SMS verification provider is not configured. Please contact the administrator.'
    };
  }

  // Pre-validate that recipient number strictly conforms to E.164
  if (!phone || !/^\+[1-9]\d{6,14}$/.test(phone)) {
    return {
      success: false,
      verified: false,
      configured: true,
      message: 'Invalid phone number format. Please provide a valid mobile number with country code.'
    };
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID;

  const url = `https://verify.twilio.com/v2/Services/${serviceSid}/VerificationCheck`;

  const body = new URLSearchParams({
    To: phone,
    Code: otp
  });

  const basicAuth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: body.toString()
    });

    const result = await res.json();

    if (!res.ok) {
      console.error('Twilio Verify check request failed. HTTP status:', res.status, 'code:', result?.code);
      let userMessage = 'Invalid or expired phone verification code.';
      if (result?.code === 60202) {
        userMessage = 'Too many failed verification attempts. Please request a new code.';
      } else if (result?.code === 20404 || result?.code === 60200) {
        userMessage = 'Verification code has expired or was not requested. Please request a new code.';
      }
      return {
        success: false,
        verified: false,
        configured: true,
        message: userMessage
      };
    }

    if (result.status === 'approved') {
      return {
        success: true,
        verified: true,
        configured: true,
        message: 'Phone number verified successfully.'
      };
    }

    return {
      success: false,
      verified: false,
      configured: true,
      message: 'Invalid verification code. Please check and try again.'
    };
  } catch (err) {
    console.error('Twilio verify request error:', err.message);
    return {
      success: false,
      verified: false,
      configured: true,
      message: 'Network error checking verification code. Please try again.'
    };
  }
};

exports.isConfigured = isTwilioConfigured;
