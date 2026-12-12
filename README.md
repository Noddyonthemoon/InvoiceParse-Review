# InvoiceGuard AI — Invoice & Receipt Data Extraction

> **Live App Preview:** [Open in Google AI Studio](https://ai.studio/apps/9a83fb93-b2f7-4044-affb-f44c2c903471) (`https://ai.studio/apps/9a83fb93-b2f7-4044-affb-f44c2c903471`)

A full-stack TypeScript application that extracts structured line items, vendor metadata, taxes, and totals from uploaded invoices (`PDF`, `PNG`, `JPG`) or raw text using **Google Gemini structured JSON (`responseSchema`)**, then reconciles arithmetic, calendar dates, and field completeness using a **deterministic TypeScript + Zod rule engine** before CSV export and Cloud Firestore persistence.

---

## Key Features

- **Dual-Input Ingestion (`UploadScreen.tsx`):**
  - Drag-and-drop file upload (`PDF`, `PNG`, `JPG` up to 10MB) with instant preview.
  - Raw invoice text pastebox + **Load Sample Invoice** selector preloaded with **15 varied invoice layouts**, including the **ACME Supplies `INV-2041`** math mismatch demo (`40.00 + 15.00 + 5.50 = 60.50` vs. printed total `62.00`).
- **Hybrid AI + Deterministic Architecture:**
  - **Server-side Gemini Extraction (`server/geminiService.ts`):** Uses `responseSchema` (`gemini-4-hydrogen` with `ThinkingLevel.LOW` → `gemini-3.5-flash-lite` fallback) without web search grounding, faithfully extracting printed numbers verbatim with 429 exponential-backoff retry.
  - **Deterministic Validation Engine (`server/validation.ts`):** Validates Zod types, checks `|(sum_of_line_items + tax) - total| <= 0.02`, validates strict `YYYY-MM-DD` calendar dates (rejecting impossible dates like `2026-02-30`), flags missing fields, and sets `needs_human_review`.
  - **Conditional Low-Thinking Financial Auditor (`evaluateAuditorTriggers` + `runFinancialAuditorReview`):** Automatically escalates only large/complex documents or subtle formula anomalies (e.g., `qty * unit_price != amount`, subtotal drift, duplicate charges, negative credits, unusual tax ratios) to a lightweight `ThinkingLevel.LOW` reasoning review returning structured JSON (`verdict`, `summary`, `key_findings`, `recommended_action`).
- **Financial Ledger Post-Analysis Workspace (`InvoiceReviewDashboard.tsx`):**
  - Top status banner + 4-check validation bar (`Arithmetic`, `Calendar Date`, `Completeness`, `Auditor / Confidence`) + conditional **Financial Auditor Review** panel.
  - Side-by-side original source preview (with IndexedDB receipt file vault `receiptFileStore.ts` for restoring/downloading saved PDFs & images) and editable ledger fields/line-item rows with live client-side re-validation, **Save to Workspace**, and RFC-4180 **Export CSV**.
- **Firebase Google Sign-In & Graceful Workspace Persistence (`src/lib/firebase.ts`, `firestore.rules`):**
  - Google Sign-In (`AuthModal.tsx`) scoped per user under `users/{uid}/invoices/{invoiceId}` with automatic silent `localStorage` fallback (`invoices_${uid}` / `invoices_guest`).
- **API Key Prompt Fallback (`ApiKeyPromptModal.tsx`):**
  - If `GEMINI_API_KEY` is unset in the server environment, prompts the user cleanly via modal, validates via `POST /api/validate-key`, and resumes pending extractions.
- **Zero-Quota 15-Layout Accuracy Benchmark (`BenchmarkModal.tsx`):**
  - Measured accuracy across 15 diverse layouts: **100% field-level accuracy across 15 layouts (120/120 fields matched, 15/15 rule-engine checks passed)**.

---

## Architecture

```
├── Client (React 19 + TypeScript + Tailwind CSS v4)
│   ├── src/components/UploadScreen.tsx            # File dropzone, text paste, 15-sample loader
│   ├── src/components/LoadingProgress.tsx         # 3-step extraction progress indicator
│   ├── src/components/InvoiceReviewDashboard.tsx  # Validation bar, auditor panel, ledger & CSV
│   ├── src/components/SavedHistoryView.tsx        # Workspace invoice ledger (Firestore + local fallback)
│   ├── src/components/BenchmarkModal.tsx          # 15-layout field-level accuracy benchmark
│   ├── src/components/AuthModal.tsx               # Google Sign-In modal
│   ├── src/components/ApiKeyPromptModal.tsx       # Prompt modal when server GEMINI_API_KEY is unset
│   ├── src/components/AccountDashboardModal.tsx   # Account profile & optional personal key override
│   ├── src/lib/sampleInvoices.ts                  # 15 ground-truth invoice layouts & benchmark
│   ├── src/lib/receiptFileStore.ts                # IndexedDB receipt file vault for saved previews
│   ├── src/lib/firebase.ts                        # Firebase Auth & resilient users/{uid}/invoices CRUD
│   └── src/types/invoice.ts                       # ExtractedInvoice, AuditorReview & ValidationResult
│
├── Server (Node.js + Express)
│   ├── server.ts                                  # Production server entry point (port 3000)
│   ├── server/apiRouter.ts                        # POST /api/extract, /api/validate-key, GET /api/health
│   ├── server/geminiService.ts                    # Low-thinking Gemini extraction & conditional auditor
│   └── server/validation.ts                       # Isomorphic Zod schemas, rules & escalation triggers
│
└── Security & Configuration
    ├── firestore.rules                            # Per-user auth & schema enforcement
    ├── firebase-blueprint.json                    # Firestore entity blueprint
    ├── REFERENCE_MANUAL.md                        # Engineering decisions & Viva defense guide
    └── .env.example                               # Environment variable template
```

---

## Getting Started

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   Set `GEMINI_API_KEY` in `.env` (kept strictly server-side).

3. **Run in development**
   ```bash
   npm run dev
   ```
   Runs on `http://localhost:3000`.

4. **Type-check & build for production**
   ```bash
   npm run lint
   npm run build
   npm start
   ```
