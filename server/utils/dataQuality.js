/**
 * Deterministic Data Quality & Completeness Scorer
 * Calculates a 0-100 quality score from verifiable completeness & verification status.
 * Never invents missing metrics.
 */

export function getQualityBreakdown(college) {
  if (!college || typeof college !== 'object') {
    return { score: 0, maxScore: 100, missingFields: [], completedChecks: [] };
  }

  const checks = [
    { key: 'name', label: 'Institution Name', weight: 8, ok: Boolean(college.name?.trim()) },
    { key: 'aisheCode', label: 'AISHE Code', weight: 10, ok: Boolean(college.aisheCode?.trim()) },
    { key: 'ownership', label: 'Ownership & Type', weight: 6, ok: Boolean(college.ownership && college.collegeType) },
    {
      key: 'location',
      label: 'State, District & City',
      weight: 10,
      ok: Boolean(college.location?.state && college.location?.city && (college.district || college.location?.district))
    },
    { key: 'website', label: 'Official Website', weight: 10, ok: Boolean(college.officialLinks?.website) },
    { key: 'source', label: 'Official Source URL / Reference', weight: 10, ok: Boolean(college.sourceUrl || college.dataSource) },
    {
      key: 'courses',
      label: 'Courses / Academic Details',
      weight: 12,
      ok: Boolean((college.courses && college.courses.length > 0) || (college.entranceExams && college.entranceExams.length > 0))
    },
    {
      key: 'fees',
      label: 'Tuition Fee Info',
      weight: 10,
      ok: Boolean(
        (typeof college.tuitionFeePerYear === 'number' && college.tuitionFeePerYear >= 0) ||
        (college.courses && college.courses.some(c => typeof c.tuitionFeePerYear === 'number'))
      )
    },
    {
      key: 'accreditation',
      label: 'Accreditation / Approval (NAAC/NIRF/UGC/AICTE)',
      weight: 10,
      ok: Boolean(
        college.accreditation?.naacGrade ||
        college.accreditationDetails?.naacGrade ||
        college.accreditation?.nirfRank ||
        college.accreditation?.ugcRecognized ||
        college.accreditation?.aicteApproved ||
        college.accreditation?.nbaAccredited
      )
    },
    {
      key: 'placements',
      label: 'Placement Statistics',
      weight: 6,
      ok: Boolean(
        college.placements?.medianCTC ||
        college.placements?.averageCTC ||
        college.placementInfo?.medianCTC ||
        college.placementInfo?.averageCTC
      )
    },
    {
      key: 'verified',
      label: 'Verification Status',
      weight: 8,
      ok: college.verificationStatus === 'Verified'
    }
  ];

  let score = 0;
  const completedChecks = [];
  const missingFields = [];

  for (const c of checks) {
    if (c.ok) {
      score += c.weight;
      completedChecks.push(c.label);
    } else {
      missingFields.push(c.label);
    }
  }

  return {
    score: Math.min(Math.max(Math.round(score), 0), 100),
    maxScore: 100,
    completedChecks,
    missingFields
  };
}

export function calculateDataQualityScore(college) {
  return getQualityBreakdown(college).score;
}
