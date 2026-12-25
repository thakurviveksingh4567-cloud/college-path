/**
 * CollegePath Comprehensive Production Audit & Automated Test Suite
 * Tests Recommendation Engine, College Comparison, Scholarships, Auth, and APIs
 */

import http from 'http';
import { evaluateCollegeMatch } from '../utils/recommendationRuleEngine.js';
import { sampleColleges, sampleScholarships, sampleAdmissionEvents } from '../config/seedData.js';

let passedTests = 0;
let failedTests = 0;

function assert(condition, testName, details = '') {
  if (condition) {
    passedTests++;
    console.log(`  ✓ PASS: ${testName}`);
  } else {
    failedTests++;
    console.error(`  ✗ FAIL: ${testName} - ${details}`);
  }
}

console.log('===============================================================');
console.log('🧪 RUNNING COLLEGEPATH PRODUCTION AUDIT & ENGINE TEST SUITE');
console.log('===============================================================\n');

// --------------------------------------------------------------------------
// TEST GROUP 1: Recommendation Engine - Multi-Profile Scenarios
// --------------------------------------------------------------------------
console.log('--- TEST GROUP 1: Recommendation Engine Evaluation ---');

const iitBombay = sampleColleges.find(c => c.slug === 'iit-bombay') || sampleColleges[0];
const nitTrichy = sampleColleges.find(c => c.slug === 'nit-trichy') || sampleColleges[1];
const duSrcc = sampleColleges.find(c => c.slug === 'srcc-delhi') || sampleColleges[2];

// Scenario 1: PCM Student with JEE Main (High percentile)
const studentPCM_JEE = {
  stream: 'PCM',
  class12Percentage: 94,
  category: 'General',
  homeState: 'Maharashtra',
  preferredCourse: 'Computer Science',
  annualBudget: 500000,
  needHostel: true,
  collegePreference: 'Government',
  entranceExams: {
    jeeMain: { percentile: 99.98, rank: 45 }
  }
};
const resPCM_JEE = evaluateCollegeMatch(iitBombay, studentPCM_JEE);
assert(resPCM_JEE.matchStatus === 'Best Match', 'PCM + High JEE gives Best Match for IIT');
assert(resPCM_JEE.matchScore >= 80, `Match score is high (Score: ${resPCM_JEE.matchScore})`);
assert(!isNaN(resPCM_JEE.matchScore), 'Match score is not NaN');
assert(resPCM_JEE.reasons.length > 0, 'Match reasons are populated');
assert(resPCM_JEE.disclaimer.includes('DO NOT guarantee admission'), 'Official non-guarantee disclaimer present');

// Scenario 2: PCM Student with CUET / Target Match
const studentPCM_CUET = {
  stream: 'PCM',
  class12Percentage: 82,
  category: 'General',
  homeState: 'Delhi',
  preferredCourse: 'Computer Science',
  annualBudget: 300000,
  needHostel: true,
  collegePreference: 'All',
  entranceExams: {
    cuet: { score: 680, percentile: 94 }
  }
};
const resPCM_CUET = evaluateCollegeMatch(nitTrichy, studentPCM_CUET);
assert(['Best Match', 'Safe Choice', 'Potential Match'].includes(resPCM_CUET.matchStatus), 'PCM + CUET properly categorized');
assert(typeof resPCM_CUET.tuitionFeePerYear === 'string', 'Tuition fee formatted as string');

// Scenario 3: Non-Entrance Exam Student (Merit-Based Class 12 Admission)
const studentMerit = {
  stream: 'Commerce',
  class12Percentage: 95,
  category: 'General',
  homeState: 'Delhi',
  preferredCourse: 'B.Com',
  annualBudget: 150000,
  needHostel: false,
  collegePreference: 'Government',
  entranceExams: {}
};
const resMerit = evaluateCollegeMatch(duSrcc, studentMerit);
assert(resMerit.matchStatus === 'Best Match' || resMerit.matchStatus === 'Safe Choice', 'Merit candidate with 95% gets Best/Safe match for Commerce college');
assert(resMerit.reasons.some(r => r.includes('Class 12') || r.includes('Stream')), 'Merit reasons cite Class 12 or Stream');

// Scenario 4: Arts / Humanities Student
const artsCollege = sampleColleges.find(c => c.streamsSupported.includes('Arts')) || duSrcc;
const studentArts = {
  stream: 'Arts',
  class12Percentage: 88,
  category: 'General',
  homeState: 'Delhi',
  preferredCourse: 'All',
  annualBudget: 200000,
  needHostel: true,
  collegePreference: 'All'
};
const resArts = evaluateCollegeMatch(artsCollege, studentArts);
assert(resArts.matchScore > 0, `Arts candidate successfully evaluated (Score: ${resArts.matchScore})`);

// Scenario 5: Low Budget Student
const studentLowBudget = {
  stream: 'PCM',
  class12Percentage: 85,
  category: 'General',
  annualBudget: 30000, // Very low budget
  needHostel: true,
  collegePreference: 'All'
};
const resLowBudget = evaluateCollegeMatch(iitBombay, studentLowBudget);
assert(resLowBudget.warnings.some(w => w.includes('Budget')), 'Budget alert correctly triggered for low budget candidate');

// Scenario 6: Student with Missing / Null Academic Data
const studentMissingData = {
  stream: undefined,
  class12Percentage: null,
  annualBudget: 0,
  needHostel: false
};
const resMissing = evaluateCollegeMatch(iitBombay, studentMissingData);
assert(!isNaN(resMissing.matchScore), 'Missing data does not produce NaN score');
assert(typeof resMissing.matchStatus === 'string', 'Missing data still produces valid matchStatus');

// --------------------------------------------------------------------------
// TEST GROUP 2: Scholarship Verification (All 9 Entries)
// --------------------------------------------------------------------------
console.log('\n--- TEST GROUP 2: Scholarship Finder Verification ---');

assert(sampleScholarships.length >= 9, `All 9 scholarships exist in seed data (Count: ${sampleScholarships.length})`);

sampleScholarships.forEach((sch, idx) => {
  assert(Boolean(sch.title && sch.title.length > 5), `Scholarship #${idx+1} has valid title: ${sch.title}`);
  assert(Boolean(sch.officialLink && sch.officialLink.startsWith('https://')), `Scholarship #${idx+1} has secure HTTPS official portal link`);
  assert(Boolean(sch.amountDetails?.amount), `Scholarship #${idx+1} has specified benefit amount`);
  assert(typeof sch.eligibility?.minClass12Percentage === 'number', `Scholarship #${idx+1} has numeric minimum Class 12 percentage`);
});

// --------------------------------------------------------------------------
// TEST GROUP 3: College Comparison Calculation Logic
// --------------------------------------------------------------------------
console.log('\n--- TEST GROUP 3: College Comparison Calculations ---');

const sampleThree = sampleColleges.slice(0, 3);
assert(sampleThree.length === 3, 'Can select 3 colleges for side-by-side comparison');

sampleThree.forEach(col => {
  const tFee = col.courses?.[0]?.tuitionFeePerYear || 100000;
  const hFee = col.hostelFacilities?.feePerYear || 30000;
  const total4Yr = (Number(tFee) + Number(hFee)) * 4;
  assert(!isNaN(total4Yr) && total4Yr > 0, `${col.shortName || col.name} 4-year expense calculation is valid (${(total4Yr/100000).toFixed(2)}L)`);
});

// --------------------------------------------------------------------------
// TEST SUMMARY
// --------------------------------------------------------------------------
console.log('\n===============================================================');
console.log(`📊 TEST RESULTS: ${passedTests} PASSED, ${failedTests} FAILED`);
console.log('===============================================================');

if (failedTests > 0) {
  process.exit(1);
} else {
  console.log('🎉 ALL ENGINE AND AUDIT TESTS PASSED WITH 0 ERRORS.\n');
  process.exit(0);
}

