import React, { useState, useRef } from 'react';
import { InvoiceSource } from '../types/invoice';
import { SAMPLE_INVOICES } from '../lib/sampleInvoices';
import {
  UploadCloud,
  FileText,
  ArrowRight,
  AlertCircle,
  X,
  FileSpreadsheet,
} from 'lucide-react';

interface UploadScreenProps {
  onExtract: (source: InvoiceSource) => void;
  isExtracting: boolean;
  isGuest: boolean;
  onOpenAuthModal: () => void;
  onOpenBenchmark: () => void;
}

const ACCEPTED_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
]);

export const UploadScreen: React.FC<UploadScreenProps> = ({
  onExtract,
  isExtracting,
  isGuest,
  onOpenAuthModal,
  onOpenBenchmark,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileBase64, setFileBase64] = useState<string | null>(null);
  const [fileMimeType, setFileMimeType] = useState<string | null>(null);
  const [rawText, setRawText] = useState<string>('');
  const [selectedSampleId, setSelectedSampleId] = useState<string>(SAMPLE_INVOICES[0].id);
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileProcess = (file: File) => {
    setErrorMsg(null);
    const mime = file.type.toLowerCase();
    const ext = file.name.toLowerCase().split('.').pop();
    const inferredMime =
      mime ||
      (ext === 'pdf'
        ? 'application/pdf'
        : ext === 'png'
        ? 'image/png'
        : ext === 'jpg' || ext === 'jpeg'
        ? 'image/jpeg'
        : '');

    if (!ACCEPTED_TYPES.has(inferredMime)) {
      setErrorMsg('Unsupported file format. Please upload a PDF, PNG, or JPG invoice.');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('File exceeds 10MB limit. Please upload a smaller document.');
      return;
    }

    setSelectedFile(file);
    setFileMimeType(inferredMime === 'image/jpg' ? 'image/jpeg' : inferredMime);

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      setFileBase64(base64);
    };
    reader.onerror = () => {
      setErrorMsg('Could not read the selected file. Please try again.');
    };
    reader.readAsDataURL(file);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileProcess(e.dataTransfer.files[0]);
    }
  };

  const handleLoadSample = (sampleId = selectedSampleId) => {
    setErrorMsg(null);
    const sample = SAMPLE_INVOICES.find((s) => s.id === sampleId) || SAMPLE_INVOICES[0];
    setSelectedFile(null);
    setFileBase64(null);
    setFileMimeType(null);
    setRawText(sample.rawText);
  };

  const handleSubmit = () => {
    setErrorMsg(null);
    if (fileBase64 && fileMimeType && selectedFile) {
      onExtract({
        kind: fileMimeType === 'application/pdf' ? 'pdf' : 'image',
        filename: selectedFile.name,
        mimeType: fileMimeType,
        base64: fileBase64,
      });
      return;
    }

    if (rawText.trim().length > 0) {
      onExtract({
        kind: 'text',
        rawText: rawText.trim(),
      });
      return;
    }

    setErrorMsg('Upload an invoice file (PDF, PNG, JPG) or paste invoice text first.');
  };

  const canExtract = Boolean((fileBase64 && fileMimeType) || rawText.trim().length > 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-7">
      {/* Header & Unobtrusive Processing Sequence */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 border-b border-[#E2E8F0] pb-6">
        <div className="space-y-3 max-w-2xl">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1E293B]">
              Invoice &amp; Receipt Data Extraction
            </h1>
            <p className="text-sm text-[#64748B] leading-relaxed">
              Upload a PDF or image invoice, or paste raw receipt text to parse structured line
              items and reconcile totals before export.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
            <span className="font-medium text-[#1E293B]">Gemini Extraction</span>
            <ArrowRight className="w-3 h-3 text-slate-400" aria-hidden="true" />
            <span className="font-medium text-[#1E293B]">Schema Validation</span>
            <ArrowRight className="w-3 h-3 text-slate-400" aria-hidden="true" />
            <span className="font-medium text-[#1E293B]">Deterministic Audit</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isGuest && (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-white border border-[#E2E8F0] hover:border-slate-300 hover:bg-[#F8FAFC] text-[#1E293B] transition duration-150 ease-out whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/30"
            >
              Sign in with Google
            </button>
          )}
          <button
            type="button"
            onClick={onOpenBenchmark}
            className="px-3.5 py-2 rounded-lg text-xs font-medium bg-white border border-[#E2E8F0] hover:border-slate-300 hover:bg-[#F8FAFC] text-[#1E293B] transition duration-150 ease-out inline-flex items-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/30"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#64748B]" />
            <span>15-Layout Benchmark</span>
          </button>
        </div>
      </div>

      {/* Dual-Input Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Left Card: Document Upload */}
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#1E293B]">Upload Document</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                PDF, PNG, and JPG supported · Up to 10 MB
              </p>
            </div>
            {selectedFile && (
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  setFileBase64(null);
                  setFileMimeType(null);
                }}
                className="p-1.5 text-[#64748B] hover:text-[#1E293B] rounded-md hover:bg-[#F8FAFC] transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/30"
                title="Remove file"
                aria-label="Remove selected file"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div
            role="button"
            tabIndex={0}
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`flex-1 min-h-[296px] border border-dashed rounded-xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/30 focus-visible:border-indigo-600 ${
              dragActive
                ? 'border-indigo-600 bg-indigo-50/40'
                : selectedFile
                ? 'border-indigo-300 bg-[#F8FAFC]'
                : 'border-slate-300 bg-[#F8FAFC]/50 hover:border-indigo-400 hover:bg-[#F8FAFC]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  handleFileProcess(e.target.files[0]);
                }
              }}
            />

            {selectedFile && fileBase64 ? (
              <div className="space-y-3 w-full">
                {fileMimeType?.startsWith('image/') ? (
                  <img
                    src={`data:${fileMimeType};base64,${fileBase64}`}
                    alt={selectedFile.name}
                    className="max-h-48 mx-auto rounded-lg border border-[#E2E8F0] object-contain bg-white"
                  />
                ) : (
                  <div className="w-11 h-11 mx-auto rounded-lg bg-indigo-50 border border-indigo-200/70 flex items-center justify-center">
                    <FileText className="w-5 h-5 text-indigo-600" />
                  </div>
                )}
                <div>
                  <p className="text-sm font-medium text-[#1E293B] truncate max-w-xs mx-auto">
                    {selectedFile.name}
                  </p>
                  <p className="text-xs tabular-nums text-[#64748B] mt-0.5">
                    {(selectedFile.size / 1024).toFixed(1)} KB · {fileMimeType}
                  </p>
                </div>
                <span className="inline-block text-xs font-medium text-indigo-600 hover:text-indigo-700">
                  Choose a different file
                </span>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="w-10 h-10 mx-auto rounded-lg bg-white border border-[#E2E8F0] flex items-center justify-center">
                  <UploadCloud
                    className={`w-5 h-5 transition duration-150 ${
                      dragActive ? 'text-indigo-600' : 'text-[#64748B]'
                    }`}
                  />
                </div>
                <p className="text-sm font-medium text-[#1E293B]">
                  Drop an invoice file here, or <span className="text-indigo-600">browse</span>
                </p>
                <p className="text-xs text-[#64748B]">
                  Accepted formats: PDF, PNG, JPG
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Right Card: Structured Raw Invoice Text Editor */}
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <h2 className="text-sm font-semibold text-[#1E293B]">Paste Invoice Text</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Paste OCR output or load a sample receipt layout
              </p>
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Select sample invoice layout"
                value={selectedSampleId}
                onChange={(e) => {
                  setSelectedSampleId(e.target.value);
                  handleLoadSample(e.target.value);
                }}
                className="text-xs py-1.5 px-2.5 rounded-lg border border-[#E2E8F0] bg-white text-[#1E293B] max-w-[190px] transition duration-150 ease-out focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20"
              >
                {SAMPLE_INVOICES.map((s, idx) => (
                  <option key={s.id} value={s.id}>
                    #{idx + 1} {s.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => handleLoadSample(selectedSampleId)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-slate-100 text-[#1E293B] transition duration-150 ease-out whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/30"
              >
                Load Sample
              </button>
            </div>
          </div>

          <div className="flex-1 flex flex-col rounded-xl border border-[#E2E8F0] bg-white overflow-hidden focus-within:border-indigo-600 focus-within:ring-2 focus-within:ring-indigo-600/20 transition duration-150 ease-out">
            <div className="px-3.5 py-2 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between">
              <span className="text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
                RAW INVOICE TEXT
              </span>
              {rawText.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => setRawText('')}
                  className="text-[11px] font-medium text-[#64748B] hover:text-[#1E293B] transition duration-150"
                >
                  Clear
                </button>
              )}
            </div>
            <textarea
              aria-label="Raw invoice text"
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`INVOICE\nVendor: ACME Supplies\nInvoice No: INV-2041\nDate: 2026-11-18\n...`}
              className="flex-1 min-h-[260px] w-full p-4 bg-white font-mono text-xs text-[#1E293B] placeholder:text-slate-400 leading-relaxed focus:outline-none resize-none"
            />
          </div>
        </div>
      </div>

      {/* Inline Validation / Upload Error */}
      {errorMsg && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200 text-rose-700 text-xs flex items-center gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Consistent Input-to-Action Footer */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1 border-t border-[#E2E8F0]">
        <p className="text-xs text-[#64748B] pt-3 sm:pt-0">
          Try Sample #1 (ACME Supplies INV-2041) to inspect an arithmetic mismatch flag.
        </p>

        <button
          type="button"
          disabled={!canExtract || isExtracting}
          onClick={handleSubmit}
          className={`mt-1 sm:mt-3 px-6 py-2.5 rounded-xl text-sm font-medium inline-flex items-center justify-center gap-2 transition duration-150 ease-out whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/40 ${
            !canExtract || isExtracting
              ? 'bg-slate-100 border border-[#E2E8F0] text-slate-400 cursor-not-allowed'
              : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
          }`}
        >
          <span>Extract Data</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
