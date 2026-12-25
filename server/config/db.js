import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import { sampleColleges, sampleScholarships, sampleAdmissionEvents, sampleUsers } from './seedData.js';
import College from '../models/College.js';
import Scholarship from '../models/Scholarship.js';
import AdmissionEvent from '../models/AdmissionEvent.js';
import User from '../models/User.js';
import { calculateDataQualityScore } from '../utils/dataQuality.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let isDemoMode = true;
let lastConnectionError = null;
let listenersAttached = false;
let reconnectTimer = null;

function slugifyNameCity(name, city) {
  return `${name} ${city || ''}`
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function loadAllIndiaColleges() {
  const filePath = path.resolve(__dirname, '../data/allIndiaColleges.json');
  if (!fs.existsSync(filePath)) return [];

  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (!Array.isArray(raw)) return [];

    return raw.map(item => {
      const doc = {
        name: item.name,
        slug: item.slug || slugifyNameCity(item.name, item.city),
        shortName: item.shortName || item.name,
        collegeType: item.collegeType || 'Top Private',
        ownership: item.ownership || 'Private',
        district: item.district || item.city,
        location: {
          city: item.city,
          district: item.district || item.city,
          state: item.state,
          address: item.address
        },
        streamsSupported: Array.isArray(item.streamsSupported) ? item.streamsSupported : [],
        entranceExams: Array.isArray(item.entranceExams) ? item.entranceExams : [],
        courses: Array.isArray(item.courses) ? item.courses : [],
        accreditation: {
          ...(item.naacGrade ? { naacGrade: item.naacGrade } : {}),
          ...(item.nirfRank ? { nirfRank: item.nirfRank } : {}),
          ...(item.ugcRecognized !== undefined ? { ugcRecognized: item.ugcRecognized } : {}),
          ...(item.aicteApproved !== undefined ? { aicteApproved: item.aicteApproved } : {}),
          ...(item.nbaAccredited !== undefined ? { nbaAccredited: item.nbaAccredited } : {})
        },
        officialLinks: {
          ...(item.website ? { website: item.website } : {}),
          ...(item.admissionPortal ? { admissionPortal: item.admissionPortal } : {})
        },
        description: item.description,
        dataSource: item.dataSource,
        sourceUrl: item.sourceUrl,
        verificationStatus: item.verificationStatus || 'Pending',
        verificationDate: item.verificationDate || '2026-12-01'
      };
      doc.dataQualityScore = calculateDataQualityScore(doc);
      return doc;
    });
  } catch (err) {
    console.warn('[Database] Failed to load allIndiaColleges.json:', err.message);
    return [];
  }
}

function enrichSeedCollege(c) {
  const govTypes = ['IIT', 'NIT', 'IIIT', 'Central University', 'State Government', 'Government College', 'Government University'];
  const enriched = {
    ...c,
    ownership: c.ownership || (govTypes.includes(c.collegeType) ? 'Government' : (c.collegeType === 'Deemed University' ? 'Deemed' : 'Private')),
    district: c.district || c.location?.district || c.location?.city,
    verificationStatus: c.verificationStatus || 'Verified',
    dataSource: c.dataSource || c.placements?.sourceNote || 'Verified via NIRF & Official Institutional Portal',
    sourceUrl: c.sourceUrl || c.officialLinks?.website
  };
  enriched.dataQualityScore = calculateDataQualityScore(enriched);
  return enriched;
}

export function buildCombinedInitialColleges() {
  const verifiedSeed = sampleColleges.map(enrichSeedCollege);
  const existingSlugs = new Set(verifiedSeed.map(c => c.slug));
  const allIndia = loadAllIndiaColleges().filter(c => !existingSlugs.has(c.slug));
  return [...verifiedSeed, ...allIndia];
}

// In-memory data store used only in development/demo mode (never silently in live MongoDB production)
export const memoryStore = {
  colleges: buildCombinedInitialColleges(),
  scholarships: JSON.parse(JSON.stringify(sampleScholarships)),
  events: JSON.parse(JSON.stringify(sampleAdmissionEvents)),
  users: JSON.parse(JSON.stringify(sampleUsers)),
  importHistory: []
};

/**
 * Idempotent database seed/sync:
 * - Inserts only colleges not already matched by slug or aisheCode
 * - Never overwrites existing or Verified records
 * - Returns a concise summary of database state
 */
export async function runIdempotentSeed() {
  const combined = buildCombinedInitialColleges();

  const existingDocs = await College.find({}, { slug: 1, aisheCode: 1 }).lean();
  const existingSlugs = new Set(existingDocs.map(d => d.slug?.toLowerCase()).filter(Boolean));
  const existingAishe = new Set(existingDocs.map(d => d.aisheCode?.toLowerCase()).filter(Boolean));

  const toInsert = combined.filter(c => {
    const slugMatch = c.slug && existingSlugs.has(c.slug.toLowerCase());
    const aisheMatch = c.aisheCode && existingAishe.has(c.aisheCode.toLowerCase());
    return !slugMatch && !aisheMatch;
  });

  let insertedColleges = 0;
  if (toInsert.length > 0) {
    const result = await College.insertMany(toInsert, { ordered: false }).catch(err => {
      if (err?.insertedDocs) return err.insertedDocs;
      throw err;
    });
    insertedColleges = Array.isArray(result) ? result.length : toInsert.length;
  }

  // Seed scholarships & events idempotently
  const schCount = await Scholarship.countDocuments();
  if (schCount === 0 && sampleScholarships.length > 0) {
    await Scholarship.insertMany(sampleScholarships);
  }

  const evtCount = await AdmissionEvent.countDocuments();
  if (evtCount === 0 && sampleAdmissionEvents.length > 0) {
    await AdmissionEvent.insertMany(sampleAdmissionEvents);
  }

  const usrCount = await User.countDocuments();
  if (usrCount === 0) {
    if (sampleUsers.length > 0) {
      for (const u of sampleUsers) {
        await User.create(u);
      }
    }
    const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (adminEmail && adminPassword && adminPassword.length >= 8) {
      await User.create({
        name: 'Platform Administrator',
        email: adminEmail,
        password: adminPassword,
        role: 'admin'
      });
    }
  }

  const [totalColleges, verifiedCount, pendingCount, needsReviewCount, rejectedCount, distinctStates] = await Promise.all([
    College.countDocuments({}),
    College.countDocuments({ verificationStatus: 'Verified' }),
    College.countDocuments({ verificationStatus: 'Pending' }),
    College.countDocuments({ verificationStatus: 'Needs Review' }),
    College.countDocuments({ verificationStatus: 'Rejected' }),
    College.distinct('location.state')
  ]);

  return {
    insertedColleges,
    skippedExisting: combined.length - toInsert.length,
    totalColleges,
    verifiedCount,
    pendingCount,
    needsReviewCount,
    rejectedCount,
    statesCovered: distinctStates.filter(Boolean).length
  };
}

function attachConnectionListeners(uri) {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('connected', () => {
    isDemoMode = false;
    lastConnectionError = null;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    console.log('[Database] MongoDB connection established.');
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[Database] MongoDB disconnected.');
    if (uri && process.env.NODE_ENV === 'production' && !reconnectTimer) {
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        console.log('[Database] Attempting MongoDB reconnection...');
        mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 }).catch(err => {
          lastConnectionError = err.message;
          console.warn('[Database] Reconnection failed:', err.message);
        });
      }, 5000);
    }
  });

  mongoose.connection.on('reconnected', () => {
    isDemoMode = false;
    lastConnectionError = null;
    console.log('[Database] MongoDB reconnected.');
  });

  mongoose.connection.on('error', (err) => {
    lastConnectionError = err.message;
    console.error('[Database] MongoDB error:', err.message);
  });
}

export const connectDB = async () => {
  const uri = process.env.MONGODB_URI;
  const isProduction = process.env.NODE_ENV === 'production';

  if (!uri) {
    if (isProduction) {
      console.warn('[Database] WARNING: Running in production without MONGODB_URI. Falling back to in-memory store (data will not persist across restarts).');
    } else {
      console.log('[Database] No MONGODB_URI provided. Running in In-Memory Demo Mode.');
    }
    isDemoMode = true;
    return { connected: false, isDemoMode: true };
  }

  attachConnectionListeners(uri);

  try {
    mongoose.set('strictQuery', false);
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
      maxPoolSize: 20
    });
    console.log(`[Database] MongoDB Connected: ${conn.connection.host}`);
    isDemoMode = false;
    lastConnectionError = null;

    // Ensure indexes are built
    await College.syncIndexes().catch(err => console.warn('[Database] Index sync warning:', err.message));

    // Idempotent initial seed when empty
    const collegeCount = await College.countDocuments();
    if (collegeCount === 0) {
      console.log('[Database] Empty database detected. Running idempotent seed...');
      const summary = await runIdempotentSeed();
      console.log('[Database] Seed summary:', JSON.stringify(summary));
    }

    return { connected: true, isDemoMode: false, host: conn.connection.host };
  } catch (err) {
    lastConnectionError = err.message;
    console.error(`[Database] MongoDB connection error: ${err.message}`);

    // In production when MONGODB_URI is explicitly provided, do NOT silently serve demo users/data
    if (isProduction && process.env.ALLOW_DEMO_FALLBACK !== 'true') {
      isDemoMode = false;
      throw new Error(`MongoDB connection failed in production: ${err.message}`);
    }

    console.log('[Database] Activating In-Memory Demo Mode fallback.');
    isDemoMode = true;
    return { connected: false, isDemoMode: true, error: err.message };
  }
};

export const getDBStatus = () => {
  const readyState = mongoose.connection ? mongoose.connection.readyState : 0;
  const isConnected = readyState === 1;
  const hasMongoUri = Boolean(process.env.MONGODB_URI);
  const isProduction = process.env.NODE_ENV === 'production';

  // In production with MONGODB_URI set, never silently treat a dropped connection as demo mode
  const activeDemo = isProduction && hasMongoUri ? false : (isDemoMode || !isConnected);

  const stateNames = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };

  return {
    isDemoMode: activeDemo,
    connected: isConnected,
    readyState: stateNames[readyState] || 'unknown',
    driver: activeDemo ? 'InMemory-RealisticDemo' : 'MongoDB-Live',
    ...(lastConnectionError ? { error: 'Database connectivity degraded' } : {}),
    timestamp: new Date().toISOString()
  };
};
