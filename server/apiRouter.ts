import express, { Request, Response } from 'express';
import {
  extractInvoiceData,
  runFinancialAuditorReview,
  validateApiKey,
  hasServerGeminiApiKey,
  MissingGeminiApiKeyError,
} from './geminiService';
import { evaluateAuditorTriggers, validateInvoiceData } from './validation';

export const apiRouter = express.Router();

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
]);

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10MB
const MAX_TEXT_CHARS = 100_000;

apiRouter.use((_req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header(
    'Access-Control-Allow-Headers',
    'Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Gemini-API-Key'
  );
  next();
});

apiRouter.use(express.json({ limit: '20mb' }));
apiRouter.use(express.urlencoded({ extended: true, limit: '20mb' }));

apiRouter.options('*', (_req: Request, res: Response) => {
  res.sendStatus(204);
});

apiRouter.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'InvoiceGuard AI Extraction Engine',
    hasServerApiKey: hasServerGeminiApiKey(),
  });
});

apiRouter.post('/validate-key', async (req: Request, res: Response) => {
  try {
    const { apiKey } = req.body;
    if (!apiKey || typeof apiKey !== 'string' || apiKey.trim().length < 8) {
      res.json({ valid: false, error: 'Please enter a valid Gemini API key.' });
      return;
    }
    const result = await validateApiKey(apiKey.trim());
    res.json(result);
  } catch (error: any) {
    res.json({ valid: false, error: error?.message || 'Failed to validate API key.' });
  }
});

apiRouter.post('/extract', async (req: Request, res: Response) => {
  try {
    const { fileBase64, mimeType, rawText, filename, apiKey } = req.body || {};
    const customApiKey =
      (req.headers['x-gemini-api-key'] as string)?.trim() ||
      (typeof apiKey === 'string' ? apiKey.trim() : '') ||
      undefined;

    const hasFile = typeof fileBase64 === 'string' && fileBase64.trim().length > 0;
    const hasText = typeof rawText === 'string' && rawText.trim().length > 0;

    if (!hasFile && !hasText) {
      res.status(400).json({
        success: false,
        error: 'Please upload an invoice file (PDF, PNG, JPG) or paste invoice text.',
      });
      return;
    }

    if (hasFile) {
      const normalizedMime =
        typeof mimeType === 'string'
          ? mimeType.toLowerCase().trim() === 'image/jpg'
            ? 'image/jpeg'
            : mimeType.toLowerCase().trim()
          : '';

      if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
        res.status(400).json({
          success: false,
          error: 'Unsupported file format. Accepted formats: PDF, PNG, and JPG.',
        });
        return;
      }

      const cleanBase64 = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
      const estimatedBytes = Math.floor((cleanBase64.length * 3) / 4);
      if (estimatedBytes > MAX_FILE_BYTES) {
        res.status(413).json({
          success: false,
          error: 'Uploaded file exceeds the 10MB size limit.',
        });
        return;
      }

      console.log(
        `[API /extract] Processing ${normalizedMime} document (${(estimatedBytes / 1024).toFixed(1)} KB)`
      );

      const extracted = await extractInvoiceData({
        fileBase64: cleanBase64,
        mimeType: normalizedMime,
        filename: typeof filename === 'string' ? filename : undefined,
        customApiKey,
      });

      const validation = validateInvoiceData(extracted);
      const sourceKind = normalizedMime === 'application/pdf' ? 'pdf' : 'image';
      const escalation = evaluateAuditorTriggers(extracted, validation, { sourceKind });

      if (escalation.shouldInvoke) {
        console.log(
          `[API /extract] Escalating to Gemini reasoning auditor (${escalation.reasons.join('; ')})`
        );
        try {
          const auditorReview = await runFinancialAuditorReview({
            extracted,
            validation,
            triggerReasons: escalation.reasons,
            fileBase64: cleanBase64,
            mimeType: normalizedMime,
            customApiKey,
          });
          validation.auditor_review = auditorReview;
          if (auditorReview.verdict === 'flagged') {
            validation.needs_human_review = true;
          }
        } catch (auditErr: any) {
          console.warn('[API /extract] Optional auditor review skipped:', auditErr?.message);
        }
      }

      res.json({
        success: true,
        extracted,
        validation,
      });
      return;
    }

    const trimmedText = rawText.trim();
    if (trimmedText.length > MAX_TEXT_CHARS) {
      res.status(413).json({
        success: false,
        error: 'Pasted text exceeds the 100,000-character limit.',
      });
      return;
    }

    console.log(`[API /extract] Processing raw invoice text (${trimmedText.length} chars)`);

    const extracted = await extractInvoiceData({
      rawText: trimmedText,
      customApiKey,
    });

    const validation = validateInvoiceData(extracted);
    const escalation = evaluateAuditorTriggers(extracted, validation, {
      rawTextLength: trimmedText.length,
      sourceKind: 'text',
    });

    if (escalation.shouldInvoke) {
      console.log(
        `[API /extract] Escalating to Gemini reasoning auditor (${escalation.reasons.join('; ')})`
      );
      try {
        const auditorReview = await runFinancialAuditorReview({
          extracted,
          validation,
          triggerReasons: escalation.reasons,
          rawText: trimmedText,
          customApiKey,
        });
        validation.auditor_review = auditorReview;
        if (auditorReview.verdict === 'flagged') {
          validation.needs_human_review = true;
        }
      } catch (auditErr: any) {
        console.warn('[API /extract] Optional auditor review skipped:', auditErr?.message);
      }
    }

    res.json({
      success: true,
      extracted,
      validation,
    });
  } catch (error: any) {
    console.error('[API /extract Error]:', error);
    const message = error?.message || 'An unexpected error occurred during invoice extraction.';
    const isMissingApiKey =
      error instanceof MissingGeminiApiKeyError ||
      error?.code === 'MISSING_API_KEY' ||
      message.includes('GEMINI_API_KEY is not');
    const isRateLimit =
      message.includes('free-tier limit') || message.includes('quota') || message.includes('429');
    const is401 =
      message.includes('401') || message.includes('authentication') || error?.status === 401;

    // Return status 200 with success: false so preview proxy never intercepts with an HTML error page
    res.status(200).json({
      success: false,
      error: message,
      isMissingApiKey,
      isAuthError: is401,
      isRateLimit,
      rateLimitUrl: 'https://aistudio.google.com/rate-limit',
    });
  }
});

export const apiApp = express();
apiApp.use(express.json({ limit: '20mb' }));
apiApp.use(express.urlencoded({ extended: true, limit: '20mb' }));
apiApp.use('/api', apiRouter);
apiApp.use('/', apiRouter);
