import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { collegeAPI } from '../services/api';
import { INDIAN_STATES, COLLEGE_TYPES, OWNERSHIP_TYPES } from '../data/mockData';
import {
  ShieldAlert,
  Plus,
  Trash2,
  Edit,
  RotateCcw,
  CheckCircle2,
  X,
  Search,
  Upload,
  Download,
  ExternalLink,
  AlertTriangle,
  XCircle,
  Clock,
  FileSpreadsheet,
  BarChart3,
  History
} from 'lucide-react';

export const AdminDashboardPage = () => {
  const { user, showToast } = useAuth();
  const [activeTab, setActiveTab] = useState('records');
  const [colleges, setColleges] = useState([]);
  const [stats, setStats] = useState(null);
  const [importHistory, setImportHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters & pagination
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('All States');
  const [statusFilter, setStatusFilter] = useState('All');
  const [ownershipFilter, setOwnershipFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);

  // Add/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSlug, setEditingSlug] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    slug: '',
    shortName: '',
    aisheCode: '',
    ownership: 'Private',
    collegeType: 'Private Engineering',
    affiliation: '',
    city: '',
    district: '',
    state: 'Delhi',
    address: '',
    nirfRank: '',
    naacGrade: '',
    tuitionFeePerYear: '',
    hostelFeePerYear: '',
    medianCTC: '',
    highestCTC: '',
    counsellingBody: '',
    applicationDeadline: '',
    website: '',
    admissionPortal: '',
    sourceUrl: '',
    dataSource: '',
    courseName: '',
    degree: 'B.Tech',
    streamRequired: 'PCM',
    minClass12Percentage: 60
  });

  // Bulk Import State
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewResult, setPreviewResult] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [importing, setImporting] = useState(false);

  const isAdmin = user && user.role === 'admin';

  const fetchDashboardData = async () => {
    setLoading(true);
    try {
      const query = { page, limit: 25 };
      if (search.trim()) query.search = search.trim();
      if (stateFilter !== 'All States') query.state = stateFilter;
      if (statusFilter !== 'All') query.verificationStatus = statusFilter;
      if (ownershipFilter !== 'All') query.ownership = ownershipFilter;

      const listRes = await collegeAPI.getColleges(query);
      if (listRes.success) {
        setColleges(listRes.data || []);
        setTotalPages(listRes.totalPages || 1);
        setTotalRecords(listRes.total ?? listRes.count ?? 0);
      }

      if (isAdmin) {
        const [statsRes, impRes] = await Promise.all([
          collegeAPI.getAdminStats(),
          collegeAPI.getImportHistory()
        ]);
        if (statsRes.success) setStats(statsRes.data);
        if (impRes.success) setImportHistory(impRes.data || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, [page, search, stateFilter, statusFilter, ownershipFilter, isAdmin]);

  const handleOpenAdd = () => {
    setEditingSlug(null);
    setFormData({
      name: '',
      slug: '',
      shortName: '',
      aisheCode: '',
      ownership: 'Private',
      collegeType: 'Private Engineering',
      affiliation: '',
      city: '',
      district: '',
      state: 'Maharashtra',
      address: '',
      nirfRank: '',
      naacGrade: '',
      tuitionFeePerYear: '',
      hostelFeePerYear: '',
      medianCTC: '',
      highestCTC: '',
      counsellingBody: '',
      applicationDeadline: '',
      website: '',
      admissionPortal: '',
      sourceUrl: '',
      dataSource: 'Admin Verified Entry',
      courseName: '',
      degree: 'B.Tech',
      streamRequired: 'PCM',
      minClass12Percentage: 60
    });
    setModalOpen(true);
  };

  const handleOpenEdit = (college) => {
    setEditingSlug(college.slug);
    const primaryCourse = college.courses?.[0] || {};
    setFormData({
      name: college.name || '',
      slug: college.slug || '',
      shortName: college.shortName || '',
      aisheCode: college.aisheCode || '',
      ownership: college.ownership || 'Private',
      collegeType: college.collegeType || 'Top Private',
      affiliation: college.affiliation || '',
      city: college.location?.city || '',
      district: college.district || college.location?.district || '',
      state: college.location?.state || 'Delhi',
      address: college.location?.address || '',
      nirfRank: college.accreditation?.nirfRank || '',
      naacGrade: college.accreditation?.naacGrade || '',
      tuitionFeePerYear: primaryCourse.tuitionFeePerYear || college.tuitionFeePerYear || '',
      hostelFeePerYear: college.hostelFacilities?.feePerYear || college.hostelFeePerYear || '',
      medianCTC: college.placements?.medianCTC || college.placementInfo?.medianCTC || '',
      highestCTC: college.placements?.highestCTC || college.placementInfo?.highestCTC || '',
      counsellingBody: college.admissionProcess?.counsellingBody || '',
      applicationDeadline: college.admissionProcess?.applicationDeadline || '',
      website: college.officialLinks?.website || '',
      admissionPortal: college.officialLinks?.admissionPortal || '',
      sourceUrl: college.sourceUrl || '',
      dataSource: college.dataSource || '',
      courseName: primaryCourse.name || '',
      degree: primaryCourse.degree || 'B.Tech',
      streamRequired: primaryCourse.streamRequired?.[0] || 'PCM',
      minClass12Percentage: primaryCourse.minClass12Percentage || 60
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const payload = {
      name: formData.name,
      slug: formData.slug || formData.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      shortName: formData.shortName || formData.name,
      aisheCode: formData.aisheCode || undefined,
      ownership: formData.ownership,
      collegeType: formData.collegeType,
      affiliation: formData.affiliation || undefined,
      district: formData.district || formData.city,
      location: {
        city: formData.city,
        district: formData.district || formData.city,
        state: formData.state,
        address: formData.address || undefined
      },
      accreditation: {
        ...(formData.nirfRank ? { nirfRank: Number(formData.nirfRank) } : {}),
        ...(formData.naacGrade ? { naacGrade: formData.naacGrade } : {})
      },
      tuitionFeePerYear: formData.tuitionFeePerYear ? Number(formData.tuitionFeePerYear) : undefined,
      hostelFeePerYear: formData.hostelFeePerYear ? Number(formData.hostelFeePerYear) : undefined,
      streamsSupported: formData.streamRequired ? [formData.streamRequired] : [],
      courses: formData.courseName
        ? [
            {
              name: formData.courseName,
              degree: formData.degree,
              duration: '4 Years',
              streamRequired: [formData.streamRequired],
              tuitionFeePerYear: Number(formData.tuitionFeePerYear) || 0,
              minClass12Percentage: Number(formData.minClass12Percentage) || 60,
              acceptedExams: [{ examName: 'Merit / Entrance' }]
            }
          ]
        : [],
      hostelFacilities: {
        available: Boolean(formData.hostelFeePerYear),
        feePerYear: formData.hostelFeePerYear ? Number(formData.hostelFeePerYear) : undefined
      },
      placements: {
        verified: Boolean(formData.medianCTC),
        medianCTC: formData.medianCTC ? Number(formData.medianCTC) : undefined,
        highestCTC: formData.highestCTC ? Number(formData.highestCTC) : undefined
      },
      admissionProcess: {
        counsellingBody: formData.counsellingBody || undefined,
        applicationDeadline: formData.applicationDeadline || undefined
      },
      officialLinks: {
        website: formData.website || undefined,
        admissionPortal: formData.admissionPortal || formData.website || undefined
      },
      sourceUrl: formData.sourceUrl || formData.website || undefined,
      dataSource: formData.dataSource || 'Admin Manual Entry',
      lastVerifiedDate: new Date().toISOString().split('T')[0],
      description: `${formData.name} (${formData.ownership}) located in ${formData.city}, ${formData.state}.`
    };

    try {
      if (editingSlug) {
        await collegeAPI.updateCollege(editingSlug, payload);
        showToast('College record updated successfully', 'success');
      } else {
        await collegeAPI.createCollege(payload);
        showToast('New college added to database', 'success');
      }
      setModalOpen(false);
      fetchDashboardData();
    } catch (err) {
      showToast(err.response?.data?.message || err.message, 'error');
    }
  };

  const handleVerifyAction = async (slug, status) => {
    try {
      await collegeAPI.verifyCollege(slug, { status });
      showToast(`Status updated to ${status}`, 'success');
      fetchDashboardData();
    } catch (err) {
      showToast(err.response?.data?.message || 'Verification update failed', 'error');
    }
  };

  const handleDelete = async (slug) => {
    if (!window.confirm('Are you sure you want to delete this college record?')) return;
    try {
      await collegeAPI.deleteCollege(slug);
      showToast('College deleted', 'info');
      fetchDashboardData();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to delete college', 'error');
    }
  };

  const handleResetColleges = async () => {
    if (!window.confirm('Reset colleges back to the default dataset?')) return;
    try {
      await collegeAPI.resetColleges();
      showToast('Dataset reset completed', 'success');
      fetchDashboardData();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to reset dataset', 'error');
    }
  };

  const handlePreviewImport = async () => {
    if (!selectedFile) return showToast('Select a CSV or JSON file first', 'error');
    setImporting(true);
    setImportResult(null);
    try {
      const res = await collegeAPI.previewImport(selectedFile);
      setPreviewResult(res.stats);
      showToast('Preview ready — review before confirming import', 'info');
    } catch (err) {
      showToast(err.response?.data?.message || 'Preview failed', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!selectedFile) return showToast('Select a CSV or JSON file first', 'error');
    setImporting(true);
    try {
      const res = await collegeAPI.importColleges(selectedFile);
      setImportResult(res.stats);
      setPreviewResult(null);
      showToast(`Import complete: ${res.stats.imported} imported, ${res.stats.updated} updated`, 'success');
      fetchDashboardData();
    } catch (err) {
      showToast(err.response?.data?.message || 'Import failed', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      const blob = await collegeAPI.downloadImportTemplate();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'college_import_template.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast('Template download requires admin sign-in', 'error');
    }
  };

  const handleExport = async (format) => {
    try {
      const params = { format };
      if (stateFilter !== 'All States') params.state = stateFilter;
      if (statusFilter !== 'All') params.verificationStatus = statusFilter;
      const blob = await collegeAPI.exportColleges(params);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `collegepath_export.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Exported colleges as ${format.toUpperCase()}`, 'success');
    } catch {
      showToast('Export requires admin sign-in', 'error');
    }
  };

  if (!isAdmin) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-16 h-16 bg-purple-100 text-purple-700 rounded-2xl flex items-center justify-center mx-auto">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-extrabold text-navy-900">Admin Authorization Required</h1>
        <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
          This Data Quality & College Registry Dashboard is restricted to verified administrators. Sign in with an admin account to manage records, approve pending colleges, or run bulk imports.
        </p>
        <Link to="/login" className="inline-flex items-center gap-2 bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold px-5 py-2.5 rounded-xl shadow-md">
          Go to Login
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">

      {/* Admin Title Banner */}
      <div className="bg-gradient-to-r from-purple-950 via-navy-900 to-navy-950 text-white rounded-3xl p-6 sm:p-8 shadow-card flex flex-col md:flex-row md:items-center justify-between gap-4 border border-purple-900/50">
        <div>
          <span className="bg-purple-600/40 text-purple-300 text-[10px] font-extrabold px-2.5 py-0.5 rounded uppercase tracking-wider border border-purple-500/30">
            Admin Data Quality & Verification Console
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">
            All-India College Registry & Import Manager
          </h1>
          <p className="text-xs text-slate-300 mt-0.5">
            Verify institutional records, inspect data quality scores, run CSV/JSON bulk imports, and export data across all 36 states & UTs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleExport('csv')}
            className="bg-navy-800 hover:bg-navy-700 text-slate-200 px-3 py-2 rounded-xl text-xs font-semibold border border-navy-700 flex items-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            onClick={() => handleExport('json')}
            className="bg-navy-800 hover:bg-navy-700 text-slate-200 px-3 py-2 rounded-xl text-xs font-semibold border border-navy-700 flex items-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
          <button
            onClick={handleResetColleges}
            className="bg-navy-800 hover:bg-navy-700 text-slate-300 px-3 py-2 rounded-xl text-xs font-semibold border border-navy-700 flex items-center gap-1.5 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
          <button
            onClick={handleOpenAdd}
            className="bg-purple-600 hover:bg-purple-500 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md transition"
          >
            <Plus className="w-4 h-4" />
            <span>Add College</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase block">Total Colleges</span>
          <span className="text-2xl font-extrabold text-navy-900">{stats?.totalColleges ?? totalRecords}</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-emerald-200 shadow-xs">
          <span className="text-[10px] font-bold text-emerald-600 uppercase block">Verified</span>
          <span className="text-2xl font-extrabold text-emerald-700">{stats?.verifiedColleges ?? 0}</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-amber-200 shadow-xs">
          <span className="text-[10px] font-bold text-amber-600 uppercase block">Pending</span>
          <span className="text-2xl font-extrabold text-amber-700">{stats?.pendingColleges ?? 0}</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-orange-200 shadow-xs">
          <span className="text-[10px] font-bold text-orange-600 uppercase block">Needs Review</span>
          <span className="text-2xl font-extrabold text-orange-700">{stats?.needsReviewColleges ?? 0}</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-blue-200 shadow-xs">
          <span className="text-[10px] font-bold text-blue-600 uppercase block">States / UTs</span>
          <span className="text-2xl font-extrabold text-blue-700">{stats?.statesCovered ?? 0}</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-purple-200 shadow-xs">
          <span className="text-[10px] font-bold text-purple-600 uppercase block">Avg Quality</span>
          <span className="text-2xl font-extrabold text-purple-700">{stats?.averageQualityScore ?? 0}%</span>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex gap-2 border-b border-slate-200 overflow-x-auto">
        {[
          { id: 'records', label: 'College Records & Verification', icon: FileSpreadsheet },
          { id: 'analytics', label: 'State & Course Coverage', icon: BarChart3 },
          { id: 'import', label: 'Bulk CSV/JSON Import & History', icon: History }
        ].map(t => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-1.5 px-4 py-3 text-xs font-bold border-b-2 transition whitespace-nowrap ${
                activeTab === t.id
                  ? 'border-purple-600 text-purple-700'
                  : 'border-transparent text-slate-500 hover:text-navy-900'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: RECORDS */}
      {activeTab === 'records' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Search name, AISHE, city..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
              />
            </div>

            <select
              value={stateFilter}
              onChange={(e) => { setStateFilter(e.target.value); setPage(1); }}
              className="py-2 px-3 rounded-xl border border-slate-200 bg-slate-50"
            >
              {INDIAN_STATES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              className="py-2 px-3 rounded-xl border border-slate-200 bg-slate-50"
            >
              <option value="All">All Verification Statuses</option>
              <option value="Verified">Verified</option>
              <option value="Pending">Pending</option>
              <option value="Needs Review">Needs Review</option>
              <option value="Rejected">Rejected</option>
            </select>

            <select
              value={ownershipFilter}
              onChange={(e) => { setOwnershipFilter(e.target.value); setPage(1); }}
              className="py-2 px-3 rounded-xl border border-slate-200 bg-slate-50"
            >
              {OWNERSHIP_TYPES.map(o => <option key={o} value={o}>{o === 'All' ? 'All Ownerships' : o}</option>)}
            </select>
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 shadow-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-bold text-[10px] tracking-wider">
                    <th className="p-4">College</th>
                    <th className="p-4">Location & Ownership</th>
                    <th className="p-4">Quality</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Source</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {loading ? (
                    <tr><td colSpan={6} className="p-8 text-center text-slate-400">Loading records...</td></tr>
                  ) : colleges.map((college) => {
                    const slug = college.slug || college._id;
                    const st = college.verificationStatus || 'Verified';
                    return (
                      <tr key={slug} className="hover:bg-slate-50/80 transition">
                        <td className="p-4">
                          <strong className="text-navy-900 block font-bold">{college.name}</strong>
                          <span className="text-[10px] text-slate-400">
                            {college.collegeType} {college.aisheCode ? `• ${college.aisheCode}` : ''}
                          </span>
                        </td>
                        <td className="p-4">
                          <div>{college.location?.city}, {college.location?.state}</div>
                          <span className="text-[10px] text-purple-700 font-semibold">{college.ownership || 'Private'}</span>
                        </td>
                        <td className="p-4">
                          <span className="font-bold text-navy-900">{college.dataQualityScore ?? 0}/100</span>
                        </td>
                        <td className="p-4">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            st === 'Verified' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                            st === 'Needs Review' ? 'bg-orange-50 text-orange-700 border border-orange-200' :
                            st === 'Rejected' ? 'bg-rose-50 text-rose-700 border border-rose-200' :
                            'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}>
                            {st}
                          </span>
                        </td>
                        <td className="p-4">
                          {college.sourceUrl || college.officialLinks?.website ? (
                            <a
                              href={college.sourceUrl || college.officialLinks?.website}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-blue-600 hover:underline font-semibold"
                            >
                              <span>Source</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <span className="text-slate-400">None</span>
                          )}
                        </td>
                        <td className="p-4 text-right whitespace-nowrap space-x-1">
                          {st !== 'Verified' && (
                            <button
                              onClick={() => handleVerifyAction(slug, 'Verified')}
                              className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition"
                              title="Mark Verified"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                          )}
                          {st !== 'Needs Review' && (
                            <button
                              onClick={() => handleVerifyAction(slug, 'Needs Review')}
                              className="p-1.5 text-orange-600 hover:bg-orange-50 rounded-lg transition"
                              title="Flag Needs Review"
                            >
                              <AlertTriangle className="w-4 h-4" />
                            </button>
                          )}
                          {st !== 'Rejected' && (
                            <button
                              onClick={() => handleVerifyAction(slug, 'Rejected')}
                              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition"
                              title="Reject Record"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => handleOpenEdit(college)}
                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition"
                            title="Edit"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(slug)}
                            className="p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 rounded-lg transition"
                            title="Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="p-4 border-t border-slate-100 flex items-center justify-between text-xs">
                <span>Page {page} of {totalPages} ({totalRecords} records)</span>
                <div className="flex gap-2">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <button
                    disabled={page >= totalPages}
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                    className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: STATE & COURSE COVERAGE */}
      {activeTab === 'analytics' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
            <h3 className="text-base font-bold text-navy-900">State & Union Territory Coverage ({stats?.statesCovered || 0} jurisdictions)</h3>
            <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 text-xs">
              {(stats?.stateWiseCounts || []).map(row => (
                <div key={row.state} className="py-2.5 flex items-center justify-between">
                  <span className="font-semibold text-navy-900">{row.state}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-emerald-700 font-semibold">{row.verified} verified</span>
                    <span className="bg-blue-50 text-blue-700 px-2.5 py-0.5 rounded-full font-bold">{row.count} total</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-6">
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
              <h3 className="text-base font-bold text-navy-900">Course-Wise Coverage</h3>
              <div className="divide-y divide-slate-100 text-xs">
                {(stats?.courseWiseCounts || []).length === 0 ? (
                  <p className="text-slate-500">No course breakdowns logged yet.</p>
                ) : (stats?.courseWiseCounts || []).map(row => (
                  <div key={row.course} className="py-2 flex items-center justify-between">
                    <span className="font-semibold text-navy-900">{row.course}</span>
                    <span className="bg-purple-50 text-purple-700 px-2.5 py-0.5 rounded-full font-bold">{row.count} colleges</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
              <h3 className="text-base font-bold text-navy-900">Ownership Breakdown</h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                {(stats?.ownershipCounts || []).map(row => (
                  <div key={row.ownership} className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex justify-between items-center">
                    <span className="font-semibold text-slate-700">{row.ownership}</span>
                    <strong className="text-navy-900">{row.count}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BULK IMPORT & HISTORY */}
      {activeTab === 'import' && (
        <div className="space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-navy-900">Bulk Import Colleges (CSV / JSON)</h3>
                <p className="text-xs text-slate-500">Preview changes, detect duplicates (AISHE / Name+City+State / Website), and protect Verified records.</p>
              </div>
              <button
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-navy-900"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download CSV Template</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3 p-4 bg-slate-50 rounded-2xl border border-dashed border-slate-300">
              <input
                type="file"
                accept=".csv,.json"
                onChange={(e) => {
                  setSelectedFile(e.target.files?.[0] || null);
                  setPreviewResult(null);
                  setImportResult(null);
                }}
                className="text-xs flex-1"
              />
              <button
                onClick={handlePreviewImport}
                disabled={importing || !selectedFile}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50"
              >
                Preview Before Import
              </button>
              <button
                onClick={handleConfirmImport}
                disabled={importing || !selectedFile}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{importing ? 'Processing...' : 'Run Import'}</span>
              </button>
            </div>

            {(previewResult || importResult) && (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-3">
                <h4 className="font-bold text-navy-900">
                  {previewResult ? 'Dry-Run Preview Summary (No Data Saved Yet)' : 'Import Execution Summary'}
                </h4>
                {(() => {
                  const s = previewResult || importResult;
                  return (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        <div className="p-2 bg-white rounded-lg border">Imported: <strong className="text-emerald-700">{s.imported}</strong></div>
                        <div className="p-2 bg-white rounded-lg border">Updated: <strong className="text-blue-700">{s.updated}</strong></div>
                        <div className="p-2 bg-white rounded-lg border">Skipped (Verified): <strong className="text-amber-700">{s.skipped}</strong></div>
                        <div className="p-2 bg-white rounded-lg border">Needs Review: <strong className="text-orange-700">{s.needsReview || 0}</strong></div>
                        <div className="p-2 bg-white rounded-lg border">Failed: <strong className="text-rose-700">{s.failed}</strong></div>
                      </div>
                      {s.failedRecords?.length > 0 && (
                        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 space-y-1">
                          <strong className="text-rose-800 block">Validation / Import Errors:</strong>
                          {s.failedRecords.slice(0, 10).map((fr, i) => (
                            <div key={i} className="text-rose-700">{fr.name}: {fr.errors.join(', ')}</div>
                          ))}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            )}
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-navy-900">Recent Imports & Failed Record Logs</h3>
              <span className="text-xs text-rose-700 font-bold">Total Failed Rows: {stats?.failedImportsCount ?? 0}</span>
            </div>
            {importHistory.length === 0 ? (
              <p className="text-xs text-slate-500">No bulk imports executed in this session yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {importHistory.map((imp, idx) => (
                  <div key={imp._id || idx} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <strong className="text-navy-900">{imp.filename}</strong>
                      <span className="text-slate-400 ml-2 uppercase">({imp.format})</span>
                      <div className="text-[11px] text-slate-500">
                        By {imp.uploadedBy} • {new Date(imp.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <span className="bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded font-bold">+{imp.stats?.imported || 0} new</span>
                      <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded font-bold">{imp.stats?.updated || 0} updated</span>
                      <span className="bg-amber-50 text-amber-700 px-2 py-0.5 rounded font-bold">{imp.stats?.skipped || 0} skipped</span>
                      <span className="bg-rose-50 text-rose-700 px-2 py-0.5 rounded font-bold">{imp.stats?.failed || 0} failed</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit College Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white w-full max-w-2xl rounded-3xl shadow-soft-xl border border-slate-200 overflow-hidden my-8">
            <div className="bg-purple-950 text-white p-5 flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-purple-400" />
                <span>{editingSlug ? 'Edit College Record' : 'Add New College'}</span>
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white p-1 rounded-full">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">College Full Name *</label>
                  <input type="text" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className="w-full py-2 px-3 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">AISHE Code</label>
                  <input type="text" value={formData.aisheCode} onChange={(e) => setFormData({ ...formData, aisheCode: e.target.value })} placeholder="e.g. C-12345" className="w-full py-2 px-3 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Ownership Type</label>
                  <select value={formData.ownership} onChange={(e) => setFormData({ ...formData, ownership: e.target.value })} className="w-full py-2 px-3 rounded-lg border border-slate-300 bg-white">
                    {OWNERSHIP_TYPES.filter(o => o !== 'All').map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Institution Type</label>
                  <select value={formData.collegeType} onChange={(e) => setFormData({ ...formData, collegeType: e.target.value })} className="w-full py-2 px-3 rounded-lg border border-slate-300 bg-white">
                    {COLLEGE_TYPES.filter(t => t !== 'All').map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">State / UT *</label>
                  <select value={formData.state} onChange={(e) => setFormData({ ...formData, state: e.target.value })} className="w-full py-2 px-3 rounded-lg border border-slate-300 bg-white">
                    {INDIAN_STATES.filter(s => s !== 'All States').map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">District</label>
                  <input type="text" value={formData.district} onChange={(e) => setFormData({ ...formData, district: e.target.value })} className="w-full py-2 px-3 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">City *</label>
                  <input type="text" required value={formData.city} onChange={(e) => setFormData({ ...formData, city: e.target.value })} className="w-full py-2 px-3 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Official Website</label>
                  <input type="url" value={formData.website} onChange={(e) => setFormData({ ...formData, website: e.target.value })} placeholder="https://..." className="w-full py-2 px-3 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Source URL</label>
                  <input type="url" value={formData.sourceUrl} onChange={(e) => setFormData({ ...formData, sourceUrl: e.target.value })} placeholder="https://..." className="w-full py-2 px-3 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Annual Tuition Fee (₹)</label>
                  <input type="number" value={formData.tuitionFeePerYear} onChange={(e) => setFormData({ ...formData, tuitionFeePerYear: e.target.value })} className="w-full py-2 px-3 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Annual Hostel Fee (₹)</label>
                  <input type="number" value={formData.hostelFeePerYear} onChange={(e) => setFormData({ ...formData, hostelFeePerYear: e.target.value })} className="w-full py-2 px-3 rounded-lg border border-slate-300" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Primary Course Name</label>
                  <input type="text" value={formData.courseName} onChange={(e) => setFormData({ ...formData, courseName: e.target.value })} placeholder="Optional" className="w-full py-2 px-3 rounded-lg border border-slate-300" />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button type="button" onClick={() => setModalOpen(false)} className="py-2.5 px-4 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>
                <button type="submit" className="py-2.5 px-6 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md transition">
                  {editingSlug ? 'Update College' : 'Add to Registry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
