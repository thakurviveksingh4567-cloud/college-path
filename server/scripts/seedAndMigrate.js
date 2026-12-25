/**
 * Database Migration, Backup & Idempotent Seed Utility (Phase 4)
 * Usage:
 *   node server/scripts/seedAndMigrate.js             -> Sync indexes & idempotently seed missing records
 *   node server/scripts/seedAndMigrate.js --backup    -> Export existing MongoDB colleges to timestamped JSON backup
 *   node server/scripts/seedAndMigrate.js --summary   -> Print database statistics & index list
 */

import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import College from '../models/College.js';
import ImportHistory from '../models/ImportHistory.js';
import { connectDB, runIdempotentSeed } from '../config/db.js';

dotenv.config({ path: path.resolve('server/.env') });
dotenv.config();

async function main() {
  const args = process.argv.slice(2);
  const doBackup = args.includes('--backup');
  const summaryOnly = args.includes('--summary');

  if (!process.env.MONGODB_URI) {
    console.error('❌ MONGODB_URI environment variable is not set.');
    console.error('Set MONGODB_URI in server/.env or shell environment before running database migration.');
    process.exitCode = 1;
    return;
  }

  try {
    await connectDB();

    if (doBackup) {
      const colleges = await College.find({}).lean();
      const backupDir = path.resolve('server/backups');
      await fs.promises.mkdir(backupDir, { recursive: true });
      const ts = new Date().toISOString().replace(/[:.]/g, '-');
      const outPath = path.join(backupDir, `colleges_backup_${ts}.json`);
      await fs.promises.writeFile(outPath, JSON.stringify(colleges, null, 2), 'utf-8');
      console.log(`✅ Backup saved (${colleges.length} records) -> ${outPath}`);
    }

    await College.syncIndexes();
    await ImportHistory.syncIndexes();
    const indexes = await College.collection.indexes();
    console.log(`✅ Synced ${indexes.length} Mongoose indexes on colleges collection.`);

    if (!summaryOnly) {
      const summary = await runIdempotentSeed();
      console.log('📊 Idempotent Seed & Migration Summary:');
      console.log(JSON.stringify(summary, null, 2));
    } else {
      const total = await College.countDocuments({});
      const verified = await College.countDocuments({ verificationStatus: 'Verified' });
      const pending = await College.countDocuments({ verificationStatus: 'Pending' });
      const needsReview = await College.countDocuments({ verificationStatus: 'Needs Review' });
      const rejected = await College.countDocuments({ verificationStatus: 'Rejected' });
      console.log('📊 Database Summary:', { total, verified, pending, needsReview, rejected });
    }
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}

main();
