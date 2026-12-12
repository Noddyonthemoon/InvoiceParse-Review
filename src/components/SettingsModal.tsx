import React from 'react';
import { UserProfile } from '../lib/firebase';
import { ExternalLink, X } from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile | null;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose, user }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 sm:p-7 shadow-xl space-y-5 relative text-slate-800">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded text-slate-400 hover:text-slate-700 transition"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="space-y-1">
          <p className="text-xs font-mono text-slate-400">System Architecture & Quotas</p>
          <h2 className="text-xl font-semibold text-slate-900">
            Pipeline & Rate Limits
          </h2>
        </div>

        <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900">
              AI Studio Rate Limits
            </span>
            <a
              href="https://aistudio.google.com/rate-limit"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center space-x-1 text-xs font-medium text-slate-900 underline"
            >
              <span>View Quota</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Each invoice extraction executes in a single server-side Gemini call using{' '}
            <code className="font-mono text-slate-800">responseSchema</code> with exponential
            backoff on HTTP 429 rate limits.
          </p>
        </div>

        <div className="space-y-1 text-xs">
          <h3 className="font-semibold text-slate-900">Deterministic Validation Engine</h3>
          <p className="text-slate-600 leading-relaxed">
            Arithmetic reconciliation (<code className="font-mono">sum(line_items) + tax == total</code>{' '}
            within ±0.02), calendar date checks, and missing-field detection run purely in
            TypeScript + Zod without consuming AI quota.
          </p>
        </div>

        <div className="space-y-1 text-xs">
          <h3 className="font-semibold text-slate-900">Cloud Firestore Persistence</h3>
          <p className="text-slate-600 leading-relaxed">
            Signed-in users persist extracted invoices under{' '}
            <code className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-800 font-mono text-[11px]">
              users/{user?.uid || 'uid'}/invoices
            </code>{' '}
            secured by <code className="font-mono">request.auth.uid == userId</code>.
          </p>
        </div>

        <div className="pt-2">
          <button
            onClick={onClose}
            className="w-full py-2.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
