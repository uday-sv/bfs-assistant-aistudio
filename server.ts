import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import {
  ACCOUNT_MASKS,
  Bank,
  CURRENCY_CODE,
  CUSTOMER_NAME,
  formatMoney,
  paiseToDecimalString,
} from './src/lib/banking.ts';
import {
  parseCsvStatement,
  StatementLedger,
  StatementParseError,
} from './src/lib/statement.ts';
import {
  BankingAgentSession,
  createGeminiModelClient,
  DEFAULT_MODEL,
} from './src/server/agent.ts';
import { parsePdfStatementBuffer } from './src/server/pdfParser.ts';
import { StatementAgentSession } from './src/server/statementAgent.ts';
import type {
  ChatMessage,
  PendingTransferView,
  SessionStateResponse,
  StatementSessionResponse,
} from './src/lib/types.ts';

interface VisitorSession {
  id: string;
  bank: Bank;
  agent: BankingAgentSession | null;
  messages: ChatMessage[];
  messageCount: number;
  lastActiveAt: number;
}

interface StatementVisitorSession {
  id: string;
  ledger: StatementLedger | null;
  agent: StatementAgentSession | null;
  messages: ChatMessage[];
  messageCount: number;
  lastActiveAt: number;
}

const MAX_SESSIONS = 250;
const BANKING_TTL_MS = 30 * 60 * 1000; // 30 minutes idle expiry
const STATEMENT_TTL_MS = 15 * 60 * 1000; // 15 minutes idle expiry for uploaded statements
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB strict ceiling

function getApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  return key && key.trim() ? key.trim() : null;
}

function getModelName(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured || DEFAULT_MODEL;
}

function getMaxMessages(): number {
  const parsed = Number.parseInt(process.env.BFS_MAX_MESSAGES ?? '20', 10);
  if (Number.isNaN(parsed)) {
    return 20;
  }
  return Math.max(1, parsed);
}

// Completely separate in-memory stores for Banking vs Statement sessions
const bankingSessions = new Map<string, VisitorSession>();
const statementSessions = new Map<string, StatementVisitorSession>();

// Lightweight sliding-window rate limiter per IP + route bucket
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): boolean {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) ?? []).filter(
    (ts) => now - ts < windowMs,
  );
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  if (rateBuckets.size > 2000) {
    for (const [k, list] of rateBuckets.entries()) {
      if (list.every((ts) => now - ts >= windowMs)) {
        rateBuckets.delete(k);
      }
    }
  }
  return true;
}

function getClientKey(req: Request, bucket: string): string {
  const ip = req.ip || 'local';
  return `${bucket}:${ip}`;
}

function purgeExpiredSessions<T extends { lastActiveAt: number }>(
  store: Map<string, T>,
  ttlMs: number,
): void {
  const now = Date.now();
  for (const [key, value] of store.entries()) {
    if (now - value.lastActiveAt > ttlMs) {
      store.delete(key);
    }
  }
}

function evictOldestIfFull<T extends { lastActiveAt: number }>(
  store: Map<string, T>,
): void {
  if (store.size < MAX_SESSIONS) return;
  let oldestKey: string | null = null;
  let oldestTime = Infinity;
  for (const [key, value] of store.entries()) {
    if (value.lastActiveAt < oldestTime) {
      oldestTime = value.lastActiveAt;
      oldestKey = key;
    }
  }
  if (oldestKey) {
    store.delete(oldestKey);
  }
}

// Always mint a server-generated UUID (never accept arbitrary unknown client IDs)
function createBankingSession(): VisitorSession {
  purgeExpiredSessions(bankingSessions, BANKING_TTL_MS);
  evictOldestIfFull(bankingSessions);

  const sessionId = crypto.randomUUID();
  const bank = new Bank();
  const apiKey = getApiKey();
  const agent = apiKey
    ? new BankingAgentSession(
        createGeminiModelClient(apiKey, getModelName()),
        bank,
      )
    : null;

  const record: VisitorSession = {
    id: sessionId,
    bank,
    agent,
    messages: [],
    messageCount: 0,
    lastActiveAt: Date.now(),
  };
  bankingSessions.set(sessionId, record);
  return record;
}

function getOrCreateBankingSession(rawId: unknown): VisitorSession {
  purgeExpiredSessions(bankingSessions, BANKING_TTL_MS);
  const id = typeof rawId === 'string' && rawId.trim() ? rawId.trim() : undefined;
  if (id && bankingSessions.has(id)) {
    const existing = bankingSessions.get(id)!;
    existing.lastActiveAt = Date.now();
    const apiKey = getApiKey();
    if (!existing.agent && apiKey) {
      existing.agent = new BankingAgentSession(
        createGeminiModelClient(apiKey, getModelName()),
        existing.bank,
      );
    } else if (existing.agent && !apiKey) {
      existing.agent = null;
    }
    return existing;
  }
  return createBankingSession();
}

function createStatementSession(): StatementVisitorSession {
  purgeExpiredSessions(statementSessions, STATEMENT_TTL_MS);
  evictOldestIfFull(statementSessions);

  const sessionId = crypto.randomUUID();
  const record: StatementVisitorSession = {
    id: sessionId,
    ledger: null,
    agent: null,
    messages: [],
    messageCount: 0,
    lastActiveAt: Date.now(),
  };
  statementSessions.set(sessionId, record);
  return record;
}

function getOrCreateStatementSession(rawId: unknown): StatementVisitorSession {
  purgeExpiredSessions(statementSessions, STATEMENT_TTL_MS);
  const id = typeof rawId === 'string' && rawId.trim() ? rawId.trim() : undefined;
  if (id && statementSessions.has(id)) {
    const existing = statementSessions.get(id)!;
    existing.lastActiveAt = Date.now();
    const apiKey = getApiKey();
    if (existing.ledger && !existing.agent && apiKey) {
      existing.agent = new StatementAgentSession(
        createGeminiModelClient(apiKey, getModelName()),
        existing.ledger,
      );
    } else if (existing.agent && !apiKey) {
      existing.agent = null;
    }
    return existing;
  }
  return createStatementSession();
}

function appendMessage(
  messages: ChatMessage[],
  role: 'user' | 'assistant',
  content: string,
): ChatMessage {
  const msg: ChatMessage = {
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: new Date().toISOString(),
  };
  messages.push(msg);
  return msg;
}

function serializeBankingSession(session: VisitorSession): SessionStateResponse {
  const balances = session.bank.balances();
  const accounts = Object.values(session.bank.accounts).map((account) => ({
    id: account.id,
    name: account.name,
    mask: ACCOUNT_MASKS[account.id] ?? '•••• 0000',
    balancePaise: balances[account.id],
    balanceFormatted: formatMoney(balances[account.id]),
    currency: CURRENCY_CODE,
  }));

  const payees = Object.values(session.bank.payees).map((payee) => ({
    id: payee.id,
    name: payee.name,
    category: payee.category,
  }));

  const quote = session.agent?.pendingTransfer ?? null;
  let pendingTransfer: PendingTransferView | null = null;
  if (quote) {
    const sourceBefore = balances[quote.sourceId] ?? 0;
    const sourceAfter = sourceBefore - quote.amountPaise;
    let destinationBalanceAfterFormatted: string | undefined;
    if (quote.destinationType === 'account' && quote.destinationId in balances) {
      destinationBalanceAfterFormatted = formatMoney(
        balances[quote.destinationId] + quote.amountPaise,
      );
    }

    let creditCardOverpaymentWarning: string | undefined;
    if (quote.destinationType === 'payee') {
      const card = session.bank
        .creditCards()
        .cards.find((c) => c.payeeId === quote.destinationId);
      if (card && quote.amountPaise > card.billDuePaise) {
        creditCardOverpaymentWarning =
          card.billDuePaise === 0
            ? `${card.name} currently has ₹0.00 statement bill due. Confirm only if you intend to prepay unbilled spends.`
            : `This payment exceeds ${card.name}'s current statement due of ${formatMoney(card.billDuePaise)}.`;
      }
    }

    pendingTransfer = {
      sourceId: quote.sourceId,
      sourceName: quote.sourceName,
      destinationId: quote.destinationId,
      destinationName: quote.destinationName,
      destinationType: quote.destinationType,
      amount: paiseToDecimalString(quote.amountPaise),
      amountFormatted: formatMoney(quote.amountPaise),
      currency: CURRENCY_CODE,
      sourceBalanceBeforeFormatted: formatMoney(sourceBefore),
      sourceBalanceAfterFormatted: formatMoney(sourceAfter),
      destinationBalanceAfterFormatted,
      creditCardOverpaymentWarning,
    };
  }

  return {
    sessionId: session.id,
    customerName: CUSTOMER_NAME,
    currencyCode: CURRENCY_CODE,
    accounts,
    payees,
    portfolioSummary: session.bank.portfolioSnapshot(),
    messages: session.messages,
    messageCount: session.messageCount,
    maxMessages: getMaxMessages(),
    pendingTransfer,
    geminiConfigured: Boolean(getApiKey()),
  };
}

function serializeStatementSession(
  session: StatementVisitorSession,
): StatementSessionResponse {
  return {
    statementSessionId: session.id,
    document: session.ledger ? session.ledger.toDocumentView() : null,
    messages: session.messages,
    messageCount: session.messageCount,
    maxMessages: getMaxMessages(),
    geminiConfigured: Boolean(getApiKey()),
  };
}

function formatGeminiError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
    return 'Gemini rejected the API key. Please check your API key in Settings > Secrets and try again.';
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    return 'Gemini rate limit reached just now. Please wait a moment and try again.';
  }
  if (message.includes('NOT_FOUND') || message.includes('404')) {
    return 'The configured Gemini model could not be found. Check GEMINI_MODEL and try again.';
  }
  return "I couldn't reach Gemini just now. Please try again in a moment.";
}

function sanitizeUploadFileName(rawName: string): string {
  const base = path.basename(rawName || 'statement').replace(/[^\w.\- ()]/g, '_');
  return base.slice(0, 120) || 'statement';
}

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
    fields: 4,
    fieldSize: 1024,
  },
});

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // ── Banking Mode Routes ────────────────────────────────────────────────

  app.get('/api/session', (req, res) => {
    const sessionId = req.header('x-session-id') ?? req.query.sessionId;
    const session = getOrCreateBankingSession(sessionId);
    res.json(serializeBankingSession(session));
  });

  app.post('/api/reset', (req, res) => {
    const requestedId =
      req.header('x-session-id') ??
      (req.body as { sessionId?: string } | undefined)?.sessionId;
    if (typeof requestedId === 'string' && bankingSessions.has(requestedId)) {
      bankingSessions.delete(requestedId);
    }
    const fresh = createBankingSession();
    res.json(serializeBankingSession(fresh));
  });

  app.post('/api/chat', async (req, res) => {
    if (!checkRateLimit(getClientKey(req, 'banking-chat'), 30, 60_000)) {
      res.status(429).json({
        error: 'Too many requests in a short time. Please wait a moment and try again.',
      });
      return;
    }

    const body = (req.body ?? {}) as { sessionId?: string; message?: string };
    const session = getOrCreateBankingSession(
      req.header('x-session-id') ?? body.sessionId,
    );
    const text = typeof body.message === 'string' ? body.message.trim() : '';

    if (!text) {
      res.status(400).json({ error: 'Message text is required.' });
      return;
    }
    if (text.length > 2000) {
      res.status(400).json({ error: 'Message is too long (2,000 character limit).' });
      return;
    }

    if (session.agent?.pendingTransfer) {
      appendMessage(
        session.messages,
        'assistant',
        'Please confirm or cancel the pending transfer before asking something else.',
      );
      res.json(serializeBankingSession(session));
      return;
    }

    const maxMessages = getMaxMessages();
    if (session.messageCount >= maxMessages) {
      appendMessage(
        session.messages,
        'assistant',
        "This session's message limit is reached. Use Reset session to start fresh.",
      );
      res.json(serializeBankingSession(session));
      return;
    }

    if (!session.agent) {
      appendMessage(session.messages, 'user', text);
      appendMessage(
        session.messages,
        'assistant',
        'Gemini is not configured yet. Add GEMINI_API_KEY in Settings > Secrets, then reset the session.',
      );
      res.json(serializeBankingSession(session));
      return;
    }

    appendMessage(session.messages, 'user', text);

    try {
      const output = await session.agent.send(text);
      session.messageCount += 1;
      appendMessage(session.messages, 'assistant', output.assistantText);
      res.json(serializeBankingSession(session));
    } catch (err) {
      console.error('Gemini chat error:', err);
      appendMessage(session.messages, 'assistant', formatGeminiError(err));
      res.status(200).json(serializeBankingSession(session));
    }
  });

  app.post('/api/transfer/resolve', (req, res) => {
    const body = (req.body ?? {}) as { sessionId?: string; approved?: boolean };
    const session = getOrCreateBankingSession(
      req.header('x-session-id') ?? body.sessionId,
    );

    if (typeof body.approved !== 'boolean') {
      res.status(400).json({ error: 'approved boolean is required.' });
      return;
    }

    if (!session.agent) {
      appendMessage(
        session.messages,
        'assistant',
        'The banking assistant is not available right now.',
      );
      res.json(serializeBankingSession(session));
      return;
    }

    const reply = session.agent.resolveTransfer(body.approved);
    appendMessage(session.messages, 'assistant', reply);
    res.json(serializeBankingSession(session));
  });

  // ── Isolated Statement Analyzer Routes (Zero Access to Bank) ──────────

  app.get('/api/statement/session', (req, res) => {
    const sessionId =
      req.header('x-statement-session-id') ?? req.query.statementSessionId;
    const session = getOrCreateStatementSession(sessionId);
    res.json(serializeStatementSession(session));
  });

  app.post('/api/statement/clear', (req, res) => {
    const requestedId =
      req.header('x-statement-session-id') ??
      (req.body as { statementSessionId?: string } | undefined)
        ?.statementSessionId;
    if (typeof requestedId === 'string' && statementSessions.has(requestedId)) {
      const existing = statementSessions.get(requestedId)!;
      existing.ledger = null;
      existing.agent = null;
      existing.messages = [];
      statementSessions.delete(requestedId);
    }
    const fresh = createStatementSession();
    res.json(serializeStatementSession(fresh));
  });

  app.post(
    '/api/statement/upload',
    (req: Request, res: Response, next: NextFunction) => {
      if (!checkRateLimit(getClientKey(req, 'statement-upload'), 12, 60_000)) {
        res.status(429).json({
          code: 'rate_limited',
          error: 'Too many uploads in a short time. Please wait a moment and try again.',
        });
        return;
      }
      uploadMiddleware.single('file')(req, res, (err: unknown) => {
        if (err) {
          const multerErr = err as { code?: string };
          if (multerErr?.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({
              code: 'file_too_large',
              error: 'Statement file exceeds the 5 MB limit.',
            });
            return;
          }
          res.status(400).json({
            code: 'invalid_format',
            error: 'Could not read the uploaded file.',
          });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      const file = req.file;
      if (!file || !file.buffer) {
        res.status(400).json({
          code: 'empty_file',
          error: 'Please select a CSV or PDF bank statement to upload.',
        });
        return;
      }

      const rawPassword =
        typeof req.body?.password === 'string' ? req.body.password : undefined;
      const safeName = sanitizeUploadFileName(file.originalname);
      const lowerName = safeName.toLowerCase();
      const mime = (file.mimetype || '').toLowerCase();

      const isPdf =
        lowerName.endsWith('.pdf') || mime === 'application/pdf';
      const isCsv =
        lowerName.endsWith('.csv') ||
        mime === 'text/csv' ||
        mime === 'application/vnd.ms-excel' ||
        mime === 'text/plain';

      if (!isPdf && !isCsv) {
        res.status(400).json({
          code: 'invalid_format',
          error: 'Only CSV and digital text PDF bank statements are supported.',
        });
        return;
      }

      try {
        let ledger: StatementLedger;
        if (isPdf) {
          ledger = await parsePdfStatementBuffer(
            file.buffer,
            safeName,
            rawPassword,
          );
        } else {
          // Reject binary files masquerading as CSV (e.g., NUL bytes)
          if (file.buffer.includes(0x00)) {
            throw new StatementParseError(
              'invalid_format',
              'This CSV file appears to contain binary data. Please upload a valid UTF-8 CSV statement.',
            );
          }
          const text = file.buffer.toString('utf8');
          ledger = parseCsvStatement(text, safeName);
        }

        const session = getOrCreateStatementSession(
          req.header('x-statement-session-id') ??
            (req.body as { statementSessionId?: string } | undefined)
              ?.statementSessionId,
        );
        session.ledger = ledger;
        session.messages = [];
        session.messageCount = 0;
        session.lastActiveAt = Date.now();
        const apiKey = getApiKey();
        session.agent = apiKey
          ? new StatementAgentSession(
              createGeminiModelClient(apiKey, getModelName()),
              ledger,
            )
          : null;

        res.json(serializeStatementSession(session));
      } catch (err) {
        if (err instanceof StatementParseError) {
          const statusCode =
            err.code === 'password_required' || err.code === 'invalid_password'
              ? 422
              : err.code === 'file_too_large'
                ? 413
                : 400;
          res.status(statusCode).json({
            code: err.code,
            error: err.message,
          });
          return;
        }
        console.error('Statement upload error');
        res.status(400).json({
          code: 'invalid_format',
          error: 'Could not read this statement file. Please check the file and try again.',
        });
      }
    },
  );

  app.post('/api/statement/chat', async (req, res) => {
    if (!checkRateLimit(getClientKey(req, 'statement-chat'), 30, 60_000)) {
      res.status(429).json({
        error: 'Too many requests in a short time. Please wait a moment and try again.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      statementSessionId?: string;
      message?: string;
    };
    const session = getOrCreateStatementSession(
      req.header('x-statement-session-id') ?? body.statementSessionId,
    );
    const text = typeof body.message === 'string' ? body.message.trim() : '';

    if (!text) {
      res.status(400).json({ error: 'Message text is required.' });
      return;
    }
    if (text.length > 2000) {
      res.status(400).json({ error: 'Message is too long (2,000 character limit).' });
      return;
    }
    if (!session.ledger) {
      res.status(400).json({
        error: 'Upload a CSV or PDF statement first before asking questions.',
      });
      return;
    }

    const maxMessages = getMaxMessages();
    if (session.messageCount >= maxMessages) {
      appendMessage(
        session.messages,
        'assistant',
        "This statement session's message limit is reached. Clear and re-upload to start a fresh analysis.",
      );
      res.json(serializeStatementSession(session));
      return;
    }

    if (!session.agent) {
      appendMessage(session.messages, 'user', text);
      appendMessage(
        session.messages,
        'assistant',
        'Gemini is not configured yet. Add GEMINI_API_KEY in Settings > Secrets, then retry.',
      );
      res.json(serializeStatementSession(session));
      return;
    }

    appendMessage(session.messages, 'user', text);

    try {
      const output = await session.agent.send(text);
      session.messageCount += 1;
      appendMessage(session.messages, 'assistant', output.assistantText);
      res.json(serializeStatementSession(session));
    } catch (err) {
      console.error('Statement chat error:', err);
      appendMessage(session.messages, 'assistant', formatGeminiError(err));
      res.status(200).json(serializeStatementSession(session));
    }
  });

  // ── Vite Dev / Production Static Serving ──────────────────────────────

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Fallback JSON error handler for /api routes so errors never drop connections silently
  app.use(
    '/api',
    (
      err: unknown,
      _req: Request,
      res: Response,
      _next: NextFunction,
    ) => {
      console.error('Unhandled API error:', err instanceof Error ? err.message : 'unknown');
      if (res.headersSent) return;
      res.status(500).json({
        error: 'The server encountered an unexpected error. Please try again.',
      });
    },
  );

  const PORT = Number(process.env.PORT) || 3000;
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`BFS Banking Assistant listening on http://0.0.0.0:${PORT}`);
  });
  // Exceed nginx / Cloud Run proxy idle timeout (60s) so Node never closes a reused socket mid-request
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
}

process.on('unhandledRejection', (reason) => {
  console.error(
    'Unhandled promise rejection:',
    reason instanceof Error ? reason.message : String(reason),
  );
});

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
