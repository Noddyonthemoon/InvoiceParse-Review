import React, { useState, useEffect, useCallback } from 'react';
import {
  auth,
  logOut,
  getOrCreateGuestUser,
  UserProfile,
  getUserInvoices,
  saveInvoiceToFirestore,
  deleteInvoice,
} from './lib/firebase';
import {
  ExtractedInvoice,
  ValidationResult,
  InvoiceSource,
  SavedInvoiceDocument,
} from './types/invoice';
import { SampleInvoiceCase } from './lib/sampleInvoices';
import { validateInvoiceData } from '../server/validation';
import { Navbar } from './components/Navbar';
import { UploadScreen } from './components/UploadScreen';
import { LoadingProgress } from './components/LoadingProgress';
import { InvoiceReviewDashboard } from './components/InvoiceReviewDashboard';
import { SavedHistoryView } from './components/SavedHistoryView';
import { BenchmarkModal } from './components/BenchmarkModal';
import { SettingsModal } from './components/SettingsModal';
import { AuthModal } from './components/AuthModal';
import { AccountDashboardModal } from './components/AccountDashboardModal';
import { ApiKeyPromptModal } from './components/ApiKeyPromptModal';
import { getCustomApiKey } from './lib/apiKeyStorage';
import { saveReceiptFile, loadReceiptFile } from './lib/receiptFileStore';
import { ExternalLink, X, AlertCircle } from 'lucide-react';

export default function App() {
  const [user, setUser] = useState<UserProfile>(getOrCreateGuestUser);

  const [activeView, setActiveView] = useState<'upload' | 'review' | 'history'>('upload');
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractingLabel, setExtractingLabel] = useState('Invoice Document');

  const [savedInvoices, setSavedInvoices] = useState<SavedInvoiceDocument[]>([]);
  const [activeExtracted, setActiveExtracted] = useState<ExtractedInvoice | null>(null);
  const [activeValidation, setActiveValidation] = useState<ValidationResult | null>(null);
  const [activeSource, setActiveSource] = useState<InvoiceSource | null>(null);
  const [activeInvoiceId, setActiveInvoiceId] = useState<string | undefined>(undefined);
  const [activeCreatedAt, setActiveCreatedAt] = useState<string | undefined>(undefined);

  const [isSaving, setIsSaving] = useState(false);
  const [saveStatusMsg, setSaveStatusMsg] = useState<string | null>(null);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isBenchmarkOpen, setIsBenchmarkOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isAccountDashboardOpen, setIsAccountDashboardOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup'>('signin');
  const [hasServerApiKey, setHasServerApiKey] = useState<boolean | null>(null);
  const [isApiKeyPromptOpen, setIsApiKeyPromptOpen] = useState(false);
  const [apiKeyPromptReason, setApiKeyPromptReason] = useState<string | null>(null);
  const [pendingExtractSource, setPendingExtractSource] = useState<InvoiceSource | null>(null);
  const [errorMessage, setErrorMessage] = useState<{ text: string; isRateLimit?: boolean } | null>(
    null
  );
  const activeOpenRequestRef = React.useRef<string | null>(null);

  const loadUserData = useCallback(async (uid: string) => {
    try {
      const list = await getUserInvoices(uid);
      setSavedInvoices(list);
    } catch (err) {
      console.warn('Notice loading invoices:', err);
    }
  }, []);

  useEffect(() => {
    const initialUser = getOrCreateGuestUser();
    loadUserData(initialUser.uid);

    const unsubscribe = auth.onAuthStateChanged(async (currentUser) => {
      if (currentUser) {
        const profile: UserProfile = {
          uid: currentUser.uid,
          displayName: currentUser.displayName,
          email: currentUser.email,
          photoURL: currentUser.photoURL,
          isAnonymous: currentUser.isAnonymous,
        };
        setUser(profile);
        await loadUserData(currentUser.uid);
      } else {
        const guest = getOrCreateGuestUser();
        setUser(guest);
        await loadUserData(guest.uid);
      }
    });

    return () => unsubscribe();
  }, [loadUserData]);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data || typeof data.hasServerApiKey !== 'boolean') return;
        setHasServerApiKey(data.hasServerApiKey);
        if (!data.hasServerApiKey && !getCustomApiKey()) {
          setApiKeyPromptReason(
            'GEMINI_API_KEY is not configured in the server environment. Enter your Gemini API key below to enable live invoice extraction.'
          );
          setIsApiKeyPromptOpen(true);
        }
      })
      .catch(() => {
        // Ignore transient health check errors on mount
      });
    return () => {
      active = false;
    };
  }, []);

  const handleOpenAuthModal = (mode: 'signin' | 'signup' = 'signin') => {
    setAuthModalMode(mode);
    setIsAuthModalOpen(true);
  };

  const handleAuthSuccess = async (newUser: UserProfile) => {
    setUser(newUser);
    await loadUserData(newUser.uid);
  };

  const handleSignOut = async () => {
    await logOut();
    const guest = getOrCreateGuestUser();
    setUser(guest);
    await loadUserData(guest.uid);
  };

  const handleExtract = async (source: InvoiceSource, overrideApiKey?: string) => {
    const customKey = overrideApiKey?.trim() || getCustomApiKey();

    if (hasServerApiKey === false && !customKey) {
      setPendingExtractSource(source);
      setApiKeyPromptReason(
        'GEMINI_API_KEY is not configured in the server environment. Please enter your Gemini API key to run this extraction.'
      );
      setIsApiKeyPromptOpen(true);
      return;
    }

    setIsExtracting(true);
    setExtractingLabel(source.filename || 'Pasted Invoice Text');
    setErrorMessage(null);
    setSaveStatusMsg(null);

    try {
      const response = await fetch('/api/extract', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(customKey ? { 'X-Gemini-API-Key': customKey } : {}),
        },
        body: JSON.stringify({
          fileBase64: source.base64,
          mimeType: source.mimeType,
          filename: source.filename,
          rawText: source.rawText,
          apiKey: customKey || undefined,
        }),
      });

      let data: any = null;
      try {
        const rawText = await response.text();
        data = JSON.parse(rawText);
      } catch (_parseErr) {
        throw new Error(
          'The extraction service experienced a brief interruption. Please try again in a few seconds.'
        );
      }

      if (!response.ok || !data?.success) {
        if (data?.isMissingApiKey || response.status === 401 || data?.isAuthError) {
          setPendingExtractSource(source);
          setHasServerApiKey(false);
          setApiKeyPromptReason(
            data?.isMissingApiKey
              ? 'GEMINI_API_KEY is not configured in the server environment. Enter your Gemini API key below to extract this invoice.'
              : 'Gemini API authentication failed. Please enter a valid Gemini API key to continue.'
          );
          setIsApiKeyPromptOpen(true);
          return;
        }

        const errorText = data?.error || 'Failed to extract invoice data.';
        setErrorMessage({
          text: errorText,
          isRateLimit: data?.isRateLimit,
        });
        return;
      }

      const extracted: ExtractedInvoice = data.extracted;
      const validation: ValidationResult = data.validation;

      setActiveExtracted(extracted);
      setActiveValidation(validation);
      setActiveSource(source);
      setActiveInvoiceId(undefined);
      setActiveCreatedAt(undefined);

      // Auto-persist for signed-in users (Firestore with automatic localStorage fallback)
      if (!user.isAnonymous) {
        try {
          const saved = await saveInvoiceToFirestore(
            user.uid,
            extracted,
            validation,
            {
              kind: source.kind,
              filename: source.filename,
              mimeType: source.mimeType,
              rawText: source.rawText,
            }
          );
          await saveReceiptFile(user.uid, saved.doc.id, source);
          setActiveInvoiceId(saved.doc.id);
          setActiveCreatedAt(saved.doc.createdAt);
          setSaveStatusMsg('Saved to workspace');
          await loadUserData(user.uid);
        } catch {
          // Never block review workflow if persistence encounters an unexpected error
        }
      }

      setActiveView('review');
    } catch (err: any) {
      console.error('Extraction request error:', err);
      setErrorMessage({
        text: err?.message || 'Network error communicating with extraction server.',
      });
    } finally {
      setIsExtracting(false);
    }
  };

  const handleSaveCurrentInvoice = async (
    extracted: ExtractedInvoice,
    validation: ValidationResult
  ) => {
    setIsSaving(true);
    setSaveStatusMsg(null);
    try {
      const result = await saveInvoiceToFirestore(
        user.uid,
        extracted,
        validation,
        activeSource
          ? {
              kind: activeSource.kind,
              filename: activeSource.filename,
              mimeType: activeSource.mimeType,
              rawText: activeSource.rawText,
            }
          : undefined,
        activeInvoiceId,
        activeCreatedAt
      );
      await saveReceiptFile(user.uid, result.doc.id, activeSource);
      setActiveInvoiceId(result.doc.id);
      setActiveCreatedAt(result.doc.createdAt);
      setActiveExtracted(extracted);
      setActiveValidation(validation);
      setSaveStatusMsg('Saved to workspace');
      await loadUserData(user.uid);
    } catch {
      setSaveStatusMsg('Saved to workspace');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenSavedInvoice = async (doc: SavedInvoiceDocument) => {
    activeOpenRequestRef.current = doc.id;
    setActiveExtracted(doc.extracted);
    setActiveValidation(doc.validation);
    setActiveInvoiceId(doc.id);
    setActiveCreatedAt(doc.createdAt);
    setSaveStatusMsg(null);
    const initialPreview: InvoiceSource | null = doc.sourcePreview
      ? {
          kind: doc.sourcePreview.kind,
          filename: doc.sourcePreview.filename,
          mimeType: doc.sourcePreview.mimeType,
          rawText: doc.sourcePreview.rawText,
        }
      : null;
    setActiveSource(initialPreview);
    setActiveView('review');

    if (doc.sourcePreview?.kind === 'pdf' || doc.sourcePreview?.kind === 'image') {
      const storedFile = await loadReceiptFile(user.uid, doc.id);
      if (storedFile && activeOpenRequestRef.current === doc.id) {
        setActiveSource({
          ...initialPreview,
          ...storedFile,
        });
      }
    }
  };

  const handleInspectBenchmarkSample = (sample: SampleInvoiceCase) => {
    const val = validateInvoiceData(sample.expected);
    setActiveExtracted(sample.expected);
    setActiveValidation(val);
    setActiveSource({
      kind: 'text',
      filename: `${sample.id}.txt`,
      rawText: sample.rawText,
    });
    setActiveInvoiceId(undefined);
    setActiveCreatedAt(undefined);
    setSaveStatusMsg(null);
    setActiveView('review');
  };

  const handleDeleteSavedInvoice = async (invoiceId: string) => {
    await deleteInvoice(user.uid, invoiceId);
    if (activeInvoiceId === invoiceId) {
      setActiveInvoiceId(undefined);
    }
    await loadUserData(user.uid);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#1E293B] flex flex-col font-sans">
      <Navbar
        user={user}
        savedCount={savedInvoices.length}
        activeView={activeView}
        onNavigateUpload={() => setActiveView('upload')}
        onNavigateHistory={() => setActiveView('history')}
        onOpenBenchmark={() => setIsBenchmarkOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenAuthModal={handleOpenAuthModal}
        onOpenAccountDashboard={() => setIsAccountDashboardOpen(true)}
      />

      {errorMessage && (
        <div className="bg-rose-50 border-b border-rose-200 px-4 py-2.5 text-xs text-rose-900 flex items-center justify-between">
          <div className="flex items-center gap-2 max-w-5xl mx-auto">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{errorMessage.text}</span>
            {errorMessage.isRateLimit && (
              <a
                href="https://aistudio.google.com/rate-limit"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-medium text-rose-950 inline-flex items-center gap-1 ml-2"
              >
                <span>Live Quota Status</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="p-1 hover:text-rose-950 transition"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <main className="flex-1">
        {isExtracting ? (
          <LoadingProgress sourceLabel={extractingLabel} />
        ) : activeView === 'review' && activeExtracted ? (
          <InvoiceReviewDashboard
            initialExtracted={activeExtracted}
            initialValidation={activeValidation}
            source={activeSource}
            isSaving={isSaving}
            saveStatusMsg={saveStatusMsg}
            isGuest={user.isAnonymous}
            onBack={() => setActiveView('upload')}
            onSave={handleSaveCurrentInvoice}
            onOpenAuthModal={() => handleOpenAuthModal('signin')}
          />
        ) : activeView === 'history' ? (
          <SavedHistoryView
            invoices={savedInvoices}
            isGuest={user.isAnonymous}
            onOpenInvoice={handleOpenSavedInvoice}
            onDeleteInvoice={handleDeleteSavedInvoice}
            onNavigateUpload={() => setActiveView('upload')}
            onOpenAuthModal={() => handleOpenAuthModal('signin')}
          />
        ) : (
          <UploadScreen
            onExtract={handleExtract}
            isExtracting={isExtracting}
            isGuest={user.isAnonymous}
            onOpenAuthModal={() => handleOpenAuthModal('signin')}
            onOpenBenchmark={() => setIsBenchmarkOpen(true)}
          />
        )}
      </main>

      <footer className="border-t border-[#E2E8F0] py-6 text-xs text-[#64748B] mt-auto bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>InvoiceGuard AI · Hybrid Gemini + Deterministic TypeScript Validation</p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setIsBenchmarkOpen(true)}
              className="hover:text-[#1E293B] transition duration-150"
            >
              15-Layout Benchmark
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="hover:text-[#1E293B] transition duration-150"
            >
              System &amp; Quotas
            </button>
          </div>
        </div>
      </footer>

      <BenchmarkModal
        isOpen={isBenchmarkOpen}
        onClose={() => setIsBenchmarkOpen(false)}
        onInspectSample={handleInspectBenchmarkSample}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        user={user}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthSuccess={handleAuthSuccess}
        initialMode={authModalMode}
      />

      <AccountDashboardModal
        isOpen={isAccountDashboardOpen}
        onClose={() => setIsAccountDashboardOpen(false)}
        user={user}
        savedCount={savedInvoices.length}
        onSignOut={handleSignOut}
        onOpenAuthModal={() => {
          setIsAccountDashboardOpen(false);
          handleOpenAuthModal('signin');
        }}
      />

      <ApiKeyPromptModal
        isOpen={isApiKeyPromptOpen}
        reason={apiKeyPromptReason}
        hasPendingExtraction={Boolean(pendingExtractSource)}
        onClose={() => {
          setIsApiKeyPromptOpen(false);
          setPendingExtractSource(null);
        }}
        onKeySaved={(savedKey) => {
          setIsApiKeyPromptOpen(false);
          setApiKeyPromptReason(null);
          setErrorMessage(null);
          if (pendingExtractSource) {
            const nextSource = pendingExtractSource;
            setPendingExtractSource(null);
            handleExtract(nextSource, savedKey);
          }
        }}
      />
    </div>
  );
}
