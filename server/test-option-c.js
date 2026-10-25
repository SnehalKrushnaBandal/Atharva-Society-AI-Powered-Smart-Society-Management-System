require('dotenv').config({ path: './server/.env.local' });
const assert = require('assert');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('./models/User');
const { getPendingRegistrations, approveRegistration, rejectRegistration } = require('./controllers/user.controller');

console.log('====================================================');
console.log('RUNNING OPTION C (EMAIL OTP + MANAGER APPROVAL) TEST SUITE');
console.log('====================================================\n');

let passedTests = 0;
let totalTests = 0;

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

async function runTests() {
  console.log('Suite 1: User Model Approval Status Defaults');

  await it('Default User schema has approval_status="approved" and is_active=true (no disruption to seed/existing accounts)', () => {
    const defaultUser = new User({
      name: 'Existing Resident',
      email: 'existing@society.com',
      phone: '+919876543210',
      flat_no: '101',
      role: 'resident',
      password_hash: 'dummyhash123'
    });
    assert.strictEqual(defaultUser.approval_status, 'approved');
    assert.strictEqual(defaultUser.is_active, true);
    assert.strictEqual(defaultUser.is_email_verified, true);
    assert.strictEqual(defaultUser.is_phone_verified, false);
  });

  await it('Pending registration attributes are properly accepted by User model', () => {
    const pendingUser = new User({
      name: 'New Applicant',
      email: 'applicant@society.com',
      phone: '+919876543211',
      flat_no: '202',
      role: 'resident',
      resident_type: 'owner',
      password_hash: 'dummyhash123',
      approval_status: 'pending',
      is_active: false,
      is_email_verified: true,
      is_phone_verified: false
    });
    assert.strictEqual(pendingUser.approval_status, 'pending');
    assert.strictEqual(pendingUser.is_active, false);
    assert.strictEqual(pendingUser.is_email_verified, true);
    assert.strictEqual(pendingUser.is_phone_verified, false);
  });

  console.log('\nSuite 2: Authentication Middleware Enforcement');

  const { authenticate } = require('./middleware/auth.middleware');

  await it('authenticate middleware returns 403 for pending registration', async () => {
    const mockPendingUser = {
      _id: new mongoose.Types.ObjectId(),
      approval_status: 'pending',
      is_active: false
    };

    // Temporarily stub User.findById
    const originalFindById = User.findById;
    User.findById = () => ({
      select: () => Promise.resolve(mockPendingUser)
    });

    const jwtSecret = process.env.JWT_SECRET || 'testsecret123';
    process.env.JWT_SECRET = jwtSecret;
    const token = jwt.sign({ user_id: mockPendingUser._id }, jwtSecret);

    let statusCalled = null;
    let jsonCalled = null;

    const req = {
      cookies: {},
      headers: { authorization: `Bearer ${token}` }
    };
    const res = {
      status: (code) => {
        statusCalled = code;
        return {
          json: (data) => { jsonCalled = data; }
        };
      }
    };
    const next = () => {};

    await authenticate(req, res, next);
    User.findById = originalFindById;

    assert.strictEqual(statusCalled, 403);
    assert.strictEqual(jsonCalled.success, false);
    assert.strictEqual(jsonCalled.message.includes('pending approval'), true);
  });

  await it('authenticate middleware returns 403 for rejected registration', async () => {
    const mockRejectedUser = {
      _id: new mongoose.Types.ObjectId(),
      approval_status: 'rejected',
      is_active: false
    };

    const originalFindById = User.findById;
    User.findById = () => ({
      select: () => Promise.resolve(mockRejectedUser)
    });

    const jwtSecret = process.env.JWT_SECRET || 'testsecret123';
    const token = jwt.sign({ user_id: mockRejectedUser._id }, jwtSecret);

    let statusCalled = null;
    let jsonCalled = null;

    const req = {
      cookies: {},
      headers: { authorization: `Bearer ${token}` }
    };
    const res = {
      status: (code) => {
        statusCalled = code;
        return {
          json: (data) => { jsonCalled = data; }
        };
      }
    };

    await authenticate(req, res, () => {});
    User.findById = originalFindById;

    assert.strictEqual(statusCalled, 403);
    assert.strictEqual(jsonCalled.success, false);
    assert.strictEqual(jsonCalled.message.includes('rejected'), true);
  });

  console.log('\nSuite 3: Login Handler Enforcement');

  const authController = require('./controllers/auth.controller');

  await it('Login returns 403 when user credentials are valid but approval_status is pending', async () => {
    const originalFindOne = User.findOne;
    User.findOne = () => Promise.resolve({
      _id: new mongoose.Types.ObjectId(),
      email: 'pending@society.com',
      approval_status: 'pending',
      is_active: false,
      comparePassword: () => Promise.resolve(true)
    });

    let statusCalled = null;
    let jsonCalled = null;
    const req = {
      body: { email: 'pending@society.com', password: 'Password@123' }
    };
    const res = {
      status: (code) => {
        statusCalled = code;
        return {
          json: (data) => { jsonCalled = data; }
        };
      }
    };

    await authController.login(req, res, () => {});
    User.findOne = originalFindOne;

    assert.strictEqual(statusCalled, 403);
    assert.strictEqual(jsonCalled.success, false);
    assert.strictEqual(jsonCalled.message.includes('pending approval'), true);
  });

  await it('Login returns 403 with specific rejection reason when approval_status is rejected', async () => {
    const originalFindOne = User.findOne;
    User.findOne = () => Promise.resolve({
      _id: new mongoose.Types.ObjectId(),
      email: 'rejected@society.com',
      approval_status: 'rejected',
      rejection_reason: 'Incorrect flat lease agreement',
      is_active: false,
      comparePassword: () => Promise.resolve(true)
    });

    let statusCalled = null;
    let jsonCalled = null;
    const req = {
      body: { email: 'rejected@society.com', password: 'Password@123' }
    };
    const res = {
      status: (code) => {
        statusCalled = code;
        return {
          json: (data) => { jsonCalled = data; }
        };
      }
    };

    await authController.login(req, res, () => {});
    User.findOne = originalFindOne;

    assert.strictEqual(statusCalled, 403);
    assert.strictEqual(jsonCalled.success, false);
    assert.strictEqual(jsonCalled.message.includes('Incorrect flat lease agreement'), true);
  });

  console.log('\nSuite 4: Manager Approval & Rejection Logic');

  await it('approveRegistration prevents approving resident if flat occupancy rule violated', async () => {
    const applicantId = new mongoose.Types.ObjectId();
    const mockApplicant = {
      _id: applicantId,
      name: 'Second Owner Applicant',
      flat_no: '202',
      resident_type: 'owner',
      role: 'resident',
      approval_status: 'pending',
      is_active: false,
      save: async () => {}
    };

    const originalFindById = User.findById;
    const originalFindOne = User.findOne;

    User.findById = () => Promise.resolve(mockApplicant);
    // Return existing active approved owner
    User.findOne = () => Promise.resolve({
      _id: new mongoose.Types.ObjectId(),
      name: 'First Owner',
      flat_no: '202',
      resident_type: 'owner',
      approval_status: 'approved',
      is_active: true
    });

    let statusCalled = null;
    let jsonCalled = null;

    const req = {
      params: { id: applicantId.toString() },
      user: { _id: new mongoose.Types.ObjectId() }
    };
    const res = {
      status: (code) => {
        statusCalled = code;
        return {
          json: (data) => { jsonCalled = data; }
        };
      }
    };

    await approveRegistration(req, res, () => {});

    User.findById = originalFindById;
    User.findOne = originalFindOne;

    assert.strictEqual(statusCalled, 400);
    assert.strictEqual(jsonCalled.success, false);
    assert.strictEqual(jsonCalled.message.includes('already has an active approved owner'), true);
  });

  await it('approveRegistration successfully approves applicant and activates account', async () => {
    const applicantId = new mongoose.Types.ObjectId();
    let saved = false;
    const mockApplicant = {
      _id: applicantId,
      name: 'Valid Applicant',
      flat_no: '304',
      resident_type: 'owner',
      role: 'resident',
      approval_status: 'pending',
      is_active: false,
      save: async function() { saved = true; },
      toJSON: function() { return { ...this }; }
    };

    const originalFindById = User.findById;
    const originalFindOne = User.findOne;

    User.findById = () => Promise.resolve(mockApplicant);
    User.findOne = () => Promise.resolve(null); // No existing resident in 304

    let statusCalled = null;
    let jsonCalled = null;
    const managerId = new mongoose.Types.ObjectId();

    const req = {
      params: { id: applicantId.toString() },
      user: { _id: managerId }
    };
    const res = {
      status: (code) => {
        statusCalled = code;
        return {
          json: (data) => { jsonCalled = data; }
        };
      }
    };

    await approveRegistration(req, res, () => {});

    User.findById = originalFindById;
    User.findOne = originalFindOne;

    assert.strictEqual(statusCalled, 200);
    assert.strictEqual(jsonCalled.success, true);
    assert.strictEqual(mockApplicant.approval_status, 'approved');
    assert.strictEqual(mockApplicant.is_active, true);
    assert.strictEqual(mockApplicant.approved_by, managerId);
    assert.notStrictEqual(mockApplicant.approved_at, null);
    assert.strictEqual(saved, true);
  });

  await it('rejectRegistration sets approval_status="rejected" and records rejection reason', async () => {
    const applicantId = new mongoose.Types.ObjectId();
    let saved = false;
    const mockApplicant = {
      _id: applicantId,
      name: 'Invalid Applicant',
      flat_no: '401',
      resident_type: 'tenant',
      role: 'resident',
      approval_status: 'pending',
      is_active: false,
      save: async function() { saved = true; },
      toJSON: function() { return { ...this }; }
    };

    const originalFindById = User.findById;
    User.findById = () => Promise.resolve(mockApplicant);

    let statusCalled = null;
    let jsonCalled = null;
    const managerId = new mongoose.Types.ObjectId();

    const req = {
      params: { id: applicantId.toString() },
      body: { reason: 'Cannot verify landlord agreement' },
      user: { _id: managerId }
    };
    const res = {
      status: (code) => {
        statusCalled = code;
        return {
          json: (data) => { jsonCalled = data; }
        };
      }
    };

    await rejectRegistration(req, res, () => {});
    User.findById = originalFindById;

    assert.strictEqual(statusCalled, 200);
    assert.strictEqual(jsonCalled.success, true);
    assert.strictEqual(mockApplicant.approval_status, 'rejected');
    assert.strictEqual(mockApplicant.is_active, false);
    assert.strictEqual(mockApplicant.rejection_reason, 'Cannot verify landlord agreement');
    assert.strictEqual(saved, true);
  });

  console.log('\n====================================================');
  console.log(`TEST SUMMARY: ${passedTests}/${totalTests} TESTS PASSED`);
  console.log('====================================================\n');

  if (passedTests !== totalTests) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
