import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import type { AuditorReview, ExtractedInvoice, ValidationResult } from '../src/types/invoice';
import { AuditorReviewSchema, normalizeExtractedInvoice } from './validation';

export class MissingGeminiApiKeyError extends Error {
  code = 'MISSING_API_KEY';
  constructor() {
    super('GEMINI_API_KEY is not configured. Please enter a Gemini API key to continue.');
    this.name = 'MissingGeminiApiKeyError';
  }
}

export function hasServerGeminiApiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

// Initialize Gemini client with server environment variable or optional user key override
export const getGenAIClient = (overrideApiKey?: string) => {
  const apiKey = overrideApiKey?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new MissingGeminiApiKeyError();
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

const SYSTEM_INSTRUCTION = `You are a high-precision financial document extraction engine (InvoiceGuard AI). You will receive an invoice or receipt as a PDF, PNG/JPG image, or raw OCR/text string.

Rules:
1. Ground every single field strictly in the provided document or text. Do NOT search the web, guess, or invent missing vendor names, invoice numbers, or amounts.
2. Faithfully extract numbers EXACTLY as printed on the document. NEVER silently "fix" or recalculate a printed subtotal, tax, or total to make the math add up — downstream deterministic code validates arithmetic and flags discrepancies for human review.
3. Format dates strictly as YYYY-MM-DD when the month/day/year is clear. If a date is completely missing or genuinely ambiguous (e.g., unreadable OCR), leave it as printed or empty string and explain the issue in ambiguity_notes.
4. Default currency to "USD" if a "$" symbol or no currency code is shown; otherwise use the 3-letter ISO code (e.g., "EUR", "GBP", "INR", "CAD", "JPY").
5. For each line item, extract description, quantity, unit_price, and line amount. If quantity or unit_price is omitted on a simple receipt line, set quantity to 1 and unit_price equal to amount.
6. Set extraction_confidence strictly from the actual legibility and ambiguity of the input:
   - "high" when all core fields and line items are crisp and unambiguous (including clean plain text). Never describe clean, legible plain text as a "low quality OCR scan" or downgrade confidence unless actual characters/digits are garbled, substituted, truncated, or missing.
   - "medium" when any field required OCR character cleanup (e.g., O/0 or l/1 substitutions, fragmented spacing) or minor interpretation.
   - "low" when visual/OCR text is blurry, heavily corrupted, truncated, or key identifiers/amounts are missing or unreadable.
7. Output ONLY valid JSON strictly matching the provided response schema.`;

export const EXTRACTED_INVOICE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    vendor: { type: Type.STRING },
    invoice_number: { type: Type.STRING },
    date: { type: Type.STRING },
    currency: { type: Type.STRING },
    line_items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING },
          quantity: { type: Type.NUMBER },
          unit_price: { type: Type.NUMBER },
          amount: { type: Type.NUMBER },
        },
        required: ['description', 'quantity', 'unit_price', 'amount'],
      },
    },
    subtotal: { type: Type.NUMBER },
    tax: { type: Type.NUMBER },
    total: { type: Type.NUMBER },
    extraction_confidence: {
      type: Type.STRING,
      enum: ['high', 'medium', 'low'],
    },
    ambiguity_notes: { type: Type.STRING },
  },
  required: [
    'vendor',
    'invoice_number',
    'date',
    'currency',
    'line_items',
    'subtotal',
    'tax',
    'total',
    'extraction_confidence',
    'ambiguity_notes',
  ],
};

/**
 * Exponential backoff wrapper with retry for 429 and transient network errors.
 */
async function callWithRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  initialDelayMs = 1200
): Promise<T> {
  let delay = initialDelayMs;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      const is503 =
        err?.status === 503 ||
        err?.message?.includes('503') ||
        err?.message?.includes('high demand') ||
        err?.message?.includes('UNAVAILABLE');

      if (is503) {
        throw err;
      }

      const isRetryable =
        err?.status === 429 ||
        err?.status === 500 ||
        err?.message?.includes('429') ||
        err?.message?.includes('RESOURCE_EXHAUSTED') ||
        err?.message?.includes('rate limit');

      if (isRetryable && attempt < maxRetries) {
        console.warn(
          `[Gemini API] Rate limit/transient error encountered. Retrying in ${delay}ms (attempt ${attempt}/${maxRetries})...`
        );
        await new Promise((res) => setTimeout(res, delay));
        delay *= 1.5;
        continue;
      }
      throw err;
    }
  }
  throw new Error('Transient retry loop exhausted.');
}

export async function validateApiKey(apiKey: string): Promise<{ valid: boolean; error?: string }> {
  try {
    const ai = getGenAIClient(apiKey);
    const res = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: 'ping',
    });
    if (res.text) {
      return { valid: true };
    }
    return { valid: false, error: 'Empty response received from Gemini.' };
  } catch (err: any) {
    return { valid: false, error: err?.message || 'Failed to authenticate API key.' };
  }
}

export interface ExtractInvoiceParams {
  fileBase64?: string;
  mimeType?: string;
  rawText?: string;
  filename?: string;
  customApiKey?: string;
}

export async function extractInvoiceData(params: ExtractInvoiceParams): Promise<ExtractedInvoice> {
  const ai = getGenAIClient(params.customApiKey);

  const parts: any[] = [];

  if (params.fileBase64 && params.mimeType) {
    parts.push({
      inlineData: {
        mimeType: params.mimeType,
        data: params.fileBase64,
      },
    });
    parts.push({
      text: `Extract all invoice/receipt fields from the attached ${params.mimeType} document${
        params.filename ? ` ("${params.filename}")` : ''
      }. Return strictly valid JSON matching the schema. Preserve all printed numbers verbatim without auto-correcting arithmetic discrepancies.`,
    });
  } else if (params.rawText) {
    parts.push({
      text: `Extract all invoice/receipt fields from the following plain-text input (not an image or PDF scan). Return strictly valid JSON matching the schema. Preserve all printed numbers verbatim without auto-correcting arithmetic discrepancies, and evaluate extraction_confidence strictly on whether the text characters/numbers themselves are clean or actually corrupted/ambiguous.\n\n--- INVOICE TEXT ---\n${params.rawText}\n--- END INVOICE TEXT ---`,
    });
  } else {
    throw new Error('No document file or invoice text was provided for extraction.');
  }

  const candidateModels = [
    { name: 'gemini-4-hydrogen', lowLatencyThinking: true },
    { name: 'gemini-3.5-flash-lite', lowLatencyThinking: false },
  ];

  let lastError: any = null;

  for (const candidate of candidateModels) {
    try {
      console.log(`[InvoiceGuard] Extracting structured fields via ${candidate.name}...`);
      const config: any = {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: EXTRACTED_INVOICE_SCHEMA as any,
      };

      if (candidate.lowLatencyThinking) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }

      const response = await callWithRetry(
        async () =>
          await ai.models.generateContent({
            model: candidate.name,
            contents: parts,
            config,
          }),
        3,
        1200
      );

      const text = response.text?.trim();
      if (!text) {
        throw new Error(`Empty response received from ${candidate.name}`);
      }

      const parsedJson = JSON.parse(text);
      const normalized = normalizeExtractedInvoice(parsedJson);
      console.log(`[InvoiceGuard] Extraction completed with ${candidate.name}!`);
      return normalized;
    } catch (err: any) {
      console.warn(
        `[InvoiceGuard] Attempt with ${candidate.name} failed:`,
        err?.status,
        err?.message?.slice(0, 140)
      );
      lastError = err;

      if (
        err?.status === 401 ||
        err?.message?.includes('401') ||
        err?.message?.includes('UNAUTHENTICATED') ||
        err?.message?.includes('API key not valid')
      ) {
        throw new Error(
          'Gemini API authentication failed (401). Please verify your GEMINI_API_KEY secret in the AI Studio Secrets panel.'
        );
      }
    }
  }

  if (
    lastError?.status === 429 ||
    lastError?.message?.includes('RESOURCE_EXHAUSTED') ||
    lastError?.message?.includes('quota')
  ) {
    throw new Error(
      "You've hit today's free-tier limit across available models — check your quota at https://aistudio.google.com/rate-limit"
    );
  }

  if (
    lastError?.status === 503 ||
    lastError?.message?.includes('503') ||
    lastError?.message?.includes('high demand') ||
    lastError?.message?.includes('UNAVAILABLE')
  ) {
    throw new Error(
      'The AI service is experiencing a temporary spike in traffic. Spikes typically resolve in a few seconds — please try again.'
    );
  }

  throw new Error(`Failed to extract invoice data: ${lastError?.message || 'Unknown extraction error'}`);
}

const AUDITOR_SYSTEM_INSTRUCTION = `You are a senior forensic financial auditor reviewing an extracted invoice/receipt alongside its deterministic rule-engine output.

Your job is to spot subtle or complex inconsistencies that basic addition rules miss—or explain clearly why a complex document passed audit.

Check carefully for:
1. Subtle line-item inconsistencies: quantity * unit_price not matching line amount, hidden surcharges/tips/discounts embedded between subtotal and total, or duplicate line charges.
2. Contextual & commercial anomalies: unusually high or suspicious zero tax rates, negative credits/adjustments, currency symbol vs code mismatches, mismatched vendor/line descriptions, or rounding drift.
3. Ground your critique strictly in the actual input provided: if auditing clean plain text with crisp numbers, never claim the source is a low-quality image or OCR scan unless real OCR character corruption (e.g., O/0 or l/1 substitutions) or missing fields exist.
4. Explain your verdict like a concise financial auditor in 2–4 crisp sentences in "summary", citing exact numbers.
5. Set "verdict" to "flagged" if ANY deterministic rule failed OR you detect a subtle financial inconsistency/risk worth human verification; otherwise set "verdict" to "passed".
6. Output ONLY valid JSON strictly matching the schema.`;

const AUDITOR_REVIEW_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    verdict: {
      type: Type.STRING,
      enum: ['passed', 'flagged'],
    },
    summary: { type: Type.STRING },
    key_findings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    recommended_action: { type: Type.STRING },
  },
  required: ['verdict', 'summary', 'key_findings', 'recommended_action'],
};

export interface FinancialAuditorParams {
  extracted: ExtractedInvoice;
  validation: ValidationResult;
  triggerReasons: string[];
  fileBase64?: string;
  mimeType?: string;
  rawText?: string;
  customApiKey?: string;
}

export async function runFinancialAuditorReview(
  params: FinancialAuditorParams
): Promise<AuditorReview> {
  const ai = getGenAIClient(params.customApiKey);

  const auditPayload = {
    trigger_reasons: params.triggerReasons,
    deterministic_validation: params.validation,
    extracted_invoice: params.extracted,
  };

  const parts: any[] = [];
  if (params.fileBase64 && params.mimeType) {
    parts.push({
      inlineData: {
        mimeType: params.mimeType,
        data: params.fileBase64,
      },
    });
  }

  parts.push({
    text: `Audit this complex or flagged invoice/receipt and explain in 2-4 sentences like a financial auditor why it passed or failed.\n\nEscalation Triggers & Extracted Data:\n${JSON.stringify(
      auditPayload,
      null,
      2
    )}${params.rawText ? `\n\nOriginal Raw Text:\n${params.rawText.slice(0, 6000)}` : ''}`,
  });

  const candidateModels = [
    { name: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW as ThinkingLevel | null },
    { name: 'gemini-3.5-flash-lite', thinkingLevel: null },
  ];

  let lastError: any = null;

  for (const candidate of candidateModels) {
    try {
      const config: any = {
        systemInstruction: AUDITOR_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: AUDITOR_REVIEW_SCHEMA as any,
      };
      if (candidate.thinkingLevel) {
        config.thinkingConfig = { thinkingLevel: candidate.thinkingLevel };
      }

      const response = await callWithRetry(
        async () =>
          await ai.models.generateContent({
            model: candidate.name,
            contents: parts,
            config,
          }),
        2,
        900
      );

      const text = response.text?.trim();
      if (!text) {
        throw new Error(`Empty auditor response from ${candidate.name}`);
      }

      const parsed = JSON.parse(text);
      return AuditorReviewSchema.parse({
        invoked: true,
        verdict: parsed.verdict,
        summary: parsed.summary,
        key_findings: Array.isArray(parsed.key_findings) ? parsed.key_findings.slice(0, 4) : [],
        trigger_reasons: params.triggerReasons,
        recommended_action: parsed.recommended_action || 'Review extracted fields before export',
        model_used: candidate.thinkingLevel
          ? `${candidate.name} (reasoning)`
          : candidate.name,
      });
    } catch (err: any) {
      lastError = err;
    }
  }

  throw lastError || new Error('Financial auditor review failed.');
}
