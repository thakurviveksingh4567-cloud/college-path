import React, { useEffect, Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SavedCollegesProvider } from './context/SavedCollegesContext';
import { ComparisonProvider } from './context/ComparisonContext';

// Always-visible shell components
import { DemoBanner } from './components/DemoBanner';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { ComparisonDrawer } from './components/ComparisonDrawer';
import { AuthModal } from './components/AuthModal';
import { HomePage } from './pages/HomePage';

// Lazy-loaded route pages for optimal code-splitting & bundle size
const CollegeExplorerPage = lazy(() => import('./pages/CollegeExplorerPage').then(m => ({ default: m.CollegeExplorerPage })));
const CollegeDetailPage = lazy(() => import('./pages/CollegeDetailPage').then(m => ({ default: m.CollegeDetailPage })));
const PredictorPage = lazy(() => import('./pages/PredictorPage').then(m => ({ default: m.PredictorPage })));
const ComparePage = lazy(() => import('./pages/ComparePage').then(m => ({ default: m.ComparePage })));
const ScholarshipsPage = lazy(() => import('./pages/ScholarshipsPage').then(m => ({ default: m.ScholarshipsPage })));
const AdmissionCalendarPage = lazy(() => import('./pages/AdmissionCalendarPage').then(m => ({ default: m.AdmissionCalendarPage })));
const StudentDashboardPage = lazy(() => import('./pages/StudentDashboardPage').then(m => ({ default: m.StudentDashboardPage })));
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage').then(m => ({ default: m.AdminDashboardPage })));
const LoginPage = lazy(() => import('./pages/LoginPage').then(m => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./pages/RegisterPage').then(m => ({ default: m.RegisterPage })));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then(m => ({ default: m.NotFoundPage })));

const PageLoader = () => (
  <div className="max-w-7xl mx-auto px-4 py-16 text-center space-y-3">
    <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
    <p className="text-xs font-semibold text-slate-500">Loading page...</p>
  </div>
);

const ScrollToTop = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

const ToastAlert = () => {
  const { toastMessage } = useAuth();
  if (!toastMessage) return null;

  const isSuccess = toastMessage.type === 'success';
  const isError = toastMessage.type === 'error';

  return (
    <div className="fixed top-20 right-4 z-50 animate-slideDown">
      <div className={`px-4 py-3 rounded-xl shadow-soft-xl border text-xs font-bold flex items-center gap-2 ${
        isSuccess
          ? 'bg-emerald-600 text-white border-emerald-500'
          : isError
          ? 'bg-rose-600 text-white border-rose-500'
          : 'bg-navy-900 text-white border-navy-700'
      }`}>
        <span>{toastMessage.message}</span>
      </div>
    </div>
  );
};

export function AppContent() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 selection:bg-blue-600 selection:text-white">
      <ScrollToTop />
      <ToastAlert />
      <DemoBanner />
      <Navbar />

      <main className="flex-1">
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/colleges" element={<CollegeExplorerPage />} />
            <Route path="/colleges/:slug" element={<CollegeDetailPage />} />
            <Route path="/predictor" element={<PredictorPage />} />
            <Route path="/compare" element={<ComparePage />} />
            <Route path="/scholarships" element={<ScholarshipsPage />} />
            <Route path="/calendar" element={<AdmissionCalendarPage />} />
            <Route path="/dashboard" element={<StudentDashboardPage />} />
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </main>

      <ComparisonDrawer />
      <AuthModal />
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <AuthProvider>
        <SavedCollegesProvider>
          <ComparisonProvider>
            <AppContent />
          </ComparisonProvider>
        </SavedCollegesProvider>
      </AuthProvider>
    </Router>
  );
}
