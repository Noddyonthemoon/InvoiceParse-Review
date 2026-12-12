import React, { useState, useEffect } from 'react';
import { UserProfile } from '../lib/firebase';
import { getCustomApiKey, setCustomApiKey, clearCustomApiKey } from '../lib/apiKeyStorage';
import {
  X,
  Key,
  Check,
  AlertCircle,
  Eye,
  EyeOff,
  ExternalLink,
  LogOut,
  ShieldCheck,
} from 'lucide-react';

interface AccountDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile | null;
  savedCount: number;
  onSignOut: () => void;
  onOpenAuthModal?: () => void;
}

export const AccountDashboardModal: React.FC<AccountDashboardModalProps> = ({
  isOpen,
  onClose,
  user,
  savedCount,
  onSignOut,
  onOpenAuthModal,
}) => {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<{
    success?: boolean;
    message?: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      const existing = getCustomApiKey();
      setApiKeyInput(existing);
      setHasSavedKey(Boolean(existing));
      setValidationResult(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSaveAndTestKey = async () => {
    setValidationResult(null);
    const cleanKey = apiKeyInput.trim();

    if (!cleanKey) {
      clearCustomApiKey();
      setHasSavedKey(false);
      setValidationResult({
        success: true,
        message: 'Reverted to server default API key.',
      });
      return;
    }

    setValidating(true);
    try {
      const res = await fetch('/api/validate-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: cleanKey }),
      });
      const data = await res.json();

      if (data.valid) {
        setCustomApiKey(cleanKey);
        setHasSavedKey(true);
        setValidationResult({
          success: true,
          message: 'API key validated and saved locally.',
        });
      } else {
        setValidationResult({
          success: false,
          message: data.error || 'Failed to authenticate with this API key.',
        });
      }
    } catch (err: any) {
      setValidationResult({
        success: false,
        message: err?.message || 'Network error validating API key.',
      });
    } finally {
      setValidating(false);
    }
  };

  const handleClearKey = () => {
    clearCustomApiKey();
    setApiKeyInput('');
    setHasSavedKey(false);
    setValidationResult({
      success: true,
      message: 'Custom key removed. Using server default key.',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 sm:p-7 shadow-xl space-y-5"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-start justify-between border-b border-slate-200 pb-4">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900">
              Account & Extraction Settings
            </h2>
            <p className="text-xs text-slate-500">
              Manage your synced Firestore ledger and optional personal Gemini key.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* User Profile */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-full bg-slate-900 text-white flex items-center justify-center text-sm font-semibold overflow-hidden">
                {user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'User'}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover"
                  />
                ) : (
                  (user?.displayName?.[0] || user?.email?.[0] || 'G').toUpperCase()
                )}
              </div>
              <div>
                <p className="text-sm font-medium text-slate-900">
                  {user?.isAnonymous ? 'Guest Reviewer' : user?.displayName || 'Signed-in User'}
                </p>
                <p className="text-xs text-slate-500">
                  {user?.isAnonymous
                    ? 'Invoices saved in browser localStorage'
                    : user?.email || 'Cloud Firestore Sync Active'}
                </p>
              </div>
            </div>

            {user && !user.isAnonymous ? (
              <button
                onClick={() => {
                  onSignOut();
                  onClose();
                }}
                className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-md transition flex items-center space-x-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            ) : onOpenAuthModal ? (
              <button
                onClick={() => {
                  onClose();
                  onOpenAuthModal();
                }}
                className="px-3 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-md transition whitespace-nowrap"
              >
                Sign in with Google
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 text-xs">
            <div className="bg-white p-2.5 rounded-md border border-slate-200/80">
              <span className="text-slate-400 block text-[11px]">Persistence Mode</span>
              <span className="text-slate-800 font-medium font-mono">
                {user?.isAnonymous ? 'Local Workspace' : 'Cloud + Local Fallback'}
              </span>
            </div>
            <div className="bg-white p-2.5 rounded-md border border-slate-200/80">
              <span className="text-slate-400 block text-[11px]">Saved Invoices</span>
              <span className="text-slate-800 font-medium font-mono tabular-nums">
                {savedCount}
              </span>
            </div>
          </div>
        </div>

        {/* Custom Gemini API Key Override */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-1.5">
              <Key className="w-4 h-4 text-slate-700" />
              <label htmlFor="custom-api-key" className="text-xs font-medium text-slate-800">
                Personal Gemini API Key (Optional)
              </label>
            </div>
            <span className="text-xs font-mono text-slate-500">
              {hasSavedKey ? 'Custom key active' : 'Server default'}
            </span>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Extraction defaults to the server-side{' '}
            <code className="font-mono text-slate-700">GEMINI_API_KEY</code>. Optionally supply
            your own key to bypass shared free-tier rate limits.
          </p>

          <div className="space-y-2">
            <div className="relative">
              <input
                id="custom-api-key"
                type={showKey ? 'text' : 'password'}
                placeholder="AIzaSy..."
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                className="w-full text-xs font-mono px-3 py-2 pr-10 bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-500 transition"
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 rounded"
                title={showKey ? 'Hide key' : 'Show key'}
              >
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>

            {validationResult && (
              <div
                className={`p-2.5 rounded-lg text-xs flex items-start space-x-2 ${
                  validationResult.success
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border border-rose-200 text-rose-800'
                }`}
              >
                {validationResult.success ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                )}
                <span className="flex-1">{validationResult.message}</span>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center space-x-1 transition underline"
              >
                <span>Get API key</span>
                <ExternalLink className="w-3 h-3" />
              </a>

              <div className="flex items-center space-x-2">
                {hasSavedKey && (
                  <button
                    type="button"
                    onClick={handleClearKey}
                    className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition"
                  >
                    Clear Key
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSaveAndTestKey}
                  disabled={validating}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-md transition disabled:opacity-50"
                >
                  {validating ? 'Validating...' : 'Save & Validate'}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs text-slate-400">
          <span className="flex items-center space-x-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Stored in browser localStorage only</span>
          </span>
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-md transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
