import React, { useState, useMemo, useEffect } from 'react';
import {
  ExtractedInvoice,
  ValidationResult,
  InvoiceSource,
  InvoiceLineItem,
} from '../types/invoice';
import { validateInvoiceData } from '../../server/validation';
import {
  AlertTriangle,
  CheckCircle2,
  ArrowLeft,
  Pencil,
  Save,
  Download,
  Plus,
  Trash2,
  FileText,
  ShieldAlert,
  ShieldCheck,
  AlertCircle,
  Check,
} from 'lucide-react';

interface InvoiceReviewDashboardProps {
  initialExtracted: ExtractedInvoice;
  initialValidation?: ValidationResult | null;
  source: InvoiceSource | null;
  isSaving: boolean;
  saveStatusMsg: string | null;
  isGuest: boolean;
  onBack: () => void;
  onSave: (extracted: ExtractedInvoice, validation: ValidationResult) => Promise<void>;
  onOpenAuthModal: () => void;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportInvoiceToCsv(
  extracted: ExtractedInvoice,
  validation: ValidationResult
): void {
  const headers = [
    'Vendor',
    'Invoice Number',
    'Date',
    'Currency',
    'Line Item Description',
    'Quantity',
    'Unit Price',
    'Line Amount',
    'Subtotal',
    'Tax',
    'Total',
    'Math Valid',
    'Date Valid',
    'Needs Human Review',
    'Mismatch Details',
    'Auditor Verdict',
    'Auditor Summary',
  ];

  const auditorVerdict = validation.auditor_review?.invoked
    ? validation.auditor_review.verdict
    : 'not_invoked';
  const auditorSummary = validation.auditor_review?.invoked
    ? validation.auditor_review.summary
    : '';

  const rows =
    extracted.line_items.length > 0
      ? extracted.line_items.map((item) => [
          extracted.vendor,
          extracted.invoice_number,
          extracted.date,
          extracted.currency,
          item.description,
          item.quantity,
          item.unit_price.toFixed(2),
          item.amount.toFixed(2),
          extracted.subtotal.toFixed(2),
          extracted.tax.toFixed(2),
          extracted.total.toFixed(2),
          validation.math_valid ? 'true' : 'false',
          validation.date_valid ? 'true' : 'false',
          validation.needs_human_review ? 'true' : 'false',
          validation.mismatch_details || '',
          auditorVerdict,
          auditorSummary,
        ])
      : [
          [
            extracted.vendor,
            extracted.invoice_number,
            extracted.date,
            extracted.currency,
            '',
            0,
            '0.00',
            '0.00',
            extracted.subtotal.toFixed(2),
            extracted.tax.toFixed(2),
            extracted.total.toFixed(2),
            validation.math_valid ? 'true' : 'false',
            validation.date_valid ? 'true' : 'false',
            validation.needs_human_review ? 'true' : 'false',
            validation.mismatch_details || '',
            auditorVerdict,
            auditorSummary,
          ],
        ];

  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];

  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeName = (extracted.invoice_number || extracted.vendor || 'invoice')
    .replace(/[^a-z0-9_-]/gi, '_')
    .toLowerCase();
  link.href = url;
  link.download = `${safeName}_extracted.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export const InvoiceReviewDashboard: React.FC<InvoiceReviewDashboardProps> = ({
  initialExtracted,
  initialValidation,
  source,
  isSaving,
  saveStatusMsg,
  isGuest,
  onBack,
  onSave,
  onOpenAuthModal,
}) => {
  const [draft, setDraft] = useState<ExtractedInvoice>(initialExtracted);
  const [isEditing, setIsEditing] = useState(false);
  const [auditAcknowledged, setAuditAcknowledged] = useState(false);

  useEffect(() => {
    setDraft(initialExtracted);
    setIsEditing(false);
    setAuditAcknowledged(false);
  }, [initialExtracted]);

  const auditorReview = initialValidation?.auditor_review;

  // Live deterministic validation merged with conditional AI Auditor Review
  const liveValidation = useMemo<ValidationResult>(() => {
    const base = validateInvoiceData(draft);
    const auditorFlagged =
      Boolean(auditorReview?.invoked && auditorReview.verdict === 'flagged') &&
      !auditAcknowledged;
    return {
      ...base,
      needs_human_review: base.needs_human_review || auditorFlagged,
      ...(auditorReview ? { auditor_review: auditorReview } : {}),
    };
  }, [draft, auditorReview, auditAcknowledged]);

  const updateLineItem = (index: number, patch: Partial<InvoiceLineItem>) => {
    setDraft((prev) => {
      const nextItems = prev.line_items.map((item, i) => {
        if (i !== index) return item;
        const updated = { ...item, ...patch };
        if (patch.quantity !== undefined || patch.unit_price !== undefined) {
          const qty = Number.isFinite(updated.quantity) ? updated.quantity : 0;
          const unit = Number.isFinite(updated.unit_price) ? updated.unit_price : 0;
          if (patch.amount === undefined) {
            updated.amount = Math.round(qty * unit * 100) / 100;
          }
        }
        return updated;
      });

      const nextSubtotal =
        Math.round(nextItems.reduce((sum, it) => sum + (Number(it.amount) || 0), 0) * 100) / 100;

      return {
        ...prev,
        line_items: nextItems,
        subtotal: nextSubtotal,
      };
    });
  };

  const addLineItem = () => {
    setDraft((prev) => ({
      ...prev,
      line_items: [
        ...prev.line_items,
        { description: 'New Item', quantity: 1, unit_price: 0, amount: 0 },
      ],
    }));
  };

  const removeLineItem = (index: number) => {
    setDraft((prev) => {
      const nextItems = prev.line_items.filter((_, i) => i !== index);
      const nextSubtotal =
        Math.round(nextItems.reduce((sum, it) => sum + (Number(it.amount) || 0), 0) * 100) / 100;
      return {
        ...prev,
        line_items: nextItems,
        subtotal: nextSubtotal,
      };
    });
  };

  const lineItemsSum =
    Math.round(draft.line_items.reduce((acc, item) => acc + (Number(item.amount) || 0), 0) * 100) /
    100;
  const variance = Math.round((draft.total - liveValidation.calculated_sum) * 100) / 100;
  const subtotalDiffers = Math.abs(lineItemsSum - draft.subtotal) > 0.02;
  const effectiveTaxPct =
    draft.subtotal > 0 ? ((draft.tax / draft.subtotal) * 100).toFixed(1) : null;

  // Identify subtle row-level issues so the reviewer spots suspect line items quickly
  const rowDiagnostics = useMemo(() => {
    const seen = new Map<string, number>();
    draft.line_items.forEach((item) => {
      const sig = `${item.description.trim().toLowerCase()}::${item.amount.toFixed(2)}`;
      if (item.description.trim() && item.amount > 0) {
        seen.set(sig, (seen.get(sig) || 0) + 1);
      }
    });

    return draft.line_items.map((item) => {
      const expected = Math.round(item.quantity * item.unit_price * 100) / 100;
      const qtyMismatch = Math.abs(expected - item.amount) > 0.02;
      const isNegative = item.amount < 0 || item.unit_price < 0;
      const sig = `${item.description.trim().toLowerCase()}::${item.amount.toFixed(2)}`;
      const isDuplicate = Boolean(item.description.trim() && item.amount > 0 && (seen.get(sig) || 0) > 1);
      return {
        expected,
        qtyMismatch,
        isNegative,
        isDuplicate,
        hasAnomaly: qtyMismatch || isNegative || isDuplicate,
      };
    });
  }, [draft.line_items]);

  const hasHardFailure =
    !liveValidation.math_valid ||
    !liveValidation.date_valid ||
    liveValidation.missing_fields.length > 0;

  const hasSoftAuditOrConfidenceFlag =
    !hasHardFailure &&
    ((Boolean(auditorReview?.invoked && auditorReview.verdict === 'flagged') &&
      !auditAcknowledged) ||
      draft.extraction_confidence !== 'high');

  const vendorMissing = !draft.vendor.trim();
  const invoiceNumMissing = !draft.invoice_number.trim();
  const dateInvalidOrMissing = !liveValidation.date_valid;

  const inputBaseClass =
    'w-full px-2.5 py-1.5 text-sm rounded-lg bg-white border border-[#E2E8F0] text-[#1E293B] transition duration-150 ease-out focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
      {/* Top Contextual Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#1E293B] transition duration-150 ease-out whitespace-nowrap shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/30"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
          <span className="text-slate-300" aria-hidden="true">
            /
          </span>
          <div className="flex items-center gap-2 min-w-0 text-xs sm:text-sm">
            <span className="font-semibold text-[#1E293B] truncate">
              {draft.vendor || 'Untitled Vendor'}
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="text-[#64748B] tabular-nums truncate">
              {draft.invoice_number || 'No Invoice #'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {saveStatusMsg && (
            <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 font-medium mr-1">
              <Check className="w-3.5 h-3.5" />
              <span>{saveStatusMsg}</span>
            </span>
          )}

          <button
            type="button"
            onClick={() => setIsEditing((prev) => !prev)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 transition duration-150 ease-out whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/30 ${
              isEditing
                ? 'bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700'
                : 'bg-white text-[#1E293B] border-[#E2E8F0] hover:border-slate-300 hover:bg-[#F8FAFC]'
            }`}
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>{isEditing ? 'Done editing' : 'Edit fields'}</span>
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={() => onSave(draft, liveValidation)}
            className="px-3.5 py-2 rounded-lg text-xs font-medium bg-white border border-[#E2E8F0] hover:border-slate-300 hover:bg-[#F8FAFC] text-[#1E293B] inline-flex items-center gap-1.5 transition duration-150 ease-out whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/30"
          >
            <Save className="w-3.5 h-3.5 text-[#64748B]" />
            <span>{isSaving ? 'Saving...' : 'Save to Workspace'}</span>
          </button>

          <button
            type="button"
            onClick={() => exportInvoiceToCsv(draft, liveValidation)}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 transition duration-150 ease-out whitespace-nowrap shadow-[0_1px_2px_rgba(15,23,42,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Restrained Validation Status Banner */}
      {hasHardFailure ? (
        <div
          role="alert"
          className="px-5 py-4 rounded-xl bg-white border border-rose-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-[#1E293B]">
                {liveValidation.mismatch_details
                  ? `${liveValidation.mismatch_details} — Human review required`
                  : 'Validation issues detected — Review highlighted fields'}
              </p>
              <p className="text-xs text-rose-600 tabular-nums leading-relaxed">
                {[
                  !liveValidation.math_valid
                    ? `Printed total (${draft.total.toFixed(2)}) differs from items + tax (${liveValidation.calculated_sum.toFixed(2)})`
                    : null,
                  !liveValidation.date_valid
                    ? `Invalid date "${draft.date || 'empty'}" (requires YYYY-MM-DD)`
                    : null,
                  liveValidation.missing_fields.length > 0
                    ? `Missing: ${liveValidation.missing_fields.join(', ')}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </div>

          {!isEditing && (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white transition duration-150 ease-out whitespace-nowrap shrink-0 self-start sm:self-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600/40"
            >
              Fix Highlighted Fields
            </button>
          )}
        </div>
      ) : hasSoftAuditOrConfidenceFlag ? (
        <div
          role="alert"
          className="px-5 py-4 rounded-xl bg-white border border-amber-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-[#1E293B]">
                Arithmetic balanced, subtle patterns require review
              </p>
              <p className="text-xs text-[#64748B] leading-relaxed">
                {auditorReview?.invoked && auditorReview.verdict === 'flagged'
                  ? 'The Financial Auditor flagged a pattern below even though line items and tax sum to the printed total.'
                  : `Extraction confidence is ${draft.extraction_confidence}${draft.ambiguity_notes ? ` — ${draft.ambiguity_notes.trim().replace(/\.+$/, '')}` : ''}.`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
            {auditorReview?.invoked && auditorReview.verdict === 'flagged' && (
              <button
                type="button"
                onClick={() => setAuditAcknowledged(true)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white transition duration-150 ease-out whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/40"
              >
                Approve After Review
              </button>
            )}
            {!isEditing && (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium bg-white border border-[#E2E8F0] text-[#1E293B] hover:bg-[#F8FAFC] transition duration-150 ease-out whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/30"
              >
                Inspect &amp; Edit
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="px-5 py-3.5 rounded-xl bg-white border border-[#E2E8F0] shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span className="text-sm font-semibold text-emerald-600">
                Verified &amp; Balanced
              </span>
              <span className="text-xs text-[#64748B] tabular-nums">
                Items ({lineItemsSum.toFixed(2)}) + Tax ({draft.tax.toFixed(2)}) ={' '}
                {liveValidation.calculated_sum.toFixed(2)} {draft.currency} · Ready for export
              </span>
            </div>
          </div>
          {auditAcknowledged && (
            <button
              type="button"
              onClick={() => setAuditAcknowledged(false)}
              className="text-xs font-medium text-[#64748B] hover:text-[#1E293B] underline self-start sm:self-center whitespace-nowrap transition duration-150"
            >
              Re-open audit flag
            </button>
          )}
        </div>
      )}

      {/* Compact 4-Check Validation Bar (Unified surface with subtle dividers) */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E2E8F0] overflow-hidden">
        {/* Check 1: Arithmetic */}
        <button
          type="button"
          onClick={() => {
            if (!liveValidation.math_valid) setIsEditing(true);
          }}
          className={`text-left px-4 py-3.5 transition duration-150 ease-out focus-visible:outline-none focus-visible:bg-[#F8FAFC] ${
            liveValidation.math_valid
              ? 'hover:bg-[#F8FAFC]/70 cursor-default'
              : 'bg-rose-50/35 hover:bg-rose-50/60 cursor-pointer'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs text-[#64748B]">
            <span>Arithmetic Check</span>
            {liveValidation.math_valid ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            )}
          </div>
          <p
            className={`mt-1 text-sm font-semibold tabular-nums ${
              liveValidation.math_valid ? 'text-emerald-600' : 'text-rose-600'
            }`}
          >
            {liveValidation.math_valid
              ? 'Balanced'
              : `Variance ${variance >= 0 ? '+' : ''}${variance.toFixed(2)}`}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B] tabular-nums truncate">
            Calc {liveValidation.calculated_sum.toFixed(2)} vs {draft.total.toFixed(2)}
          </p>
        </button>

        {/* Check 2: Calendar Date */}
        <button
          type="button"
          onClick={() => {
            if (!liveValidation.date_valid) setIsEditing(true);
          }}
          className={`text-left px-4 py-3.5 transition duration-150 ease-out focus-visible:outline-none focus-visible:bg-[#F8FAFC] ${
            liveValidation.date_valid
              ? 'hover:bg-[#F8FAFC]/70 cursor-default'
              : 'bg-rose-50/35 hover:bg-rose-50/60 cursor-pointer'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs text-[#64748B]">
            <span>Calendar Date</span>
            {liveValidation.date_valid ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            )}
          </div>
          <p
            className={`mt-1 text-sm font-semibold ${
              liveValidation.date_valid ? 'text-emerald-600' : 'text-rose-600'
            }`}
          >
            {liveValidation.date_valid ? 'Valid ISO Date' : 'Invalid Calendar Date'}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B] tabular-nums truncate">
            {draft.date || 'Missing (YYYY-MM-DD)'}
          </p>
        </button>

        {/* Check 3: Completeness */}
        <button
          type="button"
          onClick={() => {
            if (liveValidation.missing_fields.length > 0) setIsEditing(true);
          }}
          className={`text-left px-4 py-3.5 transition duration-150 ease-out focus-visible:outline-none focus-visible:bg-[#F8FAFC] ${
            liveValidation.missing_fields.length === 0
              ? 'hover:bg-[#F8FAFC]/70 cursor-default'
              : 'bg-rose-50/35 hover:bg-rose-50/60 cursor-pointer'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs text-[#64748B]">
            <span>Field Completeness</span>
            {liveValidation.missing_fields.length === 0 ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            )}
          </div>
          <p
            className={`mt-1 text-sm font-semibold ${
              liveValidation.missing_fields.length === 0 ? 'text-emerald-600' : 'text-rose-600'
            }`}
          >
            {liveValidation.missing_fields.length === 0
              ? 'All Required Present'
              : `Missing ${liveValidation.missing_fields.length} Field(s)`}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B] tabular-nums truncate">
            {liveValidation.missing_fields.length === 0
              ? `${draft.line_items.length} line item${draft.line_items.length === 1 ? '' : 's'} parsed`
              : liveValidation.missing_fields.join(', ')}
          </p>
        </button>

        {/* Check 4: Auditor / Confidence */}
        <div
          className={`px-4 py-3.5 ${
            auditorReview?.invoked && auditorReview.verdict === 'flagged' && !auditAcknowledged
              ? 'bg-amber-50/35'
              : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs text-[#64748B]">
            <span>
              {auditorReview?.invoked ? 'Financial Auditor' : 'Extraction Confidence'}
            </span>
            {auditorReview?.invoked ? (
              auditorReview.verdict === 'flagged' && !auditAcknowledged ? (
                <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              )
            ) : draft.extraction_confidence === 'high' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            )}
          </div>
          <p
            className={`mt-1 text-sm font-semibold capitalize ${
              auditorReview?.invoked
                ? auditorReview.verdict === 'flagged' && !auditAcknowledged
                  ? 'text-amber-700'
                  : 'text-indigo-600'
                : draft.extraction_confidence === 'high'
                ? 'text-emerald-600'
                : 'text-amber-700'
            }`}
          >
            {auditorReview?.invoked
              ? auditorReview.verdict === 'flagged'
                ? auditAcknowledged
                  ? 'Flag Acknowledged'
                  : 'Anomaly Flagged'
                : 'Audit Passed'
              : `${draft.extraction_confidence} Confidence`}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B] truncate">
            {auditorReview?.invoked
              ? auditorReview.model_used
              : 'Standard deterministic checks'}
          </p>
        </div>
      </div>

      {/* Conditional Gemini Reasoning Financial Auditor Panel (Rendered ONLY if invoked) */}
      {auditorReview?.invoked && (
        <section
          aria-label="Financial Auditor Review"
          className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC]/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              {auditorReview.verdict === 'flagged' && !auditAcknowledged ? (
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
              )}
              <h2 className="text-xs font-semibold text-[#1E293B]">Financial Auditor Review</h2>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span
                className={`text-xs font-medium ${
                  auditorReview.verdict === 'flagged' ? 'text-amber-700' : 'text-emerald-600'
                }`}
              >
                {auditorReview.verdict === 'flagged' ? 'Flagged for Review' : 'Passed'}
              </span>
            </div>

            <div className="text-xs text-[#64748B]">
              <span>{auditorReview.model_used}</span>
              <span className="mx-1.5 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span>
                Action: <strong className="font-medium text-[#1E293B]">{auditorReview.recommended_action}</strong>
              </span>
            </div>
          </div>

          <div className="p-5 space-y-4">
            <p className="text-sm text-[#1E293B] leading-relaxed">{auditorReview.summary}</p>

            {auditorReview.key_findings.length > 0 && (
              <ul className="divide-y divide-[#E2E8F0] border-t border-b border-[#E2E8F0]">
                {auditorReview.key_findings.map((finding, idx) => (
                  <li
                    key={idx}
                    className="py-2.5 text-xs text-[#1E293B] leading-relaxed flex items-start gap-2.5"
                  >
                    <span className="text-[#64748B] tabular-nums font-medium shrink-0">
                      {idx + 1}.
                    </span>
                    <span>{finding}</span>
                  </li>
                ))}
              </ul>
            )}

            {auditorReview.trigger_reasons.length > 0 && (
              <p className="text-xs text-[#64748B]">
                <span className="font-medium text-[#1E293B]">Escalation triggers: </span>
                {auditorReview.trigger_reasons.join(' · ')}
              </p>
            )}
          </div>
        </section>
      )}

      {/* Side-by-Side Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Pane: Original Source Document (5 cols) */}
        {(() => {
          const hasBinaryPreview = Boolean(
            (source?.kind === 'pdf' && source.base64) ||
              (source?.kind === 'image' && source.base64 && source.mimeType)
          );

          const handleDownloadOriginal = () => {
            if (!source?.base64 || !source.mimeType) return;
            const clean = source.base64.includes(',')
              ? source.base64.split(',')[1]
              : source.base64;
            const binaryStr = atob(clean);
            const bytes = new Uint8Array(binaryStr.length);
            for (let i = 0; i < binaryStr.length; i++) {
              bytes[i] = binaryStr.charCodeAt(i);
            }
            const blob = new Blob([bytes], { type: source.mimeType });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = source.filename || 'original_receipt';
            link.click();
            URL.revokeObjectURL(url);
          };

          return (
            <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden flex flex-col">
              <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-3">
                <h2 className="text-xs font-semibold text-[#1E293B]">Original Source Document</h2>
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-xs text-[#64748B] truncate max-w-[180px]">
                    {source?.filename || (source?.kind === 'text' ? 'Raw Pasted Text' : 'Saved Snapshot')}
                  </span>
                  {hasBinaryPreview && (
                    <button
                      type="button"
                      onClick={handleDownloadOriginal}
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 shrink-0 transition duration-150"
                      title="Download stored original file"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>
                  )}
                </div>
              </div>

              <div
                className={`p-4 flex-1 min-h-[460px] max-h-[760px] overflow-auto ${
                  hasBinaryPreview ? 'bg-slate-900' : 'bg-[#F8FAFC]/60'
                }`}
              >
                {source?.kind === 'pdf' && source.base64 ? (
                  <iframe
                    title="Original Invoice PDF"
                    src={`data:application/pdf;base64,${source.base64}`}
                    className="w-full h-[640px] rounded-lg border border-slate-700 bg-white"
                  />
                ) : source?.kind === 'image' && source.base64 && source.mimeType ? (
                  <img
                    src={`data:${source.mimeType};base64,${source.base64}`}
                    alt={source.filename || 'Uploaded invoice'}
                    className="w-full rounded-lg border border-slate-700 object-contain bg-white"
                  />
                ) : source?.rawText ? (
                  <pre className="p-4 rounded-lg bg-white border border-[#E2E8F0] font-mono text-xs text-[#1E293B] leading-relaxed whitespace-pre-wrap break-words">
                    {source.rawText}
                  </pre>
                ) : (
                  <div className="h-[400px] flex flex-col items-center justify-center text-center p-6 text-[#64748B] space-y-2">
                    <FileText className="w-8 h-8 text-slate-300" />
                    <p className="text-xs font-medium text-[#1E293B]">
                      {source?.filename
                        ? `No cached file copy found in this browser for "${source.filename}".`
                        : 'No raw document preview attached.'}
                    </p>
                    <p className="text-xs text-[#64748B] max-w-xs">
                      Receipts uploaded and saved in this browser are stored locally for preview.
                      All extracted fields and audit results remain editable on the right.
                    </p>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* Right Pane: Financial Ledger & Reconciliation (7 cols) */}
        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden flex flex-col">
          {/* Ledger Pane Header */}
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-semibold text-[#1E293B]">
                Extracted Ledger &amp; Reconciliation
              </h2>
              {isEditing && (
                <span className="text-xs font-medium text-indigo-600">
                  · Editing live
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs text-[#64748B]">
              <span>Confidence:</span>
              {isEditing ? (
                <select
                  aria-label="Extraction confidence"
                  value={draft.extraction_confidence}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      extraction_confidence: e.target.value as ExtractedInvoice['extraction_confidence'],
                    }))
                  }
                  className="text-xs border border-[#E2E8F0] rounded-md px-2 py-0.5 bg-white text-[#1E293B] focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20"
                >
                  <option value="high">high</option>
                  <option value="medium">medium</option>
                  <option value="low">low</option>
                </select>
              ) : (
                <span
                  className={`font-medium capitalize ${
                    draft.extraction_confidence === 'high'
                      ? 'text-emerald-600'
                      : draft.extraction_confidence === 'medium'
                      ? 'text-amber-700'
                      : 'text-rose-600'
                  }`}
                >
                  {draft.extraction_confidence}
                </span>
              )}
            </div>
          </div>

          <div className="flex-1 flex flex-col divide-y divide-[#E2E8F0]">
            {/* Section 1: Invoice Metadata */}
            <div className="p-5 sm:px-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Vendor */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <label className="text-xs text-[#64748B]">Vendor</label>
                  {vendorMissing && (
                    <span className="text-[11px] font-medium text-rose-600">Required</span>
                  )}
                </div>
                {isEditing ? (
                  <input
                    type="text"
                    value={draft.vendor}
                    onChange={(e) => setDraft((p) => ({ ...p, vendor: e.target.value }))}
                    className={`${inputBaseClass} ${vendorMissing ? 'border-rose-400' : ''}`}
                  />
                ) : (
                  <p className="text-sm font-semibold text-[#1E293B] truncate" title={draft.vendor}>
                    {draft.vendor || <span className="text-rose-600 italic">Missing vendor</span>}
                  </p>
                )}
              </div>

              {/* Invoice Number */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <label className="text-xs text-[#64748B]">Invoice Number</label>
                  {invoiceNumMissing && (
                    <span className="text-[11px] font-medium text-rose-600">Required</span>
                  )}
                </div>
                {isEditing ? (
                  <input
                    type="text"
                    value={draft.invoice_number}
                    onChange={(e) => setDraft((p) => ({ ...p, invoice_number: e.target.value }))}
                    className={`${inputBaseClass} tabular-nums ${
                      invoiceNumMissing ? 'border-rose-400' : ''
                    }`}
                  />
                ) : (
                  <p className="text-sm font-semibold text-[#1E293B] tabular-nums truncate">
                    {draft.invoice_number || (
                      <span className="text-rose-600 italic">Missing invoice #</span>
                    )}
                  </p>
                )}
              </div>

              {/* Date */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <label className="text-xs text-[#64748B]">Date</label>
                  {dateInvalidOrMissing && (
                    <span className="text-[11px] font-medium text-rose-600">Invalid</span>
                  )}
                </div>
                {isEditing ? (
                  <input
                    type="text"
                    value={draft.date}
                    onChange={(e) => setDraft((p) => ({ ...p, date: e.target.value }))}
                    placeholder="YYYY-MM-DD"
                    className={`${inputBaseClass} tabular-nums ${
                      !liveValidation.date_valid ? 'border-rose-400 text-rose-600' : ''
                    }`}
                  />
                ) : (
                  <p
                    className={`text-sm font-semibold tabular-nums ${
                      liveValidation.date_valid ? 'text-[#1E293B]' : 'text-rose-600'
                    }`}
                  >
                    {draft.date || 'Missing date'}
                  </p>
                )}
              </div>

              {/* Currency */}
              <div className="space-y-1">
                <label className="block text-xs text-[#64748B]">Currency</label>
                {isEditing ? (
                  <input
                    type="text"
                    value={draft.currency}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, currency: e.target.value.toUpperCase() }))
                    }
                    className={inputBaseClass}
                  />
                ) : (
                  <p className="text-sm font-semibold text-[#1E293B]">{draft.currency || 'USD'}</p>
                )}
              </div>
            </div>

            {/* Section 2: Accounting Line Items Table */}
            <div className="py-4">
              <div className="px-5 sm:px-6 pb-3 flex items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xs font-semibold text-[#1E293B]">
                    Line Items ({draft.line_items.length})
                  </h3>
                  {rowDiagnostics.some((d) => d.hasAnomaly) && (
                    <span className="text-xs text-amber-700">
                      · Highlighted rows contain pricing or duplicate patterns
                    </span>
                  )}
                </div>

                {isEditing && (
                  <button
                    type="button"
                    onClick={addLineItem}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 px-2.5 py-1 rounded-md border border-[#E2E8F0] hover:bg-[#F8FAFC] transition duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/30"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add row</span>
                  </button>
                )}
              </div>

              <div className="overflow-x-auto border-t border-[#E2E8F0]">
                <table className="w-full text-xs">
                  <thead className="bg-[#F8FAFC]/80 border-b border-[#E2E8F0] text-[#64748B]">
                    <tr>
                      <th className="text-left font-medium px-5 sm:px-6 py-2.5">Description</th>
                      <th className="text-right font-medium px-3 py-2.5 w-20">Qty</th>
                      <th className="text-right font-medium px-3 py-2.5 w-28">Unit Price</th>
                      <th className="text-right font-medium px-5 sm:px-6 py-2.5 w-32">Amount</th>
                      {isEditing && <th className="w-10 pr-4 py-2.5" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {draft.line_items.length === 0 ? (
                      <tr>
                        <td
                          colSpan={isEditing ? 5 : 4}
                          className="px-5 sm:px-6 py-8 text-center text-rose-600 font-medium"
                        >
                          No line items extracted. Click &ldquo;Edit fields&rdquo; to add rows.
                        </td>
                      </tr>
                    ) : (
                      draft.line_items.map((item, idx) => {
                        const diag = rowDiagnostics[idx];
                        return (
                          <tr
                            key={idx}
                            className={`transition duration-150 ${
                              diag?.hasAnomaly
                                ? 'bg-amber-50/45 hover:bg-amber-50/70'
                                : 'hover:bg-[#F8FAFC]/70'
                            }`}
                          >
                            <td className="px-5 sm:px-6 py-3 text-[#1E293B]">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={item.description}
                                  onChange={(e) =>
                                    updateLineItem(idx, { description: e.target.value })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-md border border-[#E2E8F0] bg-white text-xs text-[#1E293B] focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20"
                                />
                              ) : (
                                <div className="space-y-0.5">
                                  <span className="font-medium text-[#1E293B]">
                                    {item.description}
                                  </span>
                                  {diag?.qtyMismatch && (
                                    <p className="text-[11px] text-amber-700 tabular-nums">
                                      {item.quantity} × {item.unit_price.toFixed(2)} ={' '}
                                      {diag.expected.toFixed(2)} (printed {item.amount.toFixed(2)})
                                    </p>
                                  )}
                                  {diag?.isDuplicate && (
                                    <p className="text-[11px] text-amber-700">
                                      Identical charge appears multiple times
                                    </p>
                                  )}
                                  {diag?.isNegative && (
                                    <p className="text-[11px] text-amber-700">
                                      Negative credit or discount adjustment
                                    </p>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums text-[#64748B] align-top">
                              {isEditing ? (
                                <input
                                  type="number"
                                  step="any"
                                  value={item.quantity}
                                  onChange={(e) =>
                                    updateLineItem(idx, {
                                      quantity: parseFloat(e.target.value) || 0,
                                    })
                                  }
                                  className="w-full px-2 py-1.5 rounded-md border border-[#E2E8F0] bg-white text-right tabular-nums text-xs text-[#1E293B] focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20"
                                />
                              ) : (
                                item.quantity
                              )}
                            </td>
                            <td className="px-3 py-3 text-right tabular-nums text-[#64748B] align-top">
                              {isEditing ? (
                                <input
                                  type="number"
                                  step="0.01"
                                  value={item.unit_price}
                                  onChange={(e) =>
                                    updateLineItem(idx, {
                                      unit_price: parseFloat(e.target.value) || 0,
                                    })
                                  }
                                  className="w-full px-2 py-1.5 rounded-md border border-[#E2E8F0] bg-white text-right tabular-nums text-xs text-[#1E293B] focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20"
                                />
                              ) : (
                                item.unit_price.toFixed(2)
                              )}
                            </td>
                            <td className="px-5 sm:px-6 py-3 text-right tabular-nums font-medium text-[#1E293B] align-top">
                              {isEditing ? (
                                <input
                                  type="number"
                                  step="0.01"
                                  value={item.amount}
                                  onChange={(e) =>
                                    updateLineItem(idx, {
                                      amount: parseFloat(e.target.value) || 0,
                                    })
                                  }
                                  className="w-full px-2 py-1.5 rounded-md border border-[#E2E8F0] bg-white text-right tabular-nums text-xs text-[#1E293B] focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20"
                                />
                              ) : (
                                item.amount.toFixed(2)
                              )}
                            </td>
                            {isEditing && (
                              <td className="pr-4 py-3 text-right align-top">
                                <button
                                  type="button"
                                  onClick={() => removeLineItem(idx)}
                                  className="p-1 text-[#64748B] hover:text-rose-600 rounded transition duration-150"
                                  title="Remove line item"
                                  aria-label={`Remove line item ${idx + 1}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Section 3: Computed Totals & Reconciliation */}
            <div className="p-5 sm:px-6 bg-[#F8FAFC]/50">
              <div className="max-w-sm ml-auto space-y-2.5 text-xs">
                <div className="flex items-center justify-between text-[#64748B]">
                  <span>Line Items Sum</span>
                  <span className="tabular-nums font-medium text-[#1E293B]">
                    {lineItemsSum.toFixed(2)} {draft.currency}
                  </span>
                </div>

                <div
                  className={`flex items-center justify-between ${
                    subtotalDiffers ? 'text-amber-700 font-medium' : 'text-[#64748B]'
                  }`}
                >
                  <span>
                    Printed Subtotal
                    {subtotalDiffers ? ' (differs from items)' : ''}
                  </span>
                  {isEditing ? (
                    <input
                      type="number"
                      step="0.01"
                      value={draft.subtotal}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, subtotal: parseFloat(e.target.value) || 0 }))
                      }
                      className="w-28 px-2 py-1 text-right tabular-nums rounded-md border border-[#E2E8F0] bg-white text-[#1E293B] focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20"
                    />
                  ) : (
                    <span className="tabular-nums text-[#1E293B]">
                      {draft.subtotal.toFixed(2)} {draft.currency}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between text-[#64748B]">
                  <span>
                    Tax
                    {effectiveTaxPct ? (
                      <span className="text-[#64748B] tabular-nums ml-1">({effectiveTaxPct}%)</span>
                    ) : null}
                  </span>
                  {isEditing ? (
                    <input
                      type="number"
                      step="0.01"
                      value={draft.tax}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, tax: parseFloat(e.target.value) || 0 }))
                      }
                      className="w-28 px-2 py-1 text-right tabular-nums rounded-md border border-[#E2E8F0] bg-white text-[#1E293B] focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20"
                    />
                  ) : (
                    <span className="tabular-nums text-[#1E293B]">
                      {draft.tax.toFixed(2)} {draft.currency}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between text-[#64748B]">
                  <span>Expected Total (Items + Tax)</span>
                  <span className="tabular-nums font-medium text-[#1E293B]">
                    {liveValidation.calculated_sum.toFixed(2)} {draft.currency}
                  </span>
                </div>

                {/* Prominent Final Invoice Total */}
                <div className="pt-3 border-t border-[#E2E8F0] flex items-baseline justify-between gap-4">
                  <span className="text-sm font-semibold text-[#1E293B]">Final Invoice Total</span>
                  {isEditing ? (
                    <input
                      type="number"
                      step="0.01"
                      value={draft.total}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, total: parseFloat(e.target.value) || 0 }))
                      }
                      className={`w-32 px-2.5 py-1.5 text-right text-base font-semibold tabular-nums rounded-md border bg-white focus:outline-none focus:ring-2 ${
                        liveValidation.math_valid
                          ? 'border-[#E2E8F0] text-[#1E293B] focus:border-indigo-600 focus:ring-indigo-600/20'
                          : 'border-rose-400 text-rose-600 focus:border-rose-600 focus:ring-rose-600/20'
                      }`}
                    />
                  ) : (
                    <span
                      className={`text-lg sm:text-xl font-semibold tabular-nums tracking-tight ${
                        liveValidation.math_valid ? 'text-[#1E293B]' : 'text-rose-600'
                      }`}
                    >
                      {draft.total.toFixed(2)} {draft.currency}
                    </span>
                  )}
                </div>

                <div
                  className={`flex items-center justify-between text-xs tabular-nums ${
                    liveValidation.math_valid ? 'text-emerald-600' : 'text-rose-600 font-medium'
                  }`}
                >
                  <span>Reconciliation</span>
                  <span>
                    {liveValidation.math_valid
                      ? `Balanced (0.00 ${draft.currency})`
                      : `Variance ${variance >= 0 ? '+' : ''}${variance.toFixed(2)} ${draft.currency}`}
                  </span>
                </div>
              </div>
            </div>

            {/* Section 4: Extraction Notes (only when populated or editing) */}
            {(draft.ambiguity_notes || isEditing) && (
              <div className="p-5 sm:px-6 space-y-1.5">
                <label className="block text-xs font-medium text-[#64748B]">
                  Extraction Notes
                </label>
                {isEditing ? (
                  <input
                    type="text"
                    value={draft.ambiguity_notes}
                    onChange={(e) => setDraft((p) => ({ ...p, ambiguity_notes: e.target.value }))}
                    placeholder="Optional notes on unclear fields or formatting..."
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E2E8F0] bg-white text-[#1E293B] focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20"
                  />
                ) : (
                  <p className="text-xs text-[#64748B] leading-relaxed">{draft.ambiguity_notes}</p>
                )}
              </div>
            )}
          </div>

          {isGuest && (
            <div className="px-5 sm:px-6 py-3 border-t border-[#E2E8F0] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#64748B]">
              <span>Guest Mode · Saves are stored locally in your browser.</span>
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="font-medium text-indigo-600 hover:text-indigo-700 text-left sm:text-right whitespace-nowrap transition duration-150"
              >
                Sign in with Google for account sync
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
