import React, { useState } from 'react';
import { SavedInvoiceDocument } from '../types/invoice';
import { exportInvoiceToCsv } from './InvoiceReviewDashboard';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Trash2,
  ArrowRight,
  Search,
  FileText,
} from 'lucide-react';

interface SavedHistoryViewProps {
  invoices: SavedInvoiceDocument[];
  isGuest: boolean;
  onOpenInvoice: (doc: SavedInvoiceDocument) => void;
  onDeleteInvoice: (invoiceId: string) => Promise<void>;
  onNavigateUpload: () => void;
  onOpenAuthModal: () => void;
}

export const SavedHistoryView: React.FC<SavedHistoryViewProps> = ({
  invoices,
  isGuest,
  onOpenInvoice,
  onDeleteInvoice,
  onNavigateUpload,
  onOpenAuthModal,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'review' | 'verified'>('all');

  const filtered = invoices.filter((inv) => {
    const matchesSearch =
      !searchTerm.trim() ||
      inv.extracted.vendor.toLowerCase().includes(searchTerm.toLowerCase()) ||
      inv.extracted.invoice_number.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus =
      statusFilter === 'all'
        ? true
        : statusFilter === 'review'
        ? inv.validation.needs_human_review
        : !inv.validation.needs_human_review;

    return matchesSearch && matchesStatus;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2E8F0] pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1E293B]">
            Saved Invoice Ledger
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B]">
            {isGuest
              ? 'Stored in browser workspace (invoices_guest). Sign in with Google to associate saves with your account.'
              : 'Persisted to your account workspace (Cloud Firestore with automatic local browser fallback).'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {isGuest && (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-white border border-[#E2E8F0] hover:border-slate-300 hover:bg-[#F8FAFC] text-[#1E293B] transition duration-150 ease-out whitespace-nowrap"
            >
              Sign in with Google to save &amp; sync
            </button>
          )}
          <button
            type="button"
            onClick={onNavigateUpload}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white transition duration-150 ease-out whitespace-nowrap shadow-[0_1px_2px_rgba(15,23,42,0.08)]"
          >
            Extract New Invoice
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center p-1 bg-slate-100 rounded-lg border border-[#E2E8F0] text-xs w-fit">
          {(['all', 'review', 'verified'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1 rounded-md font-medium capitalize transition duration-150 ease-out ${
                statusFilter === tab
                  ? 'bg-white text-[#1E293B] shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
                  : 'text-[#64748B] hover:text-[#1E293B]'
              }`}
            >
              {tab === 'review' ? 'Needs Review' : tab}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter by vendor or invoice #..."
            className="w-full pl-8 pr-3 py-2 rounded-lg text-xs bg-white border border-[#E2E8F0] text-[#1E293B] transition duration-150 ease-out focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20"
          />
        </div>
      </div>

      {/* Empty State or Table */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-12 text-center space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <FileText className="w-9 h-9 mx-auto text-slate-300" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-[#1E293B]">No saved invoices yet</p>
            <p className="text-xs text-[#64748B]">
              Extract an invoice or load a sample layout and click &ldquo;Save to Workspace&rdquo;.
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateUpload}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white transition duration-150 ease-out"
          >
            Go to Extractor
          </button>
        </div>
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="text-left font-medium px-4 py-3">Vendor</th>
                <th className="text-left font-medium px-4 py-3">Invoice #</th>
                <th className="text-left font-medium px-4 py-3">Date</th>
                <th className="text-right font-medium px-4 py-3">Total</th>
                <th className="text-left font-medium px-4 py-3">Validation Status</th>
                <th className="text-right font-medium px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filtered.map((inv) => (
                <tr key={inv.id} className="hover:bg-[#F8FAFC]/70 transition duration-150">
                  <td className="px-4 py-3 font-medium text-[#1E293B]">
                    {inv.extracted.vendor || 'Untitled Vendor'}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-[#64748B]">
                    {inv.extracted.invoice_number || '—'}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-[#64748B]">
                    {inv.extracted.date || '—'}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums font-medium text-[#1E293B]">
                    {inv.extracted.total.toFixed(2)} {inv.extracted.currency}
                  </td>
                  <td className="px-4 py-3">
                    {inv.validation.needs_human_review ? (
                      inv.validation.math_valid &&
                      inv.validation.date_valid &&
                      inv.validation.missing_fields.length === 0 &&
                      inv.validation.auditor_review?.verdict === 'flagged' ? (
                        <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate max-w-[240px]">
                            Auditor Flagged
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-rose-600 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate max-w-[240px]">
                            {inv.validation.mismatch_details || 'Needs Review'}
                          </span>
                        </span>
                      )
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-emerald-600 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Verified</span>
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenInvoice(inv)}
                        className="px-2.5 py-1 rounded-md border border-[#E2E8F0] hover:bg-[#F8FAFC] text-[#1E293B] font-medium inline-flex items-center gap-1 transition duration-150"
                      >
                        <span>Open</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => exportInvoiceToCsv(inv.extracted, inv.validation)}
                        className="p-1.5 rounded-md text-[#64748B] hover:text-[#1E293B] hover:bg-[#F8FAFC] transition duration-150"
                        title="Export CSV"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteInvoice(inv.id)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition duration-150"
                        title="Delete invoice"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
