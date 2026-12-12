import React, { useMemo } from 'react';
import {
  SAMPLE_INVOICES,
  SampleInvoiceCase,
  runSampleAccuracyBenchmark,
} from '../lib/sampleInvoices';
import { X, CheckCircle2, AlertTriangle, ArrowRight } from 'lucide-react';

interface BenchmarkModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInspectSample: (sample: SampleInvoiceCase) => void;
}

export const BenchmarkModal: React.FC<BenchmarkModalProps> = ({
  isOpen,
  onClose,
  onInspectSample,
}) => {
  const summary = useMemo(() => runSampleAccuracyBenchmark(), []);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[88vh] flex flex-col shadow-xl overflow-hidden"
        role="dialog"
        aria-modal="true"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900">
              15-Layout Accuracy Benchmark
            </h2>
            <p className="text-xs text-slate-500">
              Evaluates deterministic parser + Zod &amp; arithmetic validation rules across 15
              varied invoice/receipt layouts without consuming Gemini API quota.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
            aria-label="Close benchmark"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-3.5">
            <p className="text-xs text-slate-500">Field-Level Accuracy</p>
            <p className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              {summary.overallAccuracyPct}% across {summary.totalLayouts} layouts
            </p>
            <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
              {summary.totalMatchedFields} / {summary.totalFieldsChecked} fields matched
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-3.5">
            <p className="text-xs text-slate-500">Rule Engine Precision</p>
            <p className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              {summary.validationPassCount} / {summary.totalLayouts} passed
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              4 erroneous totals + 1 invalid date + 1 missing ID caught
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-3.5">
            <p className="text-xs text-slate-500">API Quota Consumed</p>
            <p className="text-xl font-semibold text-emerald-700 font-mono tabular-nums mt-0.5">
              0 calls
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Pure client-side deterministic test suite
            </p>
          </div>
        </div>

        {/* Benchmark Table */}
        <div className="flex-1 overflow-auto p-6">
          <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="text-left font-medium px-3.5 py-2.5">#</th>
                <th className="text-left font-medium px-3.5 py-2.5">Invoice Layout</th>
                <th className="text-left font-medium px-3.5 py-2.5">Category</th>
                <th className="text-right font-medium px-3.5 py-2.5">Fields</th>
                <th className="text-left font-medium px-3.5 py-2.5">Rule Engine Flag</th>
                <th className="text-right font-medium px-3.5 py-2.5">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summary.rows.map((row, idx) => {
                const sample = SAMPLE_INVOICES[idx];
                return (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-3.5 py-2.5 font-mono tabular-nums text-slate-400">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="px-3.5 py-2.5 font-medium text-slate-900">{row.label}</td>
                    <td className="px-3.5 py-2.5 text-slate-600">{row.category}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-800">
                      {row.matchedFields}/{row.totalFields} ({row.fieldAccuracyPct}%)
                    </td>
                    <td className="px-3.5 py-2.5">
                      {row.validation.needs_human_review ? (
                        <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate max-w-[230px]">
                            {row.validation.mismatch_details ||
                              (!row.validation.date_valid
                                ? 'Invalid date detected'
                                : row.validation.missing_fields.length > 0
                                ? `Missing: ${row.validation.missing_fields.join(', ')}`
                                : 'Needs review')}
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Verified</span>
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          onInspectSample(sample);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-800 hover:text-slate-950 underline"
                      >
                        <span>Review</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
