// server/import/importPipeline.js
// ------------------------------------------------------------
// Bulk College Data Import Pipeline (Phase 3)
// Supports CSV & JSON imports, dry-run preview before import,
// duplicate detection (AISHE code, name+city+state, official website),
// Verified record protection, Pending/Needs Review safe updates,
// deterministic dataQualityScore, and ImportHistory logging.
// ------------------------------------------------------------

import fs from 'fs';
import path from 'path';
import csvParser from 'csv-parser';
import College from '../models/College.js';
import ImportHistory from '../models/ImportHistory.js';
import { memoryStore, getDBStatus } from '../config/db.js';
import { calculateDataQualityScore } from '../utils/dataQuality.js';

// ------------------------------------------------------------
// Constants & Helpers
// ------------------------------------------------------------

export const VALID_OWNERSHIP = ['Private', 'Government', 'Public-Private', 'Deemed', 'Autonomous'];
export const VALID_COLLEGE_TYPES = [
  'IIT',
  'NIT',
  'IIIT',
  'Central University',
  'State Government',
  'Deemed University',
  'Top Private',
  'Private University',
  'Private Engineering',
  'Private Management',
  'Private Science',
  'Private Arts & Commerce',
  'Private Degree',
  'Autonomous College',
  'Government College',
  'Government University'
];

export function escapeRegex(str) {
  return String(str ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function collapseSpaces(str) {
  return String(str ?? '').trim().replace(/\s+/g, ' ');
}

function normalizeKey(str) {
  return collapseSpaces(str).toLowerCase();
}

export function normalizeWebsiteUrl(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return '';
  try {
    const parsed = new URL(urlStr.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const pathname = parsed.pathname.replace(/\/+$/, '').toLowerCase();
    return `${host}${pathname}`;
  } catch {
    return '';
  }
}

function slugify(str) {
  return String(str ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function cleanOptionalString(val) {
  if (val === undefined || val === null) return undefined;
  const trimmed = String(val).trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseOptionalNumber(val) {
  if (val === undefined || val === null || val === '') return undefined;
  if (typeof val === 'number') return val;
  const trimmed = String(val).trim();
  if (!trimmed) return undefined;
  return Number(trimmed);
}

function parseOptionalBoolean(val) {
  if (val === undefined || val === null || val === '') return undefined;
  if (typeof val === 'boolean') return val;
  const lower = String(val).trim().toLowerCase();
  if (lower === 'true' || lower === 'yes' || lower === '1') return true;
  if (lower === 'false' || lower === 'no' || lower === '0') return false;
  return undefined;
}

function isValidHttpUrl(val) {
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function createStats() {
  return {
    imported: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    needsReview: 0,
    failedRecords: [],
    skippedRecords: [],
    warnings: [],
    previewRows: []
  };
}

// ------------------------------------------------------------
// Concurrency Lock Queue
// ------------------------------------------------------------

const activeKeyLocks = new Map();

async function withKeyLock(keys, task) {
  const uniqueKeys = [...new Set(keys.filter(Boolean))];
  if (uniqueKeys.length === 0) return task();

  const sortedKeys = uniqueKeys.sort();
  const prevPromises = sortedKeys.map(k => activeKeyLocks.get(k) || Promise.resolve());

  let release;
  const currentLock = new Promise(resolve => {
    release = resolve;
  });

  const chained = Promise.all(prevPromises).then(() => currentLock);
  for (const k of sortedKeys) {
    activeKeyLocks.set(k, chained);
  }

  try {
    await Promise.all(prevPromises);
    return await task();
  } finally {
    release();
    for (const k of sortedKeys) {
      if (activeKeyLocks.get(k) === chained) {
        activeKeyLocks.delete(k);
      }
    }
  }
}

// ------------------------------------------------------------
// Normalization (shared by both CSV and JSON)
// ------------------------------------------------------------

export function normalizeRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const name = cleanOptionalString(raw.name ?? raw.Name) || '';
  const state = cleanOptionalString(raw.state ?? raw.State ?? raw.location?.state) || '';
  const city = cleanOptionalString(raw.city ?? raw.City ?? raw.location?.city) || '';
  const district = cleanOptionalString(raw.district ?? raw.District ?? raw.location?.district) || '';
  const address = cleanOptionalString(raw.address ?? raw.Address ?? raw.location?.address);
  const ownership = cleanOptionalString(raw.ownership ?? raw.Ownership) || '';
  const aisheCode = cleanOptionalString(raw.aisheCode ?? raw.AisheCode ?? raw.aishe_code);
  const affiliation = cleanOptionalString(raw.affiliation ?? raw.universityAffiliation ?? raw.Affiliation);

  const rawExams = raw.entranceExams ?? raw.EntranceExams;
  let entranceExams = [];
  if (Array.isArray(rawExams)) {
    entranceExams = rawExams.map(e => String(e).trim()).filter(Boolean);
  } else if (typeof rawExams === 'string' && rawExams.trim()) {
    entranceExams = rawExams.split(/[|,]/).map(e => e.trim()).filter(Boolean);
  }

  const rawStreams = raw.streamsSupported ?? raw.StreamsSupported;
  let streamsSupported = [];
  const validStreams = ['PCM', 'PCB', 'Commerce', 'Arts'];
  if (Array.isArray(rawStreams)) {
    streamsSupported = rawStreams.map(s => String(s).trim()).filter(s => validStreams.includes(s));
  } else if (typeof rawStreams === 'string' && rawStreams.trim()) {
    streamsSupported = rawStreams.split(/[|,]/).map(s => s.trim()).filter(s => validStreams.includes(s));
  }

  const website = cleanOptionalString(raw.website ?? raw.Website ?? raw.officialLinks?.website);
  const admissionPortal = cleanOptionalString(
    raw.admissionPortal ?? raw.AdmissionPortal ?? raw.officialLinks?.admissionPortal
  );
  const sourceUrl = cleanOptionalString(raw.sourceUrl ?? raw.SourceUrl ?? raw.source_url);
  const dataSource = cleanOptionalString(raw.dataSource ?? raw.DataSource ?? raw.data_source);
  const brochureUrl = cleanOptionalString(raw.brochureUrl ?? raw.officialLinks?.brochureUrl);

  const rawTuition = raw.tuitionFeePerYear ?? raw.TuitionFeePerYear;
  const rawTotalFee = raw.totalCourseFee ?? raw.TotalCourseFee;
  const rawHostel = raw.hostelFeePerYear ?? raw.HostelFeePerYear ?? raw.hostelFacilities?.feePerYear;
  const rawCompulsory = raw.otherCompulsoryFees ?? raw.OtherCompulsoryFees;
  const rawNirf = raw.nirfRank ?? raw.accreditation?.nirfRank ?? raw.accreditationDetails?.nirfRank;
  const rawEst = raw.establishedYear ?? raw.EstablishedYear;

  const naacGrade = cleanOptionalString(
    raw.naacGrade ?? raw.accreditation?.naacGrade ?? raw.accreditationDetails?.naacGrade
  );
  const accreditationOther = cleanOptionalString(raw.accreditationOther ?? raw.accreditationDetails?.other);

  const nbaAccredited = parseOptionalBoolean(raw.nbaAccredited ?? raw.accreditation?.nbaAccredited);
  const ugcRecognized = parseOptionalBoolean(raw.ugcRecognized ?? raw.accreditation?.ugcRecognized);
  const aicteApproved = parseOptionalBoolean(raw.aicteApproved ?? raw.accreditation?.aicteApproved);
  const scholarshipAvailable = parseOptionalBoolean(raw.scholarshipAvailable);

  const counsellingBody = cleanOptionalString(
    raw.counsellingBody ?? raw.admissionProcess?.counsellingBody
  );
  const feeSource = cleanOptionalString(raw.feeSource ?? raw.FeeSource);
  const description = cleanOptionalString(raw.description ?? raw.Description);
  const shortName = cleanOptionalString(raw.shortName ?? raw.ShortName) || name || undefined;
  const collegeTypeRaw = cleanOptionalString(raw.collegeType ?? raw.CollegeType);
  const collegeType = collegeTypeRaw && VALID_COLLEGE_TYPES.includes(collegeTypeRaw)
    ? collegeTypeRaw
    : (collegeTypeRaw ? collegeTypeRaw : 'Top Private');

  const contactEmail = cleanOptionalString(raw.contactEmail ?? raw.contact?.email);
  const contactPhone = cleanOptionalString(raw.contactPhone ?? raw.contact?.phone);

  const explicitSlug = cleanOptionalString(raw.slug ?? raw.Slug);
  const generatedSlug = name
    ? slugify(city ? `${name} ${city}` : name)
    : undefined;

  return {
    name,
    slug: explicitSlug ? slugify(explicitSlug) : generatedSlug,
    shortName,
    collegeType,
    affiliation,
    state,
    city,
    district,
    address,
    ownership,
    aisheCode,
    tuitionFeePerYear: parseOptionalNumber(rawTuition),
    totalCourseFee: parseOptionalNumber(rawTotalFee),
    hostelFeePerYear: parseOptionalNumber(rawHostel),
    otherCompulsoryFees: parseOptionalNumber(rawCompulsory),
    feeSource,
    scholarshipAvailable,
    nirfRank: parseOptionalNumber(rawNirf),
    establishedYear: parseOptionalNumber(rawEst),
    naacGrade,
    accreditationOther,
    nbaAccredited,
    ugcRecognized,
    aicteApproved,
    entranceExams,
    streamsSupported,
    website,
    admissionPortal,
    brochureUrl,
    sourceUrl,
    dataSource,
    counsellingBody,
    contactEmail,
    contactPhone,
    description,
    courses: Array.isArray(raw.courses) ? raw.courses : undefined,
    placementInfo: raw.placementInfo && typeof raw.placementInfo === 'object' ? raw.placementInfo : undefined
  };
}

export function mapCsvRow(row) {
  const normalized = normalizeRecord(row);
  const hasOwnershipKey =
    Object.prototype.hasOwnProperty.call(row, 'ownership') ||
    Object.prototype.hasOwnProperty.call(row, 'Ownership');
  if (!hasOwnershipKey && !normalized.ownership) {
    normalized.ownership = 'Private';
  }
  if (!normalized.slug && normalized.name) {
    normalized.slug = slugify(normalized.name);
  }
  return normalized;
}

// ------------------------------------------------------------
// Validation
// ------------------------------------------------------------

export function validateRecord(rawRec) {
  const rec = normalizeRecord(rawRec);
  const errors = [];

  if (!rec.name) errors.push('Missing or empty name');
  if (!rec.state) errors.push('Missing or empty state');
  if (!rec.district) errors.push('Missing or empty district');
  if (!rec.city) errors.push('Missing or empty city');

  if (!rec.ownership) {
    errors.push('Missing or empty ownership');
  } else if (!VALID_OWNERSHIP.includes(rec.ownership)) {
    errors.push(`Invalid ownership: "${rec.ownership}". Must be one of: ${VALID_OWNERSHIP.join(', ')}`);
  }

  if (rec.collegeType && !VALID_COLLEGE_TYPES.includes(rec.collegeType)) {
    errors.push(`Invalid collegeType: "${rec.collegeType}"`);
  }

  if (rec.website && !isValidHttpUrl(rec.website)) {
    errors.push('Invalid website URL (must be http:// or https://)');
  }
  if (rec.admissionPortal && !isValidHttpUrl(rec.admissionPortal)) {
    errors.push('Invalid admissionPortal URL (must be http:// or https://)');
  }
  if (rec.sourceUrl && !isValidHttpUrl(rec.sourceUrl)) {
    errors.push('Invalid sourceUrl (must be http:// or https://)');
  }

  if (rec.tuitionFeePerYear !== undefined) {
    if (!Number.isFinite(rec.tuitionFeePerYear) || rec.tuitionFeePerYear < 0) {
      errors.push('tuitionFeePerYear is not a valid non-negative number');
    }
  }
  if (rec.totalCourseFee !== undefined) {
    if (!Number.isFinite(rec.totalCourseFee) || rec.totalCourseFee < 0) {
      errors.push('totalCourseFee is not a valid non-negative number');
    }
  }
  if (rec.hostelFeePerYear !== undefined) {
    if (!Number.isFinite(rec.hostelFeePerYear) || rec.hostelFeePerYear < 0) {
      errors.push('hostelFeePerYear is not a valid non-negative number');
    }
  }
  if (rec.nirfRank !== undefined) {
    if (!Number.isFinite(rec.nirfRank) || rec.nirfRank <= 0) {
      errors.push('nirfRank is not a valid positive number');
    }
  }

  return errors;
}

function identifyMissingData(rec) {
  const missing = [];
  if (rec.tuitionFeePerYear === undefined && (!rec.courses || rec.courses.length === 0)) {
    missing.push('fees');
  }
  if (!rec.courses || rec.courses.length === 0) {
    missing.push('courses');
  }
  if (
    !rec.naacGrade &&
    rec.nirfRank === undefined &&
    !rec.accreditationOther &&
    !rec.ugcRecognized &&
    !rec.aicteApproved &&
    !rec.nbaAccredited
  ) {
    missing.push('accreditation');
  }
  if (!rec.sourceUrl && !rec.dataSource) {
    missing.push('source');
  }
  if (!rec.website) {
    missing.push('website');
  }
  return missing;
}

// ------------------------------------------------------------
// Duplicate Detection (AISHE code, name+city+state, official website)
// ------------------------------------------------------------

export async function findDuplicate(rawRec) {
  const rec = rawRec.location
    ? {
      ...rawRec,
      city: rawRec.city || rawRec.location.city,
      state: rawRec.state || rawRec.location.state,
      website: rawRec.website || rawRec.officialLinks?.website
    }
    : rawRec;

  const { isDemoMode } = getDBStatus();
  const aishe = cleanOptionalString(rec.aisheCode);
  const nameNorm = normalizeKey(rec.name);
  const cityNorm = normalizeKey(rec.city);
  const stateNorm = normalizeKey(rec.state);
  const websiteNorm = normalizeWebsiteUrl(rec.website);

  if (isDemoMode) {
    if (aishe) {
      const byCode = memoryStore.colleges.find(
        c => c.aisheCode && normalizeKey(c.aisheCode) === normalizeKey(aishe)
      );
      if (byCode) return byCode;
    }

    if (nameNorm && cityNorm && stateNorm) {
      const byNameCityState = memoryStore.colleges.find(c => {
        const cName = normalizeKey(c.name);
        const cCity = normalizeKey(c.location?.city);
        const cState = normalizeKey(c.location?.state);
        return cName === nameNorm && cCity === cityNorm && cState === stateNorm;
      });
      if (byNameCityState) return byNameCityState;
    }

    if (websiteNorm) {
      const byWebsite = memoryStore.colleges.find(c => {
        const existingSite = normalizeWebsiteUrl(c.officialLinks?.website);
        return existingSite && existingSite === websiteNorm;
      });
      if (byWebsite) return byWebsite;
    }

    return null;
  }

  // Live MongoDB mode
  if (aishe) {
    const byCode = await College.findOne({
      aisheCode: { $regex: `^${escapeRegex(aishe)}$`, $options: 'i' }
    }).lean();
    if (byCode) return byCode;
  }

  if (nameNorm && cityNorm && stateNorm) {
    const query = {
      name: { $regex: `^${escapeRegex(collapseSpaces(rec.name))}$`, $options: 'i' },
      'location.city': { $regex: `^${escapeRegex(collapseSpaces(rec.city))}$`, $options: 'i' },
      'location.state': { $regex: `^${escapeRegex(collapseSpaces(rec.state))}$`, $options: 'i' }
    };
    const dup = await College.findOne(query).lean();
    if (dup) return dup;
  }

  if (websiteNorm) {
    // Match domain/path ignoring protocol & optional www.
    const hostRegex = escapeRegex(websiteNorm);
    const byWebsite = await College.findOne({
      'officialLinks.website': { $regex: `^https?://(www\\.)?${hostRegex}/?$`, $options: 'i' }
    }).lean();
    if (byWebsite) return byWebsite;
  }

  return null;
}

// ------------------------------------------------------------
// Schema-Compatible Document Builder
// ------------------------------------------------------------

function buildCollegeDoc(rec) {
  const missing = identifyMissingData(rec);
  const initialStatus = missing.includes('source') || missing.includes('website') ? 'Needs Review' : 'Pending';

  const doc = {
    name: collapseSpaces(rec.name),
    slug: rec.slug || slugify(`${rec.name} ${rec.city}`),
    shortName: rec.shortName || collapseSpaces(rec.name),
    collegeType: VALID_COLLEGE_TYPES.includes(rec.collegeType) ? rec.collegeType : 'Top Private',
    location: {
      city: collapseSpaces(rec.city),
      district: collapseSpaces(rec.district),
      state: collapseSpaces(rec.state)
    },
    district: collapseSpaces(rec.district),
    ownership: rec.ownership,
    verificationStatus: initialStatus,
    verificationDate: new Date().toISOString().split('T')[0]
  };

  if (rec.affiliation) doc.affiliation = rec.affiliation;
  if (rec.address) doc.location.address = rec.address;
  if (rec.aisheCode) doc.aisheCode = rec.aisheCode;
  if (rec.establishedYear !== undefined) doc.establishedYear = rec.establishedYear;
  if (rec.tuitionFeePerYear !== undefined) doc.tuitionFeePerYear = rec.tuitionFeePerYear;
  if (rec.totalCourseFee !== undefined) doc.totalCourseFee = rec.totalCourseFee;
  if (rec.hostelFeePerYear !== undefined) {
    doc.hostelFeePerYear = rec.hostelFeePerYear;
    doc.hostelFacilities = { available: true, feePerYear: rec.hostelFeePerYear };
  }
  if (rec.otherCompulsoryFees !== undefined) doc.otherCompulsoryFees = rec.otherCompulsoryFees;
  if (rec.feeSource) doc.feeSource = rec.feeSource;
  if (rec.scholarshipAvailable !== undefined) doc.scholarshipAvailable = rec.scholarshipAvailable;
  if (rec.entranceExams && rec.entranceExams.length > 0) doc.entranceExams = rec.entranceExams;
  if (rec.streamsSupported && rec.streamsSupported.length > 0) doc.streamsSupported = rec.streamsSupported;
  if (rec.sourceUrl) doc.sourceUrl = rec.sourceUrl;
  if (rec.dataSource) doc.dataSource = rec.dataSource;
  if (rec.description) doc.description = rec.description;
  if (rec.courses && rec.courses.length > 0) doc.courses = rec.courses;

  if (rec.contactEmail || rec.contactPhone) {
    doc.contact = {};
    if (rec.contactEmail) doc.contact.email = rec.contactEmail;
    if (rec.contactPhone) doc.contact.phone = rec.contactPhone;
  }

  if (rec.website || rec.admissionPortal || rec.brochureUrl) {
    doc.officialLinks = {};
    if (rec.website) doc.officialLinks.website = rec.website;
    if (rec.admissionPortal) doc.officialLinks.admissionPortal = rec.admissionPortal;
    if (rec.brochureUrl) doc.officialLinks.brochureUrl = rec.brochureUrl;
  }

  if (rec.counsellingBody) {
    doc.admissionProcess = { counsellingBody: rec.counsellingBody };
  }

  if (
    rec.naacGrade ||
    rec.nirfRank !== undefined ||
    rec.accreditationOther ||
    rec.nbaAccredited !== undefined ||
    rec.ugcRecognized !== undefined ||
    rec.aicteApproved !== undefined
  ) {
    doc.accreditationDetails = {};
    doc.accreditation = {};
    if (rec.naacGrade) {
      doc.accreditationDetails.naacGrade = rec.naacGrade;
      doc.accreditation.naacGrade = rec.naacGrade;
    }
    if (rec.nirfRank !== undefined) {
      doc.accreditationDetails.nirfRank = rec.nirfRank;
      doc.accreditation.nirfRank = rec.nirfRank;
    }
    if (rec.accreditationOther) doc.accreditationDetails.other = rec.accreditationOther;
    if (rec.nbaAccredited !== undefined) doc.accreditation.nbaAccredited = rec.nbaAccredited;
    if (rec.ugcRecognized !== undefined) doc.accreditation.ugcRecognized = rec.ugcRecognized;
    if (rec.aicteApproved !== undefined) doc.accreditation.aicteApproved = rec.aicteApproved;
  }

  if (rec.placementInfo) {
    doc.placementInfo = rec.placementInfo;
  }

  doc.dataQualityScore = calculateDataQualityScore(doc);
  return doc;
}

// ------------------------------------------------------------
// Safe Update Builder
// ------------------------------------------------------------

const PROTECTED_UPDATE_KEYS = new Set([
  '_id',
  'slug',
  'verificationStatus',
  'lastVerifiedDate',
  'verifiedBy',
  'verificationNotes',
  'createdAt',
  'updatedAt'
]);

function isEmptyValue(val) {
  if (val === undefined || val === null || val === '') return true;
  if (Array.isArray(val) && val.length === 0) return true;
  if (typeof val === 'object' && !Array.isArray(val) && Object.keys(val).length === 0) return true;
  return false;
}

export function buildSafeUpdate(newData, existingDoc = {}) {
  const update = {};

  for (const [key, value] of Object.entries(newData)) {
    if (PROTECTED_UPDATE_KEYS.has(key)) continue;
    if (isEmptyValue(value)) continue;

    if ((key === 'placements' || key === 'placementInfo') && existingDoc.placements?.verified === true) {
      continue;
    }

    if (typeof value === 'object' && !Array.isArray(value)) {
      const existingSub = existingDoc && typeof existingDoc[key] === 'object' ? existingDoc[key] : {};
      for (const [subKey, subVal] of Object.entries(value)) {
        if (isEmptyValue(subVal)) continue;
        const existingSubVal = existingSub?.[subKey];
        if (!isEmptyValue(existingSubVal) && existingDoc.verificationStatus === 'Verified') {
          continue;
        }
        if (isEmptyValue(existingSubVal) || key !== 'officialLinks') {
          update[`${key}.${subKey}`] = subVal;
        }
      }
      continue;
    }

    if ((key === 'aisheCode' || key === 'sourceUrl' || key === 'dataSource') && !isEmptyValue(existingDoc[key])) {
      continue;
    }

    update[key] = value;
  }

  return update;
}

function applyDotUpdateInMemory(target, dotUpdate) {
  for (const [dotPath, value] of Object.entries(dotUpdate)) {
    const parts = dotPath.split('.');
    let curr = target;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!curr[parts[i]] || typeof curr[parts[i]] !== 'object') {
        curr[parts[i]] = {};
      }
      curr = curr[parts[i]];
    }
    curr[parts[parts.length - 1]] = value;
  }
}

async function ensureUniqueSlug(baseSlug, isDemoMode) {
  let candidate = baseSlug;
  let counter = 2;

  while (true) {
    const exists = isDemoMode
      ? memoryStore.colleges.some(c => c.slug === candidate)
      : await College.exists({ slug: candidate });
    if (!exists) return candidate;
    candidate = `${baseSlug}-${counter}`;
    counter++;
  }
}

// ------------------------------------------------------------
// Process a Single Record (with optional dryRun for Preview)
// ------------------------------------------------------------

export async function processRecord(rawRec, stats, options = {}) {
  const { dryRun = false } = options;
  const rec = normalizeRecord(rawRec);

  const lockKeys = [
    rec.aisheCode ? `aishe:${normalizeKey(rec.aisheCode)}` : null,
    rec.name && rec.city && rec.state
      ? `ncs:${normalizeKey(rec.name)}|${normalizeKey(rec.city)}|${normalizeKey(rec.state)}`
      : null,
    rec.website ? `web:${normalizeWebsiteUrl(rec.website)}` : null
  ];

  return withKeyLock(lockKeys, async () => {
    try {
      const validationErrors = validateRecord(rec);
      if (validationErrors.length > 0) {
        stats.failed++;
        stats.failedRecords.push({ name: rec.name || '(unknown)', errors: validationErrors });
        if (dryRun && stats.previewRows.length < 25) {
          stats.previewRows.push({
            name: rec.name || '(unknown)',
            state: rec.state,
            city: rec.city,
            action: 'fail',
            errors: validationErrors
          });
        }
        return;
      }

      const missingFields = identifyMissingData(rec);
      if (missingFields.length > 0) {
        stats.warnings.push({ name: rec.name, missingFields });
      }

      const doc = buildCollegeDoc(rec);
      const { isDemoMode } = getDBStatus();

      const schemaModel = new College(doc);
      const schemaErr = schemaModel.validateSync();
      if (schemaErr) {
        throw schemaErr;
      }

      const duplicate = await findDuplicate(rec);

      if (duplicate) {
        if (duplicate.verificationStatus === 'Verified') {
          stats.skipped++;
          stats.skippedRecords.push({
            name: rec.name,
            reason: 'Duplicate of verified record',
            existingId: duplicate._id || duplicate.slug
          });
          if (dryRun && stats.previewRows.length < 25) {
            stats.previewRows.push({
              name: rec.name,
              state: rec.state,
              city: rec.city,
              action: 'skip',
              reason: 'Duplicate of Verified record'
            });
          }
          return;
        }

        const safeUpdate = buildSafeUpdate(doc, duplicate);
        if (!dryRun && Object.keys(safeUpdate).length > 0) {
          if (isDemoMode) {
            const idx = memoryStore.colleges.findIndex(
              c => (duplicate._id && c._id === duplicate._id) || c.slug === duplicate.slug
            );
            if (idx !== -1) {
              applyDotUpdateInMemory(memoryStore.colleges[idx], safeUpdate);
              memoryStore.colleges[idx].dataQualityScore = calculateDataQualityScore(memoryStore.colleges[idx]);
              memoryStore.colleges[idx].updatedAt = new Date().toISOString();
            }
          } else {
            const mergedPreview = { ...duplicate };
            applyDotUpdateInMemory(mergedPreview, safeUpdate);
            safeUpdate.dataQualityScore = calculateDataQualityScore(mergedPreview);
            await College.updateOne({ _id: duplicate._id }, { $set: safeUpdate });
          }
        }
        stats.updated++;
        if (dryRun && stats.previewRows.length < 25) {
          stats.previewRows.push({
            name: rec.name,
            state: rec.state,
            city: rec.city,
            action: 'update',
            qualityScore: doc.dataQualityScore
          });
        }
        return;
      }

      if (doc.verificationStatus === 'Needs Review') {
        stats.needsReview++;
      }

      if (!dryRun) {
        doc.slug = await ensureUniqueSlug(doc.slug, isDemoMode);

        if (isDemoMode) {
          const recordToInsert = {
            ...doc,
            _id: `demo_import_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };
          memoryStore.colleges.push(recordToInsert);
        } else {
          try {
            await College.create(doc);
          } catch (createErr) {
            if (createErr && createErr.code === 11000) {
              const racedDup = await findDuplicate(rec);
              if (racedDup) {
                if (racedDup.verificationStatus === 'Verified') {
                  stats.skipped++;
                  stats.skippedRecords.push({
                    name: rec.name,
                    reason: 'Duplicate of verified record',
                    existingId: racedDup._id
                  });
                  return;
                }
                const safeUpdate = buildSafeUpdate(doc, racedDup);
                if (Object.keys(safeUpdate).length > 0) {
                  await College.updateOne({ _id: racedDup._id }, { $set: safeUpdate });
                }
                stats.updated++;
                return;
              }
            }
            throw createErr;
          }
        }
      } else if (stats.previewRows.length < 25) {
        stats.previewRows.push({
          name: rec.name,
          state: rec.state,
          city: rec.city,
          action: 'import',
          status: doc.verificationStatus,
          qualityScore: doc.dataQualityScore,
          missingFields
        });
      }

      stats.imported++;
    } catch (err) {
      stats.failed++;
      stats.failedRecords.push({ name: rec.name || rawRec?.name || '(unknown)', errors: [err.message] });
    }
  });
}

// ------------------------------------------------------------
// JSON & CSV Import
// ------------------------------------------------------------

export async function importJsonFile(filePath, stats = createStats(), options = {}) {
  const raw = await fs.promises.readFile(filePath, 'utf-8');
  if (raw.includes('\0')) {
    throw new Error('Invalid JSON file: binary content detected');
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return stats;
  }

  let data;
  try {
    data = JSON.parse(trimmed);
  } catch (e) {
    throw new Error(`Invalid JSON: ${e.message}`);
  }

  if (data === null || typeof data !== 'object') {
    throw new Error('Invalid JSON structure: expected an object or an array of college objects');
  }

  const items = Array.isArray(data) ? data : [data];
  const BATCH_SIZE = 200;

  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);
    await Promise.all(batch.map(item => processRecord(item, stats, options)));
  }

  return stats;
}

export async function importCsvFile(filePath, stats = createStats(), options = {}) {
  const fh = await fs.promises.open(filePath, 'r');
  try {
    const probe = Buffer.alloc(1024);
    const { bytesRead } = await fh.read(probe, 0, 1024, 0);
    if (bytesRead > 0 && probe.subarray(0, bytesRead).includes(0)) {
      throw new Error('Invalid CSV file: binary content detected');
    }
  } finally {
    await fh.close();
  }

  const BATCH_SIZE = 200;
  let batch = [];

  const stream = fs.createReadStream(filePath).pipe(csvParser());

  for await (const row of stream) {
    if (!row || Object.keys(row).length === 0) continue;
    batch.push(mapCsvRow(row));
    if (batch.length >= BATCH_SIZE) {
      await Promise.all(batch.map(r => processRecord(r, stats, options)));
      batch = [];
    }
  }

  if (batch.length > 0) {
    await Promise.all(batch.map(r => processRecord(r, stats, options)));
  }

  return stats;
}

// ------------------------------------------------------------
// Import History Persistence
// ------------------------------------------------------------

export async function recordImportHistory({ filename, format, mode = 'import', uploadedBy = 'admin', stats, durationMs = 0 }) {
  const entry = {
    filename,
    format,
    mode,
    uploadedBy,
    status: stats.failed > 0 ? 'Completed with Errors' : 'Completed',
    stats: {
      imported: stats.imported || 0,
      updated: stats.updated || 0,
      skipped: stats.skipped || 0,
      failed: stats.failed || 0,
      needsReview: stats.needsReview || 0
    },
    failedRecords: (stats.failedRecords || []).slice(0, 100),
    skippedRecords: (stats.skippedRecords || []).slice(0, 100),
    warningsCount: (stats.warnings || []).length,
    durationMs,
    createdAt: new Date().toISOString()
  };

  const { isDemoMode } = getDBStatus();
  if (isDemoMode) {
    if (!Array.isArray(memoryStore.importHistory)) {
      memoryStore.importHistory = [];
    }
    entry._id = `imp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    memoryStore.importHistory.unshift(entry);
    memoryStore.importHistory = memoryStore.importHistory.slice(0, 50);
    return entry;
  }

  return await ImportHistory.create(entry);
}

// ------------------------------------------------------------
// Main Import & Preview Dispatchers
// ------------------------------------------------------------

export async function runImport(filePath, originalFilename, options = {}) {
  const startedAt = Date.now();
  const filename = originalFilename || path.basename(filePath);
  const ext = path.extname(filename).toLowerCase();

  if (ext !== '.json' && ext !== '.csv') {
    throw new Error(`Unsupported file type "${ext || '(none)'}". Only .csv and .json are accepted.`);
  }

  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('Import file not found');
  }

  const stats = createStats();

  if (ext === '.json') {
    await importJsonFile(filePath, stats, options);
  } else {
    await importCsvFile(filePath, stats, options);
  }

  if (options.saveHistory) {
    await recordImportHistory({
      filename,
      format: ext.slice(1),
      mode: options.dryRun ? 'preview' : 'import',
      uploadedBy: options.uploadedBy || 'admin',
      stats,
      durationMs: Date.now() - startedAt
    });
  }

  return stats;
}

export async function previewImport(filePath, originalFilename) {
  return runImport(filePath, originalFilename, { dryRun: true, saveHistory: false });
}

// ------------------------------------------------------------
// CSV Export Helper
// ------------------------------------------------------------

function escapeCsvCell(val) {
  if (val === undefined || val === null) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatCollegesAsCsv(colleges) {
  const headers = [
    'name',
    'shortName',
    'aisheCode',
    'ownership',
    'collegeType',
    'affiliation',
    'state',
    'district',
    'city',
    'address',
    'tuitionFeePerYear',
    'hostelFeePerYear',
    'naacGrade',
    'nirfRank',
    'ugcRecognized',
    'aicteApproved',
    'nbaAccredited',
    'website',
    'admissionPortal',
    'sourceUrl',
    'dataSource',
    'verificationStatus',
    'dataQualityScore',
    'lastVerifiedDate'
  ];

  const rows = [headers.join(',')];
  for (const c of colleges) {
    const fee = c.tuitionFeePerYear ?? c.courses?.[0]?.tuitionFeePerYear ?? '';
    const hostelFee = c.hostelFeePerYear ?? c.hostelFacilities?.feePerYear ?? '';
    const line = [
      c.name,
      c.shortName,
      c.aisheCode,
      c.ownership || (['IIT', 'NIT', 'IIIT', 'Central University', 'State Government', 'Government College', 'Government University'].includes(c.collegeType) ? 'Government' : 'Private'),
      c.collegeType,
      c.affiliation,
      c.location?.state,
      c.district || c.location?.district,
      c.location?.city,
      c.location?.address,
      fee,
      hostelFee,
      c.accreditation?.naacGrade || c.accreditationDetails?.naacGrade,
      c.accreditation?.nirfRank || c.accreditationDetails?.nirfRank,
      c.accreditation?.ugcRecognized,
      c.accreditation?.aicteApproved,
      c.accreditation?.nbaAccredited,
      c.officialLinks?.website,
      c.officialLinks?.admissionPortal,
      c.sourceUrl,
      c.dataSource,
      c.verificationStatus || 'Verified',
      c.dataQualityScore ?? calculateDataQualityScore(c),
      c.lastVerifiedDate || c.verificationDate
    ].map(escapeCsvCell);
    rows.push(line.join(','));
  }

  return rows.join('\n');
}

// ------------------------------------------------------------
// CLI Entry Point
// ------------------------------------------------------------

async function main() {
  const args = process.argv.slice(2);
  if (!args.length) {
    console.error('Usage: node importPipeline.js <path-to-csv-or-json>');
    process.exitCode = 1;
    return;
  }

  const filePath = path.resolve(args[0]);

  try {
    const stats = await runImport(filePath, path.basename(filePath));
    console.log('Import completed. Summary:');
    console.log(`  Imported : ${stats.imported}`);
    console.log(`  Updated  : ${stats.updated}`);
    console.log(`  Skipped  : ${stats.skipped}`);
    console.log(`  Failed   : ${stats.failed}`);

    if (stats.failedRecords.length > 0) {
      const logPath = path.join(path.dirname(filePath), 'import_errors.log');
      await fs.promises.writeFile(logPath, JSON.stringify(stats.failedRecords, null, 2), 'utf-8');
      console.log('Failed records logged to', logPath);
    }
  } catch (err) {
    console.error('Import failed:', err.message);
    process.exitCode = 1;
  }
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
  path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isDirectRun) {
  main();
}
