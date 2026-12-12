import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import {
  ACCOUNT_MASKS,
  Bank,
  CURRENCY_CODE,
  CUSTOMER_NAME,
  formatMoney,
  paiseToDecimalString,
} from './src/lib/banking.ts';
import {
  BankingAgentSession,
  createGeminiModelClient,
  DEFAULT_MODEL,
} from './src/server/agent.ts';
import type {
  ChatMessage,
  PendingTransferView,
  SessionStateResponse,
} from './src/lib/types.ts';

interface VisitorSession {
  id: string;
  bank: Bank;
  agent: BankingAgentSession | null;
  messages: ChatMessage[];
  messageCount: number;
  lastActiveAt: number;
}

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

const sessions = new Map<string, VisitorSession>();
const MAX_SESSIONS = 250;

function createVisitorSession(id?: string): VisitorSession {
  const sessionId = id && id.trim() ? id.trim() : crypto.randomUUID();
  const bank = new Bank();
  const apiKey = getApiKey();
  const agent = apiKey
    ? new BankingAgentSession(
        createGeminiModelClient(apiKey, getModelName()),
        bank,
      )
    : null;

  if (sessions.size >= MAX_SESSIONS) {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [key, value] of sessions.entries()) {
      if (value.lastActiveAt < oldestTime) {
        oldestTime = value.lastActiveAt;
        oldestKey = key;
      }
    }
    if (oldestKey) {
      sessions.delete(oldestKey);
    }
  }

  const record: VisitorSession = {
    id: sessionId,
    bank,
    agent,
    messages: [],
    messageCount: 0,
    lastActiveAt: Date.now(),
  };
  sessions.set(sessionId, record);
  return record;
}

function getOrCreateSession(rawId: unknown): VisitorSession {
  const id = typeof rawId === 'string' && rawId.trim() ? rawId.trim() : undefined;
  if (id && sessions.has(id)) {
    const existing = sessions.get(id)!;
    existing.lastActiveAt = Date.now();
    // Refresh agent client if API key became available
    if (!existing.agent && getApiKey()) {
      existing.agent = new BankingAgentSession(
        createGeminiModelClient(getApiKey()!, getModelName()),
        existing.bank,
      );
    }
    return existing;
  }
  return createVisitorSession(id);
}

function appendMessage(
  session: VisitorSession,
  role: 'user' | 'assistant',
  content: string,
): ChatMessage {
  const msg: ChatMessage = {
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: new Date().toISOString(),
  };
  session.messages.push(msg);
  return msg;
}

function serializeSession(session: VisitorSession): SessionStateResponse {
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
  const pendingTransfer: PendingTransferView | null = quote
    ? {
        sourceId: quote.sourceId,
        sourceName: quote.sourceName,
        destinationId: quote.destinationId,
        destinationName: quote.destinationName,
        destinationType: quote.destinationType,
        amount: paiseToDecimalString(quote.amountPaise),
        amountFormatted: formatMoney(quote.amountPaise),
        currency: CURRENCY_CODE,
      }
    : null;

  return {
    sessionId: session.id,
    customerName: CUSTOMER_NAME,
    currencyCode: CURRENCY_CODE,
    accounts,
    payees,
    messages: session.messages,
    messageCount: session.messageCount,
    maxMessages: getMaxMessages(),
    pendingTransfer,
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

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/session', (req, res) => {
    const sessionId = req.header('x-session-id') ?? req.query.sessionId;
    const session = getOrCreateSession(sessionId);
    res.json(serializeSession(session));
  });

  app.post('/api/reset', (req, res) => {
    const requestedId =
      req.header('x-session-id') ??
      (req.body as { sessionId?: string } | undefined)?.sessionId;
    const fresh = createVisitorSession(requestedId);
    res.json(serializeSession(fresh));
  });

  app.post('/api/chat', async (req, res) => {
    const body = (req.body ?? {}) as { sessionId?: string; message?: string };
    const session = getOrCreateSession(
      req.header('x-session-id') ?? body.sessionId,
    );
    const text = typeof body.message === 'string' ? body.message.trim() : '';

    if (!text) {
      res.status(400).json({ error: 'Message text is required.' });
      return;
    }

    if (session.agent?.pendingTransfer) {
      appendMessage(
        session,
        'assistant',
        'Please confirm or cancel the pending transfer before asking something else.',
      );
      res.json(serializeSession(session));
      return;
    }

    const maxMessages = getMaxMessages();
    if (session.messageCount >= maxMessages) {
      appendMessage(
        session,
        'assistant',
        "This demo's message limit is reached for this session. Use Reset demo to start a fresh session.",
      );
      res.json(serializeSession(session));
      return;
    }

    if (!session.agent) {
      appendMessage(session, 'user', text);
      appendMessage(
        session,
        'assistant',
        'Gemini is not configured yet. Add GEMINI_API_KEY in Settings > Secrets, then reset the demo.',
      );
      res.json(serializeSession(session));
      return;
    }

    appendMessage(session, 'user', text);

    try {
      const output = await session.agent.send(text);
      session.messageCount += 1;
      appendMessage(session, 'assistant', output.assistantText);
      res.json(serializeSession(session));
    } catch (err) {
      console.error('Gemini chat error:', err);
      appendMessage(session, 'assistant', formatGeminiError(err));
      res.status(200).json(serializeSession(session));
    }
  });

  app.post('/api/transfer/resolve', (req, res) => {
    const body = (req.body ?? {}) as { sessionId?: string; approved?: boolean };
    const session = getOrCreateSession(
      req.header('x-session-id') ?? body.sessionId,
    );

    if (typeof body.approved !== 'boolean') {
      res.status(400).json({ error: 'approved boolean is required.' });
      return;
    }

    if (!session.agent) {
      appendMessage(session, 'assistant', 'The demo agent is not available right now.');
      res.json(serializeSession(session));
      return;
    }

    const reply = session.agent.resolveTransfer(body.approved);
    appendMessage(session, 'assistant', reply);
    res.json(serializeSession(session));
  });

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

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BFS Banking Assistant listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
