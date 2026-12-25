/**
 * Rule-based Recommendation & Eligibility Predictor Engine for Indian Colleges
 * Evaluates student Class 12 marks, Stream, JEE Main / CUET scores, Category, Domicile, Budget, and College Preference.
 * Supports both detailed course-level entries and expanded All-India directory colleges where course cutoffs may require verification.
 */

export const evaluateCollegeMatch = (college, studentProfile) => {
  const {
    stream = 'PCM',
    class12Percentage = 0,
    category = 'General',
    homeState = '',
    preferredCourse = '',
    annualBudget = 500000,
    needHostel = true,
    preferredLocations = [],
    entranceExams = {},
    collegePreference = 'All' // 'All', 'Government', 'Private'
  } = studentProfile;

  const reasons = [];
  const warnings = [];
  let isStreamEligible = false;
  let isAcademicEligible = false;
  let isExamEligible = false;
  let isExamBorderline = false;
  let hasRelevantExam = false;
  let bestCourseMatch = null;
  let highestScore = 0;

  const collegeCourses = Array.isArray(college.courses) ? college.courses : [];
  const isGov = [
    'IIT',
    'NIT',
    'IIIT',
    'Central University',
    'State Government',
    'Government College',
    'Government University'
  ].includes(college.collegeType) || college.ownership === 'Government';
  const isPriv = !isGov;

  // Handle expanded-directory colleges that have not yet had course-level cutoffs verified
  if (collegeCourses.length === 0) {
    let score = 50;
    let requiresEligibilityVerification = true;

    const supportedStreams = Array.isArray(college.streamsSupported) ? college.streamsSupported : [];
    const streamMatch = supportedStreams.length === 0 || supportedStreams.includes(stream);
    if (streamMatch) {
      score += 10;
      reasons.push(`Institution stream alignment checked (${stream}). Detailed course-level cutoffs require verification.`);
    } else {
      score -= 15;
      warnings.push(`Stream mismatch: Listed streams (${supportedStreams.join('/')}) differ from ${stream}.`);
    }

    const tuition = typeof college.tuitionFeePerYear === 'number' ? college.tuitionFeePerYear : null;
    const hostel = needHostel && typeof college.hostelFeePerYear === 'number' ? college.hostelFeePerYear : 0;
    if (annualBudget > 0 && tuition !== null) {
      const total = tuition + hostel;
      if (total <= annualBudget) {
        score += 10;
        reasons.push(`Estimated tuition fits within your ₹${Number(annualBudget).toLocaleString('en-IN')} budget.`);
      } else {
        score -= 10;
        warnings.push(`Budget Notice: Annual fee (₹${total.toLocaleString('en-IN')}) exceeds your budget.`);
      }
    } else {
      warnings.push('Fee & course-level eligibility details require verification from official portal.');
    }

    if (collegePreference === 'Government') {
      if (isGov) {
        score += 8;
        reasons.push('Matches your preference for Government / Public institutions.');
      } else {
        score -= 10;
        warnings.push('Institution Type: Private / Autonomous (you selected Government preference).');
      }
    } else if (collegePreference === 'Private') {
      if (isPriv) {
        score += 8;
        reasons.push('Matches your preference for Private / Deemed / Autonomous institutions.');
      } else {
        score -= 10;
        warnings.push('Institution Type: Government (you selected Private preference).');
      }
    }

    if (homeState && college.location?.state?.toLowerCase() === homeState.toLowerCase()) {
      score += 8;
      reasons.push(`Located in your home state (${homeState}).`);
    }

    const clamped = Math.min(Math.max(score, 25), 85);
    const status = streamMatch ? 'Potential Match' : 'Not Eligible';
    const badgeColor = streamMatch ? 'amber' : 'red';

    return {
      collegeId: college.slug || college._id,
      collegeName: college.name,
      shortName: college.shortName,
      collegeType: college.collegeType,
      ownership: college.ownership || (isGov ? 'Government' : 'Private'),
      city: college.location?.city,
      state: college.location?.state,
      verificationStatus: college.verificationStatus || 'Pending',
      requiresEligibilityVerification,
      matchStatus: status,
      badgeColor,
      matchScore: clamped,
      matchedCourse: 'Further Eligibility Verification Required',
      tuitionFeePerYear: tuition !== null ? `₹${tuition.toLocaleString('en-IN')}` : 'Not Available',
      hostelFeePerYear: typeof college.hostelFeePerYear === 'number'
        ? `₹${college.hostelFeePerYear.toLocaleString('en-IN')}`
        : 'Not Available',
      medianCTC: (college.placements?.medianCTC || college.placementInfo?.medianCTC)
        ? `${college.placements?.medianCTC || college.placementInfo?.medianCTC} LPA`
        : 'Not Reported / N/A',
      highestCTC: (college.placements?.highestCTC || college.placementInfo?.highestCTC)
        ? `${college.placements?.highestCTC || college.placementInfo?.highestCTC} LPA`
        : 'Not Reported / N/A',
      nirfRank: college.accreditation?.nirfRank ? `#${college.accreditation.nirfRank}` : 'Not Ranked',
      reasons,
      warnings,
      lastVerifiedDate: college.lastVerifiedDate || college.verificationDate || 'Pending Verification',
      admissionYear: '2026-2027',
      officialWebsite: college.officialLinks?.website || null,
      admissionPortal: college.officialLinks?.admissionPortal || college.officialLinks?.website || null,
      disclaimer: 'DISCLAIMER: Recommendations and admission probabilities are strictly rule-based estimates using previous session counselling cutoff trends. They DO NOT guarantee admission. Official seat allocation is determined solely by authorized counselling bodies (e.g., JoSAA, CSAS, State CETs) based on live verified merit ranks.'
    };
  }

  // Evaluate each course offered by the college
  const relevantCourses = collegeCourses.filter(course => {
    if (!preferredCourse || preferredCourse === 'All' || preferredCourse === 'any') return true;
    const pCourseLower = preferredCourse.toLowerCase();
    const cNameLower = course.name.toLowerCase();
    return cNameLower.includes(pCourseLower) || pCourseLower.includes(cNameLower) ||
      (pCourseLower.includes('cse') && cNameLower.includes('computer')) ||
      (pCourseLower.includes('ai') && cNameLower.includes('artificial')) ||
      (pCourseLower.includes('bca') && cNameLower.includes('bca')) ||
      (pCourseLower.includes('mca') && cNameLower.includes('mca')) ||
      (pCourseLower.includes('mba') && cNameLower.includes('mba')) ||
      (pCourseLower.includes('b.com') && cNameLower.includes('b.com'));
  });

  const coursesToEvaluate = relevantCourses.length > 0 ? relevantCourses : collegeCourses;

  for (const course of coursesToEvaluate) {
    let courseScore = 40;
    const courseReasons = [];
    const courseWarnings = [];

    // 1. Stream Check
    const reqStreams = course.streamRequired || [];
    const streamAllowed = reqStreams.length === 0 ||
      reqStreams.includes(stream) ||
      reqStreams.includes('Any') ||
      reqStreams.includes('All');

    if (!streamAllowed) {
      courseWarnings.push(`Stream mismatch: ${course.name} requires ${reqStreams.join('/')}, but your stream is ${stream}.`);
    } else {
      isStreamEligible = true;
      courseReasons.push(`Eligible Stream: Your stream (${stream}) meets the prerequisite for ${course.name}.`);
      courseScore += 15;
    }

    // 2. Class 12 Percentage Check with Category Relaxation
    let minPercentage = course.minClass12Percentage || 60;
    if (category !== 'General' && course.categoryRelaxation && course.categoryRelaxation[category]) {
      minPercentage = course.categoryRelaxation[category];
      courseReasons.push(`Category Benefit: Applied relaxed 12th criteria of ${minPercentage}% for ${category} category.`);
    }

    if (class12Percentage >= minPercentage) {
      isAcademicEligible = true;
      courseReasons.push(`Class 12 Marks: Your score of ${class12Percentage}% exceeds the minimum requirement of ${minPercentage}%.`);
      courseScore += 20;
      if (class12Percentage >= minPercentage + 8) {
        courseScore += 5;
      }
    } else if (class12Percentage >= minPercentage - 3) {
      courseWarnings.push(`Borderline Class 12 score: ${class12Percentage}% is slightly below standard ${minPercentage}%, check university concession norms.`);
      courseScore += 5;
    } else {
      courseWarnings.push(`Class 12 percentage criteria not met: Required ${minPercentage}%, your score is ${class12Percentage}%.`);
      courseScore -= 20;
    }

    // 3. Entrance Exam Cutoff Check
    const jeePercentileVal = entranceExams?.jeeMain?.percentile ?? studentProfile.jeePercentile ?? (typeof entranceExams?.jeeMain === 'number' ? entranceExams.jeeMain : null);
    const jeeRankVal = entranceExams?.jeeMain?.rank ?? studentProfile.jeeRank;
    const jeeInfo = (jeePercentileVal !== null && jeePercentileVal !== undefined)
      ? { taken: true, percentile: Number(jeePercentileVal), rank: jeeRankVal ? Number(jeeRankVal) : undefined }
      : (entranceExams?.jeeMain || null);

    const cuetScoreVal = entranceExams?.cuet?.score ?? studentProfile.cuetScore ?? (typeof entranceExams?.cuet === 'number' ? entranceExams.cuet : null);
    const cuetPercentileVal = entranceExams?.cuet?.percentile ?? studentProfile.cuetPercentile;
    const cuetInfo = (cuetScoreVal !== null && cuetScoreVal !== undefined) || (cuetPercentileVal !== null && cuetPercentileVal !== undefined)
      ? { taken: true, score: cuetScoreVal ? Number(cuetScoreVal) : undefined, percentile: cuetPercentileVal ? Number(cuetPercentileVal) : undefined }
      : (entranceExams?.cuet || null);

    let examPassed = false;
    let examBorderlineLocal = false;

    for (const exam of course.acceptedExams || []) {
      const eName = exam.examName.toLowerCase();

      if (eName.includes('jee main') || eName.includes('jee')) {
        if (jeeInfo?.taken && typeof jeeInfo.percentile === 'number') {
          hasRelevantExam = true;
          let expectedPercentile = exam.expectedPercentileGeneral || 90;
          if (category !== 'General' && exam.categoryCutoffs && exam.categoryCutoffs[category]) {
            expectedPercentile = exam.categoryCutoffs[category];
          }

          if (jeeInfo.percentile >= expectedPercentile) {
            examPassed = true;
            courseReasons.push(`JEE Main Percentile: Your ${jeeInfo.percentile}% matches/exceeds the estimated cutoff of ${expectedPercentile}% (${category}).`);
            courseScore += 25;
          } else if (jeeInfo.percentile >= expectedPercentile - 3.5) {
            examBorderlineLocal = true;
            courseReasons.push(`JEE Main Borderline: ${jeeInfo.percentile}% is competitive for later counselling rounds or spot rounds (cutoff approx ${expectedPercentile}%).`);
            courseScore += 10;
          } else {
            courseWarnings.push(`JEE Main score (${jeeInfo.percentile}%) is below expected cutoff (${expectedPercentile}%).`);
          }
        }
      }

      if (eName.includes('cuet')) {
        if (cuetInfo?.taken && (typeof cuetInfo.score === 'number' || typeof cuetInfo.percentile === 'number')) {
          hasRelevantExam = true;
          let expectedScore = exam.expectedScoreCUET || 650;
          if (category !== 'General' && exam.categoryCutoffs && exam.categoryCutoffs[category]) {
            expectedScore = exam.categoryCutoffs[category];
          }

          if (cuetInfo.score && cuetInfo.score >= expectedScore) {
            examPassed = true;
            courseReasons.push(`CUET Score: Your score (${cuetInfo.score}) satisfies the estimated cutoff (${expectedScore}).`);
            courseScore += 25;
          } else if (cuetInfo.score && cuetInfo.score >= expectedScore - 40) {
            examBorderlineLocal = true;
            courseReasons.push(`CUET Borderline: Score (${cuetInfo.score}) is close to cutoff (${expectedScore}); eligible for sliding rounds.`);
            courseScore += 10;
          }
        }
      }

      if (eName.includes('merit') || eName.includes('direct') || eName.includes('12th')) {
        hasRelevantExam = true;
        if (class12Percentage >= (exam.expectedPercentileGeneral || 70)) {
          examPassed = true;
          courseReasons.push(`Merit Route: High Class 12 score makes you a strong candidate via direct merit admission.`);
          courseScore += 20;
        }
      }
    }

    if (examPassed) isExamEligible = true;
    if (examBorderlineLocal) isExamBorderline = true;

    // 4. Budget & Living Evaluation
    const annualTuition = Number(course.tuitionFeePerYear) || 0;
    const hasHostel = Boolean(college.hostelFacilities?.available);
    const annualHostel = (needHostel && hasHostel) ? (Number(college.hostelFacilities?.feePerYear) || 0) : 0;
    const totalAnnualCost = annualTuition + annualHostel;

    if (annualBudget > 0) {
      if (totalAnnualCost <= annualBudget) {
        courseReasons.push(
          `Budget Friendly: Estimated annual cost is ₹${totalAnnualCost.toLocaleString('en-IN')} (Tuition: ₹${annualTuition.toLocaleString('en-IN')}${annualHostel > 0 ? ` + Hostel: ₹${annualHostel.toLocaleString('en-IN')}` : ''}), within your annual budget of ₹${Number(annualBudget).toLocaleString('en-IN')}.`
        );
        courseScore += 10;
      } else {
        const difference = totalAnnualCost - annualBudget;
        courseWarnings.push(
          `Budget Notice: Estimated annual cost (₹${totalAnnualCost.toLocaleString('en-IN')}) exceeds your budget by ₹${difference.toLocaleString('en-IN')}. Consider applying for state/central scholarship schemes.`
        );
        courseScore -= 10;
      }
    }

    // 5. Government vs Private Preference Evaluation
    if (collegePreference === 'Government') {
      if (isGov) {
        courseReasons.push(`Institution Type: Matches your preference for Government / Public universities.`);
        courseScore += 10;
      } else {
        courseWarnings.push(`Institution Type: Private/Deemed university (you selected Government preference).`);
        courseScore -= 12;
      }
    } else if (collegePreference === 'Private') {
      if (isPriv) {
        courseReasons.push(`Institution Type: Matches your preference for Private / Deemed universities.`);
        courseScore += 10;
      } else {
        courseWarnings.push(`Institution Type: Government university (you selected Private preference).`);
        courseScore -= 12;
      }
    }

    // 6. Domicile / Home State Advantage
    if (homeState && college.location?.state?.toLowerCase() === homeState.toLowerCase()) {
      courseReasons.push(`Home State Advantage: 50% reservation quota applies for ${homeState} domicile candidates with relaxed rank cutoffs.`);
      courseScore += 10;
    }

    // Location preference bonus
    if (preferredLocations && preferredLocations.length > 0) {
      const stateMatch = preferredLocations.some(loc =>
        college.location?.state?.toLowerCase().includes(loc.toLowerCase()) ||
        college.location?.city?.toLowerCase().includes(loc.toLowerCase())
      );
      if (stateMatch) {
        courseReasons.push(`Location Match: Located in your preferred region (${college.location.city}, ${college.location.state}).`);
        courseScore += 5;
      }
    }

    if (courseScore > highestScore) {
      highestScore = courseScore;
      bestCourseMatch = course;
      reasons.length = 0;
      reasons.push(...courseReasons);
      warnings.length = 0;
      warnings.push(...courseWarnings);
    }
  }

  // Determine Overall Match Status
  let matchStatus = 'Not Eligible';
  let badgeColor = 'red';

  if (isStreamEligible && isAcademicEligible) {
    if (isExamEligible || (!hasRelevantExam && isAcademicEligible)) {
      if (highestScore >= 82) {
        matchStatus = 'Best Match';
        badgeColor = 'green';
      } else if (highestScore >= 70) {
        matchStatus = 'Safe Choice';
        badgeColor = 'teal';
      } else {
        matchStatus = 'Best Match';
        badgeColor = 'green';
      }
    } else if (isExamBorderline) {
      matchStatus = 'Potential Match';
      badgeColor = 'amber';
    } else if (hasRelevantExam && !isExamEligible) {
      matchStatus = 'Potential Match';
      badgeColor = 'amber';
      reasons.push('Can be considered in subsequent spot rounds, institutional quota, or sliding seats.');
    }
  } else {
    matchStatus = 'Not Eligible';
    badgeColor = 'red';
  }

  const finalMatchPercentage = Math.min(Math.max(highestScore, 20), 98);
  const requiresVerification = college.verificationStatus && college.verificationStatus !== 'Verified';

  return {
    collegeId: college.slug || college._id,
    collegeName: college.name,
    shortName: college.shortName,
    collegeType: college.collegeType,
    ownership: college.ownership || (isGov ? 'Government' : 'Private'),
    city: college.location?.city,
    state: college.location?.state,
    verificationStatus: college.verificationStatus || 'Verified',
    requiresEligibilityVerification: Boolean(requiresVerification),
    matchStatus,
    badgeColor,
    matchScore: finalMatchPercentage,
    matchedCourse: bestCourseMatch ? bestCourseMatch.name : (collegeCourses[0]?.name || 'All Programs'),
    tuitionFeePerYear: bestCourseMatch?.tuitionFeePerYear
      ? (typeof bestCourseMatch.tuitionFeePerYear === 'number' ? `₹${bestCourseMatch.tuitionFeePerYear.toLocaleString('en-IN')}` : bestCourseMatch.tuitionFeePerYear)
      : (collegeCourses[0]?.tuitionFeePerYear ? `₹${collegeCourses[0].tuitionFeePerYear.toLocaleString('en-IN')}` : 'Not Available'),
    hostelFeePerYear: college.hostelFacilities?.available
      ? (college.hostelFacilities?.feePerYear ? `₹${college.hostelFacilities.feePerYear.toLocaleString('en-IN')}` : 'Available on Request')
      : 'Hostel Not Available',
    medianCTC: (college.placements?.medianCTC && Number(college.placements.medianCTC) > 0)
      ? `${college.placements.medianCTC} LPA`
      : 'Not Reported / N/A',
    highestCTC: (college.placements?.highestCTC && Number(college.placements.highestCTC) > 0)
      ? `${college.placements.highestCTC} LPA`
      : 'Not Reported / N/A',
    nirfRank: college.accreditation?.nirfRank ? `#${college.accreditation.nirfRank}` : 'Not Ranked',
    reasons,
    warnings,
    lastVerifiedDate: college.lastVerifiedDate || '2026-11-15',
    admissionYear: '2026-2027',
    officialWebsite: college.officialLinks?.website || null,
    admissionPortal: college.officialLinks?.admissionPortal || college.officialLinks?.website || null,
    disclaimer: 'DISCLAIMER: Recommendations and admission probabilities are strictly rule-based estimates using previous session counselling cutoff trends. They DO NOT guarantee admission. Official seat allocation is determined solely by authorized counselling bodies (e.g., JoSAA, CSAS, State CETs) based on live verified merit ranks.'
  };
};
