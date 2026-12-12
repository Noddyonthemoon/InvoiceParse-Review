import React, { useState, useEffect } from 'react';
import { Check } from 'lucide-react';

interface LoadingProgressProps {
  sourceLabel: string;
}

const STEPS = [
  {
    seconds: 0,
    title: 'Reading document layout...',
    desc: 'Preparing PDF/image payload or raw text lines for structured parsing.',
  },
  {
    seconds: 3,
    title: 'Extracting structured fields with Gemini...',
    desc: 'Enforcing strict JSON schema for vendor, line items, taxes, and printed totals.',
  },
  {
    seconds: 7,
    title: 'Running arithmetic & schema validation...',
    desc: 'Verifying Zod types, ISO calendar dates, and line-item sum reconciliation.',
  },
];

export const LoadingProgress: React.FC<LoadingProgressProps> = ({ sourceLabel }) => {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setElapsed((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  let currentStepIndex = 0;
  for (let i = STEPS.length - 1; i >= 0; i--) {
    if (elapsed >= STEPS[i].seconds) {
      currentStepIndex = i;
      break;
    }
  }

  const progressPercent = Math.min(95, Math.round(100 * (1 - Math.exp(-elapsed / 8))));

  return (
    <div className="max-w-xl mx-auto px-4 py-16 sm:py-20 space-y-8">
      <div className="text-center space-y-3">
        <div className="w-10 h-10 mx-auto rounded-full border-2 border-[#E2E8F0] border-t-indigo-600 animate-spin" />
        <h2 className="text-2xl font-semibold text-[#1E293B] tracking-tight">
          Extracting Invoice Data
        </h2>
        <p className="text-xs sm:text-sm text-[#64748B] truncate max-w-md mx-auto">
          {sourceLabel}
        </p>

        <div className="flex items-center justify-center gap-3 pt-1 text-xs tabular-nums text-[#64748B]">
          <span>Elapsed: {elapsed}s</span>
          <span aria-hidden="true">·</span>
          <span>{progressPercent}%</span>
        </div>

        <div className="w-64 max-w-xs mx-auto h-1.5 bg-slate-200 rounded-full overflow-hidden mt-2">
          <div
            className="h-full bg-indigo-600 transition-all duration-500 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-2.5">
        {STEPS.map((s, idx) => {
          const isDone = idx < currentStepIndex;
          const isCurrent = idx === currentStepIndex;
          return (
            <div
              key={s.title}
              className={`flex items-start gap-3 p-3 rounded-lg transition-colors duration-150 ${
                isCurrent ? 'bg-[#F8FAFC]' : ''
              }`}
            >
              <div className="mt-0.5 shrink-0">
                {isDone ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : isCurrent ? (
                  <div className="w-3.5 h-3.5 rounded-full border-2 border-indigo-600 border-t-transparent animate-spin my-0.5" />
                ) : (
                  <div className="w-3.5 h-3.5 rounded-full border border-slate-300 my-0.5" />
                )}
              </div>
              <div className="flex-1">
                <p
                  className={`text-xs font-medium ${
                    isCurrent || isDone ? 'text-[#1E293B]' : 'text-slate-400'
                  }`}
                >
                  {s.title}
                </p>
                {isCurrent && (
                  <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">{s.desc}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
