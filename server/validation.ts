import { z } from 'zod';
import type { ExtractedInvoice, ValidationResult } from '../src/types/invoice';

export const InvoiceLineItemSchema = z.object({
  description: z.string().default(''),
  quantity: z.coerce.number().finite().default(1),
  unit_price: z.coerce.number().finite().default(0),
  amount: z.coerce.number().finite().default(0),
});

export const ExtractedInvoiceSchema = z.object({
  vendor: z.string().default(''),
  invoice_number: z.string().default(''),
  date: z.string().default(''),
  currency: z.string().min(1).default('USD'),
  line_items: z.array(InvoiceLineItemSchema).default([]),
  subtotal: z.coerce.number().finite().default(0),
  tax: z.coerce.number().finite().default(0),
  total: z.coerce.number().finite().default(0),
  extraction_confidence: z.enum(['high', 'medium', 'low']).default('medium'),
  ambiguity_notes: z.string().default(''),
});

export const AuditorReviewSchema = z.object({
  invoked: z.boolean(),
  verdict: z.enum(['passed', 'flagged']),
  summary: z.string().min(1),
  key_findings: z.array(z.string()).default([]),
  trigger_reasons: z.array(z.string()).default([]),
  recommended_action: z.string().default('Review document details'),
  model_used: z.string().default('gemini-4-hydrogen'),
});

export const ValidationResultSchema = z.object({
  math_valid: z.boolean(),
  calculated_sum: z.number(),
  mismatch_details: z.string().nullable(),
  date_valid: z.boolean(),
  missing_fields: z.array(z.string()),
  needs_human_review: z.boolean(),
  auditor_review: AuditorReviewSchema.optional(),
});

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Validates strict YYYY-MM-DD format AND verifies it is a real calendar date
 * (e.g. rejects 2026-02-30 or 2026-13-01).
 */
export function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = dateStr.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/**
 * Deterministic, pure TypeScript validation engine.
 * Parses/normalizes the input with Zod and runs exact arithmetic, date,
 * and completeness checks without any LLM calls.
 */
export function validateInvoiceData(input: ExtractedInvoice): ValidationResult {
  const data = ExtractedInvoiceSchema.parse(input);

  const sumOfLineItems = data.line_items.reduce((acc, item) => {
    const amount = Number.isFinite(item.amount) ? item.amount : 0;
    return acc + amount;
  }, 0);

  const tax = Number.isFinite(data.tax) ? data.tax : 0;
  const total = Number.isFinite(data.total) ? data.total : 0;

  const calculatedSum = round2(sumOfLineItems + tax);
  const mathValid = Math.abs(calculatedSum - total) <= 0.02;

  const mismatchDetails = mathValid
    ? null
    : `Mismatch: items plus tax = ${calculatedSum.toFixed(2)}, total reads ${total.toFixed(2)}`;

  const trimmedDate = data.date.trim();
  const dateValid = isValidIsoDate(trimmedDate);

  const missingFields: string[] = [];
  if (!data.vendor.trim()) {
    missingFields.push('vendor');
  }
  if (!data.invoice_number.trim()) {
    missingFields.push('invoice_number');
  }
  if (!trimmedDate) {
    missingFields.push('date');
  }
  if (!data.line_items || data.line_items.length === 0) {
    missingFields.push('line_items');
  }

  const needsHumanReview =
    !mathValid ||
    !dateValid ||
    missingFields.length > 0 ||
    data.extraction_confidence !== 'high';

  return {
    math_valid: mathValid,
    calculated_sum: calculatedSum,
    mismatch_details: mismatchDetails,
    date_valid: dateValid,
    missing_fields: missingFields,
    needs_human_review: needsHumanReview,
  };
}

/**
 * Deterministic escalation gate deciding whether a receipt/invoice is
 * large/complex or exhibits subtle formula anomalies warranting a
 * secondary Gemini reasoning-model financial audit.
 */
export function evaluateAuditorTriggers(
  extracted: ExtractedInvoice,
  validation: ValidationResult,
  meta?: { rawTextLength?: number; sourceKind?: 'pdf' | 'image' | 'text' }
): { shouldInvoke: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const items = extracted.line_items || [];

  // 1. Structural complexity triggers
  if (items.length >= 5) {
    reasons.push(`Complex multi-line document (${items.length} line items)`);
  }
  if ((meta?.rawTextLength ?? 0) >= 1400) {
    reasons.push(`Dense document text (${meta?.rawTextLength} characters)`);
  }
  if (meta?.sourceKind === 'pdf' && items.length >= 3) {
    reasons.push(`Multi-item PDF invoice layout (${items.length} items)`);
  }

  // 2. Subtle formula & financial pattern anomalies (even when sum + tax == total passes)
  const hasLineMultiplicationMismatch = items.some((item) => {
    const expectedLine = round2(item.quantity * item.unit_price);
    return Math.abs(expectedLine - round2(item.amount)) > 0.02;
  });
  if (hasLineMultiplicationMismatch) {
    reasons.push('Line-item quantity × unit price differs from printed line amount');
  }

  const itemsSum = round2(items.reduce((acc, i) => acc + (Number(i.amount) || 0), 0));
  if (items.length > 0 && Math.abs(itemsSum - round2(extracted.subtotal)) > 0.02) {
    reasons.push(
      `Printed subtotal (${extracted.subtotal.toFixed(2)}) differs from line-item sum (${itemsSum.toFixed(2)})`
    );
  }

  if (extracted.subtotal > 0 && extracted.tax / extracted.subtotal > 0.3) {
    const pct = ((extracted.tax / extracted.subtotal) * 100).toFixed(1);
    reasons.push(`Unusually high effective tax rate (${pct}%)`);
  } else if (extracted.tax < 0) {
    reasons.push(`Negative tax amount (${extracted.tax.toFixed(2)})`);
  } else if (extracted.tax === 0 && extracted.total >= 100 && items.length >= 2) {
    reasons.push('Zero tax reported on multi-item high-value receipt');
  }

  if (items.some((i) => i.amount < 0 || i.unit_price < 0)) {
    reasons.push('Contains negative credit, refund, or discount line item');
  }

  // Duplicate line-item charge detection
  const seenItems = new Set<string>();
  let hasDuplicateCharge = false;
  for (const item of items) {
    const sig = `${item.description.trim().toLowerCase()}::${round2(item.amount).toFixed(2)}`;
    if (item.description.trim() && item.amount > 0) {
      if (seenItems.has(sig)) {
        hasDuplicateCharge = true;
        break;
      }
      seenItems.add(sig);
    }
  }
  if (hasDuplicateCharge) {
    reasons.push('Potential duplicate line-item charge detected');
  }

  // Rounding-boundary variance (passes <= 0.02 tolerance, yet non-zero)
  const delta = Math.abs(round2(validation.calculated_sum - extracted.total));
  if (delta > 0 && delta <= 0.02) {
    reasons.push(`Exact boundary rounding drift (${delta.toFixed(2)})`);
  }

  // Contextual ambiguity signals in complex docs
  if (
    extracted.ambiguity_notes.trim().length > 0 &&
    /(discount|tip|gratuity|surcharge|fee|credit|fx|currency|split|partial|unclear)/i.test(
      extracted.ambiguity_notes
    )
  ) {
    reasons.push('Ambiguity notes indicate non-standard adjustments or fees');
  }

  if (!validation.math_valid && items.length >= 3) {
    reasons.push('Multi-item arithmetic discrepancy requiring root-cause audit');
  }

  return {
    shouldInvoke: reasons.length > 0,
    reasons,
  };
}

export function normalizeExtractedInvoice(raw: unknown): ExtractedInvoice {
  const parsed = ExtractedInvoiceSchema.parse(raw);
  return {
    ...parsed,
    currency: parsed.currency.trim() || 'USD',
    vendor: parsed.vendor.trim(),
    invoice_number: parsed.invoice_number.trim(),
    date: parsed.date.trim(),
    ambiguity_notes: parsed.ambiguity_notes.trim(),
    line_items: parsed.line_items.map((item) => ({
      description: item.description.trim(),
      quantity: Number.isFinite(item.quantity) ? item.quantity : 1,
      unit_price: round2(Number.isFinite(item.unit_price) ? item.unit_price : 0),
      amount: round2(Number.isFinite(item.amount) ? item.amount : 0),
    })),
    subtotal: round2(parsed.subtotal),
    tax: round2(parsed.tax),
    total: round2(parsed.total),
  };
}
