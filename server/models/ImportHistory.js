import mongoose from 'mongoose';

const failedRecordSchema = new mongoose.Schema({
  name: String,
  errors: [String]
}, { _id: false, suppressReservedKeysWarning: true });

const importHistorySchema = new mongoose.Schema({
  filename: { type: String, required: true },
  format: { type: String, enum: ['csv', 'json'], required: true },
  mode: { type: String, enum: ['import', 'preview'], default: 'import' },
  uploadedBy: { type: String, default: 'admin' },
  status: { type: String, enum: ['Completed', 'Completed with Errors', 'Failed'], default: 'Completed' },
  stats: {
    imported: { type: Number, default: 0 },
    updated: { type: Number, default: 0 },
    skipped: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    needsReview: { type: Number, default: 0 }
  },
  failedRecords: [failedRecordSchema],
  skippedRecords: [{
    name: String,
    reason: String
  }],
  warningsCount: { type: Number, default: 0 },
  durationMs: { type: Number, default: 0 }
}, { timestamps: true });

importHistorySchema.index({ createdAt: -1 });

const ImportHistory = mongoose.model('ImportHistory', importHistorySchema);
export default ImportHistory;
