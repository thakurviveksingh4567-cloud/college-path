import mongoose from 'mongoose';

const courseSchema = new mongoose.Schema({
  name: { type: String, required: true },
  degree: { type: String, required: true }, // B.Tech, B.Com, B.A., MBBS, B.Sc, BBA, B.Des, etc.
  duration: { type: String, default: '4 Years' },
  streamRequired: [{ type: String, enum: ['PCM', 'PCB', 'Commerce', 'Arts', 'Any'] }],
  tuitionFeePerYear: { type: Number, required: true },
  totalCourseFee: { type: Number },
  hostelFeePerYear: { type: Number, default: 0 },
  intakeSeats: { type: Number, default: 60 },
  minClass12Percentage: { type: Number, required: true },
  categoryRelaxation: {
    OBC: { type: Number },
    SC: { type: Number },
    ST: { type: Number },
    EWS: { type: Number },
    PwD: { type: Number }
  },
  acceptedExams: [{
    examName: { type: String, required: true }, // JEE Main, CUET, NEET, BITSAT, State CET, Direct/Merit
    examType: { type: String, default: 'National' },
    expectedPercentileGeneral: { type: Number },
    expectedRankGeneral: { type: Number },
    expectedScoreCUET: { type: Number },
    categoryCutoffs: {
      OBC: { type: Number },
      SC: { type: Number },
      ST: { type: Number },
      EWS: { type: Number }
    }
  }],
  specializations: [String],
  verifiedDate: { type: String }
});

const collegeSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  slug: { type: String, required: true, unique: true, lowercase: true },
  shortName: { type: String, required: true, trim: true },
  collegeType: {
    type: String,
    required: true,
    enum: [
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
    ]
  },
  affiliation: { type: String, trim: true }, // Affiliating university, if applicable
  location: {
    city: { type: String, required: true, trim: true },
    district: { type: String, trim: true },
    state: { type: String, required: true, trim: true },
    address: { type: String, trim: true },
    isMetro: { type: Boolean, default: false },
    campusAreaAcres: { type: Number }
  },
  contact: {
    email: { type: String, trim: true },
    phone: { type: String, trim: true }
  },
  accreditation: {
    naacGrade: { type: String }, // No synthetic default — only set when verified
    nirfRank: { type: Number },
    nirfCategory: { type: String },
    nbaAccredited: { type: Boolean },
    ugcRecognized: { type: Boolean },
    aicteApproved: { type: Boolean }
  },
  establishedYear: { type: Number },
  streamsSupported: [{ type: String, enum: ['PCM', 'PCB', 'Commerce', 'Arts'] }],
  courses: [courseSchema],
  hostelFacilities: {
    available: { type: Boolean, default: false },
    feePerYear: { type: Number },
    messIncluded: { type: Boolean },
    details: { type: String }
  },
  placements: {
    verified: { type: Boolean, default: false },
    batchYear: { type: String },
    averageCTC: { type: Number }, // In LPA
    medianCTC: { type: Number }, // In LPA
    highestCTC: { type: Number }, // In LPA
    placementPercentage: { type: Number },
    topRecruiters: [String],
    sourceNote: { type: String }
  },
  scholarships: [{
    title: { type: String, required: true },
    description: { type: String },
    amount: { type: String },
    eligibility: { type: String },
    link: { type: String }
  }],
  scholarshipAvailable: { type: Boolean },
  admissionProcess: {
    counsellingBody: { type: String }, // JoSAA, CSAB, CUET NTA CSAS, State CET, Direct Merit, etc.
    counsellingLink: { type: String },
    sessionYear: { type: String },
    applicationDeadline: { type: String },
    steps: [String]
  },
  officialLinks: {
    website: { type: String, trim: true },
    admissionPortal: { type: String, trim: true },
    brochureUrl: { type: String, trim: true }
  },
  description: { type: String },
  featured: { type: Boolean, default: false },
  lastVerifiedDate: { type: String },
  images: {
    hero: { type: String },
    logo: { type: String },
    gallery: [String]
  },
  // Extended fields for All-India college database & data quality
  aisheCode: { type: String, unique: true, sparse: true, trim: true },
  ownership: {
    type: String,
    enum: ['Private', 'Government', 'Public-Private', 'Deemed', 'Autonomous'],
    default: 'Private'
  },
  district: { type: String, trim: true },
  tuitionFeePerYear: { type: Number }, // Overall annual tuition fee if course-level fees not available
  totalCourseFee: { type: Number },
  hostelFeePerYear: { type: Number },
  otherCompulsoryFees: { type: Number },
  feeSource: { type: String },
  entranceExams: [{ type: String }],
  accreditationDetails: {
    naacGrade: { type: String },
    nirfRank: { type: Number },
    other: { type: String }
  },
  placementInfo: {
    averageCTC: { type: Number },
    medianCTC: { type: Number },
    highestCTC: { type: Number },
    placementPercentage: { type: Number }
  },
  dataSource: { type: String, trim: true },
  sourceUrl: { type: String, trim: true },
  verificationStatus: {
    type: String,
    enum: ['Verified', 'Pending', 'Needs Review', 'Rejected'],
    default: 'Pending'
  },
  verificationDate: { type: String },
  verificationNotes: { type: String },
  verifiedBy: { type: String },
  verificationHistory: [{
    previousStatus: { type: String },
    newStatus: { type: String, required: true },
    verifiedBy: { type: String, required: true },
    verifiedAt: { type: String, required: true },
    notes: { type: String },
    sourceUrl: { type: String }
  }],
  dataQualityScore: { type: Number, min: 0, max: 100, default: 0 }
}, { timestamps: true });

// Indexes for All-India search, filtering, sorting & duplicate detection
collegeSchema.index({ 'location.state': 1, 'location.city': 1 });
collegeSchema.index({ district: 1 });
collegeSchema.index({ ownership: 1, collegeType: 1 });
collegeSchema.index({ verificationStatus: 1 });
collegeSchema.index({ 'accreditation.nirfRank': 1 });
collegeSchema.index({ tuitionFeePerYear: 1 });
collegeSchema.index({ dataQualityScore: -1 });
collegeSchema.index({ 'officialLinks.website': 1 }, { sparse: true });
collegeSchema.index({
  name: 'text',
  shortName: 'text',
  'location.city': 'text',
  'location.state': 'text',
  district: 'text'
});

const College = mongoose.model('College', collegeSchema);
export default College;
