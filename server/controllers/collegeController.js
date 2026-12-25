import College from '../models/College.js';
import ImportHistory from '../models/ImportHistory.js';
import { memoryStore, getDBStatus, buildCombinedInitialColleges } from '../config/db.js';
import { calculateDataQualityScore } from '../utils/dataQuality.js';
import { escapeRegex, formatCollegesAsCsv } from '../import/importPipeline.js';

function getEffectiveTuition(college) {
  if (college.courses && college.courses.length > 0) {
    const fees = college.courses
      .map(c => Number(c.tuitionFeePerYear))
      .filter(f => Number.isFinite(f) && f >= 0);
    if (fees.length > 0) return Math.min(...fees);
  }
  if (typeof college.tuitionFeePerYear === 'number' && Number.isFinite(college.tuitionFeePerYear)) {
    return college.tuitionFeePerYear;
  }
  return null;
}

function getEffectiveHostelFee(college) {
  if (typeof college.hostelFeePerYear === 'number' && Number.isFinite(college.hostelFeePerYear)) {
    return college.hostelFeePerYear;
  }
  if (typeof college.hostelFacilities?.feePerYear === 'number' && Number.isFinite(college.hostelFacilities.feePerYear)) {
    return college.hostelFacilities.feePerYear;
  }
  return null;
}

function getEffectiveOwnership(college) {
  if (college.ownership) return college.ownership;
  const govTypes = ['IIT', 'NIT', 'IIIT', 'Central University', 'State Government', 'Government College', 'Government University'];
  if (govTypes.includes(college.collegeType)) return 'Government';
  if (college.collegeType === 'Deemed University') return 'Deemed';
  if (college.collegeType === 'Autonomous College') return 'Autonomous';
  return 'Private';
}

function getEffectiveNirf(college) {
  return college.accreditation?.nirfRank ?? college.accreditationDetails?.nirfRank ?? null;
}

function getEffectiveMedianCTC(college) {
  return college.placements?.medianCTC ?? college.placementInfo?.medianCTC ?? 0;
}

function matchesAccreditation(college, accFilter) {
  const f = accFilter.trim().toLowerCase();
  const naac = (college.accreditation?.naacGrade || college.accreditationDetails?.naacGrade || '').toLowerCase();
  const nirf = getEffectiveNirf(college);
  if (f === 'naac') return Boolean(naac);
  if (f === 'a++' || f === 'a+' || f === 'a' || f === 'b++' || f === 'b+') return naac === f;
  if (f === 'nirf') return Boolean(nirf);
  if (f === 'nba') return Boolean(college.accreditation?.nbaAccredited);
  if (f === 'ugc') return Boolean(college.accreditation?.ugcRecognized);
  if (f === 'aicte') return Boolean(college.accreditation?.aicteApproved);
  return (
    naac.includes(f) ||
    (college.accreditationDetails?.other || '').toLowerCase().includes(f)
  );
}

// Build MongoDB filter query directly from request params (avoids loading entire DB into memory)
function buildMongoFilter(query) {
  const {
    search,
    state,
    city,
    district,
    course,
    specialization,
    ownership,
    collegeType,
    stream,
    maxFee,
    maxHostelFee,
    exam,
    accreditation,
    hasPlacements,
    verificationStatus
  } = query;

  const conditions = [];

  if (search && typeof search === 'string' && search.trim()) {
    const cleanSearch = search.trim().slice(0, 100);
    const rx = { $regex: escapeRegex(cleanSearch), $options: 'i' };
    conditions.push({
      $or: [
        { name: rx },
        { shortName: rx },
        { aisheCode: rx },
        { 'location.city': rx },
        { 'location.state': rx },
        { district: rx },
        { 'courses.name': rx },
        { 'courses.specializations': rx }
      ]
    });
  }

  if (state && state !== 'All' && state !== 'All States') {
    conditions.push({ 'location.state': { $regex: `^${escapeRegex(state.trim())}$`, $options: 'i' } });
  }

  if (city && city !== 'All' && city !== 'All Cities') {
    conditions.push({ 'location.city': { $regex: escapeRegex(city.trim()), $options: 'i' } });
  }

  if (district && district !== 'All') {
    const dRx = { $regex: escapeRegex(district.trim()), $options: 'i' };
    conditions.push({ $or: [{ district: dRx }, { 'location.district': dRx }] });
  }

  if (collegeType && collegeType !== 'All') {
    conditions.push({ collegeType: { $regex: `^${escapeRegex(collegeType.trim())}$`, $options: 'i' } });
  }

  if (ownership && ownership !== 'All') {
    conditions.push({ ownership: { $regex: `^${escapeRegex(ownership.trim())}$`, $options: 'i' } });
  }

  if (stream && stream !== 'All') {
    conditions.push({ streamsSupported: stream });
  }

  if (course && course !== 'All' && course !== 'All Courses') {
    const rx = { $regex: escapeRegex(course.trim()), $options: 'i' };
    conditions.push({
      $or: [{ 'courses.name': rx }, { 'courses.degree': rx }]
    });
  }

  if (specialization && specialization.trim()) {
    const rx = { $regex: escapeRegex(specialization.trim()), $options: 'i' };
    conditions.push({
      $or: [{ 'courses.specializations': rx }, { 'courses.name': rx }]
    });
  }

  if (maxFee) {
    const feeLimit = Number(maxFee);
    if (Number.isFinite(feeLimit) && feeLimit > 0) {
      conditions.push({
        $or: [
          { 'courses.tuitionFeePerYear': { $lte: feeLimit } },
          { tuitionFeePerYear: { $lte: feeLimit } }
        ]
      });
    }
  }

  if (maxHostelFee) {
    const hLimit = Number(maxHostelFee);
    if (Number.isFinite(hLimit) && hLimit > 0) {
      conditions.push({
        $or: [
          { hostelFeePerYear: { $lte: hLimit } },
          { 'hostelFacilities.feePerYear': { $lte: hLimit } }
        ]
      });
    }
  }

  if (exam && exam !== 'All') {
    const rx = { $regex: escapeRegex(exam.trim()), $options: 'i' };
    conditions.push({
      $or: [
        { entranceExams: rx },
        { 'courses.acceptedExams.examName': rx }
      ]
    });
  }

  if (accreditation && accreditation !== 'All') {
    const acc = accreditation.trim().toLowerCase();
    if (acc === 'naac') {
      conditions.push({
        $or: [
          { 'accreditation.naacGrade': { $exists: true, $ne: '' } },
          { 'accreditationDetails.naacGrade': { $exists: true, $ne: '' } }
        ]
      });
    } else if (acc === 'nirf') {
      conditions.push({
        $or: [
          { 'accreditation.nirfRank': { $gt: 0 } },
          { 'accreditationDetails.nirfRank': { $gt: 0 } }
        ]
      });
    } else if (acc === 'nba') {
      conditions.push({ 'accreditation.nbaAccredited': true });
    } else if (acc === 'ugc') {
      conditions.push({ 'accreditation.ugcRecognized': true });
    } else if (acc === 'aicte') {
      conditions.push({ 'accreditation.aicteApproved': true });
    } else {
      const rx = { $regex: `^${escapeRegex(accreditation.trim())}$`, $options: 'i' };
      conditions.push({
        $or: [
          { 'accreditation.naacGrade': rx },
          { 'accreditationDetails.naacGrade': rx }
        ]
      });
    }
  }

  if (hasPlacements === 'true' || hasPlacements === true) {
    conditions.push({
      $or: [
        { 'placements.medianCTC': { $gt: 0 } },
        { 'placements.averageCTC': { $gt: 0 } },
        { 'placementInfo.medianCTC': { $gt: 0 } },
        { 'placementInfo.averageCTC': { $gt: 0 } }
      ]
    });
  }

  if (verificationStatus && verificationStatus !== 'All') {
    conditions.push({ verificationStatus });
  }

  return conditions.length > 0 ? { $and: conditions } : {};
}

// @desc    Get all colleges with search, multi-filters, sorting, and pagination
// @route   GET /api/colleges
export const getColleges = async (req, res) => {
  try {
    const {
      search,
      state,
      city,
      district,
      course,
      specialization,
      stream,
      collegeType,
      ownership,
      maxFee,
      maxHostelFee,
      exam,
      accreditation,
      hasPlacements,
      verificationStatus,
      sortBy = 'nirf',
      page = 1,
      limit = 50
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(500, Math.max(1, parseInt(limit, 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const { isDemoMode } = getDBStatus();

    if (!isDemoMode) {
      const mongoFilter = buildMongoFilter(req.query);
      const total = await College.countDocuments(mongoFilter);

      let data = [];
      if (sortBy === 'fee-low-high' || sortBy === 'fee-high-low') {
        const feeDir = sortBy === 'fee-low-high' ? 1 : -1;
        data = await College.aggregate([
          { $match: mongoFilter },
          {
            $addFields: {
              _effectiveTuition: {
                $ifNull: [
                  '$tuitionFeePerYear',
                  { $min: '$courses.tuitionFeePerYear' }
                ]
              },
              _hasFeeSortKey: {
                $cond: [
                  {
                    $gt: [
                      { $ifNull: ['$tuitionFeePerYear', { $min: '$courses.tuitionFeePerYear' }] },
                      -1
                    ]
                  },
                  0,
                  1
                ]
              }
            }
          },
          { $sort: { _hasFeeSortKey: 1, _effectiveTuition: feeDir, name: 1 } },
          { $skip: skip },
          { $limit: limitNum },
          { $project: { _effectiveTuition: 0, _hasFeeSortKey: 0 } }
        ]);
      } else if (sortBy === 'nirf') {
        data = await College.aggregate([
          { $match: mongoFilter },
          {
            $addFields: {
              _nirfSort: {
                $ifNull: [
                  '$accreditation.nirfRank',
                  { $ifNull: ['$accreditationDetails.nirfRank', 999999] }
                ]
              }
            }
          },
          { $sort: { _nirfSort: 1, dataQualityScore: -1, name: 1 } },
          { $skip: skip },
          { $limit: limitNum },
          { $project: { _nirfSort: 0 } }
        ]);
      } else if (sortBy === 'placement') {
        data = await College.aggregate([
          { $match: mongoFilter },
          {
            $addFields: {
              _medSort: {
                $ifNull: [
                  '$placements.medianCTC',
                  { $ifNull: ['$placementInfo.medianCTC', 0] }
                ]
              }
            }
          },
          { $sort: { _medSort: -1, name: 1 } },
          { $skip: skip },
          { $limit: limitNum },
          { $project: { _medSort: 0 } }
        ]);
      } else if (sortBy === 'quality') {
        data = await College.find(mongoFilter)
          .select('-verificationHistory')
          .sort({ dataQualityScore: -1, name: 1 })
          .skip(skip)
          .limit(limitNum)
          .lean();
      } else {
        data = await College.find(mongoFilter)
          .select('-verificationHistory')
          .sort({ name: 1 })
          .skip(skip)
          .limit(limitNum)
          .lean();
      }

      return res.json({
        success: true,
        count: total,
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.max(1, Math.ceil(total / limitNum)),
        isDemoMode: false,
        data
      });
    }

    // In-memory demo mode filtering, sorting & pagination
    let collegesList = [...memoryStore.colleges];

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      collegesList = collegesList.filter(c =>
        c.name?.toLowerCase().includes(q) ||
        c.shortName?.toLowerCase().includes(q) ||
        c.aisheCode?.toLowerCase().includes(q) ||
        c.location?.city?.toLowerCase().includes(q) ||
        c.location?.state?.toLowerCase().includes(q) ||
        (c.district || c.location?.district || '').toLowerCase().includes(q) ||
        (c.courses || []).some(
          crs =>
            crs.name?.toLowerCase().includes(q) ||
            (crs.specializations || []).some(s => s.toLowerCase().includes(q))
        )
      );
    }

    if (state && state !== 'All' && state !== 'All States') {
      const stLower = state.trim().toLowerCase();
      collegesList = collegesList.filter(c => c.location?.state?.toLowerCase() === stLower);
    }

    if (city && city !== 'All' && city !== 'All Cities') {
      const cityLower = city.trim().toLowerCase();
      collegesList = collegesList.filter(c => c.location?.city?.toLowerCase().includes(cityLower));
    }

    if (district && district !== 'All') {
      const dLower = district.trim().toLowerCase();
      collegesList = collegesList.filter(c =>
        (c.district || c.location?.district || '').toLowerCase().includes(dLower)
      );
    }

    if (collegeType && collegeType !== 'All') {
      const ctLower = collegeType.trim().toLowerCase();
      collegesList = collegesList.filter(c => c.collegeType?.toLowerCase() === ctLower);
    }

    if (ownership && ownership !== 'All') {
      const ownLower = ownership.trim().toLowerCase();
      collegesList = collegesList.filter(c => getEffectiveOwnership(c).toLowerCase() === ownLower);
    }

    if (stream && stream !== 'All') {
      collegesList = collegesList.filter(c => (c.streamsSupported || []).includes(stream));
    }

    if (course && course !== 'All' && course !== 'All Courses') {
      const cLower = course.trim().toLowerCase();
      collegesList = collegesList.filter(c =>
        (c.courses || []).some(
          crs =>
            crs.name?.toLowerCase().includes(cLower) ||
            crs.degree?.toLowerCase().includes(cLower)
        )
      );
    }

    if (specialization && specialization.trim()) {
      const spLower = specialization.trim().toLowerCase();
      collegesList = collegesList.filter(c =>
        (c.courses || []).some(
          crs =>
            crs.name?.toLowerCase().includes(spLower) ||
            (crs.specializations || []).some(s => s.toLowerCase().includes(spLower))
        )
      );
    }

    if (maxFee) {
      const feeLimit = Number(maxFee);
      if (Number.isFinite(feeLimit) && feeLimit > 0) {
        collegesList = collegesList.filter(c => {
          const eff = getEffectiveTuition(c);
          return eff !== null && eff <= feeLimit;
        });
      }
    }

    if (maxHostelFee) {
      const hLimit = Number(maxHostelFee);
      if (Number.isFinite(hLimit) && hLimit > 0) {
        collegesList = collegesList.filter(c => {
          const effH = getEffectiveHostelFee(c);
          return effH !== null && effH <= hLimit;
        });
      }
    }

    if (exam && exam !== 'All') {
      const exLower = exam.trim().toLowerCase();
      collegesList = collegesList.filter(c => {
        const topMatch = (c.entranceExams || []).some(e => e.toLowerCase().includes(exLower));
        const courseMatch = (c.courses || []).some(crs =>
          (crs.acceptedExams || []).some(ex => ex.examName?.toLowerCase().includes(exLower))
        );
        return topMatch || courseMatch;
      });
    }

    if (accreditation && accreditation !== 'All') {
      collegesList = collegesList.filter(c => matchesAccreditation(c, accreditation));
    }

    if (hasPlacements === 'true' || hasPlacements === true) {
      collegesList = collegesList.filter(c => getEffectiveMedianCTC(c) > 0 || (c.placements?.averageCTC || c.placementInfo?.averageCTC || 0) > 0);
    }

    if (verificationStatus && verificationStatus !== 'All') {
      collegesList = collegesList.filter(c => (c.verificationStatus || 'Verified') === verificationStatus);
    }

    // Sorting
    if (sortBy === 'nirf') {
      collegesList.sort((a, b) => {
        const ra = getEffectiveNirf(a) ?? 999999;
        const rb = getEffectiveNirf(b) ?? 999999;
        if (ra !== rb) return ra - rb;
        return (b.dataQualityScore || 0) - (a.dataQualityScore || 0);
      });
    } else if (sortBy === 'fee-low-high') {
      collegesList.sort((a, b) => {
        const fa = getEffectiveTuition(a);
        const fb = getEffectiveTuition(b);
        if (fa === null && fb === null) return a.name.localeCompare(b.name);
        if (fa === null) return 1;
        if (fb === null) return -1;
        return fa - fb;
      });
    } else if (sortBy === 'fee-high-low') {
      collegesList.sort((a, b) => {
        const fa = getEffectiveTuition(a);
        const fb = getEffectiveTuition(b);
        if (fa === null && fb === null) return a.name.localeCompare(b.name);
        if (fa === null) return 1;
        if (fb === null) return -1;
        return fb - fa;
      });
    } else if (sortBy === 'placement') {
      collegesList.sort((a, b) => getEffectiveMedianCTC(b) - getEffectiveMedianCTC(a));
    } else if (sortBy === 'quality') {
      collegesList.sort((a, b) => (b.dataQualityScore ?? calculateDataQualityScore(b)) - (a.dataQualityScore ?? calculateDataQualityScore(a)));
    } else if (sortBy === 'name') {
      collegesList.sort((a, b) => a.name.localeCompare(b.name));
    }

    const total = collegesList.length;
    const paginated = collegesList.slice(skip, skip + limitNum);

    return res.json({
      success: true,
      count: total,
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
      isDemoMode: true,
      data: paginated
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Get filter metadata (states, cities, courses, ownerships)
// @route   GET /api/colleges/meta
export const getCollegesMeta = async (req, res) => {
  try {
    const { state } = req.query;
    const { isDemoMode } = getDBStatus();

    if (!isDemoMode) {
      const cityMatch = state && state !== 'All' && state !== 'All States'
        ? { 'location.state': { $regex: `^${escapeRegex(state.trim())}$`, $options: 'i' } }
        : {};

      const [states, cities, collegeTypes, ownerships, totalCount, verifiedCount] = await Promise.all([
        College.distinct('location.state'),
        College.distinct('location.city', cityMatch),
        College.distinct('collegeType'),
        College.distinct('ownership'),
        College.countDocuments({}),
        College.countDocuments({ verificationStatus: 'Verified' })
      ]);

      return res.json({
        success: true,
        data: {
          states: states.filter(Boolean).sort(),
          cities: cities.filter(Boolean).sort(),
          collegeTypes: collegeTypes.filter(Boolean).sort(),
          ownerships: ownerships.filter(Boolean).sort(),
          totalCount,
          verifiedCount
        }
      });
    }

    const list = memoryStore.colleges;
    const states = [...new Set(list.map(c => c.location?.state).filter(Boolean))].sort();
    const filteredForCity = state && state !== 'All' && state !== 'All States'
      ? list.filter(c => c.location?.state?.toLowerCase() === state.trim().toLowerCase())
      : list;
    const cities = [...new Set(filteredForCity.map(c => c.location?.city).filter(Boolean))].sort();
    const collegeTypes = [...new Set(list.map(c => c.collegeType).filter(Boolean))].sort();
    const ownerships = [...new Set(list.map(c => getEffectiveOwnership(c)).filter(Boolean))].sort();

    return res.json({
      success: true,
      data: {
        states,
        cities,
        collegeTypes,
        ownerships,
        totalCount: list.length,
        verifiedCount: list.filter(c => (c.verificationStatus || 'Verified') === 'Verified').length
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Get single college by slug or id
// @route   GET /api/colleges/:slug
export const getCollegeBySlug = async (req, res) => {
  try {
    const { slug } = req.params;
    const { isDemoMode } = getDBStatus();

    let college = null;
    if (isDemoMode) {
      college = memoryStore.colleges.find(c => c.slug === slug || c._id === slug);
    } else {
      college = await College.findOne({
        $or: [{ slug }, { _id: slug.match(/^[0-9a-fA-F]{24}$/) ? slug : null }]
      }).lean();
    }

    if (!college) {
      return res.status(404).json({ success: false, message: 'College not found' });
    }

    res.json({ success: true, data: college });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Compare up to 3 colleges side by side
// @route   POST /api/colleges/compare
export const compareColleges = async (req, res) => {
  try {
    const { slugs } = req.body;
    if (!Array.isArray(slugs) || slugs.length === 0) {
      return res.status(400).json({ success: false, message: 'Please provide an array of college slugs' });
    }

    const { isDemoMode } = getDBStatus();
    let colleges = [];

    if (isDemoMode) {
      colleges = memoryStore.colleges.filter(c => slugs.includes(c.slug));
    } else {
      colleges = await College.find({ slug: { $in: slugs } }).lean();
    }

    res.json({ success: true, count: colleges.length, data: colleges });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Create new college (Admin only)
// @route   POST /api/colleges
export const createCollege = async (req, res) => {
  try {
    const collegeData = { ...req.body };
    if (!collegeData.name || !collegeData.slug) {
      return res.status(400).json({ success: false, message: 'Name and slug are required' });
    }

    if (!collegeData.verificationStatus) {
      collegeData.verificationStatus = 'Verified';
    }
    collegeData.dataQualityScore = calculateDataQualityScore(collegeData);

    const { isDemoMode } = getDBStatus();
    if (isDemoMode) {
      const existing = memoryStore.colleges.find(c => c.slug === collegeData.slug);
      if (existing) {
        return res.status(409).json({ success: false, message: 'College with this slug already exists' });
      }
      collegeData._id = 'demo_' + Date.now();
      collegeData.createdAt = new Date().toISOString();
      memoryStore.colleges.unshift(collegeData);
      return res.status(201).json({ success: true, message: 'College created in demo mode', data: collegeData });
    } else {
      const college = await College.create(collegeData);
      return res.status(201).json({ success: true, data: college });
    }
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ success: false, message: 'Duplicate college record (slug or AISHE code already exists)' });
    }
    return res.status(err?.name === 'ValidationError' ? 400 : 500).json({ success: false, message: err.message });
  }
};

// @desc    Update college (Admin only)
// @route   PUT /api/colleges/:slug
export const updateCollege = async (req, res) => {
  try {
    const { slug } = req.params;
    const updateData = { ...req.body };
    const { isDemoMode } = getDBStatus();

    if (isDemoMode) {
      const index = memoryStore.colleges.findIndex(c => c.slug === slug);
      if (index === -1) {
        return res.status(404).json({ success: false, message: 'College not found' });
      }
      const merged = { ...memoryStore.colleges[index], ...updateData };
      merged.dataQualityScore = calculateDataQualityScore(merged);
      memoryStore.colleges[index] = merged;
      return res.json({ success: true, message: 'Updated in demo store', data: merged });
    } else {
      const existing = await College.findOne({ slug }).lean();
      if (!existing) {
        return res.status(404).json({ success: false, message: 'College not found' });
      }
      const merged = { ...existing, ...updateData };
      updateData.dataQualityScore = calculateDataQualityScore(merged);
      const updated = await College.findOneAndUpdate({ slug }, updateData, { new: true });
      return res.json({ success: true, data: updated });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Verify / Needs Review / Reject a college record (Admin only) with Audit Trail
// @route   PATCH /api/colleges/admin/:slug/verify
export const verifyCollege = async (req, res) => {
  try {
    const { slug } = req.params;
    const { status, notes, sourceUrl } = req.body;
    const allowed = ['Verified', 'Pending', 'Needs Review', 'Rejected'];

    if (!allowed.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid verification status. Allowed: ${allowed.join(', ')}`
      });
    }

    const today = new Date().toISOString().split('T')[0];
    const nowIso = new Date().toISOString();
    const verifier = req.user?.email || 'admin';
    const { isDemoMode } = getDBStatus();

    if (isDemoMode) {
      const idx = memoryStore.colleges.findIndex(c => c.slug === slug || c._id === slug);
      if (idx === -1) {
        return res.status(404).json({ success: false, message: 'College not found' });
      }
      const prev = memoryStore.colleges[idx];
      const auditEntry = {
        previousStatus: prev.verificationStatus || 'Pending',
        newStatus: status,
        verifiedBy: verifier,
        verifiedAt: nowIso,
        notes: notes || undefined,
        sourceUrl: sourceUrl || prev.sourceUrl || prev.officialLinks?.website
      };
      const updated = {
        ...prev,
        verificationStatus: status,
        verificationNotes: notes ?? prev.verificationNotes,
        sourceUrl: sourceUrl ?? prev.sourceUrl,
        verifiedBy: verifier,
        verificationDate: today,
        lastVerifiedDate: status === 'Verified' ? today : prev.lastVerifiedDate,
        verificationHistory: [...(prev.verificationHistory || []), auditEntry]
      };
      updated.dataQualityScore = calculateDataQualityScore(updated);
      memoryStore.colleges[idx] = updated;
      return res.json({ success: true, message: `College status updated to ${status}`, data: updated });
    }

    const existing = await College.findOne({ slug }).lean();
    if (!existing) {
      return res.status(404).json({ success: false, message: 'College not found' });
    }

    const auditEntry = {
      previousStatus: existing.verificationStatus || 'Pending',
      newStatus: status,
      verifiedBy: verifier,
      verifiedAt: nowIso,
      notes: notes || undefined,
      sourceUrl: sourceUrl || existing.sourceUrl || existing.officialLinks?.website
    };

    const patch = {
      verificationStatus: status,
      verifiedBy: verifier,
      verificationDate: today
    };
    if (notes !== undefined) patch.verificationNotes = notes;
    if (sourceUrl !== undefined) patch.sourceUrl = sourceUrl;
    if (status === 'Verified') patch.lastVerifiedDate = today;
    patch.dataQualityScore = calculateDataQualityScore({ ...existing, ...patch });

    const updated = await College.findOneAndUpdate(
      { slug },
      {
        $set: patch,
        $push: { verificationHistory: auditEntry }
      },
      { new: true }
    );
    return res.json({ success: true, message: `College status updated to ${status}`, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Admin dashboard statistics (state-wise, course-wise, quality & import stats)
// @route   GET /api/colleges/admin/stats
export const getAdminStats = async (req, res) => {
  try {
    const { isDemoMode } = getDBStatus();

    if (!isDemoMode) {
      const [
        total,
        statusAgg,
        stateAgg,
        courseAgg,
        ownershipAgg,
        qualityAgg,
        recentImports
      ] = await Promise.all([
        College.countDocuments({}),
        College.aggregate([{ $group: { _id: '$verificationStatus', count: { $sum: 1 } } }]),
        College.aggregate([
          {
            $group: {
              _id: '$location.state',
              count: { $sum: 1 },
              verified: {
                $sum: { $cond: [{ $eq: ['$verificationStatus', 'Verified'] }, 1, 0] }
              }
            }
          },
          { $sort: { count: -1, _id: 1 } }
        ]),
        College.aggregate([
          { $unwind: { path: '$courses', preserveNullAndEmptyArrays: false } },
          { $group: { _id: '$courses.degree', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 20 }
        ]),
        College.aggregate([{ $group: { _id: '$ownership', count: { $sum: 1 } } }]),
        College.aggregate([{ $group: { _id: null, avgScore: { $avg: '$dataQualityScore' } } }]),
        ImportHistory.find({}).sort({ createdAt: -1 }).limit(10).lean()
      ]);

      const statusMap = Object.fromEntries(statusAgg.map(s => [s._id || 'Pending', s.count]));
      const failedImportsCount = recentImports.reduce((sum, imp) => sum + (imp.stats?.failed || 0), 0);

      return res.json({
        success: true,
        data: {
          totalColleges: total,
          verifiedColleges: statusMap.Verified || 0,
          pendingColleges: statusMap.Pending || 0,
          needsReviewColleges: statusMap['Needs Review'] || 0,
          rejectedColleges: statusMap.Rejected || 0,
          statesCovered: stateAgg.filter(s => s._id).length,
          averageQualityScore: Math.round(qualityAgg[0]?.avgScore || 0),
          stateWiseCounts: stateAgg.filter(s => s._id).map(s => ({ state: s._id, count: s.count, verified: s.verified })),
          courseWiseCounts: courseAgg.filter(c => c._id).map(c => ({ course: c._id, count: c.count })),
          ownershipCounts: ownershipAgg.filter(o => o._id).map(o => ({ ownership: o._id, count: o.count })),
          recentImports,
          failedImportsCount
        }
      });
    }

    // Demo mode aggregation
    const list = memoryStore.colleges;
    const statusCounts = { Verified: 0, Pending: 0, 'Needs Review': 0, Rejected: 0 };
    const stateMap = new Map();
    const courseMap = new Map();
    const ownershipMap = new Map();
    let scoreSum = 0;

    for (const c of list) {
      const st = c.verificationStatus || 'Verified';
      statusCounts[st] = (statusCounts[st] || 0) + 1;

      const stateName = c.location?.state;
      if (stateName) {
        const entry = stateMap.get(stateName) || { state: stateName, count: 0, verified: 0 };
        entry.count++;
        if (st === 'Verified') entry.verified++;
        stateMap.set(stateName, entry);
      }

      const seenDegrees = new Set();
      for (const crs of c.courses || []) {
        const deg = crs.degree || crs.name;
        if (deg && !seenDegrees.has(deg)) {
          seenDegrees.add(deg);
          courseMap.set(deg, (courseMap.get(deg) || 0) + 1);
        }
      }

      const own = getEffectiveOwnership(c);
      ownershipMap.set(own, (ownershipMap.get(own) || 0) + 1);

      scoreSum += c.dataQualityScore ?? calculateDataQualityScore(c);
    }

    const recentImports = memoryStore.importHistory || [];
    const failedImportsCount = recentImports.reduce((sum, imp) => sum + (imp.stats?.failed || 0), 0);

    return res.json({
      success: true,
      data: {
        totalColleges: list.length,
        verifiedColleges: statusCounts.Verified,
        pendingColleges: statusCounts.Pending,
        needsReviewColleges: statusCounts['Needs Review'],
        rejectedColleges: statusCounts.Rejected,
        statesCovered: stateMap.size,
        averageQualityScore: list.length > 0 ? Math.round(scoreSum / list.length) : 0,
        stateWiseCounts: [...stateMap.values()].sort((a, b) => b.count - a.count || a.state.localeCompare(b.state)),
        courseWiseCounts: [...courseMap.entries()]
          .map(([course, count]) => ({ course, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 20),
        ownershipCounts: [...ownershipMap.entries()].map(([ownership, count]) => ({ ownership, count })),
        recentImports: recentImports.slice(0, 10),
        failedImportsCount
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Get recent import history logs (Admin only)
// @route   GET /api/colleges/admin/imports
export const getImportHistory = async (req, res) => {
  try {
    const { isDemoMode } = getDBStatus();
    if (isDemoMode) {
      return res.json({ success: true, data: memoryStore.importHistory || [] });
    }
    const imports = await ImportHistory.find({}).sort({ createdAt: -1 }).limit(30).lean();
    return res.json({ success: true, data: imports });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Export college records as CSV or JSON (Admin only)
// @route   GET /api/colleges/admin/export
export const exportColleges = async (req, res) => {
  try {
    const { format = 'csv' } = req.query;
    const { isDemoMode } = getDBStatus();

    let list = [];
    if (isDemoMode) {
      list = [...memoryStore.colleges];
      if (req.query.state && req.query.state !== 'All' && req.query.state !== 'All States') {
        list = list.filter(c => c.location?.state?.toLowerCase() === req.query.state.toLowerCase());
      }
      if (req.query.verificationStatus && req.query.verificationStatus !== 'All') {
        list = list.filter(c => (c.verificationStatus || 'Verified') === req.query.verificationStatus);
      }
    } else {
      const mongoFilter = buildMongoFilter(req.query);
      list = await College.find(mongoFilter).sort({ 'location.state': 1, name: 1 }).lean();
    }

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', 'attachment; filename="collegepath_export.json"');
      return res.send(JSON.stringify(list, null, 2));
    }

    const csvContent = formatCollegesAsCsv(list);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="collegepath_export.csv"');
    return res.send(csvContent);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Delete college (Admin only)
// @route   DELETE /api/colleges/:slug
export const deleteCollege = async (req, res) => {
  try {
    const { slug } = req.params;
    const { isDemoMode } = getDBStatus();

    if (isDemoMode) {
      const initialLength = memoryStore.colleges.length;
      memoryStore.colleges = memoryStore.colleges.filter(c => c.slug !== slug);
      if (memoryStore.colleges.length === initialLength) {
        return res.status(404).json({ success: false, message: 'College not found' });
      }
      return res.json({ success: true, message: 'College deleted from demo store' });
    } else {
      const deleted = await College.findOneAndDelete({ slug });
      if (!deleted) {
        return res.status(404).json({ success: false, message: 'College not found' });
      }
      return res.json({ success: true, message: 'College deleted successfully' });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Reset colleges to default seed data (Admin)
// @route   POST /api/colleges/admin/reset
export const resetColleges = async (req, res) => {
  try {
    const { isDemoMode } = getDBStatus();
    const initial = buildCombinedInitialColleges();
    if (isDemoMode) {
      memoryStore.colleges = initial;
      return res.json({ success: true, message: `Reset to default dataset (${initial.length} colleges) successfully` });
    } else {
      await College.deleteMany({});
      await College.insertMany(initial);
      return res.json({ success: true, message: `MongoDB reset to default dataset (${initial.length} colleges)` });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
