import React from 'react';
import { UserProfile } from '../lib/firebase';
import { ShieldCheck } from 'lucide-react';

interface NavbarProps {
  user: UserProfile | null;
  savedCount: number;
  activeView: 'upload' | 'review' | 'history';
  onNavigateUpload: () => void;
  onNavigateHistory: () => void;
  onOpenBenchmark: () => void;
  onOpenSettings: () => void;
  onOpenAuthModal: (mode?: 'signin' | 'signup') => void;
  onOpenAccountDashboard: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  user,
  savedCount,
  activeView,
  onNavigateUpload,
  onNavigateHistory,
  onOpenBenchmark,
  onOpenSettings,
  onOpenAuthModal,
  onOpenAccountDashboard,
}) => {
  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#E2E8F0] text-[#1E293B]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
        {/* Zone 1: Brand wordmark with restrained receipt-shield mark */}
        <button
          type="button"
          onClick={onNavigateUpload}
          className="inline-flex items-center gap-2.5 text-sm sm:text-base font-semibold tracking-tight text-[#1E293B] hover:text-indigo-600 transition duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/30 rounded-md"
        >
          <span className="w-7 h-7 rounded-lg bg-indigo-50 border border-indigo-200/80 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-indigo-600" />
          </span>
          <span>InvoiceGuard AI</span>
        </button>

        {/* Zone 2: Compact, understated single-line navigation */}
        <nav className="flex items-center gap-5 sm:gap-7 text-xs sm:text-sm font-medium">
          <button
            type="button"
            onClick={onNavigateUpload}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition duration-150 ease-out focus-visible:outline-none focus-visible:text-indigo-600 ${
              activeView === 'upload'
                ? 'text-[#1E293B] border-indigo-600'
                : 'text-[#64748B] border-transparent hover:text-[#1E293B]'
            }`}
          >
            Extract
          </button>

          <button
            type="button"
            onClick={onNavigateHistory}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 inline-flex items-center gap-1.5 transition duration-150 ease-out focus-visible:outline-none focus-visible:text-indigo-600 ${
              activeView === 'history'
                ? 'text-[#1E293B] border-indigo-600'
                : 'text-[#64748B] border-transparent hover:text-[#1E293B]'
            }`}
          >
            <span>Saved History</span>
            <span className="tabular-nums text-xs text-[#64748B]">({savedCount})</span>
          </button>

          <button
            type="button"
            onClick={onOpenBenchmark}
            className="whitespace-nowrap shrink-0 py-1 text-[#64748B] hover:text-[#1E293B] transition duration-150 ease-out border-b-2 border-transparent focus-visible:outline-none focus-visible:text-indigo-600"
          >
            Accuracy Benchmark
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="hidden sm:inline-block whitespace-nowrap shrink-0 py-1 text-[#64748B] hover:text-[#1E293B] transition duration-150 ease-out border-b-2 border-transparent focus-visible:outline-none focus-visible:text-indigo-600"
          >
            System
          </button>
        </nav>

        {/* Zone 3: Single primary account action */}
        <div className="flex items-center shrink-0">
          {user && !user.isAnonymous ? (
            <button
              type="button"
              onClick={onOpenAccountDashboard}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#1E293B] transition duration-150 ease-out whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/30"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'User'}
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full object-cover"
                />
              ) : (
                <span className="w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[10px] font-semibold">
                  {(user.displayName?.[0] || user.email?.[0] || 'U').toUpperCase()}
                </span>
              )}
              <span className="hidden md:inline max-w-[140px] truncate">
                {user.displayName || user.email?.split('@')[0]}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuthModal('signin')}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white transition duration-150 ease-out whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/40"
            >
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
