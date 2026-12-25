import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { collegeAPI } from '../services/api';
import { CollegeCard } from '../components/CollegeCard';
import { FilterSidebar } from '../components/FilterSidebar';
import { Search, SlidersHorizontal, X, RotateCcw, ChevronLeft, ChevronRight, AlertTriangle } from 'lucide-react';

const PAGE_SIZE = 12;

export const CollegeExplorerPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [colleges, setColleges] = useState([]);
  const [meta, setMeta] = useState({ states: [], cities: [] });
  const [pagination, setPagination] = useState({ total: 0, page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const [filters, setFilters] = useState({
    search: searchParams.get('search') || '',
    state: searchParams.get('state') || 'All States',
    city: searchParams.get('city') || 'All Cities',
    district: searchParams.get('district') || '',
    course: searchParams.get('course') || 'All Courses',
    specialization: searchParams.get('specialization') || '',
    stream: searchParams.get('stream') || 'All',
    ownership: searchParams.get('ownership') || 'All',
    collegeType: searchParams.get('collegeType') || 'All',
    exam: searchParams.get('exam') || 'All',
    accreditation: searchParams.get('accreditation') || 'All',
    verificationStatus: searchParams.get('verificationStatus') || 'All',
    hasPlacements: searchParams.get('hasPlacements') === 'true',
    maxFee: searchParams.get('maxFee') || '',
    maxHostelFee: searchParams.get('maxHostelFee') || '',
    sortBy: searchParams.get('sortBy') || 'nirf',
    page: Number(searchParams.get('page')) || 1
  });

  // Debounce text inputs so typing doesn't trigger redundant API calls
  const [debouncedText, setDebouncedText] = useState({
    search: filters.search,
    district: filters.district,
    specialization: filters.specialization
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedText({
        search: filters.search,
        district: filters.district,
        specialization: filters.specialization
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [filters.search, filters.district, filters.specialization]);

  useEffect(() => {
    const loadMeta = async () => {
      const stateParam = filters.state && filters.state !== 'All States' ? filters.state : undefined;
      const res = await collegeAPI.getCollegesMeta(stateParam);
      if (res.success && res.data) {
        setMeta(res.data);
      }
    };
    loadMeta();
  }, [filters.state]);

  const fetchColleges = async () => {
    setLoading(true);
    setError(null);
    try {
      const query = {
        page: filters.page || 1,
        limit: PAGE_SIZE
      };
      if (debouncedText.search) query.search = debouncedText.search;
      if (filters.state && filters.state !== 'All States' && filters.state !== 'All') query.state = filters.state;
      if (filters.city && filters.city !== 'All Cities' && filters.city !== 'All') query.city = filters.city;
      if (debouncedText.district) query.district = debouncedText.district;
      if (filters.course && filters.course !== 'All Courses' && filters.course !== 'All') query.course = filters.course;
      if (debouncedText.specialization) query.specialization = debouncedText.specialization;
      if (filters.stream && filters.stream !== 'All') query.stream = filters.stream;
      if (filters.ownership && filters.ownership !== 'All') query.ownership = filters.ownership;
      if (filters.collegeType && filters.collegeType !== 'All') query.collegeType = filters.collegeType;
      if (filters.exam && filters.exam !== 'All') query.exam = filters.exam;
      if (filters.accreditation && filters.accreditation !== 'All') query.accreditation = filters.accreditation;
      if (filters.verificationStatus && filters.verificationStatus !== 'All') query.verificationStatus = filters.verificationStatus;
      if (filters.hasPlacements) query.hasPlacements = 'true';
      if (filters.maxFee) query.maxFee = filters.maxFee;
      if (filters.maxHostelFee) query.maxHostelFee = filters.maxHostelFee;
      if (filters.sortBy) query.sortBy = filters.sortBy;

      const res = await collegeAPI.getColleges(query);
      if (res.success) {
        setColleges(res.data || []);
        setPagination({
          total: res.total ?? res.count ?? (res.data?.length || 0),
          page: res.page ?? 1,
          totalPages: res.totalPages ?? 1
        });
      } else {
        setError(res.message || 'Unable to load college listings.');
      }
    } catch (err) {
      setError(err.message || 'Failed to fetch colleges. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchColleges();
    if (debouncedText.search || (filters.stream && filters.stream !== 'All') || (filters.state && filters.state !== 'All States')) {
      try {
        const history = JSON.parse(localStorage.getItem('collegepath_recent_searches') || '[]');
        const title = debouncedText.search
          ? `Search: "${debouncedText.search}"`
          : `Colleges in ${filters.state !== 'All States' ? filters.state : ''} ${filters.stream !== 'All' ? `(${filters.stream})` : ''}`.trim();
        const entry = {
          id: Date.now().toString(),
          type: 'explorer',
          title,
          query: debouncedText.search || '',
          state: filters.state || 'All States',
          stream: filters.stream || 'All',
          date: 'Just now',
          link: `/colleges?search=${encodeURIComponent(debouncedText.search || '')}&state=${encodeURIComponent(filters.state || 'All States')}&stream=${encodeURIComponent(filters.stream || 'All')}`
        };
        const updated = [entry, ...history.filter(h => h.title !== entry.title)].slice(0, 10);
        localStorage.setItem('collegepath_recent_searches', JSON.stringify(updated));
      } catch {}
    }
  }, [
    debouncedText.search,
    debouncedText.district,
    debouncedText.specialization,
    filters.state,
    filters.city,
    filters.course,
    filters.stream,
    filters.ownership,
    filters.collegeType,
    filters.exam,
    filters.accreditation,
    filters.verificationStatus,
    filters.hasPlacements,
    filters.maxFee,
    filters.maxHostelFee,
    filters.sortBy,
    filters.page
  ]);

  const handleReset = () => {
    setFilters({
      search: '',
      state: 'All States',
      city: 'All Cities',
      district: '',
      course: 'All Courses',
      specialization: '',
      stream: 'All',
      ownership: 'All',
      collegeType: 'All',
      exam: 'All',
      accreditation: 'All',
      verificationStatus: 'All',
      hasPlacements: false,
      maxFee: '',
      maxHostelFee: '',
      sortBy: 'nirf',
      page: 1
    });
    setSearchParams({});
  };

  const removeFilterTag = (key) => {
    setFilters(prev => ({
      ...prev,
      page: 1,
      [key]:
        key === 'state'
          ? 'All States'
          : key === 'city'
          ? 'All Cities'
          : key === 'course'
          ? 'All Courses'
          : key === 'hasPlacements'
          ? false
          : ['stream', 'collegeType', 'ownership', 'exam', 'accreditation', 'verificationStatus'].includes(key)
          ? 'All'
          : ''
    }));
  };

  const handlePageChange = (nextPage) => {
    if (nextPage < 1 || nextPage > pagination.totalPages) return;
    setFilters(prev => ({ ...prev, page: nextPage }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">

      {/* Header Banner */}
      <div className="bg-gradient-to-r from-navy-900 via-navy-800 to-navy-900 text-white rounded-3xl p-6 sm:p-8 shadow-soft flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold text-blue-400 uppercase tracking-wider">All-India College Directory</span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">
            Explore Private & Public Colleges Across India
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-xl">
            Discover institutions across all 28 states & 8 Union Territories. Filter by ownership, fees, entrance exams, accreditation, and verification status.
          </p>
        </div>

        <button
          onClick={() => setMobileFilterOpen(!mobileFilterOpen)}
          className="md:hidden flex items-center justify-center gap-2 bg-blue-600 text-white text-xs font-bold py-2.5 px-4 rounded-xl shadow-md"
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>{mobileFilterOpen ? 'Hide Filters' : 'Show Filters & Sort'}</span>
        </button>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 items-start">

        {/* Filter Sidebar */}
        <div className={`md:block ${mobileFilterOpen ? 'block' : 'hidden'} md:col-span-1 sticky top-20`}>
          <FilterSidebar
            filters={filters}
            setFilters={setFilters}
            onReset={handleReset}
            totalCount={pagination.total}
            meta={meta}
          />
        </div>

        {/* Results Column */}
        <div className="md:col-span-3 space-y-4">

          {/* Top Search Input & Active Tags Bar */}
          <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-card space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                value={filters.search}
                onChange={(e) => setFilters(prev => ({ ...prev, search: e.target.value, page: 1 }))}
                placeholder="Search by college name, AISHE code, city, district or state..."
                className="w-full pl-10 pr-4 py-2 text-xs sm:text-sm rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-400 font-medium">Active Filters:</span>
                {filters.state && filters.state !== 'All States' && (
                  <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 px-2.5 py-0.5 rounded-full font-semibold border border-blue-200">
                    State: {filters.state}
                    <button onClick={() => removeFilterTag('state')}><X className="w-3 h-3 hover:text-blue-900" /></button>
                  </span>
                )}
                {filters.city && filters.city !== 'All Cities' && (
                  <span className="inline-flex items-center gap-1 bg-cyan-50 text-cyan-700 px-2.5 py-0.5 rounded-full font-semibold border border-cyan-200">
                    City: {filters.city}
                    <button onClick={() => removeFilterTag('city')}><X className="w-3 h-3 hover:text-cyan-900" /></button>
                  </span>
                )}
                {filters.district && (
                  <span className="inline-flex items-center gap-1 bg-cyan-50 text-cyan-700 px-2.5 py-0.5 rounded-full font-semibold border border-cyan-200">
                    District: {filters.district}
                    <button onClick={() => removeFilterTag('district')}><X className="w-3 h-3" /></button>
                  </span>
                )}
                {filters.ownership && filters.ownership !== 'All' && (
                  <span className="inline-flex items-center gap-1 bg-purple-50 text-purple-700 px-2.5 py-0.5 rounded-full font-semibold border border-purple-200">
                    Ownership: {filters.ownership}
                    <button onClick={() => removeFilterTag('ownership')}><X className="w-3 h-3 hover:text-purple-900" /></button>
                  </span>
                )}
                {filters.verificationStatus && filters.verificationStatus !== 'All' && (
                  <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 px-2.5 py-0.5 rounded-full font-semibold border border-emerald-200">
                    Status: {filters.verificationStatus}
                    <button onClick={() => removeFilterTag('verificationStatus')}><X className="w-3 h-3" /></button>
                  </span>
                )}
                {filters.course && filters.course !== 'All Courses' && (
                  <span className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 px-2.5 py-0.5 rounded-full font-semibold border border-indigo-200">
                    Course: {filters.course}
                    <button onClick={() => removeFilterTag('course')}><X className="w-3 h-3 hover:text-indigo-900" /></button>
                  </span>
                )}
                {filters.specialization && (
                  <span className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 px-2.5 py-0.5 rounded-full font-semibold border border-indigo-200">
                    Spec: {filters.specialization}
                    <button onClick={() => removeFilterTag('specialization')}><X className="w-3 h-3" /></button>
                  </span>
                )}
                {filters.stream && filters.stream !== 'All' && (
                  <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 px-2.5 py-0.5 rounded-full font-semibold border border-emerald-200">
                    Stream: {filters.stream}
                    <button onClick={() => removeFilterTag('stream')}><X className="w-3 h-3 hover:text-emerald-900" /></button>
                  </span>
                )}
                {filters.collegeType && filters.collegeType !== 'All' && (
                  <span className="inline-flex items-center gap-1 bg-purple-50 text-purple-700 px-2.5 py-0.5 rounded-full font-semibold border border-purple-200">
                    Type: {filters.collegeType}
                    <button onClick={() => removeFilterTag('collegeType')}><X className="w-3 h-3 hover:text-purple-900" /></button>
                  </span>
                )}
                {filters.exam && filters.exam !== 'All' && (
                  <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 px-2.5 py-0.5 rounded-full font-semibold border border-blue-200">
                    Exam: {filters.exam}
                    <button onClick={() => removeFilterTag('exam')}><X className="w-3 h-3 hover:text-blue-900" /></button>
                  </span>
                )}
                {filters.accreditation && filters.accreditation !== 'All' && (
                  <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 px-2.5 py-0.5 rounded-full font-semibold border border-emerald-200">
                    Accreditation: {filters.accreditation}
                    <button onClick={() => removeFilterTag('accreditation')}><X className="w-3 h-3 hover:text-emerald-900" /></button>
                  </span>
                )}
                {filters.maxFee && (
                  <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-700 px-2.5 py-0.5 rounded-full font-semibold border border-amber-200">
                    Max Fee: ₹{Number(filters.maxFee).toLocaleString('en-IN')}
                    <button onClick={() => removeFilterTag('maxFee')}><X className="w-3 h-3 hover:text-amber-900" /></button>
                  </span>
                )}
                {filters.maxHostelFee && (
                  <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-700 px-2.5 py-0.5 rounded-full font-semibold border border-amber-200">
                    Max Hostel: ₹{Number(filters.maxHostelFee).toLocaleString('en-IN')}
                    <button onClick={() => removeFilterTag('maxHostelFee')}><X className="w-3 h-3" /></button>
                  </span>
                )}
                {filters.hasPlacements && (
                  <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 px-2.5 py-0.5 rounded-full font-semibold border border-emerald-200">
                    Placements Available
                    <button onClick={() => removeFilterTag('hasPlacements')}><X className="w-3 h-3" /></button>
                  </span>
                )}
              </div>

              <span className="text-slate-500 font-semibold">
                Showing {colleges.length} of {pagination.total} institutions
              </span>
            </div>
          </div>

          {/* Error Banner */}
          {error && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-center justify-between gap-3 text-xs text-rose-800">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{error}</span>
              </div>
              <button
                onClick={fetchColleges}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-700 shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {/* Colleges Listing Grid */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3, 4, 5, 6].map(n => (
                <div key={n} className="h-80 bg-slate-100 rounded-2xl animate-pulse"></div>
              ))}
            </div>
          ) : colleges.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-card space-y-4">
              <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto">
                <Search className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-navy-900">No Colleges Match Your Current Filters</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Try widening your fee budget, clearing specific exam/accreditation filters, or switching states to discover more institutions.
              </p>
              <button
                onClick={handleReset}
                className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs px-4 py-2.5 rounded-xl shadow-md transition"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset All Filters</span>
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {colleges.map(college => (
                  <CollegeCard key={college.slug || college._id} college={college} />
                ))}
              </div>

              {/* Pagination Controls */}
              {pagination.totalPages > 1 && (
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                  <span className="text-slate-600 font-medium">
                    Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> ({pagination.total} total colleges)
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handlePageChange(pagination.page - 1)}
                      disabled={pagination.page <= 1}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Prev</span>
                    </button>

                    {Array.from({ length: pagination.totalPages }, (_, i) => i + 1)
                      .filter(p => p === 1 || p === pagination.totalPages || Math.abs(p - pagination.page) <= 1)
                      .map((p, idx, arr) => (
                        <React.Fragment key={p}>
                          {idx > 0 && arr[idx - 1] !== p - 1 && (
                            <span className="px-1 text-slate-400">...</span>
                          )}
                          <button
                            onClick={() => handlePageChange(p)}
                            className={`w-8 h-8 rounded-lg font-bold transition ${
                              p === pagination.page
                                ? 'bg-blue-600 text-white shadow-xs'
                                : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {p}
                          </button>
                        </React.Fragment>
                      ))}

                    <button
                      onClick={() => handlePageChange(pagination.page + 1)}
                      disabled={pagination.page >= pagination.totalPages}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

        </div>

      </div>

    </div>
  );
};
