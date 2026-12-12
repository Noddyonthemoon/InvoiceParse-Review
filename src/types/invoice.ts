export type ExtractionConfidence = 'high' | 'medium' | 'low';

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unit_price: number;
  amount: number;
}

export interface ExtractedInvoice {
  vendor: string;
  invoice_number: string;
  date: string; // YYYY-MM-DD
  currency: string;
  line_items: InvoiceLineItem[];
  subtotal: number;
  tax: number;
  total: number;
  extraction_confidence: ExtractionConfidence;
  ambiguity_notes: string;
}

export interface AuditorReview {
  invoked: boolean;
  verdict: 'passed' | 'flagged';
  summary: string;
  key_findings: string[];
  trigger_reasons: string[];
  recommended_action: string;
  model_used: string;
}

export interface ValidationResult {
  math_valid: boolean;
  calculated_sum: number;
  mismatch_details: string | null;
  date_valid: boolean;
  missing_fields: string[];
  needs_human_review: boolean;
  auditor_review?: AuditorReview;
}

export interface InvoiceSource {
  kind: 'pdf' | 'image' | 'text';
  filename?: string;
  mimeType?: string;
  base64?: string;
  rawText?: string;
}

export interface SavedInvoiceDocument {
  id: string;
  userId: string;
  extracted: ExtractedInvoice;
  validation: ValidationResult;
  sourcePreview?: {
    kind: 'pdf' | 'image' | 'text';
    filename?: string;
    mimeType?: string;
    rawText?: string;
  };
  createdAt: string;
  updatedAt: string;
}
