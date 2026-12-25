# CollegePath API Reference

Base URL: `/api` (proxied to `http://localhost:5000/api` in local dev, or `${VITE_API_URL}/api` in production)

Standard JSON envelope:
- Success: `{ "success": true, ... }`
- Error: `{ "success": false, "message": "<reason>" }`

---

## Health & Diagnostics

### `GET /api/health`
- **Auth:** Public
- **Response (`200`):**
  ```json
  {
    "status": "success",
    "message": "CollegePath backend is running",
    "database": {
      "driver": "MongoDB-Live | InMemory-RealisticDemo",
      "readyState": "connected | disconnected",
      "connected": true
    }
  }
  ```

### `GET /api/status`
- **Auth:** Public
- **Response (`200`):** Detailed sanitized runtime environment, timestamp, and `db` status.

---

## Colleges & Discovery

### `GET /api/colleges`
- **Auth:** Public
- **Query Parameters:**
  - `search` — Search by college name, shortName, AISHE code, city, district, state, course, or specialization (max 100 chars)
  - `state` — Filter by State / Union Territory
  - `city` — Filter by city
  - `district` — Filter by district
  - `ownership` — `Private | Government | Public-Private | Deemed | Autonomous`
  - `collegeType` — Institution type (`Private University`, `Private Engineering`, `IIT`, `NIT`, etc.)
  - `course` — Course name or degree (`B.Tech`, `BCA`, `MBA`, etc.)
  - `specialization` — Track / specialization string
  - `stream` — `PCM | PCB | Commerce | Arts`
  - `maxFee` — Max annual tuition fee (INR)
  - `maxHostelFee` — Max annual hostel fee (INR)
  - `exam` — Accepted entrance exam (`JEE Main`, `CUET`, `MHT-CET`, etc.)
  - `accreditation` — `NAAC | A++ | A+ | NIRF | UGC | AICTE | NBA`
  - `hasPlacements` — `true` to require reported placement CTCs
  - `verificationStatus` — `Verified | Pending | Needs Review | Rejected`
  - `sortBy` — `nirf | fee-low-high | fee-high-low | name | placement | quality`
  - `page` — Page number (default `1`)
  - `limit` — Page size (`1`–`500`, default `50`)
- **Response (`200`):** `{ success, count, total, page, limit, totalPages, isDemoMode, data: [...] }`

### `GET /api/colleges/meta`
- **Auth:** Public
- **Query Parameters:** `state` (optional — scopes `cities` list to that state)
- **Response (`200`):** `{ success: true, data: { states, cities, collegeTypes, ownerships, totalCount, verifiedCount } }`

### `GET /api/colleges/:slug`
- **Auth:** Public
- **Response (`200`):** `{ success: true, data: { ...college } }`
- **Errors:** `404` when college not found.

### `POST /api/colleges/compare`
- **Auth:** Public
- **Body:** `{ "slugs": ["iit-delhi", "thapar-institute-patiala"] }`
- **Response (`200`):** `{ success: true, count, data: [...] }`
- **Errors:** `400` if `slugs` is missing/empty.

---

## Authentication & Student Profile

### `POST /api/auth/register`
- **Auth:** Public (Rate limited: 30 req / 15 min per IP). Always assigns `role: "student"`.
- **Body:** `{ name, email, password (>= 8 chars), profile? }`
- **Response (`201`):** `{ success: true, token, user }`
- **Errors:** `400` invalid fields, `409` duplicate email, `429` rate limit exceeded.

### `POST /api/auth/login`
- **Auth:** Public (Rate limited: 30 req / 15 min per IP)
- **Body:** `{ email, password }`
- **Response (`200`):** `{ success: true, token, user }`
- **Errors:** `400` missing credentials, `401` invalid credentials, `429` rate limit exceeded.

### `GET /api/auth/me`
- **Auth:** Bearer JWT (`protect`)
- **Response (`200`):** `{ success: true, user }` (password hash omitted).

### `PUT /api/auth/profile`
- **Auth:** Bearer JWT (`protect`)
- **Body:** Profile fields (`stream`, `class12Percentage`, `category`, `homeState`, `annualBudget`, etc.)

### `POST /api/auth/saved-colleges` & `DELETE /api/auth/saved-colleges/:collegeId`
- **Auth:** Bearer JWT (`protect`)
- **Body (`POST`):** `{ collegeId, notes?, applicationStatus? }`

---

## Admin & Data Quality Endpoints

All admin endpoints require **both** `Authorization: Bearer <token>` AND `role === "admin"` (`401` unauthenticated, `403` non-admin).

- `GET /api/colleges/admin/stats` — Total, Verified, Pending, Needs Review, Rejected counts, state-wise & course-wise & ownership counts, average quality score, recent imports.
- `GET /api/colleges/admin/imports` — Import history logs and failed row error records.
- `POST /api/colleges/admin/import/preview` — Multipart `.csv`/`.json` dry-run preview (10 MB max, no DB writes).
- `POST /api/colleges/admin/import` — Multipart `.csv`/`.json` bulk import (10 MB max) with Verified protection & `ImportHistory` persistence.
- `GET /api/colleges/admin/import-template` — Downloads official CSV template headers.
- `GET /api/colleges/admin/export?format=csv|json` — Exports filtered or full registry.
- `PATCH /api/colleges/admin/:slug/verify` — Body `{ status: "Verified" | "Pending" | "Needs Review" | "Rejected", notes?, sourceUrl? }`. Appends audit entry to `verificationHistory`.
- `POST /api/colleges` / `PUT /api/colleges/:slug` / `DELETE /api/colleges/:slug` — Admin CRUD (`409` on duplicate slug/AISHE).

---

## Recommendations, Scholarships & Calendar

- `POST /api/recommendations/predict` — Rate limited (`300 / 15 min`). Returns `{ summary, results: { bestMatch, safeChoice, potential, needsVerification, notEligible, eligible, all }, disclaimer }`.
- `GET /api/scholarships` — Filterable by `stream`, `gender`, `type`, `maxIncome`, `search`.
- `GET /api/calendar` — Returns upcoming admission & exam timeline events.
