import React from 'react';
import {
  INDIAN_STATES,
  POPULAR_COURSES,
  COLLEGE_TYPES,
  OWNERSHIP_TYPES,
  ENTRANCE_EXAMS,
  ACCREDITATION_FILTERS
} from '../data/mockData';
import { Filter, RotateCcw } from 'lucide-react';

export const FilterSidebar = ({ filters, setFilters, onReset, totalCount, meta }) => {
  const handleChange = (key, value) => {
    setFilters(prev => {
      const next = { ...prev, [key]: value, page: 1 };
      if (key === 'state') {
        next.city = 'All Cities';
      }
      return next;
    });
  };

  const statesList = meta?.states && meta.states.length > 0
    ? ['All States', ...meta.states]
    : INDIAN_STATES;

  const citiesList = meta?.cities && meta.cities.length > 0
    ? ['All Cities', ...meta.cities]
    : ['All Cities'];

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-card space-y-5">

      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-blue-600" />
          <h3 className="text-sm font-bold text-navy-900">Filters</h3>
          <span className="bg-blue-50 text-blue-700 text-xs font-semibold px-2 py-0.5 rounded-full">
            {totalCount} Colleges
          </span>
        </div>
        <button
          onClick={onReset}
          className="text-slate-400 hover:text-blue-600 text-xs flex items-center gap-1 transition"
          title="Reset all filters"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset</span>
        </button>
      </div>

      {/* Stream Selector */}
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
          Stream Prerequisite
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          {['All', 'PCM', 'PCB', 'Commerce', 'Arts'].map((st) => (
            <button
              key={st}
              onClick={() => handleChange('stream', st)}
              className={`text-xs py-1.5 px-2.5 rounded-lg font-semibold transition text-center ${
                filters.stream === st
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/60'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* State / Territory */}
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
          State / Union Territory
        </label>
        <select
          value={filters.state || 'All States'}
          onChange={(e) => handleChange('state', e.target.value)}
          className="w-full py-2 px-3 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800"
        >
          {statesList.map((state) => (
            <option key={state} value={state}>{state}</option>
          ))}
        </select>
      </div>

      {/* City & District Filters */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
            City
          </label>
          <select
            value={filters.city || 'All Cities'}
            onChange={(e) => handleChange('city', e.target.value)}
            className="w-full py-2 px-3 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800"
          >
            {citiesList.map((city) => (
              <option key={city} value={city}>{city}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
            District
          </label>
          <input
            type="text"
            value={filters.district || ''}
            onChange={(e) => handleChange('district', e.target.value)}
            placeholder="e.g. Guntur, Solan, Nagpur"
            className="w-full py-2 px-3 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800"
          />
        </div>
      </div>

      {/* College Ownership */}
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
          Ownership Type
        </label>
        <select
          value={filters.ownership || 'All'}
          onChange={(e) => handleChange('ownership', e.target.value)}
          className="w-full py-2 px-3 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800"
        >
          {OWNERSHIP_TYPES.map((own) => (
            <option key={own} value={own}>{own === 'All' ? 'All Ownerships' : own}</option>
          ))}
        </select>
      </div>

      {/* Course & Specialization */}
      <div className="space-y-3">
        <div>
          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
            Target Course
          </label>
          <select
            value={filters.course || 'All Courses'}
            onChange={(e) => handleChange('course', e.target.value)}
            className="w-full py-2 px-3 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800"
          >
            {POPULAR_COURSES.map((course) => (
              <option key={course} value={course}>{course}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
            Specialization
          </label>
          <input
            type="text"
            value={filters.specialization || ''}
            onChange={(e) => handleChange('specialization', e.target.value)}
            placeholder="e.g. AI, Data Science, Finance"
            className="w-full py-2 px-3 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800"
          />
        </div>
      </div>

      {/* Institution Type */}
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
          Institution Type
        </label>
        <select
          value={filters.collegeType || 'All'}
          onChange={(e) => handleChange('collegeType', e.target.value)}
          className="w-full py-2 px-3 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800"
        >
          {COLLEGE_TYPES.map((type) => (
            <option key={type} value={type}>{type === 'All' ? 'All Institution Types' : type}</option>
          ))}
        </select>
      </div>

      {/* Entrance Exam & Accreditation */}
      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
            Entrance Exam
          </label>
          <select
            value={filters.exam || 'All'}
            onChange={(e) => handleChange('exam', e.target.value)}
            className="w-full py-2 px-3 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800"
          >
            {ENTRANCE_EXAMS.map((ex) => (
              <option key={ex} value={ex}>{ex === 'All' ? 'Any Entrance Exam' : ex}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
            Accreditation / Approval
          </label>
          <select
            value={filters.accreditation || 'All'}
            onChange={(e) => handleChange('accreditation', e.target.value)}
            className="w-full py-2 px-3 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800"
          >
            {ACCREDITATION_FILTERS.map((acc) => (
              <option key={acc} value={acc}>{acc === 'All' ? 'Any Accreditation' : acc}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Max Annual Tuition Fee Slider */}
      <div>
        <div className="flex items-center justify-between text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
          <span>Max Tuition / Year</span>
          <span className="text-blue-600 font-bold normal-case">
            {filters.maxFee ? `₹${Number(filters.maxFee).toLocaleString('en-IN')}` : 'Any Budget'}
          </span>
        </div>
        <input
          type="range"
          min="20000"
          max="500000"
          step="20000"
          value={filters.maxFee || 500000}
          onChange={(e) => handleChange('maxFee', e.target.value)}
          className="w-full accent-blue-600 cursor-pointer h-1.5 bg-slate-200 rounded-lg"
        />
        <div className="flex justify-between text-[10px] text-slate-400 mt-1">
          <span>₹20K</span>
          <span>₹2.5L</span>
          <span>₹5L+</span>
        </div>
      </div>

      {/* Max Hostel Fee Slider */}
      <div>
        <div className="flex items-center justify-between text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
          <span>Max Hostel / Year</span>
          <span className="text-blue-600 font-bold normal-case">
            {filters.maxHostelFee ? `₹${Number(filters.maxHostelFee).toLocaleString('en-IN')}` : 'Any'}
          </span>
        </div>
        <input
          type="range"
          min="20000"
          max="250000"
          step="10000"
          value={filters.maxHostelFee || 250000}
          onChange={(e) => handleChange('maxHostelFee', e.target.value)}
          className="w-full accent-blue-600 cursor-pointer h-1.5 bg-slate-200 rounded-lg"
        />
      </div>

      {/* Verification Status Filter */}
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
          Verification Status
        </label>
        <select
          value={filters.verificationStatus || 'All'}
          onChange={(e) => handleChange('verificationStatus', e.target.value)}
          className="w-full py-2 px-3 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800"
        >
          <option value="All">All Statuses</option>
          <option value="Verified">Verified Only</option>
          <option value="Pending">Pending Verification</option>
          <option value="Needs Review">Needs Review</option>
        </select>
      </div>

      {/* Placement Information Toggle */}
      <label className="flex items-center gap-2 text-xs text-slate-700 font-semibold cursor-pointer">
        <input
          type="checkbox"
          checked={Boolean(filters.hasPlacements)}
          onChange={(e) => handleChange('hasPlacements', e.target.checked)}
          className="w-4 h-4 text-blue-600 rounded border-slate-300"
        />
        <span>Only with Placement Data</span>
      </label>

      {/* Sort By */}
      <div>
        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
          Sort Results By
        </label>
        <select
          value={filters.sortBy || 'nirf'}
          onChange={(e) => handleChange('sortBy', e.target.value)}
          className="w-full py-2 px-3 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium text-slate-800"
        >
          <option value="nirf">NIRF Ranking (Top First)</option>
          <option value="fee-low-high">Tuition Fee (Low to High)</option>
          <option value="fee-high-low">Tuition Fee (High to Low)</option>
          <option value="name">College Name (A-Z)</option>
          <option value="placement">Highest Median CTC</option>
          <option value="quality">Data Quality Score</option>
        </select>
      </div>

    </div>
  );
};
