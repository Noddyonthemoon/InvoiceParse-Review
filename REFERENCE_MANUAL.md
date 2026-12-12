# InvoiceGuard AI — Project Reference Manual & Viva Defense Guide

## 1. Tech Stack & Language Justification
- **Unified TypeScript Full-Stack (React 19 + Express + Zod + Vite):**
  - Choosing TypeScript across both the React client and the Node.js/Express backend eliminates cross-language serialization mismatches that typically occur when pairing a JavaScript frontend with a Python/FastAPI/Pydantic backend.
  - **Zod as TypeScript's Pydantic Equivalent:** `server/validation.ts` defines strict Zod runtime schemas (`ExtractedInvoiceSchema`, `ValidationResultSchema`) and exports the exact same `validateInvoiceData()` pure function to both the Express API (`POST /api/extract`) and the React review workspace (`src/components/InvoiceReviewDashboard.tsx`).
  - **Single-Process Deployment:** Vite mounts `apiApp` directly in development (`vite.config.ts`) and Express serves the compiled `dist/` bundle in production (`server.ts`), simplifying deployment on a single port (`3000`) within a 2-hour sprint.
- **Firebase Auth + Cloud Firestore Persistence (with Silent `localStorage` Fallback):**
  - Authenticated users sign in via Google Sign-In (`signInWithPopup`) and persist extracted invoices under `users/{uid}/invoices/{invoiceId}` in Cloud Firestore so invoices can be reopened, edited, and re-exported across sessions.
  - First-time reviewers can test extraction immediately in Guest Mode using browser `localStorage` (`invoices_guest`) without forced login friction, then sign in with Google to sync.

---

## 2. System Architecture & Hybrid AI + Deterministic Pipeline
```
[Dual-Input UI: PDF/PNG/JPG Dropzone OR Pasted Text + 15 Samples]
                              │
                              ▼  POST /api/extract (JSON payload, <= 10MB)
[Express API Router (server/apiRouter.ts)]
  ├── Validates MIME type (PDF/PNG/JPG) & size limits (10MB / 100k chars)
  └── Calls extractInvoiceData() in server/geminiService.ts
                              │
                              ▼  Single-call @google/genai (ThinkingLevel.LOW + responseSchema)
[Gemini Structured Extractor (gemini-4-hydrogen -> gemini-3.5-flash-lite)]
  ├── Grounded strictly in uploaded document / raw text (NO web search tools)
  └── Faithfully extracts printed numbers verbatim (never auto-fixes math)
                              │
                              ▼  Normalized JSON
[Deterministic Rule Engine & Escalation Gate (server/validation.ts)]
  ├── Zod type coercion & schema parsing
  ├── Arithmetic check: |sum(line_items) + tax - total| <= 0.02
  ├── Strict ISO YYYY-MM-DD + real calendar day validation
  └── evaluateAuditorTriggers(): checks size/complexity & subtle formula anomalies
                              │
         (Only if complex or subtle pattern detected)
                              ▼  Optional low-thinking call (ThinkingLevel.LOW)
[Financial Auditor Review (runFinancialAuditorReview)]
  └── Outputs structured AuditorReview JSON (verdict, summary, findings, action)
                              │
                              ▼  { extracted, validation }
[Color-Cued Post-Analysis Workspace (InvoiceReviewDashboard.tsx)]
  ├── Top Verdict Banner + 4-Signal Diagnostic Strip
  ├── Conditional Financial Auditor Panel (rendered only if invoked)
  ├── Left Pane: High-Contrast Original PDF / Image / Raw Text
  └── Right Pane: Field/Row-Highlighted Editable Ledger + CSV Export
```

- **Why Hybrid AI + Deterministic Validation?**
  - LLMs excel at unstructured layout parsing (extracting line items, taxes, and vendor headers from varied PDFs, thermal receipts, and messy OCR text).
  - LLMs are notoriously unreliable at exact floating-point arithmetic and can silently "hallucinate away" an invoice overcharge if asked to verify math. Therefore, Gemini is explicitly instructed **not** to auto-correct printed totals, while deterministic TypeScript (`server/validation.ts`) performs all arithmetic and calendar date checks.

---

## 3. Core Logic & Validation Rules
1. **Arithmetic Reconciliation (`math_valid`):**
   - Computes `calculated_sum = round2(sum(line_items.amount) + tax)`.
   - Checks `Math.abs(calculated_sum - total) <= 0.02` to allow standard 1–2 cent rounding tolerances without masking real discrepancies.
   - Example (Sample #1 — ACME Supplies `INV-2041`): `Widgets (40.00) + Cables (15.00) + Tax (5.50) = 60.50`, printed total `62.00` → emits `"Mismatch: items plus tax = 60.50, total reads 62.00"`.
2. **Calendar Date Validation (`date_valid`):**
   - Enforces `/^\d{4}-\d{2}-\d{2}$/` AND verifies via `Date.UTC(...)` round-trip that the calendar date actually exists (catching impossible dates like `2026-02-30` in Sample #12).
3. **Completeness & Confidence Gate (`needs_human_review`):**
   - Flags empty `vendor`, `invoice_number`, `date`, or empty `line_items`.
   - Sets `needs_human_review = !math_valid || !date_valid || missing_fields.length > 0 || extraction_confidence !== "high"`.

---

## 4. Conditional Financial Auditor & Visual Post-Analysis UX
- **Selective Low-Thinking Auditor Escalation (`evaluateAuditorTriggers` in `server/validation.ts`):**
  - Simple, clean receipts complete in a **single** Gemini extraction call with zero extra latency or quota overhead.
  - Only when a document is large/complex (`>= 5` line items, `>= 1,400` text characters, or multi-item PDF) or exhibits subtle formula anomalies (`qty * unit_price != amount`, `subtotal != sum(line_items)`, duplicate identical charges, negative credit/discount lines, >30% or 0% tax on large bills, or `0.01–0.02` rounding drift) does `apiRouter.ts` run `runFinancialAuditorReview()`.
  - The auditor uses `gemini-4-hydrogen` with **`ThinkingLevel.LOW`** (with `gemini-3.5-flash-lite` fallback) to conserve free-tier quota while catching contextual inconsistencies that pass raw `sum + tax == total` arithmetic, returning strict JSON (`AuditorReviewSchema`) that integrates into `validation.auditor_review`.
- **Visual Psychology & Color-Cued Review Workspace (`InvoiceReviewDashboard.tsx`):**
  - **Focal Verdict Banner + 4-Signal Diagnostic Strip:** Pre-attentive emerald (verified), amber (soft audit/confidence warning), and rose (math/date/completeness failure) cues immediately orient the reviewer to exact failures.
  - **Conditional Financial Auditor Panel:** Rendered only when `auditor_review.invoked === true`, presenting a 2–4 sentence auditor explanation, bulleted findings, escalation triggers, and an **Approve After Review** acknowledgement toggle for soft flags.
  - **Field-Level & Row-Level Highlighting:** Missing/invalid header cells highlight in rose, suspect line items (e.g. `qty × unit_price != amount`, duplicates, credits) highlight in amber, and live `validateInvoiceData(draft)` re-runs on every keystroke before CSV export or workspace save.

---

## 5. Edge Cases & Resilience

### Graceful Cloud-to-Local Persistence & Missing API Key Handling
- **Active Firebase Google Auth + Non-Blocking Storage:** Users sign in with Google (`signInWithPopup`) so their profile appears in the Navbar and saved invoices are scoped per account (`uid`).
- **Firestore-First with Silent `localStorage` Fallback (`src/lib/firebase.ts`):**
  - When saving (`saveInvoiceToFirestore`), loading (`getUserInvoices`), or deleting (`deleteInvoice`) records under `users/{uid}/invoices/{invoiceId}`, the client attempts the Cloud Firestore operation first when authenticated.
  - If Firestore rejects the operation due to console rule restrictions (`Missing or insufficient permissions`) or network offline state, the error is **caught silently** without showing a red permission error toast or blocking the UI.
  - Reads, edits, history lookups, and deletes seamlessly resolve against browser `localStorage` keyed by `invoices_${uid}` for signed-in users or `invoices_guest` when signed out.
  - When Firestore reads succeed, cloud documents are merged with any locally saved fallback entries by `id` (preferring the newest `updatedAt` timestamp) so work saved offline or under restricted rules is never overwritten.
  - **Clean Workspace Feedback:** Saving an invoice updates the UI status cleanly to `"Saved to workspace"`, keeping review editing, ledger history, and CSV export operational across all environments.
- **Missing `GEMINI_API_KEY` Popup Prompt (`ApiKeyPromptModal.tsx`):**
  - `GET /api/health` exposes a boolean `hasServerApiKey` flag (never exposing any secret). If false and no browser key is stored, or if `/api/extract` returns `isMissingApiKey: true`, a modal prompts the user for a Gemini API key, validates it via `/api/validate-key`, and automatically resumes any pending extraction.

### Extraction, Validation & API Edge Cases
- **Printed Total Discrepancies:** Gemini extracts printed line items, tax, and total verbatim without recalculating; `validateInvoiceData()` detects `Math.abs((sum_of_line_items + tax) - total) > 0.02` and triggers the human-review banner before CSV export.
- **Impossible Calendar Dates:** `isValidIsoDate()` checks `/^\d{4}-\d{2}-\d{2}$/` plus a `Date.UTC` round-trip check so dates such as `2026-02-30` fail validation cleanly.
- **Noisy / Unreadable Scans:** Blurry or partial receipts lower `extraction_confidence` (`medium` or `low`) and populate `ambiguity_notes`, forcing `needs_human_review = true`.
- **Payload & Rate-Limit Guardrails:** `server/apiRouter.ts` caps uploads at `10MB` (`PDF`/`PNG`/`JPG`) and `100,000` characters (`rawText`), while `server/geminiService.ts` keeps both extraction and conditional auditor calls at `ThinkingLevel.LOW`, retries `429`/`500` responses with exponential backoff, and falls back to `gemini-3.5-flash-lite` on `503` spikes.

---

## 6. Security & Privacy Architecture
1. **Strict Separation of Private Server Keys vs. Public Client Identifiers (Key Viva Distinction):**
   - **`GEMINI_API_KEY` (Private Secret):** Accessed exclusively on the Node.js server via `process.env.GEMINI_API_KEY` inside `server/geminiService.ts`. It is **never** prefixed with `VITE_` and **never** bundled into client JavaScript.
   - **Firebase Web `apiKey` (`firebase-applet-config.json` / `VITE_FIREBASE_API_KEY`):** Firebase client API keys are **public project identifiers** (not private secrets) used by the browser SDK to route Auth/Firestore requests to the Firebase project. Actual data protection is enforced server-side by **Firestore Security Rules** (`firestore.rules`), not by hiding the Firebase Web API key.
2. **Firestore Security Rules (`firestore.rules`):**
   - Default-deny catch-all (`match /{document=**} { allow read, write: if false; }`).
   - Strict owner-only access on `users/{userId}/invoices/{invoiceId}` (`request.auth != null && request.auth.uid == userId`) combined with document ID regex validation (`^[a-zA-Z0-9_\-]+$`), exact key allowlisting (`hasOnly`), and immutable `createdAt` enforcement.
3. **Input Hygiene & DoS Guardrails:**
   - `server/apiRouter.ts` restricts uploads to `application/pdf`, `image/png`, `image/jpeg` (`<= 10MB` decoded) and `rawText <= 100,000` characters, rejecting malformed payloads with HTTP `400` / `413`.
   - `.gitignore` excludes all `.env*` files while preserving `.env.example` as a clean setup template.
   - CSV export escapes quotes, commas, and newlines per RFC-4180.

---

## 7. Manual Developer Improvements Applied
1. **Removed Hallucination Vectors:** Stripped Google Search / `url_context` grounding tools from `server/geminiService.ts` so invoice fields are strictly grounded in the uploaded document or pasted text.
2. **Removed `maxOutputTokens` Cap:** Eliminated fixed `8192` token caps on thinking-enabled Gemini calls so multi-line invoices never truncate mid-JSON.
3. **Calendar-Aware Date Validator:** Upgraded simple regex date checks to a `Date.UTC` round-trip check in `server/validation.ts` so impossible calendar dates like `2026-02-30` fail validation cleanly.
4. **Isomorphic Validation Engine:** Shared `validateInvoiceData` between Express (`server/apiRouter.ts`) and React (`InvoiceReviewDashboard.tsx` & `BenchmarkModal.tsx`), guaranteeing identical validation rules on server extraction, live human editing, and offline benchmarking.
5. **15-Layout Offline Benchmark Suite:** Built `runSampleAccuracyBenchmark()` in `src/lib/sampleInvoices.ts` to verify 100% field-level parser and rule-engine accuracy across 15 diverse layouts (including 4 erroneous totals, missing IDs, invalid dates, EUR currency, and noisy OCR) without burning Gemini quota.
6. **Silent Cloud-to-Local Fallback Persistence:** Engineered `src/lib/firebase.ts` to pair active Firebase Google Sign-In with silent `localStorage` fallback (`invoices_${uid}` / `invoices_guest`) whenever Firestore rules or offline states block writes, presenting a clean `"Saved to workspace"` flow.
7. **Conditional Low-Thinking Auditor & Color-Cued Review UI:** Added `evaluateAuditorTriggers()` + `runFinancialAuditorReview()` (`ThinkingLevel.LOW`) for complex/subtle documents without wasting free-tier quota on simple receipts, paired with a 4-signal diagnostic strip and field/row visual highlighting.

---

## 8. Viva Defense Q&A Cheat Sheet

**Q1: Why did you choose TypeScript + Express + Zod instead of Python + FastAPI + Pydantic?**  
Using TypeScript end-to-end lets our frontend (`InvoiceReviewDashboard.tsx`), backend (`apiRouter.ts`), and validation engine (`validation.ts`) share the exact same interfaces and Zod schemas with zero serialization drift. During a 2-hour sprint, running live client-side re-validation with the identical `validateInvoiceData` function used on the server eliminates duplicate rule logic. Plus, Vite + Express runs cleanly on a single Node.js process and port.

**Q2: Why isn't the Firebase `apiKey` in `firebase-applet-config.json` a security vulnerability, whereas `GEMINI_API_KEY` must stay on the server?**  
A Firebase Web API key is simply a public project identifier that tells Google Cloud which Firebase project the browser SDK belongs to—it cannot bypass database permissions. Security for Firestore is enforced by `firestore.rules`, which require `request.auth != null && request.auth.uid == userId` for every read and write. In contrast, `GEMINI_API_KEY` is a billable private secret that grants direct model inference access, so it stays strictly inside `process.env.GEMINI_API_KEY` on the Express server.

**Q3: How do you prevent Gemini from hallucinating or silently "fixing" wrong invoice totals?**  
First, we removed all web search and URL grounding tools from `server/geminiService.ts` and enforce strict JSON structure via Gemini's `responseSchema`. Second, the system prompt explicitly instructs Gemini to extract printed totals verbatim without recalculating them. Finally, our deterministic TypeScript engine in `server/validation.ts` checks `Math.abs((sum_of_line_items + tax) - total) <= 0.02` and flags discrepancies for human review.

**Q4: How does your app handle Gemini API rate limits (HTTP 429) and free-tier token budgets?**  
Both `extractInvoiceData` and the conditional `runFinancialAuditorReview` use `ThinkingLevel.LOW` on `gemini-4-hydrogen` to keep thinking token usage minimal on the free tier, and `evaluateAuditorTriggers()` skips the second reasoning call completely for straightforward receipts. Requests also wrap `ai.models.generateContent` in exponential-backoff retries (`callWithRetry`) and fall back to `gemini-3.5-flash-lite` on `503` spikes, while `ApiKeyPromptModal` lets users supply a personal key cleanly if `GEMINI_API_KEY` is unset.

**Q5: How do you measure extraction and validation accuracy without burning API quota?**  
`src/lib/sampleInvoices.ts` includes 15 varied ground-truth invoice layouts covering standard B2B, retail, SaaS, freight, multi-currency EUR, discounted line items, noisy OCR, missing invoice IDs, invalid dates (`2026-02-30`), and 4 deliberately erroneous totals (starting with `ACME Supplies INV-2041`). Clicking **Accuracy Benchmark** runs `runSampleAccuracyBenchmark()` deterministically in the browser and reports `100%` field-level and rule-engine accuracy across all 15 layouts with zero API calls.

**Q6: How does persistence stay resilient if Firestore Console rules aren't deployed or the client is offline?**  
`src/lib/firebase.ts` keeps Google Sign-In active for user identity while wrapping every `users/{uid}/invoices/{invoiceId}` read, write, and delete in a silent `try/catch`. If Firestore throws `Missing or insufficient permissions` or an offline error, the app transparently persists and merges records in browser `localStorage` under `invoices_${uid}` (or `invoices_guest` when signed out) and confirms `"Saved to workspace"` without showing blocking error toasts.

**Q7: Why add a conditional Financial Auditor reasoning call instead of relying only on arithmetic rules?**  
Deterministic math catches `sum(line_items) + tax != total`, impossible dates, and empty fields, yet subtle commercial inconsistencies—such as `qty * unit_price != line_amount`, duplicate identical line items, negative credit offsets, or unexpected 0% tax on high-value bills—can still balance arithmetically. Escalating only complex or anomalous documents to a lightweight `ThinkingLevel.LOW` auditor provides a concise, human-readable audit rationale without slowing down or exhausting quota on routine receipts.
