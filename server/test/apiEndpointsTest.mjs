/**
 * Live Express API Endpoints Integration Test
 */

import express from 'express';
import cors from 'cors';
import http from 'http';
import collegeRoutes from '../routes/collegeRoutes.js';
import authRoutes from '../routes/authRoutes.js';
import recommendationRoutes from '../routes/recommendationRoutes.js';
import scholarshipRoutes from '../routes/scholarshipRoutes.js';
import calendarRoutes from '../routes/calendarRoutes.js';
import { getDBStatus, memoryStore } from '../config/db.js';
import { generateToken } from '../middleware/authMiddleware.js';

const app = express();
app.use(cors());
app.use(express.json());

// Mount routes
app.get('/api/health', (req, res) => res.json({ status: 'success', message: 'Backend running' }));
app.get('/api/status', (req, res) => res.json({ status: 'online', db: getDBStatus() }));
app.use('/api/colleges', collegeRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/recommendations', recommendationRoutes);
app.use('/api/scholarships', scholarshipRoutes);
app.use('/api/calendar', calendarRoutes);

const PORT = 5088;
const server = http.createServer(app);

function request(method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const reqHeaders = { ...headers };
    if (payload) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = http.request({
      hostname: '127.0.0.1',
      port: PORT,
      path,
      method,
      headers: reqHeaders
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runApiTests() {
  console.log('--- TEST GROUP 4: Backend Live API Endpoints ---');
  let passed = 0;
  let failed = 0;

  const testAssert = (cond, name) => {
    if (cond) {
      passed++;
      console.log(`  ✓ PASS: ${name}`);
    } else {
      failed++;
      console.error(`  ✗ FAIL: ${name}`);
    }
  };

  await new Promise(resolve => server.listen(PORT, '127.0.0.1', resolve));
  console.log(`Test server running on port ${PORT}`);

  try {
    // 1. Health check
    const health = await request('GET', '/api/health');
    testAssert(health.status === 200 && health.body.status === 'success', 'GET /api/health returns 200 success');

    // 2. Status
    const status = await request('GET', '/api/status');
    testAssert(status.status === 200 && status.body.status === 'online', 'GET /api/status returns 200 online');

    // 3. Colleges list
    const colleges = await request('GET', '/api/colleges');
    testAssert(colleges.status === 200 && colleges.body.count > 0, `GET /api/colleges returns colleges (Count: ${colleges.body.count})`);

    // 4. Single college by slug
    const collegeSlug = colleges.body.data[0]?.slug;
    const singleCollege = await request('GET', `/api/colleges/${collegeSlug}`);
    testAssert(singleCollege.status === 200 && singleCollege.body.data.slug === collegeSlug, `GET /api/colleges/:slug returns college details (${collegeSlug})`);

    // 5. Compare colleges
    const compareRes = await request('POST', '/api/colleges/compare', {
      slugs: [colleges.body.data[0]?.slug, colleges.body.data[1]?.slug].filter(Boolean)
    });
    testAssert(compareRes.status === 200 && compareRes.body.count >= 2, 'POST /api/colleges/compare returns compared colleges');

    // 6. Scholarships list
    const scholarships = await request('GET', '/api/scholarships');
    testAssert(scholarships.status === 200 && scholarships.body.count >= 9, `GET /api/scholarships returns all scholarships (Count: ${scholarships.body.count})`);

    // 7. Scholarships filter by stream
    const pcmSch = await request('GET', '/api/scholarships?stream=PCM');
    testAssert(pcmSch.status === 200 && pcmSch.body.count > 0, `GET /api/scholarships?stream=PCM filters correctly (Count: ${pcmSch.body.count})`);

    // 8. Calendar events
    const calendar = await request('GET', '/api/calendar');
    testAssert(calendar.status === 200 && calendar.body.count > 0, 'GET /api/calendar returns admission events');

    // 9. Predictor endpoint
    const prediction = await request('POST', '/api/recommendations/predict', {
      stream: 'PCM',
      class12Percentage: 92,
      category: 'General',
      annualBudget: 400000,
      needHostel: true,
      collegePreference: 'All',
      entranceExams: { jeeMain: { percentile: 99.5 } }
    });
    testAssert(
      prediction.status === 200 && 
      prediction.body.success === true && 
      prediction.body.results.bestMatch.length > 0,
      `POST /api/recommendations/predict returns categorized matches (Best matches: ${prediction.body.results?.bestMatch?.length})`
    );

    // 10. Registration validation (weak password, invalid email, admin escalation blocked)
    const weakPwRes = await request('POST', '/api/auth/register', {
      name: 'Weak PW',
      email: 'weak@collegepath.test',
      password: '123'
    });
    testAssert(weakPwRes.status === 400, 'POST /api/auth/register rejects password shorter than 8 characters (400)');

    const badEmailRes = await request('POST', '/api/auth/register', {
      name: 'Bad Email',
      email: 'not-an-email',
      password: 'SecurePassword123!'
    });
    testAssert(badEmailRes.status === 400, 'POST /api/auth/register rejects invalid email (400)');

    const uniqueEmail = `test_student_${Date.now()}@collegepath.test`;
    const regRes = await request('POST', '/api/auth/register', {
      name: 'QA Audit Student',
      email: uniqueEmail,
      password: 'SecurePassword123!',
      role: 'admin', // Attempt privilege escalation — must be forced to student
      profile: { stream: 'PCM', class12Percentage: 88, annualBudget: 350000 }
    });
    testAssert(
      regRes.status === 201 &&
      Boolean(regRes.body.token) &&
      regRes.body.user?.role === 'student' &&
      !regRes.body.user?.password,
      'POST /api/auth/register creates student user, ignores admin role attempt, omits password hash'
    );

    const storedUser = memoryStore.users.find(u => u.email === uniqueEmail);
    testAssert(
      Boolean(storedUser && typeof storedUser.password === 'string' && storedUser.password.startsWith('$2')),
      'Registered password is stored as bcrypt hash'
    );

    const dupRegRes = await request('POST', '/api/auth/register', {
      name: 'Duplicate',
      email: uniqueEmail,
      password: 'SecurePassword123!'
    });
    testAssert(dupRegRes.status === 409, 'POST /api/auth/register rejects duplicate email (409)');

    // Login valid & invalid
    const badLoginRes = await request('POST', '/api/auth/login', {
      email: uniqueEmail,
      password: 'WrongPassword!'
    });
    testAssert(badLoginRes.status === 401, 'POST /api/auth/login rejects wrong password (401)');

    const loginRes = await request('POST', '/api/auth/login', {
      email: uniqueEmail,
      password: 'SecurePassword123!'
    });
    testAssert(loginRes.status === 200 && Boolean(loginRes.body.token) && !loginRes.body.user?.password, 'POST /api/auth/login succeeds without exposing password hash');

    const authToken = loginRes.body.token;

    // 11. Auth protected endpoint (getMe)
    const meRes = await request('GET', '/api/auth/me', null, { Authorization: `Bearer ${authToken}` });
    testAssert(meRes.status === 200 && meRes.body.user.email === uniqueEmail, 'GET /api/auth/me verifies token and returns user profile');

    // 12. Save college
    const saveRes = await request('POST', '/api/auth/saved-colleges', {
      collegeId: collegeSlug,
      notes: 'Audited bookmark note',
      applicationStatus: 'Shortlisted'
    }, { Authorization: `Bearer ${authToken}` });
    testAssert(saveRes.status === 200 && saveRes.body.savedColleges.length > 0, 'POST /api/auth/saved-colleges bookmarks college with status');

    // 13. Logout & server-side token revocation
    const logoutRes = await request('POST', '/api/auth/logout', null, { Authorization: `Bearer ${authToken}` });
    testAssert(logoutRes.status === 200 && logoutRes.body.success === true, 'POST /api/auth/logout returns 200 success');

    const afterLogoutMe = await request('GET', '/api/auth/me', null, { Authorization: `Bearer ${authToken}` });
    testAssert(afterLogoutMe.status === 401, 'GET /api/auth/me rejects revoked token after logout (401)');

    // 14. Production JWT_SECRET fail-closed guard
    const origNodeEnv = process.env.NODE_ENV;
    const origJwtSecret = process.env.JWT_SECRET;
    let prodSignThrew = false;
    let prodProtectRes;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.JWT_SECRET;
      try {
        generateToken({ id: 'test' });
      } catch (e) {
        prodSignThrew = e.code === 'MISSING_JWT_SECRET';
      }
      prodProtectRes = await request('GET', '/api/auth/me', null, { Authorization: 'Bearer some.fake.token' });
    } finally {
      if (origNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = origNodeEnv;
      if (origJwtSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = origJwtSecret;
    }
    testAssert(prodSignThrew && prodProtectRes?.status === 500, 'Production mode fails closed without JWT_SECRET instead of using fallback');

  } finally {
    await new Promise(resolve => server.close(resolve));
    console.log(`Test server stopped.`);
  }

  console.log(`\n===============================================================`);
  console.log(`📊 API TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log(`===============================================================\n`);

  if (failed > 0) process.exit(1);
  else process.exit(0);
}

runApiTests();

