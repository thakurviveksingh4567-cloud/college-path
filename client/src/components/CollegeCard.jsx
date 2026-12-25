import React from 'react';
import { Link } from 'react-router-dom';
import { useSavedColleges } from '../context/SavedCollegesContext';
import { useComparison } from '../context/ComparisonContext';
import { MatchBadge } from './MatchBadge';
import {
  MapPin,
  IndianRupee,
  Briefcase,
  Bookmark,
  Scale,
  ArrowRight,
  ShieldCheck,
  Clock,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';

export const CollegeCard = ({ college, matchInfo }) => {
  const { isSaved, toggleSave } = useSavedColleges();
  const { isComparing, toggleCompare } = useComparison();

  const slug = college.slug || college.collegeId || college._id;
  const saved = isSaved(slug);
  const comparing = isComparing(slug);

  // Extract key metrics truthfully (never show ₹0 when fee is unavailable)
  const minTuition =
    college.courses && college.courses.length > 0
      ? Math.min(...college.courses.map(c => Number(c.tuitionFeePerYear)).filter(v => Number.isFinite(v) && v > 0))
      : (typeof college.tuitionFeePerYear === 'number' && college.tuitionFeePerYear > 0
          ? college.tuitionFeePerYear
          : null);

  const effectiveTuition = Number.isFinite(minTuition) && minTuition > 0 ? minTuition : null;
  const medianCTCVal = college.placements?.medianCTC ?? college.placementInfo?.medianCTC;
  const medianCTC = medianCTCVal ? `${medianCTCVal} LPA` : 'Not Reported';
  const nirfRank = college.accreditation?.nirfRank || college.accreditationDetails?.nirfRank || college.nirfRank;
  const naacGrade = college.accreditation?.naacGrade || college.accreditationDetails?.naacGrade;
  const verificationStatus = college.verificationStatus || 'Verified';

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-card hover:shadow-soft-xl hover:-translate-y-1 transition-all duration-300 flex flex-col overflow-hidden group">

      {/* College Image Banner */}
      <div className="relative h-44 w-full bg-slate-100 overflow-hidden">
        <img
          src={college.images?.hero || 'https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=800&q=80'}
          alt={college.name}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          loading="lazy"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-navy-950/80 via-navy-950/20 to-transparent"></div>

        {/* Top Floating Badges */}
        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          <span className="bg-navy-900/90 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-navy-700 backdrop-blur-xs">
            {college.collegeType}
          </span>
          {college.ownership && (
            <span className="bg-purple-700/90 text-white text-[10px] font-bold px-2 py-0.5 rounded-full backdrop-blur-xs">
              {college.ownership}
            </span>
          )}
          {naacGrade && (
            <span className="bg-blue-600/90 text-white text-[11px] font-bold px-2 py-0.5 rounded-full backdrop-blur-xs">
              NAAC {naacGrade}
            </span>
          )}
        </div>

        {/* Top Right Save & Compare Buttons */}
        <div className="absolute top-3 right-3 flex items-center gap-1.5">
          <button
            onClick={(e) => {
              e.preventDefault();
              toggleCompare(college);
            }}
            className={`p-2 rounded-full backdrop-blur-md transition shadow-sm ${
              comparing
                ? 'bg-blue-600 text-white ring-2 ring-blue-300'
                : 'bg-white/80 text-slate-700 hover:bg-white hover:text-blue-600'
            }`}
            title={comparing ? 'Remove from comparison' : 'Compare college'}
          >
            <Scale className="w-4 h-4" />
          </button>

          <button
            onClick={(e) => {
              e.preventDefault();
              toggleSave(college);
            }}
            className={`p-2 rounded-full backdrop-blur-md transition shadow-sm ${
              saved
                ? 'bg-amber-500 text-white ring-2 ring-amber-300'
                : 'bg-white/80 text-slate-700 hover:bg-white hover:text-amber-500'
            }`}
            title={saved ? 'Remove from saved' : 'Save to shortlist'}
          >
            <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Bottom Location & NIRF Overlay */}
        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-white text-xs">
          <div className="flex items-center gap-1 text-slate-200 truncate">
            <MapPin className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <span className="truncate">{college.location?.city || college.city}, {college.location?.state || college.state}</span>
          </div>
          {nirfRank && nirfRank !== 'Not Available' && (
            <span className="bg-amber-500/90 text-navy-950 font-bold px-2 py-0.5 rounded text-[10px] shrink-0">
              NIRF #{nirfRank}
            </span>
          )}
        </div>
      </div>

      {/* Card Body */}
      <div className="p-5 flex-1 flex flex-col justify-between">
        <div>
          {matchInfo && (
            <div className="mb-3">
              <MatchBadge status={matchInfo.matchStatus} score={matchInfo.matchScore} size="sm" />
            </div>
          )}

          {/* College Name */}
          <Link to={`/colleges/${slug}`} className="block">
            <h3 className="text-base font-bold text-navy-900 group-hover:text-blue-600 transition-colors line-clamp-1">
              {college.name}
            </h3>
            <p className="text-xs text-slate-500 font-medium line-clamp-1 mt-0.5">
              {college.shortName}
              {college.district ? ` • ${college.district}` : ''}
              {college.establishedYear ? ` • Est. ${college.establishedYear}` : ''}
            </p>
          </Link>

          {/* Popular Courses or Exam Pills */}
          <div className="mt-3 flex flex-wrap gap-1">
            {(college.courses || []).length > 0 ? (
              <>
                {college.courses.slice(0, 3).map((c, i) => (
                  <span
                    key={i}
                    className="bg-slate-100 text-slate-700 text-[10px] font-semibold px-2 py-0.5 rounded border border-slate-200/60"
                  >
                    {c.name.split(' ')[0]} {c.name.includes('CSE') ? 'CSE' : (c.name.includes('AI') ? 'AI' : c.degree)}
                  </span>
                ))}
                {college.courses.length > 3 && (
                  <span className="text-[10px] text-slate-400 font-medium px-1 py-0.5">
                    +{college.courses.length - 3} more
                  </span>
                )}
              </>
            ) : (college.streamsSupported || []).length > 0 ? (
              college.streamsSupported.slice(0, 4).map((st, i) => (
                <span key={i} className="bg-slate-100 text-slate-700 text-[10px] font-semibold px-2 py-0.5 rounded border border-slate-200/60">
                  {st}
                </span>
              ))
            ) : (
              <span className="bg-slate-50 text-slate-500 text-[10px] font-medium px-2 py-0.5 rounded border border-slate-200/60">
                Program details pending verification
              </span>
            )}
          </div>

          {matchInfo && matchInfo.reasons && matchInfo.reasons.length > 0 && (
            <div className="mt-3 pt-3 border-t border-slate-100 space-y-1">
              {matchInfo.reasons.slice(0, 2).map((r, idx) => (
                <div key={idx} className="flex items-start gap-1.5 text-[11px] text-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span className="line-clamp-1">{r}</span>
                </div>
              ))}
              {matchInfo.warnings && matchInfo.warnings.length > 0 && (
                <div className="flex items-start gap-1.5 text-[11px] text-amber-800">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span className="line-clamp-1">{matchInfo.warnings[0]}</span>
                </div>
              )}
            </div>
          )}

          {/* Key Stats Grid */}
          <div className="mt-4 grid grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-xs">
            <div>
              <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wider block">Tuition / Year</span>
              <span className="font-bold text-navy-900 flex items-center">
                {effectiveTuition !== null ? (
                  <>
                    <IndianRupee className="w-3 h-3 text-slate-400" />
                    {effectiveTuition.toLocaleString('en-IN')}
                  </>
                ) : (
                  <span className="text-slate-500 font-semibold">Not Available</span>
                )}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wider block">Median Placement</span>
              <span className="font-bold text-emerald-700 flex items-center gap-1">
                <Briefcase className="w-3 h-3 text-emerald-500" />
                {medianCTC}
              </span>
            </div>
          </div>
        </div>

        {/* Card Footer Actions */}
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
          {verificationStatus === 'Verified' ? (
            <div className="flex items-center gap-1 text-[11px] text-emerald-700 font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Verified</span>
            </div>
          ) : verificationStatus === 'Needs Review' ? (
            <div className="flex items-center gap-1 text-[11px] text-orange-700 font-semibold">
              <AlertCircle className="w-3.5 h-3.5 text-orange-600" />
              <span>Needs Review</span>
            </div>
          ) : verificationStatus === 'Rejected' ? (
            <div className="flex items-center gap-1 text-[11px] text-rose-700 font-semibold">
              <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
              <span>Rejected</span>
            </div>
          ) : (
            <div className="flex items-center gap-1 text-[11px] text-amber-700 font-semibold">
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              <span>Pending Verification</span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <Link
              to={`/colleges/${slug}`}
              className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-700 hover:underline py-1 px-2 rounded-md hover:bg-blue-50 transition"
            >
              <span>Explore Details</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

      </div>
    </div>
  );
};
