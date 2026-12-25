import College from '../models/College.js';
import { memoryStore, getDBStatus } from '../config/db.js';
import { evaluateCollegeMatch } from '../utils/recommendationRuleEngine.js';

// @desc    Predict college admission eligibility based on student profile
// @route   POST /api/recommendations/predict
export const predictAdmission = async (req, res) => {
  try {
    const studentProfile = req.body;

    if (!studentProfile.stream) {
      studentProfile.stream = 'PCM';
    }
    if (typeof studentProfile.class12Percentage !== 'number') {
      studentProfile.class12Percentage = Number(studentProfile.class12Percentage) || 0;
    }

    const { isDemoMode } = getDBStatus();
    let colleges = [];
    if (isDemoMode) {
      colleges = memoryStore.colleges;
    } else {
      // Exclude rejected records & apply stream pre-filter at DB level where applicable
      colleges = await College.find({
        verificationStatus: { $ne: 'Rejected' }
      }).lean();
    }

    const activeColleges = colleges.filter(c => c.verificationStatus !== 'Rejected');
    const evaluations = activeColleges.map(college => evaluateCollegeMatch(college, studentProfile));

    evaluations.sort((a, b) => b.matchScore - a.matchScore);

    const bestMatch = evaluations.filter(e => e.matchStatus === 'Best Match');
    const safeChoice = evaluations.filter(e => e.matchStatus === 'Safe Choice');
    const potential = evaluations.filter(e => e.matchStatus === 'Potential Match' && !e.requiresEligibilityVerification);
    const needsVerification = evaluations.filter(e => e.requiresEligibilityVerification && e.matchStatus !== 'Not Eligible');
    const notEligible = evaluations.filter(e => e.matchStatus === 'Not Eligible');
    const eligible = evaluations.filter(e => e.matchStatus === 'Best Match' || e.matchStatus === 'Safe Choice' || e.matchStatus === 'Eligible');

    res.json({
      success: true,
      summary: {
        totalEvaluated: evaluations.length,
        bestMatchCount: bestMatch.length,
        safeChoiceCount: safeChoice.length,
        potentialCount: potential.length,
        needsVerificationCount: needsVerification.length,
        notEligibleCount: notEligible.length,
        eligibleCount: eligible.length
      },
      results: {
        all: evaluations,
        bestMatch,
        safeChoice,
        potential,
        needsVerification,
        notEligible,
        eligible
      },
      studentInput: {
        stream: studentProfile.stream,
        class12Percentage: studentProfile.class12Percentage,
        category: studentProfile.category || 'General',
        homeState: studentProfile.homeState || 'Not Specified',
        preferredCourse: studentProfile.preferredCourse || 'All Courses',
        annualBudget: studentProfile.annualBudget,
        collegePreference: studentProfile.collegePreference || 'All',
        jeeMainPercentile: studentProfile.entranceExams?.jeeMain?.percentile || null,
        cuetScore: studentProfile.entranceExams?.cuet?.score || null
      },
      disclaimer: 'DISCLAIMER: Recommendations and admission probabilities are strictly rule-based estimates using previous session counselling cutoff trends. They DO NOT guarantee admission. Official seat allocation is determined solely by authorized counselling bodies (e.g., JoSAA, CSAS, State CETs) based on live verified merit ranks.'
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
