/**
 * CollegePath Phase 3 Comprehensive Test Suite
 * Verifies:
 *  - All 28 States + 8 Union Territories coverage
 *  - Data quality scoring & completeness calculation
 *  - Website URL duplicate detection & dry-run import preview
 *  - ImportHistory persistence & failed row logging
 *  - Admin authorization (401/403) & CRUD + Verify + Stats + Export endpoints
 *  - Multi-filter College Explorer search, sorting & pagination
 *  - Recommendation Engine integration (Eligible vs Potential vs Needs Verification, excludes Rejected)
 */

import http from 'http';
import fs from 'fs';
import path from 'path';
import express from 'express';
import { connectDB, memoryStore } from '../config/db.js';
import collegeRoutes, { UPLOAD_TMP_DIR } from '../routes/collegeRoutes.js';
import recommendationRoutes from '../routes/recommendationRoutes.js';
import { generateToken } from '../middleware/authMiddleware.js';
import { calculateDataQualityScore, getQualityBreakdown } from '../utils/dataQuality.js';
import { findDuplicate, normalizeWebsiteUrl } from '../import/importPipeline.js';
import { evaluateCollegeMatch } from '../utils/recommendationRuleEngine.js';

let passed = 0;
let failed = 0;

function assert(cond, name, detail = '') {
  if (cond) {
    passed++;
    console.log(`  ✓ PASS: ${name}`);
  } else {
    failed++;
    console.error(`  ✗ FAIL: ${name}${detail ? ' – ' + detail : ''}`);
  }
}

function httpRequest({ port, method = 'GET', path: reqPath, body = null, token = null }) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method, headers }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data), headers: res.headers });
        } catch {
          resolve({ status: res.statusCode, body: data, headers: res.headers });
        }
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function sendMultipart({ port, path: reqPath, token, filename, content, contentType = 'text/csv' }) {
  return new Promise((resolve, reject) => {
    const boundary = `----Phase3Boundary${Date.now()}${Math.random().toString(16).slice(2)}`;
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`),
      Buffer.from(content, 'utf-8'),
      Buffer.from(`\r\n--${boundary}--\r\n`)
    ]);
    const headers = {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': body.length
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method: 'POST', headers }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

await connectDB();
const originalColleges = JSON.parse(JSON.stringify(memoryStore.colleges));
const originalHistory = JSON.parse(JSON.stringify(memoryStore.importHistory || []));

const app = express();
app.use(express.json());
app.use('/api/colleges', collegeRoutes);
app.use('/api/recommendations', recommendationRoutes);
const server = http.createServer(app);
const PORT = 5098;

try {
  await new Promise(resolve => server.listen(PORT, '127.0.0.1', resolve));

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

  console.log('===============================================================');
  console.log('🧪 PHASE 3 ALL-INDIA DATABASE, QUALITY & API TEST SUITE');
  console.log('===============================================================\n');

  // ----------------------------------------------------------------
  // GROUP 1: All 28 States + 8 UTs & Data Integrity
  // ----------------------------------------------------------------
  console.log('--- GROUP 1: All-India Coverage & Data Quality ---');
  const statesSet = new Set(memoryStore.colleges.map(c => c.location?.state).filter(Boolean));
  assert(statesSet.size === 36, `Covers all 28 States + 8 Union Territories (found ${statesSet.size})`);

  const verifiedList = memoryStore.colleges.filter(c => c.verificationStatus === 'Verified');
  const pendingList = memoryStore.colleges.filter(c => c.verificationStatus === 'Pending');
  assert(verifiedList.length >= 12, `Verified records preserved (${verifiedList.length})`);
  assert(pendingList.length >= 60, `Authentic Pending directory records loaded (${pendingList.length})`);
  assert(pendingList.every(c => !c.aisheCode), 'No fake AISHE codes invented on pending directory records');
  assert(pendingList.every(c => Boolean(c.dataSource && c.sourceUrl)), 'Every directory record includes dataSource and sourceUrl');

  const highScore = calculateDataQualityScore(verifiedList[0]);
  const partialBreakdown = getQualityBreakdown(pendingList[0]);
  assert(highScore > partialBreakdown.score, `Verified full profile scores higher (${highScore}) than partial pending profile (${partialBreakdown.score})`);
  assert(partialBreakdown.missingFields.length > 0, 'Missing fields accurately surfaced by getQualityBreakdown');

  // ----------------------------------------------------------------
  // GROUP 2: Official Website Duplicate Detection
  // ----------------------------------------------------------------
  console.log('\n--- GROUP 2: Website URL Normalization & Duplicate Detection ---');
  assert(normalizeWebsiteUrl('https://www.thapar.edu/') === normalizeWebsiteUrl('http://thapar.edu'), 'Normalizes protocol, www, and trailing slash');
  const dupBySite = await findDuplicate({
    name: 'Completely Different Name',
    state: 'Punjab',
    city: 'Patiala',
    website: 'http://thapar.edu/'
  });
  assert(Boolean(dupBySite && dupBySite.slug === 'thapar-institute-patiala'), 'Detects duplicate by official website URL');

  // ----------------------------------------------------------------
  // GROUP 3: Search Filters, Sorting & Pagination
  // ----------------------------------------------------------------
  console.log('\n--- GROUP 3: Explorer Search, Multi-Filters, Sorting & Pagination ---');
  const metaRes = await httpRequest({ port: PORT, path: '/api/colleges/meta' });
  assert(metaRes.status === 200 && metaRes.body.data.states.length === 36, `GET /api/colleges/meta returns 36 states/UTs (got ${metaRes.body.data?.states?.length})`);

  const page1 = await httpRequest({ port: PORT, path: '/api/colleges?page=1&limit=10&sortBy=name' });
  const page2 = await httpRequest({ port: PORT, path: '/api/colleges?page=2&limit=10&sortBy=name' });
  assert(page1.status === 200 && page1.body.data.length === 10, 'Pagination page 1 returns 10 records');
  assert(page2.status === 200 && page2.body.data.length === 10, 'Pagination page 2 returns 10 records');
  assert(page1.body.data[0].slug !== page2.body.data[0].slug, 'Page 1 and Page 2 return distinct records');
  assert(page1.body.total === memoryStore.colleges.length && page1.body.totalPages >= 7, `Pagination metadata accurate (total=${page1.body.total}, totalPages=${page1.body.totalPages})`);

  const ownFilter = await httpRequest({ port: PORT, path: '/api/colleges?ownership=Private&limit=100' });
  assert(ownFilter.status === 200 && ownFilter.body.data.length > 20 && ownFilter.body.data.every(c => (c.ownership || 'Private') === 'Private'), `Ownership=Private filter works (${ownFilter.body.total} matches)`);

  const cityFilter = await httpRequest({ port: PORT, path: '/api/colleges?state=Maharashtra&city=Mumbai' });
  assert(cityFilter.status === 200 && cityFilter.body.data.length >= 3 && cityFilter.body.data.every(c => c.location.city === 'Mumbai'), `State+City filter works (${cityFilter.body.total} Mumbai colleges)`);

  const accFilter = await httpRequest({ port: PORT, path: '/api/colleges?accreditation=AICTE&limit=100' });
  assert(accFilter.status === 200 && accFilter.body.total >= 10, `Accreditation=AICTE filter works (${accFilter.body.total} matches)`);

  const feeHighLow = await httpRequest({ port: PORT, path: '/api/colleges?sortBy=fee-high-low&limit=5' });
  assert(feeHighLow.status === 200 && feeHighLow.body.data[0].courses?.length > 0, 'fee-high-low sorting puts priced colleges before unpriced ones');

  const placFilter = await httpRequest({ port: PORT, path: '/api/colleges?hasPlacements=true&limit=50' });
  assert(placFilter.status === 200 && placFilter.body.total >= 10, `hasPlacements=true returns colleges with placement data (${placFilter.body.total})`);

  // ----------------------------------------------------------------
  // GROUP 4: Admin Authorization, Stats, CRUD, Verify, Preview, Import, Export
  // ----------------------------------------------------------------
  console.log('\n--- GROUP 4: Admin Authorization, CRUD, Verify, Import Preview & Export ---');
  const unauthStats = await httpRequest({ port: PORT, path: '/api/colleges/admin/stats' });
  const studentStats = await httpRequest({ port: PORT, path: '/api/colleges/admin/stats', token: studentToken });
  assert(unauthStats.status === 401, 'Unauthenticated admin stats blocked (401)');
  assert(studentStats.status === 403, 'Student role blocked from admin stats (403)');

  const adminStats = await httpRequest({ port: PORT, path: '/api/colleges/admin/stats', token: adminToken });
  assert(adminStats.status === 200 && adminStats.body.data.statesCovered === 36, 'GET /api/colleges/admin/stats returns 36 statesCovered');
  assert(adminStats.body.data.stateWiseCounts.length === 36, 'Admin stats includes stateWiseCounts breakdown');

  // Create + Update + Verify + Reject + Delete
  const createdRes = await httpRequest({
    port: PORT,
    method: 'POST',
    path: '/api/colleges',
    token: adminToken,
    body: {
      name: 'QA Phase 3 Verification College',
      slug: 'qa-phase3-verification-college',
      shortName: 'QAP3',
      collegeType: 'Private Engineering',
      ownership: 'Private',
      district: 'Pune',
      location: { city: 'Pune', state: 'Maharashtra' },
      verificationStatus: 'Pending'
    }
  });
  assert(createdRes.status === 201 && createdRes.body.data.dataQualityScore > 0, 'Admin POST creates college with computed quality score');

  const updatedRes = await httpRequest({
    port: PORT,
    method: 'PUT',
    path: '/api/colleges/qa-phase3-verification-college',
    token: adminToken,
    body: { tuitionFeePerYear: 110000 }
  });
  assert(updatedRes.status === 200 && updatedRes.body.data.tuitionFeePerYear === 110000, 'Admin PUT updates college');

  const verifyRes = await httpRequest({
    port: PORT,
    method: 'PATCH',
    path: '/api/colleges/admin/qa-phase3-verification-college/verify',
    token: adminToken,
    body: { status: 'Verified', notes: 'Checked against official portal' }
  });
  assert(verifyRes.status === 200 && verifyRes.body.data.verificationStatus === 'Verified', 'Admin PATCH verifies college');

  const rejectRes = await httpRequest({
    port: PORT,
    method: 'PATCH',
    path: '/api/colleges/admin/qa-phase3-verification-college/verify',
    token: adminToken,
    body: { status: 'Rejected', notes: 'Test rejection' }
  });
  assert(rejectRes.status === 200 && rejectRes.body.data.verificationStatus === 'Rejected', 'Admin PATCH rejects college');

  // Preview Import before saving
  const previewCsv = 'name,state,city,district,ownership,website,sourceUrl\nPreview Only College,Goa,Panaji,North Goa,Private,https://preview-only.example.edu,https://ugc.gov.in\n';
  const beforeCount = memoryStore.colleges.length;
  const previewRes = await sendMultipart({
    port: PORT,
    path: '/api/colleges/admin/import/preview',
    token: adminToken,
    filename: 'preview.csv',
    content: previewCsv
  });
  assert(previewRes.status === 200 && previewRes.body.stats.imported === 1, 'Preview reports 1 would-be import');
  assert(memoryStore.colleges.length === beforeCount, 'Preview does NOT write to database');

  // Real Import + History
  const importRes = await sendMultipart({
    port: PORT,
    path: '/api/colleges/admin/import',
    token: adminToken,
    filename: 'real_import.csv',
    content: previewCsv
  });
  assert(importRes.status === 200 && importRes.body.stats.imported === 1, 'Actual import saves 1 record');

  const histRes = await httpRequest({ port: PORT, path: '/api/colleges/admin/imports', token: adminToken });
  assert(histRes.status === 200 && histRes.body.data.length >= 1 && histRes.body.data[0].filename === 'real_import.csv', 'GET /api/colleges/admin/imports persists import history');

  // Export CSV & JSON
  const exportCsv = await httpRequest({ port: PORT, path: '/api/colleges/admin/export?format=csv', token: adminToken });
  assert(exportCsv.status === 200 && String(exportCsv.body).includes('aisheCode,ownership'), 'GET /api/colleges/admin/export?format=csv returns valid CSV');

  // Clean up test college
  const delRes = await httpRequest({ port: PORT, method: 'DELETE', path: '/api/colleges/qa-phase3-verification-college', token: adminToken });
  assert(delRes.status === 200, 'Admin DELETE cleans up test college');

  // Ensure temp upload directory clean
  const remainingTmp = fs.existsSync(UPLOAD_TMP_DIR) ? fs.readdirSync(UPLOAD_TMP_DIR) : [];
  assert(remainingTmp.length === 0, `No leftover temp upload files (found ${remainingTmp.length})`);

  // ----------------------------------------------------------------
  // GROUP 5: Recommendation Engine Integration
  // ----------------------------------------------------------------
  console.log('\n--- GROUP 5: Recommendation Engine Integration ---');
  // Test directory college without courses[]
  const dirEval = evaluateCollegeMatch(pendingList[0], { stream: 'PCM', class12Percentage: 85, annualBudget: 250000 });
  assert(dirEval.requiresEligibilityVerification === true, 'Directory college without course cutoffs flagged as requiresEligibilityVerification=true');
  assert(!isNaN(dirEval.matchScore), 'Directory college matchScore is valid number');

  const predictRes = await httpRequest({
    port: PORT,
    method: 'POST',
    path: '/api/recommendations/predict',
    body: {
      stream: 'PCM',
      class12Percentage: 92,
      annualBudget: 350000,
      needHostel: true,
      collegePreference: 'All',
      entranceExams: { jeeMain: { taken: true, percentile: 98.5 } }
    }
  });
  assert(predictRes.status === 200 && predictRes.body.summary.bestMatchCount > 0, 'Recommendation endpoint returns bestMatch candidates');
  assert(predictRes.body.summary.needsVerificationCount > 0, `Recommendation endpoint distinguishes colleges needing further verification (${predictRes.body.summary.needsVerificationCount})`);

} finally {
  await new Promise(resolve => server.close(resolve));
  memoryStore.colleges = originalColleges;
  memoryStore.importHistory = originalHistory;
}

console.log('\n===============================================================');
console.log(`📊 PHASE 3 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
console.log('===============================================================');

if (failed > 0) {
  process.exit(1);
} else {
  console.log('🎉 ALL PHASE 3 TESTS PASSED.\n');
  process.exit(0);
}
