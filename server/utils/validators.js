/**
 * Validate email format
 * Rejects incomplete addresses, multiple @ signs, missing domains, or invalid domain extensions
 * @param {string} email 
 * @returns {boolean}
 */
const isValidEmail = (email) => {
  if (!email || typeof email !== 'string') return false;
  const trimmed = email.trim();
  // Standard RFC email with valid domain extension (at least 2 alphabetic characters)
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return emailRegex.test(trimmed);
};

/**
 * Validate full name
 * Rejects empty names, purely numeric/symbolic names
 * Requires at least one letter, allows common name punctuation (spaces, dots, hyphens, apostrophes)
 * @param {string} name
 * @returns {boolean}
 */
const isValidName = (name) => {
  if (!name || typeof name !== 'string') return false;
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 100) return false;
  // Must contain at least one letter
  if (!/[a-zA-Z]/.test(trimmed)) return false;
  // Allow letters, spaces, dots, hyphens, and apostrophes
  return /^[a-zA-Z\s.'-]+$/.test(trimmed);
};

/**
 * Supported country ISO to calling dial codes map
 */
const ISO_TO_DIAL_MAP = {
  IN: '+91',
  AE: '+971',
  US: '+1',
  CA: '+1',
  GB: '+44',
  SG: '+65',
  AU: '+61',
  SA: '+966',
  QA: '+974',
  DE: '+49'
};

/**
 * Resolves a country calling code from country string or ISO code
 * @param {string} countryCode
 * @returns {string} E.g. '+91'
 */
const resolveCountryDialCode = (countryCode) => {
  if (!countryCode || typeof countryCode !== 'string') return '+91';
  const trimmed = countryCode.trim().toUpperCase();
  if (ISO_TO_DIAL_MAP[trimmed]) return ISO_TO_DIAL_MAP[trimmed];
  const digitsOnly = trimmed.replace(/[^\d]/g, '');
  if (!digitsOnly) return '+91';
  return `+${digitsOnly}`;
};

/**
 * Check if a phone string is a valid E.164 formatted number
 * @param {string} phone
 * @returns {boolean}
 */
const isValidE164 = (phone) => {
  return typeof phone === 'string' && /^\+[1-9]\d{6,14}$/.test(phone.trim());
};

/**
 * Normalize phone number into standard E.164 format (+[country code][subscriber digits])
 * Prevents duplicate country codes, handles international (+...) inputs, strips domestic trunk 0,
 * and formats properly for Twilio Verify and database storage.
 * @param {string} phone
 * @param {string} countryCode
 * @returns {string} E.164 formatted string (e.g. +919876543210)
 */
const normalizePhone = (phone, countryCode = '+91') => {
  if (!phone || typeof phone !== 'string') return '';
  let clean = phone.trim().replace(/[\s\-\(\)\.]/g, '');
  if (!clean) return '';

  const dialCode = resolveCountryDialCode(countryCode);
  const dialDigits = dialCode.replace(/^\+/, '');

  // Case 1: Phone already starts with '+'
  if (clean.startsWith('+')) {
    const rawDigits = clean.replace(/^\+/, '');
    if (!/^\d+$/.test(rawDigits)) return '';

    // De-duplicate accidental doubled country code prefix (e.g. +9191XXXXXXXXXX)
    if (dialDigits === '91' && rawDigits.startsWith('9191') && rawDigits.length === 14 && /^[6-9]\d{9}$/.test(rawDigits.slice(4))) {
      return `+91${rawDigits.slice(4)}`;
    }
    if (rawDigits.startsWith(dialDigits + dialDigits) && rawDigits.length > (dialDigits.length * 2 + 5)) {
      return `+${rawDigits.slice(dialDigits.length)}`;
    }
    return `+${rawDigits}`;
  }

  // Case 2: Phone does not start with '+'. Ensure clean is purely digits.
  if (!/^\d+$/.test(clean)) return '';

  let national = clean;

  // Specific de-duplication and trunk stripping for India (+91)
  if (dialDigits === '91') {
    if (national.startsWith('9191') && national.length === 14 && /^[6-9]\d{9}$/.test(national.slice(4))) {
      national = national.slice(4);
    } else if (national.startsWith('91') && national.length === 12 && /^[6-9]\d{9}$/.test(national.slice(2))) {
      national = national.slice(2);
    } else if (national.startsWith('0') && national.length === 11 && /^[6-9]\d{9}$/.test(national.slice(1))) {
      national = national.slice(1);
    }
    return `+91${national}`;
  }

  // Specific handling for North America (+1)
  if (dialDigits === '1') {
    if (national.startsWith('1') && national.length === 11 && /^[2-9]\d{9}$/.test(national.slice(1))) {
      national = national.slice(1);
    }
    return `+1${national}`;
  }

  // General international numbers: strip redundant country code if already prefixed
  if (national.startsWith(dialDigits) && national.length >= dialDigits.length + 7) {
    national = national.slice(dialDigits.length);
  }
  // Strip leading trunk 0 if present (e.g. UK 07..., UAE 05...)
  if (national.startsWith('0')) {
    national = national.slice(1);
  }

  return `+${dialDigits}${national}`;
};

/**
 * Validate phone number format
 * Validates that the number can be cleanly normalized into standard E.164 format (+[country code][subscriber number]).
 * For India (+91): exactly 10 national digits starting with 6, 7, 8, or 9, rejecting sequential or repeated digits.
 * For other countries: valid international format between 7 and 15 digits, rejecting repeated digits.
 * @param {string} phone 
 * @param {string} countryCode
 * @returns {boolean}
 */
const isValidPhone = (phone, countryCode = '+91') => {
  if (!phone || typeof phone !== 'string') return false;
  const normalized = normalizePhone(phone, countryCode);
  if (!normalized || !/^\+[1-9]\d{6,14}$/.test(normalized)) return false;

  const dialCode = resolveCountryDialCode(countryCode);
  const isIndia = dialCode === '+91' || normalized.startsWith('+91');

  if (isIndia) {
    if (!/^\+91[6-9]\d{9}$/.test(normalized)) return false;
    const nationalDigits = normalized.slice(3);
    if (/^(\d)\1{9}$/.test(nationalDigits)) return false;
    if (nationalDigits === '1234567890' || nationalDigits === '0123456789') return false;
    return true;
  }

  const digitsAfterPlus = normalized.slice(1);
  if (/^(\d)\1+$/.test(digitsAfterPlus)) return false;

  return true;
};

/**
 * Validate flat number format (e.g., 101, 102, 201)
 * @param {string} flatNo 
 * @returns {boolean}
 */
const isValidFlatNo = (flatNo) => {
  if (!flatNo || typeof flatNo !== 'string') return false;
  const flatRegex = /^[1-9]\d{2}$/;
  if (!flatRegex.test(flatNo)) return false;
  const floor = parseInt(flatNo.charAt(0), 10);
  const unit = parseInt(flatNo.substring(1), 10);
  return floor >= 1 && floor <= 4 && unit >= 1 && unit <= 10;
};

/**
 * Validate password strength
 * Requires:
 * - Minimum 8 characters
 * - At least one uppercase letter (A-Z)
 * - At least one lowercase letter (a-z)
 * - At least one digit (0-9)
 * - At least one special character (@#$!%&*)
 * - No spaces
 * @param {string} password 
 * @returns {object} { isValid, message }
 */
const validatePassword = (password) => {
  if (!password || typeof password !== 'string') {
    return { 
      isValid: false, 
      message: 'Password is required' 
    };
  }
  if (password.length < 8) {
    return { 
      isValid: false, 
      message: 'Password must be at least 8 characters long' 
    };
  }
  if (/\s/.test(password)) {
    return {
      isValid: false,
      message: 'Password must not contain spaces'
    };
  }
  if (!/[A-Z]/.test(password)) {
    return {
      isValid: false,
      message: 'Password must contain at least one uppercase letter (A-Z)'
    };
  }
  if (!/[a-z]/.test(password)) {
    return {
      isValid: false,
      message: 'Password must contain at least one lowercase letter (a-z)'
    };
  }
  if (!/[0-9]/.test(password)) {
    return {
      isValid: false,
      message: 'Password must contain at least one number (0-9)'
    };
  }
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(password)) {
    return {
      isValid: false,
      message: 'Password must contain at least one special character (e.g., @#$!%&*)'
    };
  }
  return { isValid: true, message: '' };
};

/**
 * Validate OTP format (6 digits)
 * @param {string} otp 
 * @returns {boolean}
 */
const isValidOTP = (otp) => {
  return /^\d{6}$/.test(otp);
};

/**
 * List of all flat numbers in the society
 * Format: Floor (1-4) + Unit (01-10)
 * Generates: 101, 102, ..., 110, 201, ..., 410
 */
const getAllFlatNumbers = () => {
  const flats = [];
  for (let floor = 1; floor <= 4; floor++) {
    for (let unit = 1; unit <= 10; unit++) {
      flats.push(`${floor}0${unit > 9 ? '' : ''}${unit}`);
    }
  }
  return flats;
};

// Predefined flat numbers (30-40 flats)
const FLAT_NUMBERS = [
  '101', '102', '103', '104', '105', '106', '107', '108', '109', '110',
  '201', '202', '203', '204', '205', '206', '207', '208', '209', '210',
  '301', '302', '303', '304', '305', '306', '307', '308', '309', '310',
  '401', '402', '403', '404', '405', '406', '407', '408', '409', '410'
];

module.exports = {
  isValidEmail,
  isValidName,
  isValidPhone,
  isValidE164,
  normalizePhone,
  isValidFlatNo,
  validatePassword,
  isValidOTP,
  getAllFlatNumbers,
  FLAT_NUMBERS
};
