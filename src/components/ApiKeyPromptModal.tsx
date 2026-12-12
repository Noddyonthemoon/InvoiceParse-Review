import React, { useState, useEffect } from 'react';
import { getCustomApiKey, setCustomApiKey } from '../lib/apiKeyStorage';
import { X, Key, Eye, EyeOff, ExternalLink, AlertCircle, ShieldCheck } from 'lucide-react';

interface ApiKeyPromptModalProps {
  isOpen: boolean;
  reason?: string | null;
  hasPendingExtraction?: boolean;
  onClose: () => void;
  onKeySaved: (apiKey: string) => void;
}

export const ApiKeyPromptModal: React.FC<ApiKeyPromptModalProps> = ({
  isOpen,
  reason,
  hasPendingExtraction = false,
  onClose,
  onKeySaved,
}) => {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [validating, setValidating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setApiKeyInput(getCustomApiKey());
      setError(null);
      setValidating(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanKey = apiKeyInput.trim();
    if (!cleanKey || cleanKey.length < 8) {
      setError('Please enter a valid Gemini API key.');
      return;
    }

    setValidating(true);
    setError(null);
    try {
      const res = await fetch('/api/validate-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: cleanKey }),
      });
      const data = await res.json();

      if (data.valid) {
        setCustomApiKey(cleanKey);
        onKeySaved(cleanKey);
      } else {
        setError(data.error || 'Could not authenticate with this Gemini API key.');
      }
    } catch (err: any) {
      setError(err?.message || 'Network error while validating API key.');
    } finally {
      setValidating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-xs">
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 sm:p-7 shadow-xl relative text-slate-800 space-y-5"
        role="dialog"
        aria-modal="true"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          aria-label="Close prompt"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="space-y-1.5 pr-6">
          <div className="inline-flex items-center gap-1.5 text-xs font-mono text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
            <Key className="w-3 h-3" />
            <span>API Key Configuration</span>
          </div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
            Enter Gemini API Key
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            {reason ||
              'No server GEMINI_API_KEY was found in the environment. Paste your Gemini API key below to enable live invoice extraction.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="prompt-gemini-key" className="block text-xs font-medium text-slate-700">
              Gemini API Key
            </label>
            <div className="relative">
              <input
                id="prompt-gemini-key"
                type={showKey ? 'text' : 'password'}
                autoFocus
                placeholder="AIzaSy..."
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                className="w-full text-xs font-mono px-3 py-2.5 pr-10 bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-600 transition"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 rounded"
                title={showKey ? 'Hide key' : 'Show key'}
              >
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          <div className="flex items-center justify-between text-xs">
            <a
              href="https://aistudio.google.com/app/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-600 hover:text-slate-950 inline-flex items-center gap-1 underline transition"
            >
              <span>Get a Gemini API key</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition"
              >
                Skip for now
              </button>
              <button
                type="submit"
                disabled={validating}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white transition disabled:opacity-50"
              >
                {validating
                  ? 'Validating...'
                  : hasPendingExtraction
                  ? 'Save & Extract'
                  : 'Save & Continue'}
              </button>
            </div>
          </div>
        </form>

        <div className="pt-3 border-t border-slate-100 flex items-center gap-1.5 text-[11px] text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>Stored locally in browser storage and sent only to your app&apos;s extraction server.</span>
        </div>
      </div>
    </div>
  );
};
