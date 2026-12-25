import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { collegeAPI } from '../services/api';
import { useSavedColleges } from '../context/SavedCollegesContext';
import { useComparison } from '../context/ComparisonContext';
import { CollegeCard } from '../components/CollegeCard';
import {
  MapPin,
  ExternalLink,
  Bookmark,
  Scale,
  ShieldCheck,
  ArrowLeft,
  Clock,
  AlertCircle,
  CheckCircle2,
  Info
} from 'lucide-react';

function getCompletenessChecklist(college) {
  const items = [
    { label: 'Core Identity & Location', ok: Boolean(college.name && college.location?.city && college.location?.state) },
    { label: 'Official Website & Source', ok: Boolean(college.officialLinks?.website && (college.sourceUrl || college.dataSource)) },
    { label: 'Course & Eligibility Details', ok: Boolean(college.courses?.length > 0 || college.entranceExams?.length > 0) },
    { label: 'Fee Structure', ok: Boolean(typeof college.tuitionFeePerYear === 'number' || college.courses?.some(c => typeof c.tuitionFeePerYear === 'number')) },
    { label: 'Accreditation / Regulatory', ok: Boolean(college.accreditation?.naacGrade || college.accreditation?.nirfRank || college.accreditation?.ugcRecognized || college.accreditation?.aicteApproved) },
    { label: 'Placement Metrics', ok: Boolean(college.placements?.medianCTC || college.placements?.averageCTC || college.placementInfo?.medianCTC) }
  ];
  const passed = items.filter(i => i.ok).length;
  return { items, passed, total: items.length, percent: Math.round((passed / items.length) * 100) };
}

export const CollegeDetailPage = () => {
  const { slug } = useParams();
  const [college, setCollege] = useState(null);
  const [similarColleges, setSimilarColleges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('courses');

  const { isSaved, toggleSave } = useSavedColleges();
  const { isComparing, toggleCompare } = useComparison();

  useEffect(() => {
    const fetchCollege = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await collegeAPI.getCollegeBySlug(slug);
        if (res.success && res.data) {
          setCollege(res.data);
          // Fetch up to 3 similar colleges in the same state (actual data only)
          const simState = res.data.location?.state;
          if (simState) {
            const simRes = await collegeAPI.getColleges({ state: simState, limit: 6 });
            if (simRes.success && Array.isArray(simRes.data)) {
              setSimilarColleges(
                simRes.data.filter(c => c.slug !== res.data.slug).slice(0, 3)
              );
            }
          }
        } else {
          setError('College not found');
        }
      } catch (err) {
        setError(err.message || 'Error loading college details');
      } finally {
        setLoading(false);
      }
    };
    fetchCollege();
  }, [slug]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
        <p className="text-sm font-semibold text-slate-500">Loading college profile...</p>
      </div>
    );
  }

  if (error || !college) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <h2 className="text-2xl font-bold text-navy-900">College Not Found</h2>
        <p className="text-sm text-slate-500">The college you requested could not be located in our directory.</p>
        <Link to="/colleges" className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold">
          <ArrowLeft className="w-4 h-4" />
          <span>Back to All Colleges</span>
        </Link>
      </div>
    );
  }

  const saved = isSaved(college.slug);
  const comparing = isComparing(college.slug);
  const verificationStatus = college.verificationStatus || 'Verified';
  const isVerified = verificationStatus === 'Verified';
  const naacGrade = college.accreditation?.naacGrade || college.accreditationDetails?.naacGrade;
  const nirfRank = college.accreditation?.nirfRank || college.accreditationDetails?.nirfRank;
  const medianCTC = college.placements?.medianCTC ?? college.placementInfo?.medianCTC;
  const averageCTC = college.placements?.averageCTC ?? college.placementInfo?.averageCTC;
  const highestCTC = college.placements?.highestCTC ?? college.placementInfo?.highestCTC;
  const placementPct = college.placements?.placementPercentage ?? college.placementInfo?.placementPercentage;
  const hostelFee = college.hostelFacilities?.feePerYear ?? college.hostelFeePerYear;
  const annualTuition = college.tuitionFeePerYear ?? college.courses?.[0]?.tuitionFeePerYear;
  const completeness = getCompletenessChecklist(college);

  const tabs = [
    { id: 'courses', label: `Courses & Fees (${college.courses?.length || 0})` },
    { id: 'eligibility', label: 'Eligibility & Cutoffs' },
    { id: 'placements', label: 'Placements' },
    { id: 'scholarships', label: 'Scholarships & Aid' },
    { id: 'admission', label: 'Admission & Sources' }
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">

      <div>
        <Link to="/colleges" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-blue-600 transition">
          <ArrowLeft className="w-4 h-4" />
          <span>Back to College Explorer</span>
        </Link>
      </div>

      {/* Verification Transparency Banner if not Verified */}
      {!isVerified && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-amber-900">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Verification Status: {verificationStatus}</p>
            <p className="text-amber-800 mt-0.5">
              Core institution identity and official link are recorded from public directories, while detailed course fees, cutoffs, or placement figures are awaiting institutional verification and are marked as Not Available until confirmed.
            </p>
          </div>
        </div>
      )}

      {/* Hero Banner Header */}
      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-card">
        <div className="relative h-64 sm:h-80 w-full bg-slate-900">
          <img
            src={college.images?.hero || 'https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=1200&q=80'}
            alt={college.name}
            className="w-full h-full object-cover opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-navy-950/90 via-navy-950/30 to-transparent"></div>

          <div className="absolute top-4 left-4 flex flex-wrap gap-2">
            <span className="bg-navy-900/90 text-white text-xs font-bold px-3 py-1 rounded-full border border-navy-700 backdrop-blur-md">
              {college.collegeType}
            </span>
            {college.ownership && (
              <span className="bg-purple-700/90 text-white text-xs font-bold px-3 py-1 rounded-full">
                {college.ownership}
              </span>
            )}
            {nirfRank && (
              <span className="bg-amber-500 text-navy-950 text-xs font-bold px-3 py-1 rounded-full shadow-xs">
                NIRF #{nirfRank} {college.accreditation?.nirfCategory ? `(${college.accreditation.nirfCategory})` : ''}
              </span>
            )}
            {naacGrade && (
              <span className="bg-blue-600 text-white text-xs font-bold px-3 py-1 rounded-full shadow-xs">
                NAAC {naacGrade}
              </span>
            )}
          </div>

          <div
            className={`absolute top-4 right-4 text-xs font-semibold px-3 py-1 rounded-full flex items-center gap-1.5 backdrop-blur-md border ${
              isVerified
                ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/30'
                : 'bg-amber-950/80 text-amber-200 border-amber-500/30'
            }`}
          >
            {isVerified ? <ShieldCheck className="w-4 h-4 text-emerald-400" /> : <Clock className="w-4 h-4 text-amber-300" />}
            <span>
              {verificationStatus}
              {college.lastVerifiedDate ? ` • ${college.lastVerifiedDate}` : ''}
            </span>
          </div>

          <div className="absolute bottom-6 left-6 right-6 text-white flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1 max-w-3xl">
              <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">{college.name}</h1>
              <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-slate-300">
                <span className="flex items-center gap-1 text-slate-200">
                  <MapPin className="w-4 h-4 text-blue-400" />
                  {college.location?.city}
                  {college.district || college.location?.district ? `, ${college.district || college.location?.district}` : ''}, {college.location?.state}
                </span>
                {college.aisheCode && (
                  <>
                    <span>•</span>
                    <span>AISHE: {college.aisheCode}</span>
                  </>
                )}
                {college.establishedYear && (
                  <>
                    <span>•</span>
                    <span>Est. {college.establishedYear}</span>
                  </>
                )}
                {typeof college.dataQualityScore === 'number' && (
                  <>
                    <span>•</span>
                    <span className="text-emerald-300 font-semibold">Quality Score: {college.dataQualityScore}/100</span>
                  </>
                )}
              </div>
            </div>

            {(college.officialLinks?.admissionPortal || college.officialLinks?.website) && (
              <div className="shrink-0">
                <a
                  href={college.officialLinks?.admissionPortal || college.officialLinks?.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-xs sm:text-sm px-5 py-2.5 rounded-xl shadow-lg transition"
                >
                  <span>Apply / Official Portal</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            )}
          </div>
        </div>

        {/* Quick Highlights Bar */}
        <div className="p-6 bg-slate-50 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Annual Tuition</span>
            <span className="text-lg font-extrabold text-navy-900">
              {typeof annualTuition === 'number' ? `₹${annualTuition.toLocaleString('en-IN')}` : 'Not Available'}
            </span>
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Hostel / Year</span>
            <span className="text-lg font-extrabold text-navy-900">
              {typeof hostelFee === 'number' && hostelFee > 0 ? `₹${hostelFee.toLocaleString('en-IN')}` : 'Not Available'}
            </span>
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Median CTC</span>
            <span className="text-lg font-extrabold text-emerald-700">
              {medianCTC ? `${medianCTC} LPA` : 'Not Available'}
            </span>
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Placement Rate</span>
            <span className="text-lg font-extrabold text-blue-700">
              {placementPct ? `${placementPct}%` : 'Not Available'}
            </span>
          </div>
        </div>
      </div>

      {/* Main Content Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">

        <div className="lg:col-span-2 space-y-6">

          {/* Overview & Regulatory Approvals */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-navy-900">Institution Overview & Recognitions</h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {college.description || 'Detailed institutional profile pending editorial verification.'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
              <div>
                <span className="text-slate-400 block">Address / Location</span>
                <strong className="text-navy-900">
                  {college.location?.address || `${college.location?.city}, ${college.district || college.location?.city}, ${college.location?.state}`}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 block">University Affiliation</span>
                <strong className="text-navy-900">{college.affiliation || 'Autonomous / Independent / Not Specified'}</strong>
              </div>
              <div>
                <span className="text-slate-400 block">Regulatory Approvals & Accreditations</span>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {college.accreditation?.ugcRecognized && <span className="bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded font-bold border border-emerald-200">UGC Recognized</span>}
                  {college.accreditation?.aicteApproved && <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded font-bold border border-blue-200">AICTE Approved</span>}
                  {college.accreditation?.nbaAccredited && <span className="bg-purple-50 text-purple-700 px-2 py-0.5 rounded font-bold border border-purple-200">NBA Accredited</span>}
                  {naacGrade && <span className="bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded font-bold border border-indigo-200">NAAC {naacGrade}</span>}
                  {!college.accreditation?.ugcRecognized && !college.accreditation?.aicteApproved && !college.accreditation?.nbaAccredited && !naacGrade && (
                    <span className="text-slate-500">Not Available / Pending Verification</span>
                  )}
                </div>
              </div>
              <div>
                <span className="text-slate-400 block">Contact Information</span>
                <strong className="text-navy-900">
                  {college.contact?.email || college.contact?.phone
                    ? `${college.contact?.email || ''} ${college.contact?.phone || ''}`.trim()
                    : 'Check Official Website'}
                </strong>
              </div>
            </div>
          </div>

          {/* Tabs Navigation */}
          <div className="flex border-b border-slate-200 gap-2 overflow-x-auto pb-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`py-3 px-4 text-xs sm:text-sm font-bold border-b-2 transition whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-500 hover:text-navy-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* TAB 1: COURSES & FEES */}
          {activeTab === 'courses' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-navy-900">Courses & Financial Breakdown</h3>
                {college.feeSource && (
                  <span className="text-[11px] text-slate-500">Fee Source: {college.feeSource}</span>
                )}
              </div>

              {(college.courses || []).length === 0 ? (
                <div className="bg-white p-6 rounded-2xl border border-slate-200 text-xs text-slate-600 space-y-2">
                  <p className="font-bold text-navy-900">Course-by-Course Breakdown Pending Verification</p>
                  <p>
                    Detailed program fees and seat intakes have not yet been verified from official disclosures.
                    {college.streamsSupported?.length > 0 && ` Recorded stream coverage: ${college.streamsSupported.join(', ')}.`}
                  </p>
                  {typeof college.totalCourseFee === 'number' && (
                    <p>Reported Total Course Fee: <strong>₹{college.totalCourseFee.toLocaleString('en-IN')}</strong></p>
                  )}
                  {typeof college.otherCompulsoryFees === 'number' && (
                    <p>Other Compulsory Fees: <strong>₹{college.otherCompulsoryFees.toLocaleString('en-IN')}</strong></p>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {college.courses.map((course, idx) => (
                    <div key={idx} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 px-2 py-0.5 rounded">
                            {course.degree} • {course.duration}
                          </span>
                          <h4 className="text-base font-bold text-navy-900 mt-1">{course.name}</h4>
                        </div>
                        <div className="text-right">
                          <span className="text-xs text-slate-400 block">Tuition Fee</span>
                          <span className="text-base font-extrabold text-navy-900">
                            {typeof course.tuitionFeePerYear === 'number'
                              ? `₹${course.tuitionFeePerYear.toLocaleString('en-IN')} / year`
                              : 'Not Available'}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 pt-2 border-t border-slate-100">
                        <div>
                          <span className="text-slate-400">Stream Required: </span>
                          <strong className="text-navy-900">{course.streamRequired?.join(' / ') || 'Not Specified'}</strong>
                        </div>
                        <div>
                          <span className="text-slate-400">Intake Seats: </span>
                          <strong className="text-navy-900">{course.intakeSeats || 'Not Available'}</strong>
                        </div>
                        <div>
                          <span className="text-slate-400">Min Class 12 %: </span>
                          <strong className="text-navy-900">{course.minClass12Percentage ? `${course.minClass12Percentage}%` : 'Not Specified'}</strong>
                        </div>
                      </div>

                      {course.specializations && course.specializations.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <span className="text-[11px] text-slate-400">Tracks:</span>
                          {course.specializations.map((spec, i) => (
                            <span key={i} className="text-[11px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-medium">
                              {spec}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: ELIGIBILITY & CUTOFFS */}
          {activeTab === 'eligibility' && (
            <div className="space-y-6">
              {(college.courses || []).length === 0 ? (
                <div className="bg-white p-6 rounded-2xl border border-slate-200 text-xs text-slate-600 space-y-3">
                  <h3 className="text-base font-bold text-navy-900">Eligibility & Accepted Entrance Examinations</h3>
                  {college.entranceExams && college.entranceExams.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {college.entranceExams.map((ex, i) => (
                        <span key={i} className="bg-blue-50 text-blue-800 px-3 py-1 rounded-lg font-bold border border-blue-200">{ex}</span>
                      ))}
                    </div>
                  ) : (
                    <p>Detailed course eligibility criteria and cutoffs are pending verification. Check the official admission portal for current session notifications.</p>
                  )}
                </div>
              ) : (
                <>
                  <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                    <h3 className="text-base font-bold text-navy-900">Class 12 Board Percentage Requirements</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-center">
                        <span className="text-[10px] text-slate-400 font-bold block uppercase">General / Open</span>
                        <span className="text-base font-extrabold text-navy-900">{college.courses[0]?.minClass12Percentage || 'N/A'}%</span>
                      </div>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-center">
                        <span className="text-[10px] text-slate-400 font-bold block uppercase">OBC-NCL</span>
                        <span className="text-base font-extrabold text-navy-900">{college.courses[0]?.categoryRelaxation?.OBC || college.courses[0]?.minClass12Percentage || 'N/A'}%</span>
                      </div>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-center">
                        <span className="text-[10px] text-slate-400 font-bold block uppercase">SC / ST</span>
                        <span className="text-base font-extrabold text-navy-900">{college.courses[0]?.categoryRelaxation?.SC || 'Check Portal'}%</span>
                      </div>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-center">
                        <span className="text-[10px] text-slate-400 font-bold block uppercase">PwD</span>
                        <span className="text-base font-extrabold text-navy-900">{college.courses[0]?.categoryRelaxation?.PwD || 'Check Portal'}%</span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                    <h3 className="text-base font-bold text-navy-900">Accepted Entrance Examinations & Cutoffs</h3>
                    <div className="space-y-4">
                      {(college.courses[0]?.acceptedExams || []).map((exam, i) => (
                        <div key={i} className="p-4 rounded-xl border border-blue-100 bg-blue-50/40 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-bold text-navy-900">{exam.examName} ({exam.examType})</span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                            {exam.expectedPercentileGeneral && (
                              <div>
                                <span className="text-slate-400 block text-[10px]">General Cutoff Percentile</span>
                                <span className="font-bold text-navy-900">{exam.expectedPercentileGeneral}%</span>
                              </div>
                            )}
                            {exam.expectedRankGeneral && (
                              <div>
                                <span className="text-slate-400 block text-[10px]">Expected AIR Closing Rank</span>
                                <span className="font-bold text-navy-900">~{exam.expectedRankGeneral.toLocaleString()}</span>
                              </div>
                            )}
                            {exam.expectedScoreCUET && (
                              <div>
                                <span className="text-slate-400 block text-[10px]">Expected CUET Score</span>
                                <span className="font-bold text-navy-900">{exam.expectedScoreCUET} / 800</span>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-400 italic">
                      Note: Cutoff figures are historical reference estimates and do not guarantee admission. Always verify official counselling notifications.
                    </p>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 3: PLACEMENTS */}
          {activeTab === 'placements' && (
            <div className="space-y-6">
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-navy-900">
                    Placement Statistics {college.placements?.batchYear ? `(${college.placements.batchYear})` : ''}
                  </h3>
                  {college.placements?.verified ? (
                    <span className="text-xs bg-emerald-50 text-emerald-700 font-semibold px-2.5 py-1 rounded-md border border-emerald-200">
                      Confirmed / Audited
                    </span>
                  ) : (
                    <span className="text-xs bg-amber-50 text-amber-700 font-semibold px-2.5 py-1 rounded-md border border-amber-200">
                      Not Yet Verified
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-xs text-slate-400 block">Median Annual CTC</span>
                    <span className="text-2xl font-extrabold text-emerald-700">
                      {medianCTC ? `${medianCTC} LPA` : 'Not Available'}
                    </span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-xs text-slate-400 block">Average Annual CTC</span>
                    <span className="text-2xl font-extrabold text-navy-900">
                      {averageCTC ? `${averageCTC} LPA` : 'Not Available'}
                    </span>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="text-xs text-slate-400 block">Highest Package</span>
                    <span className="text-2xl font-extrabold text-blue-700">
                      {highestCTC ? `${highestCTC} LPA` : 'Not Available'}
                    </span>
                  </div>
                </div>

                {college.placements?.topRecruiters && college.placements.topRecruiters.length > 0 && (
                  <div className="pt-4 border-t border-slate-100 space-y-2">
                    <span className="text-xs font-bold text-slate-700 uppercase tracking-wider block">Prominent Hiring Partners</span>
                    <div className="flex flex-wrap gap-2">
                      {college.placements.topRecruiters.map((recruiter, i) => (
                        <span key={i} className="bg-slate-100 text-navy-900 text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-200">
                          {recruiter}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-slate-400 italic pt-2">
                  Source: {college.placements?.sourceNote || college.dataSource || 'Pending official placement audit'}.
                </p>
              </div>
            </div>
          )}

          {/* TAB 4: SCHOLARSHIPS */}
          {activeTab === 'scholarships' && (
            <div className="space-y-4">
              <h3 className="text-base font-bold text-navy-900">Scholarships & Institutional Financial Support</h3>
              {(college.scholarships || []).length === 0 ? (
                <div className="bg-white p-6 rounded-2xl border border-slate-200 text-xs text-slate-600">
                  <p>
                    Institution-specific scholarship schemes are not yet catalogued. Students may still check eligible central/state scholarships on our{' '}
                    <Link to="/scholarships" className="text-blue-600 font-bold hover:underline">Scholarship Finder</Link>.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {college.scholarships.map((sch, i) => (
                    <div key={i} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-bold text-navy-900">{sch.title}</h4>
                        <span className="text-xs font-extrabold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-200">
                          {sch.amount}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{sch.description}</p>
                      <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                        <span>Eligibility: {sch.eligibility}</span>
                        {sch.link && (
                          <a href={sch.link} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline flex items-center gap-1 font-semibold">
                            <span>Official Portal</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: ADMISSION & SOURCES */}
          {activeTab === 'admission' && (
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
              <div>
                <span className="text-xs font-bold text-blue-600 uppercase tracking-wider">Counselling & Source Verification</span>
                <h3 className="text-base font-bold text-navy-900 mt-1">Admission Process & Information Sources</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-blue-50/60 p-4 rounded-xl border border-blue-100 text-xs">
                <div>
                  <span className="text-slate-500 block text-[10px]">Counselling Authority</span>
                  <strong className="text-navy-900">{college.admissionProcess?.counsellingBody || 'Official University / State Portal'}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Application Deadline</span>
                  <strong className="text-rose-700">{college.admissionProcess?.applicationDeadline || 'Check Official Portal'}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Data Source</span>
                  <strong className="text-navy-900">{college.dataSource || 'Official Public Directory'}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Last Verified Date</span>
                  <strong className="text-navy-900">{college.lastVerifiedDate || college.verificationDate || 'Pending'}</strong>
                </div>
              </div>

              {college.sourceUrl && (
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs flex items-center justify-between gap-2">
                  <span className="text-slate-600 truncate">Primary Source: {college.sourceUrl}</span>
                  <a href={college.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 font-bold shrink-0 flex items-center gap-1 hover:underline">
                    <span>Verify Source</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              {college.verificationHistory && college.verificationHistory.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-2 text-xs">
                  <span className="font-bold text-navy-900 block">Verification Audit Trail</span>
                  {college.verificationHistory.map((h, i) => (
                    <div key={i} className="p-2.5 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between">
                      <span>{h.previousStatus} → <strong>{h.newStatus}</strong> by {h.verifiedBy}</span>
                      <span className="text-slate-400">{new Date(h.verifiedAt).toLocaleDateString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

        </div>

        {/* Right Sticky Action Sidebar */}
        <div className="lg:col-span-1 space-y-4 sticky top-20">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-card space-y-4">
            <h4 className="text-sm font-bold text-navy-900">Direct Actions & Verification</h4>

            {(college.officialLinks?.admissionPortal || college.officialLinks?.website) && (
              <a
                href={college.officialLinks?.admissionPortal || college.officialLinks?.website}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3.5 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-extrabold rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md hover:shadow-lg transition group"
              >
                <span>Apply Now (Official Portal)</span>
                <ExternalLink className="w-4 h-4 group-hover:translate-x-0.5 transition" />
              </a>
            )}

            {college.officialLinks?.website && (
              <a
                href={college.officialLinks.website}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-navy-900 font-bold rounded-xl text-xs flex items-center justify-center gap-2 transition"
              >
                <span>Visit Official Website</span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
              </a>
            )}

            <div className="border-t border-slate-100 pt-3 space-y-2">
              <button
                onClick={() => toggleSave(college)}
                className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border transition ${
                  saved
                    ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Bookmark className={`w-4 h-4 ${saved ? 'fill-amber-500 text-amber-500' : ''}`} />
                <span>{saved ? 'Saved in Shortlist' : 'Save to Shortlist'}</span>
              </button>

              <button
                onClick={() => toggleCompare(college)}
                className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border transition ${
                  comparing
                    ? 'bg-blue-50 border-blue-300 text-blue-800 hover:bg-blue-100'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Scale className="w-4 h-4" />
                <span>{comparing ? 'Added to Compare' : 'Compare College'}</span>
              </button>
            </div>
          </div>

          {/* Data Completeness Indicator */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 text-xs text-slate-600 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-bold text-navy-900">
                <Info className="w-4 h-4 text-blue-600" />
                <span>Data Completeness</span>
              </span>
              <span className="font-extrabold text-blue-700">{completeness.percent}%</span>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-blue-600 rounded-full transition-all" style={{ width: `${completeness.percent}%` }}></div>
            </div>
            <div className="space-y-1.5 pt-1">
              {completeness.items.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between text-[11px]">
                  <span className={item.ok ? 'text-slate-700 font-medium' : 'text-slate-400'}>{item.label}</span>
                  {item.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <span className="text-[10px] text-amber-600 font-semibold">Missing</span>
                  )}
                </div>
              ))}
            </div>
            {college.lastVerifiedDate && <p className="pt-2 border-t border-slate-100">Last Verified: <strong>{college.lastVerifiedDate}</strong></p>}
            {college.dataSource && <p>Source: <strong>{college.dataSource}</strong></p>}
          </div>
        </div>

      </div>

      {/* Similar Colleges in State */}
      {similarColleges.length > 0 && (
        <div className="space-y-4 pt-6 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-extrabold text-navy-900">More Institutions in {college.location?.state}</h3>
              <p className="text-xs text-slate-500">Explore other catalogued institutions in the same state.</p>
            </div>
            <Link
              to={`/colleges?state=${encodeURIComponent(college.location?.state || '')}`}
              className="text-xs font-bold text-blue-600 hover:underline"
            >
              View All in {college.location?.state} →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {similarColleges.map(sim => (
              <CollegeCard key={sim.slug || sim._id} college={sim} />
            ))}
          </div>
        </div>
      )}

    </div>
  );
};
