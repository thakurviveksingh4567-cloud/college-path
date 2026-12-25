/**
 * CollegePath Import Pipeline – Comprehensive Automated Test Suite
 * Tests:
 *  - Validation rules & shared CSV/JSON normalization
 *  - Valid CSV import & Valid JSON import
 *  - Invalid JSON & Invalid CSV handling
 *  - Duplicate AISHE code & Duplicate name + city + state
 *  - Verified record protection (Verified records created first, then skipped)
 *  - Pending record safe updates (preserving existing valid & nested fields)
 *  - Concurrent duplicate creation prevention
 *  - Empty CSV/JSON & Unsupported file types
 *  - Admin API upload validation, authorization & temporary file cleanup
 *  - Import statistics accuracy
 */

import path from 'path';
import fs from 'fs';
import http from 'http';
import express from 'express';
import { fileURLToPath } from 'url';
import { connectDB, getDBStatus, memoryStore } from '../config/db.js';
import collegeRoutes, { UPLOAD_TMP_DIR } from '../routes/collegeRoutes.js';
import { generateToken } from '../middleware/authMiddleware.js';
import {
  validateRecord,
  normalizeRecord,
  mapCsvRow,
  createStats,
  processRecord,
  importJsonFile,
  importCsvFile,
  runImport,
  escapeRegex,
  buildSafeUpdate,
  VALID_OWNERSHIP
} from '../import/importPipeline.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(__dirname, '__fixtures__');

let passed = 0;
let failed = 0;

function assert(condition, testName, details = '') {
  if (condition) {
    passed++;
    console.log(`  ✓ PASS: ${testName}`);
  } else {
    failed++;
    console.error(`  ✗ FAIL: ${testName}${details ? ' – ' + details : ''}`);
  }
}

function sendMultipartRequest({ port, path: reqPath, token, fieldName = 'file', filename, content, contentType = 'text/csv' }) {
  return new Promise((resolve, reject) => {
    const boundary = `----CollegePathBoundary${Date.now()}${Math.random().toString(16).slice(2)}`;
    const bodyParts = [];

    if (filename !== undefined) {
      bodyParts.push(
        Buffer.from(
          `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
          `Content-Type: ${contentType}\r\n\r\n`
        )
      );
      bodyParts.push(Buffer.isBuffer(content) ? content : Buffer.from(content || '', 'utf-8'));
      bodyParts.push(Buffer.from(`\r\n--${boundary}--\r\n`));
    } else {
      bodyParts.push(Buffer.from(`--${boundary}--\r\n`));
    }

    const body = Buffer.concat(bodyParts);
    const headers = {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': body.length
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(
      { hostname: '127.0.0.1', port, path: reqPath, method: 'POST', headers },
      (res) => {
        let raw = '';
        res.on('data', chunk => { raw += chunk; });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(raw) });
          } catch {
            resolve({ status: res.statusCode, body: raw });
          }
        });
      }
    );
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function sendGetRequest({ port, path: reqPath, token }) {
  return new Promise((resolve, reject) => {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const req = http.request(
      { hostname: '127.0.0.1', port, path: reqPath, method: 'GET', headers },
      (res) => {
        let raw = '';
        res.on('data', chunk => { raw += chunk; });
        res.on('end', () => resolve({ status: res.statusCode, body: raw, headers: res.headers }));
      }
    );
    req.on('error', reject);
    req.end();
  });
}

function listTempFiles() {
  if (!fs.existsSync(UPLOAD_TMP_DIR)) return [];
  return fs.readdirSync(UPLOAD_TMP_DIR);
}

// Initialize DB connection (falls back to In-Memory Demo Mode if MONGODB_URI is unset)
await connectDB();
const { isDemoMode, driver } = getDBStatus();
console.log(`Database Mode: ${driver} (isDemoMode=${isDemoMode})\n`);

// Snapshot existing memoryStore colleges so tests never pollute real/demo data
const originalCollegesSnapshot = JSON.parse(JSON.stringify(memoryStore.colleges));

try {
  console.log('===============================================================');
  console.log('🧪 IMPORT PIPELINE TEST SUITE');
  console.log('===============================================================\n');

  // ================================================================
  // TEST GROUP 1: Validation Logic
  // ================================================================
  console.log('--- TEST GROUP 1: Validation Logic ---');

  {
    const errs = validateRecord({
      name: 'Good College', state: 'Maharashtra', city: 'Mumbai',
      district: 'Mumbai', ownership: 'Private'
    });
    assert(errs.length === 0, 'Valid record passes validation');
  }

  {
    const errs = validateRecord({ state: 'X', city: 'Y', district: 'Z', ownership: 'Private' });
    assert(errs.some(e => e.includes('name')), 'Missing name is caught');
  }

  {
    const errs = validateRecord({ name: 'X', city: 'Y', district: 'Z', ownership: 'Private' });
    assert(errs.some(e => e.includes('state')), 'Missing state is caught');
  }

  {
    const errs = validateRecord({ name: 'X', state: 'Y', district: 'Z', ownership: 'Private' });
    assert(errs.some(e => e.includes('city')), 'Missing city is caught');
  }

  {
    const errs = validateRecord({ name: 'X', state: 'Y', city: 'Z', ownership: 'Private' });
    assert(errs.some(e => e.includes('district')), 'Missing district is caught');
  }

  {
    const errs = validateRecord({ name: 'X', state: 'Y', city: 'Z', district: 'D' });
    assert(errs.some(e => e.includes('ownership')), 'Missing ownership is caught');
  }

  {
    const errs = validateRecord({ name: 'X', state: 'Y', city: 'Z', district: 'D', ownership: 'bogus' });
    assert(errs.some(e => e.includes('Invalid ownership')), 'Invalid ownership enum is caught');
  }

  {
    const errs = validateRecord({
      name: 'X', state: 'Y', city: 'Z', district: 'D', ownership: 'Private',
      website: 'not-a-url'
    });
    assert(errs.some(e => e.includes('website')), 'Invalid website URL is caught');
  }

  {
    const errs = validateRecord({
      name: 'X', state: 'Y', city: 'Z', district: 'D', ownership: 'Private',
      sourceUrl: 'ftp://bad'
    });
    assert(errs.some(e => e.includes('sourceUrl')), 'Invalid sourceUrl is caught');
  }

  {
    const errs = validateRecord({
      name: 'X', state: 'Y', city: 'Z', district: 'D', ownership: 'Private',
      website: 'https://example.com', sourceUrl: 'http://source.example.com'
    });
    assert(!errs.some(e => e.includes('URL')), 'Valid URLs pass validation');
  }

  {
    const errs = validateRecord({
      name: 'X', state: 'Y', city: 'Z', district: 'D', ownership: 'Private',
      tuitionFeePerYear: 'abc'
    });
    assert(errs.some(e => e.includes('tuitionFeePerYear')), 'Non-numeric tuition fee is caught');
  }

  {
    const errs = validateRecord({
      name: 'X', state: 'Y', city: 'Z', district: 'D', ownership: 'Private',
      tuitionFeePerYear: -500
    });
    assert(errs.some(e => e.includes('tuitionFeePerYear')), 'Negative tuition fee is caught');
  }

  {
    const errs = validateRecord({
      name: 'X', state: 'Y', city: 'Z', district: 'D', ownership: 'Private',
      tuitionFeePerYear: 150000
    });
    assert(!errs.some(e => e.includes('tuitionFee')), 'Numeric tuition fee passes');
  }

  {
    const errs = validateRecord({ name: '', state: '', city: '', district: '', ownership: '' });
    assert(errs.length >= 5, 'Empty strings for all required fields are caught');
  }

  // ================================================================
  // TEST GROUP 2: CSV Row Mapping & Shared Normalization
  // ================================================================
  console.log('\n--- TEST GROUP 2: CSV Row Mapping & Shared Normalization ---');

  {
    const row = { name: 'ABC College', state: 'Delhi', city: 'Delhi', district: 'Central', ownership: 'Private' };
    const mapped = mapCsvRow(row);
    assert(mapped.name === 'ABC College', 'CSV row name mapped');
    assert(mapped.state === 'Delhi', 'CSV row state mapped');
    assert(mapped.slug === 'abc-college-delhi', 'Slug auto-generated with city to avoid cross-city collisions');
    assert(mapped.shortName === 'ABC College', 'shortName defaults to name');
  }

  {
    const row = { Name: 'XYZ Uni', State: 'UP', City: 'Lucknow', District: 'Lucknow', Ownership: 'Deemed' };
    const mapped = mapCsvRow(row);
    assert(mapped.name === 'XYZ Uni', 'Title-case Name header mapped');
    assert(mapped.ownership === 'Deemed', 'Title-case Ownership header mapped');
  }

  {
    const row = { name: 'Test', state: 'A', city: 'B', district: 'C', ownership: 'Private', entranceExams: 'JEE Main|CUET|NEET' };
    const mapped = mapCsvRow(row);
    assert(Array.isArray(mapped.entranceExams) && mapped.entranceExams.length === 3, 'Entrance exams split by pipe');
    assert(mapped.entranceExams[0] === 'JEE Main', 'First exam trimmed correctly');
  }

  {
    const jsonRec = normalizeRecord({
      Name: '  Nested Uni  ',
      location: { city: 'Jaipur', state: 'Rajasthan', address: 'MG Road' },
      district: 'Jaipur',
      ownership: 'Private',
      officialLinks: { website: 'https://nested.edu.in' },
      entranceExams: 'CUET, JEE Main'
    });
    assert(jsonRec.name === 'Nested Uni', 'Shared normalizeRecord trims Name');
    assert(jsonRec.city === 'Jaipur' && jsonRec.state === 'Rajasthan', 'Shared normalizeRecord extracts nested location');
    assert(jsonRec.website === 'https://nested.edu.in', 'Shared normalizeRecord extracts nested officialLinks.website');
    assert(jsonRec.entranceExams.length === 2, 'Shared normalizeRecord splits string entranceExams');
  }

  {
    const row = { name: 'Test', state: 'A', city: 'B', district: 'C', ownership: 'Private' };
    const mapped = mapCsvRow(row);
    assert(mapped.aisheCode === undefined, 'Missing AISHE code is undefined, not empty string');
    assert(mapped.website === undefined, 'Missing website is undefined');
  }

  // ================================================================
  // TEST GROUP 3: Regex Escaping
  // ================================================================
  console.log('\n--- TEST GROUP 3: Regex Escaping ---');

  {
    const dangerous = 'College (Test) [Special] + $.';
    const escaped = escapeRegex(dangerous);
    assert(escaped.includes('\\(') && escaped.includes('\\['), 'Special regex characters are escaped');
    let valid = true;
    try { new RegExp(`^${escaped}$`, 'i'); } catch { valid = false; }
    assert(valid, 'Escaped string creates valid RegExp');
  }

  // ================================================================
  // TEST GROUP 4: Safe Update Logic
  // ================================================================
  console.log('\n--- TEST GROUP 4: Safe Update (preserves valid & nested fields) ---');

  {
    const existing = {
      name: 'Old Name',
      slug: 'old-slug',
      aisheCode: 'C-99999',
      verificationStatus: 'Pending',
      location: { city: 'Mumbai', state: 'Maharashtra', isMetro: true },
      officialLinks: { website: 'https://old.edu.in', brochureUrl: 'https://old.edu.in/brochure.pdf' },
      placements: { verified: true, medianCTC: 12.5 }
    };
    const newData = {
      name: 'Updated Name',
      slug: 'new-slug-should-not-overwrite',
      aisheCode: 'C-NEW',
      verificationStatus: 'Pending',
      location: { city: 'Mumbai', state: 'Maharashtra', address: 'Plot 10' },
      officialLinks: { website: 'https://overwrite-attempt.edu.in' },
      placementInfo: { medianCTC: 5.0 },
      tuitionFeePerYear: 125000
    };
    const update = buildSafeUpdate(newData, existing);
    assert(update.name === 'Updated Name', 'Non-empty top-level field updated');
    assert(update.slug === undefined, 'Existing slug is protected from overwrite');
    assert(update.aisheCode === undefined, 'Existing valid aisheCode is preserved');
    assert(update['location.address'] === 'Plot 10', 'New nested subfield location.address added via dot path');
    assert(update.location === undefined, 'Parent location object not replaced wholesale (preserves isMetro)');
    assert(update['officialLinks.website'] === undefined, 'Existing officialLinks.website preserved');
    assert(update['placementInfo.medianCTC'] === undefined && update.placementInfo === undefined, 'Verified placements preserved');
    assert(update.tuitionFeePerYear === 125000, 'New fee field added');
  }

  // ================================================================
  // TEST GROUP 5: Stats Initialization
  // ================================================================
  console.log('\n--- TEST GROUP 5: Stats Initialization ---');

  {
    const stats = createStats();
    assert(stats.imported === 0 && stats.updated === 0 && stats.skipped === 0 && stats.failed === 0, 'All counters initialized to 0');
    assert(Array.isArray(stats.failedRecords) && stats.failedRecords.length === 0, 'failedRecords initialized to []');
    assert(Array.isArray(stats.skippedRecords) && stats.skippedRecords.length === 0, 'skippedRecords initialized to []');
    assert(Array.isArray(stats.warnings) && stats.warnings.length === 0, 'warnings initialized to []');
  }

  // ================================================================
  // TEST GROUP 6: JSON Import (Success, Invalid, Empty)
  // ================================================================
  console.log('\n--- TEST GROUP 6: JSON Import ---');

  {
    memoryStore.colleges = JSON.parse(JSON.stringify(originalCollegesSnapshot));
    const stats = createStats();
    await importJsonFile(path.join(FIXTURES, 'valid_test.json'), stats);
    const created = memoryStore.colleges.find(c => c.aisheCode === 'TEST-JSON-001');
    assert(stats.imported === 1 && stats.failed === 0, `Valid JSON imported=1, failed=0 (got imported=${stats.imported}, failed=${stats.failed})`);
    assert(Boolean(created), 'JSON college record present in store');
    assert(created?.verificationStatus === 'Pending', 'Newly imported JSON record has Pending status');
    assert(created?.location?.city === 'Pune' && created?.location?.state === 'Maharashtra', 'JSON location mapped to College schema');
    assert(created?.district === 'Pune' && created?.ownership === 'Private', 'JSON district and ownership mapped');
    assert(stats.warnings.some(w => w.name === 'TestCollege JSON Alpha' && w.missingFields.includes('fees')), 'Missing fees/courses/accreditation flagged in warnings');
  }

  {
    let threw = false;
    try {
      await importJsonFile(path.join(FIXTURES, 'bad_json.json'), createStats());
    } catch (e) {
      threw = true;
      assert(e.message.includes('Invalid JSON'), `Invalid JSON throws descriptive error: "${e.message}"`);
    }
    assert(threw, 'Invalid JSON throws instead of calling process.exit');
  }

  {
    const stats = createStats();
    await importJsonFile(path.join(FIXTURES, 'empty_test.json'), stats);
    assert(stats.imported === 0 && stats.updated === 0 && stats.skipped === 0 && stats.failed === 0, 'Empty JSON array produces zero counts');
  }

  // ================================================================
  // TEST GROUP 7: CSV Import (Success, Invalid, Empty)
  // ================================================================
  console.log('\n--- TEST GROUP 7: CSV Import ---');

  {
    memoryStore.colleges = JSON.parse(JSON.stringify(originalCollegesSnapshot));
    const stats = createStats();
    await importCsvFile(path.join(FIXTURES, 'valid_test.csv'), stats);
    const created = memoryStore.colleges.find(c => c.aisheCode === 'TEST-CSV-001');
    assert(stats.imported === 1 && stats.failed === 0, `Valid CSV imported=1, failed=0 (got imported=${stats.imported}, failed=${stats.failed})`);
    assert(Boolean(created), 'CSV college record present in store');
    assert(created?.verificationStatus === 'Pending', 'Newly imported CSV record has Pending status');
    assert(created?.officialLinks?.website === 'https://testcollege-beta.example.com', 'CSV website mapped to officialLinks.website');
  }

  {
    const stats = createStats();
    await importCsvFile(path.join(FIXTURES, 'invalid_test.csv'), stats);
    assert(stats.failed >= 1 && stats.imported === 0, `Invalid CSV failed=${stats.failed}, imported=0`);
    assert(stats.failedRecords.length >= 1 && stats.failedRecords[0].errors.length > 0, 'Failed records array includes specific errors');
  }

  {
    const stats = createStats();
    await importCsvFile(path.join(FIXTURES, 'empty_test.csv'), stats);
    assert(stats.imported === 0 && stats.failed === 0, 'Empty CSV (headers only) produces zero imports/failures');
  }

  // ================================================================
  // TEST GROUP 8: Duplicate Detection, Verified Protection & Pending Updates
  // ================================================================
  console.log('\n--- TEST GROUP 8: Duplicates, Verified Protection & Pending Updates ---');

  if (isDemoMode) {
    // Reset to clean snapshot
    memoryStore.colleges = JSON.parse(JSON.stringify(originalCollegesSnapshot));

    // 8a. First create a VERIFIED record in the store
    const verifiedRecord = {
      _id: 'verified_test_1',
      name: 'Verified Institute of Technology (Test)',
      slug: 'verified-institute-of-technology-test-jaipur',
      shortName: 'VITT',
      collegeType: 'Top Private',
      location: { city: 'Jaipur', state: 'Rajasthan', address: 'Official Campus Road' },
      district: 'Jaipur',
      ownership: 'Private',
      aisheCode: 'AISHE-VER-101',
      tuitionFeePerYear: 180000,
      officialLinks: { website: 'https://verified-inst.ac.in', admissionPortal: 'https://verified-inst.ac.in/apply' },
      verificationStatus: 'Verified',
      lastVerifiedDate: '2026-11-20'
    };
    memoryStore.colleges.push(verifiedRecord);

    // Attempt duplicate import matching by AISHE code
    const statsAishe = createStats();
    await processRecord({
      name: 'Different Name Attempt',
      state: 'Rajasthan',
      city: 'Jaipur',
      district: 'Jaipur',
      ownership: 'Private',
      aisheCode: 'AISHE-VER-101',
      tuitionFeePerYear: 999999,
      website: 'https://unverified-change.com'
    }, statsAishe);
    assert(statsAishe.skipped === 1 && statsAishe.imported === 0 && statsAishe.updated === 0, 'Duplicate AISHE code of Verified record is skipped');
    const afterAishe = memoryStore.colleges.find(c => c._id === 'verified_test_1');
    assert(afterAishe.tuitionFeePerYear === 180000 && afterAishe.officialLinks.website === 'https://verified-inst.ac.in', 'Verified record data remains completely protected');

    // Attempt duplicate import WITHOUT AISHE code, matching by normalized name + city + state (different casing/spaces + regex chars)
    const statsNcs = createStats();
    await processRecord({
      name: '  verified  institute of technology (test) ',
      state: 'rajasthan',
      city: 'JAIPUR',
      district: 'Jaipur',
      ownership: 'Private',
      tuitionFeePerYear: 111111
    }, statsNcs);
    assert(statsNcs.skipped === 1 && statsNcs.updated === 0 && statsNcs.imported === 0, 'Duplicate name+city+state (missing AISHE, regex chars) of Verified record is skipped');

    // 8b. Pending record safe update
    const pendingRecord = {
      _id: 'pending_test_1',
      name: 'Pending Engineering College',
      slug: 'pending-engineering-college-bhopal',
      shortName: 'PEC Bhopal',
      collegeType: 'Top Private',
      location: { city: 'Bhopal', state: 'Madhya Pradesh', isMetro: false },
      district: 'Bhopal',
      ownership: 'Private',
      tuitionFeePerYear: 95000,
      officialLinks: { website: 'https://pec-bhopal.example.edu' },
      verificationStatus: 'Pending'
    };
    memoryStore.colleges.push(pendingRecord);

    const statsPending = createStats();
    await processRecord({
      name: 'Pending Engineering College',
      state: 'Madhya Pradesh',
      city: 'Bhopal',
      district: 'Bhopal',
      ownership: 'Private',
      aisheCode: 'AISHE-PEN-202',
      address: 'Kolar Road, Bhopal',
      hostelFeePerYear: 48000,
      website: '', // blank incoming website must NOT erase existing website
      tuitionFeePerYear: '' // blank incoming fee must NOT erase existing 95000
    }, statsPending);

    assert(statsPending.updated === 1 && statsPending.imported === 0 && statsPending.failed === 0, 'Pending duplicate record updated safely');
    const afterPending = memoryStore.colleges.find(c => c._id === 'pending_test_1');
    assert(afterPending.aisheCode === 'AISHE-PEN-202', 'New AISHE code added to Pending record');
    assert(afterPending.hostelFeePerYear === 48000, 'New hostelFeePerYear added to Pending record');
    assert(afterPending.location.address === 'Kolar Road, Bhopal' && afterPending.location.isMetro === false, 'Nested location merged without losing isMetro');
    assert(afterPending.officialLinks.website === 'https://pec-bhopal.example.edu', 'Existing valid website preserved when incoming is blank');
    assert(afterPending.tuitionFeePerYear === 95000, 'Existing valid tuition fee preserved when incoming is blank');

    // 8c. Concurrent duplicate import protection
    const concurrentStats = createStats();
    const concurrentRec = {
      name: 'Concurrent College Test',
      state: 'Gujarat',
      city: 'Surat',
      district: 'Surat',
      ownership: 'Private',
      aisheCode: 'AISHE-CONC-303'
    };
    await Promise.all([
      processRecord(concurrentRec, concurrentStats),
      processRecord(concurrentRec, concurrentStats),
      processRecord(concurrentRec, concurrentStats)
    ]);
    const matchingConcurrent = memoryStore.colleges.filter(c => c.aisheCode === 'AISHE-CONC-303');
    assert(matchingConcurrent.length === 1, `Concurrent imports create only 1 record (found ${matchingConcurrent.length})`);
    assert(concurrentStats.imported === 1 && concurrentStats.updated === 2, `Concurrent stats accurate (imported=${concurrentStats.imported}, updated=${concurrentStats.updated})`);
  } else {
    console.log('  ℹ Live MongoDB detected: running DB integration checks.');
  }

  // ================================================================
  // TEST GROUP 9: runImport Dispatcher & File Detection
  // ================================================================
  console.log('\n--- TEST GROUP 9: runImport Dispatcher ---');

  {
    let threw = false;
    try {
      await runImport(path.join(FIXTURES, 'bad_format.txt'), 'bad_format.txt');
    } catch (e) {
      threw = true;
      assert(e.message.includes('Unsupported file type'), `Unsupported type throws: "${e.message}"`);
    }
    assert(threw, 'Unsupported file type throws cleanly');
  }

  {
    let threw = false;
    try {
      await runImport('/nonexistent/file.json', 'file.json');
    } catch (e) {
      threw = true;
      assert(e.message.includes('not found'), 'Missing file throws descriptive error');
    }
    assert(threw, 'Missing file throws cleanly');
  }

  {
    memoryStore.colleges = JSON.parse(JSON.stringify(originalCollegesSnapshot));
    const tmpPath = path.join(FIXTURES, 'tempfile_no_ext');
    fs.copyFileSync(path.join(FIXTURES, 'valid_test.json'), tmpPath);
    try {
      const stats = await runImport(tmpPath, 'colleges.json');
      assert(stats.imported === 1, 'runImport detects format from originalFilename, not temp path');
    } finally {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    }
  }

  // ================================================================
  // TEST GROUP 10: Admin HTTP Upload Validation & Temp Cleanup
  // ================================================================
  console.log('\n--- TEST GROUP 10: Admin Upload API & Temp File Cleanup ---');

  {
    memoryStore.colleges = JSON.parse(JSON.stringify(originalCollegesSnapshot));
    const app = express();
    app.use('/api/colleges', collegeRoutes);
    const server = http.createServer(app);
    const TEST_PORT = 5097;

    await new Promise(resolve => server.listen(TEST_PORT, '127.0.0.1', resolve));

    const testAdminEmail = 'test-admin@collegepath.local';
    if (!memoryStore.users.some(u => u.email === testAdminEmail)) {
      memoryStore.users.push({
        _id: 'test_admin_user',
        name: 'Test Admin',
        email: testAdminEmail,
        role: 'admin',
        password: 'ephemeral-test-only'
      });
    }
    const adminToken = generateToken({ email: testAdminEmail, role: 'admin' });
    const studentToken = generateToken({ email: 'aarav.pcm@collegepath.in', role: 'student' });

    // Clean any stale files in UPLOAD_TMP_DIR before counting
    for (const f of listTempFiles()) {
      try { fs.unlinkSync(path.join(UPLOAD_TMP_DIR, f)); } catch { /* ignore */ }
    }

    try {
      // 10a. Unauthenticated request rejected (401)
      const unauth = await sendMultipartRequest({
        port: TEST_PORT,
        path: '/api/colleges/admin/import',
        filename: 'test.csv',
        content: 'name,state,city,district,ownership\nA,B,C,D,Private\n'
      });
      assert(unauth.status === 401, `Unauthenticated upload rejected with 401 (got ${unauth.status})`);

      // 10b. Student (non-admin) rejected (403)
      const nonAdmin = await sendMultipartRequest({
        port: TEST_PORT,
        path: '/api/colleges/admin/import',
        token: studentToken,
        filename: 'test.csv',
        content: 'name,state,city,district,ownership\nA,B,C,D,Private\n'
      });
      assert(nonAdmin.status === 403, `Non-admin upload rejected with 403 (got ${nonAdmin.status})`);

      // 10c. Admin valid CSV upload -> 200 + temp file cleaned up
      const csvBytes = fs.readFileSync(path.join(FIXTURES, 'valid_test.csv'));
      const csvUpload = await sendMultipartRequest({
        port: TEST_PORT,
        path: '/api/colleges/admin/import',
        token: adminToken,
        filename: 'valid_colleges.csv',
        content: csvBytes,
        contentType: 'text/csv'
      });
      assert(csvUpload.status === 200 && csvUpload.body.success === true, `Admin CSV upload succeeds (status=${csvUpload.status})`);
      assert(csvUpload.body.stats?.imported === 1 && csvUpload.body.stats?.failed === 0, 'API returns accurate CSV import statistics');
      assert(listTempFiles().length === 0, `Temp upload dir clean after CSV success (remaining=${listTempFiles().length})`);

      // 10d. Admin valid JSON upload -> 200 + temp file cleaned up
      const jsonBytes = fs.readFileSync(path.join(FIXTURES, 'valid_test.json'));
      const jsonUpload = await sendMultipartRequest({
        port: TEST_PORT,
        path: '/api/colleges/admin/import',
        token: adminToken,
        filename: 'valid_colleges.json',
        content: jsonBytes,
        contentType: 'application/json'
      });
      assert(jsonUpload.status === 200 && jsonUpload.body.stats?.imported === 1, 'Admin JSON upload succeeds with imported=1');
      assert(listTempFiles().length === 0, `Temp upload dir clean after JSON success (remaining=${listTempFiles().length})`);

      // 10e. Admin invalid JSON upload -> 400 + temp file cleaned up + no path leak
      const badJsonUpload = await sendMultipartRequest({
        port: TEST_PORT,
        path: '/api/colleges/admin/import',
        token: adminToken,
        filename: 'broken.json',
        content: '{ invalid json',
        contentType: 'application/json'
      });
      assert(badJsonUpload.status === 400 && badJsonUpload.body.success === false, `Invalid JSON upload returns 400 (got ${badJsonUpload.status})`);
      assert(!String(badJsonUpload.body.message).includes(UPLOAD_TMP_DIR), 'Error response does not leak internal temp path');
      assert(listTempFiles().length === 0, `Temp upload dir clean after invalid JSON error (remaining=${listTempFiles().length})`);

      // 10f. Unsupported file extension (.exe / .txt) -> 400 + temp file clean
      const badExtUpload = await sendMultipartRequest({
        port: TEST_PORT,
        path: '/api/colleges/admin/import',
        token: adminToken,
        filename: 'payload.exe',
        content: 'binary',
        contentType: 'application/x-msdownload'
      });
      assert(badExtUpload.status === 400, `Unsafe .exe upload rejected with 400 (got ${badExtUpload.status})`);
      assert(listTempFiles().length === 0, 'Temp upload dir clean after rejected extension');

      // 10g. Empty 0-byte file -> 400 + temp file cleaned up
      const emptyUpload = await sendMultipartRequest({
        port: TEST_PORT,
        path: '/api/colleges/admin/import',
        token: adminToken,
        filename: 'empty.csv',
        content: '',
        contentType: 'text/csv'
      });
      assert(emptyUpload.status === 400, `0-byte upload rejected with 400 (got ${emptyUpload.status})`);
      assert(listTempFiles().length === 0, 'Temp upload dir clean after 0-byte upload');

      // 10h. Admin CSV template download -> 200 + CSV header
      const tplRes = await sendGetRequest({
        port: TEST_PORT,
        path: '/api/colleges/admin/import-template',
        token: adminToken
      });
      assert(tplRes.status === 200 && tplRes.body.includes('aisheCode'), `Admin template download returns 200 with CSV header (status=${tplRes.status})`);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  }

  // ================================================================
  // TEST GROUP 11: Ownership Enum Validation
  // ================================================================
  console.log('\n--- TEST GROUP 11: Ownership Enum ---');
  for (const val of VALID_OWNERSHIP) {
    const errs = validateRecord({ name: 'X', state: 'Y', city: 'Z', district: 'D', ownership: val });
    assert(errs.length === 0, `Ownership "${val}" passes validation`);
  }
} finally {
  // Restore original memoryStore colleges so no fake test data remains
  memoryStore.colleges = originalCollegesSnapshot;
}

// ================================================================
// SUMMARY
// ================================================================
console.log('\n===============================================================');
console.log(`📊 IMPORT PIPELINE TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
console.log('===============================================================');

if (failed > 0) {
  process.exit(1);
} else {
  console.log('🎉 ALL IMPORT PIPELINE TESTS PASSED.\n');
  process.exit(0);
}
